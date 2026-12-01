/* =========================================================
   クラウドセーブ（保存先は2種類。開いている場所で自動的に決まる）
   ・Claude で開いたページ：ページの「自分専用の保存場所」（db の data/users/<自分のID>/）
   ・それ以外（GitHub Pages・単独HTMLなど）：遊ぶ人の GitHub アカウントの非公開 Gist
     （gist 権限だけのトークンをこの端末に保存して使う。送り先は api.github.com だけ）
   共通のしくみ
   ・ワールド／写真／保存チーム／その他／登場曲の5部品に分け、部品ごとのハッシュで変わったものだけ送る
   ・新しい世代のファイルを書いてから目録（meta）を差し替え、古い世代を消す。途中で閉じても前のセーブは壊れない
   ・別の端末で新しく保存されたら知らせ、自動保存では上書きしない。両方で変更があれば選ばせる
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, App = G.App, A = App.actions;
  const esc = DS.esc;
  const LSK = 'diamondSlot.cloud.v1';           // この端末の設定（有効・自動・最後に合わせた時刻など）
  const PARTS = ['w', 'p', 't', 'x', 'a'];      // ワールド・写真・保存チーム・その他・登場曲
  const ZIP = { w: true, p: false, t: true, x: false, a: false };
  const C = App.cloud = { state: 'idle', meta: null, busy: false, msg: '', newer: false, conflict: false, progress: '', dismissed: false };
  let timer = null, firstDirty = 0;

  /* ---------------- 小物 ---------------- */
  function ls() { try { return JSON.parse(localStorage.getItem(LSK) || '{}') || {}; } catch (e) { return {}; } }
  function lsSet(patch) { const o = Object.assign(ls(), patch); try { localStorage.setItem(LSK, JSON.stringify(o)); } catch (e) { /* noop */ } return o; }
  function device() {
    let d = ls().device;
    if (!d) { d = 'd' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); lsSet({ device: d }); }
    return d;
  }
  function deviceName() {
    const u = navigator.userAgent || '';
    return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /CrOS/.test(u) ? 'Chromebook' : /Windows/.test(u) ? 'Windows' : /Macintosh|Mac OS/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'ブラウザ';
  }
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return s.length.toString(36) + '.' + (h >>> 0).toString(36); }
  function newGen() { return 'g' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
  function when(at) { const d = new Date(at), z = function (n) { return String(n).padStart(2, '0'); }; return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  function chunkId(k, g, i) { return k + '-' + g + '-' + i; }
  function errText(e) {
    const c = e && e.code, st = e && e.status;
    if (c === 'quota_exceeded') return 'クラウドの容量がいっぱいです。写真や保存チームを減らしてから保存してください';
    if (c === 'invalid_argument') return 'このページではクラウドに保存する権限がありません';
    if (c === 'resource_exhausted') return '混み合っています。少し待ってからもう一度お試しください';
    if (c === 'revoked') return 'このページへのアクセスが変わったため、クラウドセーブを使えなくなりました';
    if (st === 401) return 'GitHub のトークンが正しくないか、期限が切れています。新しいトークンでつなぎ直してください';
    if (st === 403 || st === 429) return 'GitHub から断られました（gist の権限がないトークンか、短時間に使いすぎ）。少し待つか、トークンを確認してください';
    if (st === 422 || st === 413) return 'GitHub に保存できませんでした（データが大きすぎる可能性があります）';
    if (st >= 500) return 'GitHub が混み合っています。少し待ってからもう一度お試しください';
    if (e && e.message === 'missing') return 'クラウドのデータが途中までしかありません。保存した端末でもう一度保存してください';
    if (e && e.message === 'nocomp') return 'このブラウザは圧縮されたデータに対応していません';
    if (e && e.message === 'bad') return 'クラウドのデータが壊れているため読み込めませんでした';
    return 'クラウドにつながりませんでした。電波の状態を確認してください';
  }
  function sumText(m) {
    const s = (m && m.sum) || {}, c = (m && m.counts) || {};
    return [s.team, s.year ? s.year + '年' : '', s.rec, c.photos != null ? '写真' + c.photos + '枚' : '', c.teams != null ? '保存チーム' + c.teams : '', c.songs ? '曲' + c.songs : ''].filter(Boolean).join('　');
  }
  C.enabled = function () { return !!ls().enabled; };
  C.auto = function () { return ls().auto !== false; };
  C.dirty = function () { return !!ls().dirty; };

  /* =========================================================
     保存先1：Claude のページの自分専用の保存場所（db）
     ========================================================= */
  const DBK = { name: 'db', chunk: 180000 };
  (function () {
    let db = null, uid = null;
    function ref(id) { return db.doc('data/users/' + uid + '/' + id); }
    function retry(fn) {
      return fn().catch(function (e) {
        if (!e || e.code !== 'unavailable') throw e;
        return new Promise(function (r) { setTimeout(r, 500 + Math.random() * 1000); }).then(fn);
      });
    }
    DBK.init = function () {
      return Promise.all([App.cap('db'), App.cap('user')]).then(function (r) {
        db = r[0];
        const user = r[1];
        if (!db) { C.state = 'off'; return false; }
        return Promise.resolve(user ? user.id() : null).then(function (id) {
          if (!id) { C.state = 'noid'; return false; }
          uid = id;
          return new Promise(function (resolve) {
            let first = true;
            const slow = setTimeout(function () { if (first) { C.slow = true; refresh(); } }, 10000);
            ref('meta').onSnapshot(function (snap) {
              clearTimeout(slow);
              C.meta = snap.exists ? snap.data() : null;
              C.slow = false;
              if (first) { first = false; C.state = 'ready'; resolve(true); return; }
              check(); refresh();
              if (C.dirty() && C.auto() && !C.newer && !C.busy) schedule(15000);
            }, function (e) {
              clearTimeout(slow);
              C.state = 'error'; C.msg = errText(e); refresh();
              if (first) { first = false; resolve(false); }
            });
          });
        });
      });
    };
    DBK.refreshMeta = function () { return Promise.resolve(); }; // 目録はいつも最新を受け取っている
    DBK.writeChunk = function (k, g, i, text) { return retry(function () { return ref(chunkId(k, g, i)).set({ d: text }); }); };
    DBK.readChunk = function (k, g, i) {
      return retry(function () { return ref(chunkId(k, g, i)).get(); }).then(function (d) {
        if (!d.exists) throw new Error('missing');
        const b = d.data();
        return b && typeof b.d === 'string' ? b.d : '';
      });
    };
    DBK.writeMeta = function (meta, old) {
      return retry(function () { return ref('meta').set(meta); }).then(function () {
        // 古い世代を消す。消せなかった分は次回
        const left = [];
        let p = Promise.resolve();
        old.forEach(function (o) {
          p = p.then(function () {
            let q = Promise.resolve();
            for (let i = 0; i < Math.min(o.n, 200); i++) (function (i) { q = q.then(function () { return ref(chunkId(o.k, o.g, i)).delete(); }); })(i);
            return q.catch(function () { left.push(o); });
          });
        });
        return p.then(function () { lsSet({ gc: left.slice(0, 50) }); });
      });
    };
  })();

  /* =========================================================
     保存先2：GitHub の非公開 Gist（GitHub Pages や単独HTMLで遊ぶとき）
     ・軽い部品（目録・ワールド・その他）と重い部品（写真・保存チーム・曲）を別々の Gist に分け、
       ふだんの自動保存では軽い Gist だけを書き換える
     ========================================================= */
  const GHK = { name: 'gh', chunk: 800000 };
  (function () {
    const API = 'https://api.github.com';
    const DESC = 'Diamond Slot cloud save', DESC_MEDIA = 'Diamond Slot cloud save (photos, teams, songs)';
    const META = 'diamondslot-meta.json';
    const HEAVY = { p: 1, t: 1, a: 1 };
    const gists = { main: null, media: null };   // 最後に受け取った Gist
    let version = null;                           // 目録 Gist の最新の版
    function token() { return (ls().gh || {}).token || ''; }
    function call(method, path, body) {
      const h = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token(), 'X-GitHub-Api-Version': '2022-11-28' };
      if (body) h['Content-Type'] = 'application/json';
      return fetch(API + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' }).then(function (r) {
        if (r.status === 204) return null;
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) { const e = new Error('gh'); e.status = r.status; throw e; }
          return j;
        });
      }, function () { const e = new Error('net'); e.code = 'net'; throw e; });
    }
    function verOf(g) { return g && g.history && g.history[0] ? g.history[0].version : null; }
    function readMeta(g) {
      const f = g && g.files && g.files[META];
      if (!f) return Promise.resolve(null);
      const p = (!f.truncated && typeof f.content === 'string') ? Promise.resolve(f.content) : fetch(f.raw_url, { cache: 'no-store' }).then(function (r) { return r.text(); });
      return p.then(function (t) { try { return JSON.parse(t); } catch (e) { return null; } });
    }
    function loadMain(id) {
      return call('GET', '/gists/' + id).then(function (g) {
        gists.main = g; version = verOf(g);
        lsSet({ gistId: g.id });
        return readMeta(g).then(function (m) { C.meta = m; });
      });
    }
    function find() {
      const id = ls().gistId;
      const search = function () {
        return call('GET', '/gists?per_page=100').then(function (list) {
          const g = (list || []).find(function (x) { return x.description === DESC && x.files && x.files[META]; });
          if (g) return loadMain(g.id);
          gists.main = null; version = null; C.meta = null; lsSet({ gistId: null });
        });
      };
      if (!id) return search();
      return loadMain(id).catch(function (e) { if (e.status === 404) { lsSet({ gistId: null }); return search(); } throw e; });
    }
    GHK.init = function () {
      if (!token()) { C.state = 'needtoken'; return Promise.resolve(false); }
      return call('GET', '/user').then(function (u) { C.login = u && u.login; return find(); }).then(function () { C.state = 'ready'; return true; }, function (e) {
        C.state = e.status === 401 ? 'needtoken' : 'error'; C.msg = errText(e);
        return false;
      });
    };
    // ほかの端末が保存していないか（版が変わっていたら目録を読み直す）
    GHK.refreshMeta = function () {
      const id = ls().gistId;
      if (!id) return find();
      return call('GET', '/gists/' + id + '/commits?per_page=1').then(function (cs) {
        const v = cs && cs[0] && cs[0].version;
        if (v && v !== version) return loadMain(id);
      }, function (e) { if (e.status === 404) { lsSet({ gistId: null }); return find(); } throw e; });
    };
    function ensure(kind) {
      if (kind === 'main' && ls().gistId) return Promise.resolve(ls().gistId);
      if (kind === 'media' && (C.meta && C.meta.media || C.mediaId)) return Promise.resolve(C.mediaId || C.meta.media);
      const desc = kind === 'main' ? DESC : DESC_MEDIA;
      return call('POST', '/gists', { description: desc, public: false, files: { 'README.md': { content: '# ' + desc + '\n\nダイヤモンドスロットのクラウドセーブです。消すとクラウドのセーブも消えます。\n' } } }).then(function (g) {
        if (kind === 'main') { gists.main = g; version = verOf(g); lsSet({ gistId: g.id }); } else { gists.media = g; C.mediaId = g.id; }
        return g.id;
      });
    }
    function mediaGist(id) {
      if (gists.media && gists.media.id === id) return Promise.resolve(gists.media);
      return call('GET', '/gists/' + id).then(function (g) { gists.media = g; return g; });
    }
    GHK.writeChunk = function (k, g, i, text) {
      const kind = HEAVY[k] ? 'media' : 'main';
      return ensure(kind).then(function (id) {
        const files = {}; files[chunkId(k, g, i) + '.txt'] = { content: text };
        return call('PATCH', '/gists/' + id, { files: files }).then(function (res) { gists[kind] = res; if (kind === 'main') version = verOf(res); });
      });
    };
    GHK.readChunk = function (k, g, i) {
      const name = chunkId(k, g, i) + '.txt';
      const p = HEAVY[k] ? mediaGist(C.meta && C.meta.media) : (gists.main ? Promise.resolve(gists.main) : loadMain(ls().gistId).then(function () { return gists.main; }));
      return p.then(function (gist) {
        const f = gist && gist.files && gist.files[name];
        if (!f) throw new Error('missing');
        if (!f.truncated && typeof f.content === 'string') return f.content;
        return fetch(f.raw_url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('missing'); return r.text(); });
      });
    };
    GHK.writeMeta = function (meta, old) {
      if (C.mediaId || (C.meta && C.meta.media)) meta.media = C.mediaId || C.meta.media;
      const delMain = {}, delMedia = {};
      old.forEach(function (o) {
        for (let i = 0; i < o.n; i++) {
          const name = chunkId(o.k, o.g, i) + '.txt';
          if (HEAVY[o.k]) { if (gists.media && gists.media.files && gists.media.files[name]) delMedia[name] = null; }
          else if (gists.main && gists.main.files && gists.main.files[name]) delMain[name] = null;
        }
      });
      return ensure('main').then(function (id) {
        const files = Object.assign({}, delMain); files[META] = { content: JSON.stringify(meta) };
        return call('PATCH', '/gists/' + id, { files: files }).then(function (res) { gists.main = res; version = verOf(res); });
      }).then(function () {
        if (!Object.keys(delMedia).length || !meta.media) return;
        return call('PATCH', '/gists/' + meta.media, { files: delMedia }).then(function (res) { gists.media = res; }, function () { /* 次回 */ });
      });
    };
    GHK.connect = function (tk) { lsSet({ gh: { token: tk }, gistId: null }); C.mediaId = null; gists.main = gists.media = null; version = null; };
    GHK.disconnect = function () { lsSet({ gh: null, gistId: null, enabled: false, lastAt: 0, dirty: false }); C.mediaId = null; gists.main = gists.media = null; version = null; C.meta = null; C.login = null; C.state = 'needtoken'; };
  })();

  const B = G.claude ? DBK : GHK;
  C.backend = B.name;

  /* ---------------- 接続 ---------------- */
  C.init = function () {
    if (C.state === 'ready' || C.state === 'loading') return C.ready;
    C.state = 'loading'; C.msg = ''; refresh();
    C.ready = B.init().then(function (ok) { if (ok) check(); refresh(); return ok; }, function () { C.state = 'off'; refresh(); return false; });
    return C.ready;
  };
  // 別の端末で、この端末が最後に合わせたあとに保存されたか
  function check() {
    const m = C.meta, st = ls();
    const before = C.newer;
    C.newer = !!(m && m.at && m.at > (st.lastAt || 0) && m.dev !== device());
    C.conflict = C.newer && !!st.dirty;
    if (C.newer && !before && !C.dismissed) App.toast('別の端末（' + (m.devName || 'ブラウザ') + '）で ' + when(m.at) + ' に保存されたクラウドセーブがあります');
  }
  C.check = function () {
    if (C.state !== 'ready' || C.busy) return Promise.resolve();
    return B.refreshMeta().then(function () { check(); refresh(); }, function () { /* 次の機会に */ });
  };

  /* ---------------- 保存 ---------------- */
  C.upload = function (why) {
    if (C.state !== 'ready' || !App.world) return Promise.resolve(false);
    if (C.busy) { C.again = true; return Promise.resolve(false); }
    clearTimeout(timer);
    C.busy = true; C.progress = '保存の準備中…'; C.msg = ''; refresh();
    const parts = {}, old = [];
    let prev = null, sent = 0, changed = false, skipped = false;
    return B.refreshMeta().then(function () {
      check();
      // 新しいクラウドのデータは、自動保存では上書きしない
      if ((why === 'auto' || why === 'hide') && C.newer) { skipped = true; return null; }
      prev = C.meta && C.meta.parts ? C.meta : null;
      return App.backupParts();
    }).then(function (raw) {
      if (!raw) return;
      let p = Promise.resolve();
      PARTS.forEach(function (k) {
        p = p.then(function () {
          const h = hash(raw[k]);
          const pv = prev && prev.parts[k];
          if (pv && pv.h === h && pv.g) { parts[k] = pv; return; }
          changed = true;
          const enc = ZIP[k] ? App.zipText(raw[k]) : Promise.resolve({ z: -1, s: raw[k] });
          return enc.then(function (e) {
            const g = newGen(), n = Math.max(1, Math.ceil(e.s.length / B.chunk));
            let q = Promise.resolve();
            for (let i = 0; i < n; i++) (function (i) {
              q = q.then(function () {
                C.progress = 'クラウドに送信中…（' + (++sent) + '）'; refresh();
                return B.writeChunk(k, g, i, e.s.slice(i * B.chunk, (i + 1) * B.chunk));
              });
            })(i);
            return q.then(function () {
              parts[k] = { g: g, n: n, h: h, z: e.z, len: e.s.length };
              if (pv && pv.g) old.push({ k: k, g: pv.g, n: pv.n || 1 });
            });
          });
        });
      });
      return p;
    }).then(function () {
      if (skipped) return 'skipped';
      if (!changed && !C.newer && why !== 'force') { lsSet({ dirty: false, lastAt: prev ? prev.at : ls().lastAt }); return 'same'; }
      const at = Date.now();
      const meta = {
        v: 1, at: at, dev: device(), devName: deviceName(), parts: parts, sum: App.backupSummary() || {},
        counts: { photos: App.photo ? Object.keys(App.photo.pack()).length : 0, teams: App.teams ? App.teams.list.length : 0, songs: App.songs ? App.songs.count() : 0 }
      };
      return B.writeMeta(meta, (ls().gc || []).concat(old)).then(function () {
        C.meta = meta;
        lsSet({ lastAt: at, dirty: false, enabled: true });
        C.newer = false; C.conflict = false; firstDirty = 0;
        return 'saved';
      });
    }).then(function (r) {
      C.busy = false; C.progress = ''; refresh();
      if (why === 'manual' || why === 'force') App.toast(r === 'same' ? 'クラウドはすでに最新です' : r === 'skipped' ? 'クラウドに新しいセーブがあります' : 'クラウドに保存しました');
      if (C.again) { C.again = false; schedule(5000); }
      return r === 'saved' || r === 'same';
    }, function (e) {
      C.busy = false; C.progress = ''; C.msg = errText(e); refresh();
      if (why !== 'hide') App.toast(C.msg);
      return false;
    });
  };

  /* ---------------- 読み込み ---------------- */
  C.download = function () {
    if (C.state !== 'ready') return Promise.reject(new Error('empty'));
    C.busy = true; C.progress = 'クラウドから受信中…'; C.msg = ''; refresh();
    let m = null;
    const out = {};
    let got = 0;
    return B.refreshMeta().then(function () {
      m = C.meta;
      if (!m || !m.parts || !m.parts.w) throw new Error('missing');
      let p = Promise.resolve();
      PARTS.forEach(function (k) {
        const pt = m.parts[k]; if (!pt || !pt.g) return;
        p = p.then(function () {
          const bits = [];
          let q = Promise.resolve();
          for (let i = 0; i < Math.min(200, pt.n || 1); i++) (function (i) {
            q = q.then(function () { return B.readChunk(k, pt.g, i); }).then(function (s) {
              bits.push(s);
              C.progress = 'クラウドから受信中…（' + (++got) + '）'; refresh();
            });
          })(i);
          return q.then(function () { const s = bits.join(''); return pt.z === -1 ? s : App.unzipText(s, pt.z); }).then(function (text) { out[k] = text; });
        });
      });
      return p;
    }).then(function () {
      let b;
      try { b = { world: JSON.parse(out.w), photos: out.p ? JSON.parse(out.p) : {}, teams: out.t ? JSON.parse(out.t) : [], extras: out.x ? JSON.parse(out.x) : {}, audio: out.a ? JSON.parse(out.a) : null }; } catch (e) { throw new Error('bad'); }
      C.applying = true;
      return App.applyBackup(b).then(function () { C.applying = false; }, function (e) { C.applying = false; throw e; });
    }).then(function () {
      lsSet({ lastAt: m.at, dirty: false, enabled: true });
      C.newer = false; C.conflict = false; C.dismissed = false;
      C.busy = false; C.progress = ''; refresh();
      App.toast('クラウドセーブを読み込みました（' + when(m.at) + ' の保存）');
      if (G.FX) { G.FX.play('coin'); G.FX.cutin('つづきから!!', { theme: 'blue', dur: 1200, sub: sumText(m), sound: false }); }
      return true;
    }, function (e) {
      C.busy = false; C.progress = ''; C.msg = errText(e); refresh();
      App.toast(C.msg);
      return false;
    });
  };

  /* ---------------- 自動保存 ---------------- */
  const QUIET = B.name === 'gh' ? 30000 : 20000, MAXWAIT = B.name === 'gh' ? 150000 : 90000;
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(function () { C.upload('auto'); }, ms); }
  function markDirty() {
    if (C.applying || !C.enabled() || !App.world) return;
    if (!C.dirty()) lsSet({ dirty: true });
    if (C.newer) C.conflict = true;
    if (!C.auto() || C.state !== 'ready') return;
    const now = Date.now();
    if (!firstDirty) firstDirty = now;
    schedule(now - firstDirty > MAXWAIT ? 1500 : QUIET); // 変更が落ち着いたら。続いても一定時間ごとには送る
  }
  const save0 = App.save;
  App.save = function () { const r = save0.apply(this, arguments); markDirty(); return r; };
  ['set', 'remove', 'clear'].forEach(function (k) {
    const f = App.photo && App.photo[k];
    if (f) App.photo[k] = function () { const r = f.apply(App.photo, arguments); markDirty(); return r; };
  });
  ['put', 'remove'].forEach(function (k) {
    const f = App.teams && App.teams[k];
    if (f) App.teams[k] = function () { const r = f.apply(App.teams, arguments); markDirty(); return r; };
  });
  ['set', 'remove'].forEach(function (k) {
    const f = App.songs && App.songs[k];
    if (f) App.songs[k] = function () { const r = f.apply(App.songs, arguments); markDirty(); return r; };
  });
  document.addEventListener('visibilitychange', function () {
    if (C.state !== 'ready') return;
    if (document.visibilityState === 'hidden') { if (C.auto() && C.dirty() && !C.newer) C.upload('hide'); }
    else if (B.name === 'gh') C.check(); // 戻ってきたら、ほかの端末の保存を確かめる
  });
  // 起動：この端末でクラウドセーブを使っていれば、つないで新しいデータがないか確かめる
  const start0 = App.start;
  App.start = function () { start0.apply(this, arguments); if (C.enabled() && (G.claude || (ls().gh && ls().gh.token))) C.init(); };

  /* ---------------- 画面 ---------------- */
  function ghSetupHtml() {
    return '<p class="small muted" style="margin:4px 0 8px">GitHub アカウントの非公開 Gist にセーブを預けて、スマホとパソコンなど別の端末で続きを遊べます。写真・ロゴ・保存チーム・登場曲もいっしょです。</p>' +
      '<ol class="small gh-steps"><li><a href="https://github.com/settings/tokens/new?scopes=gist&amp;description=Diamond%20Slot%20cloud%20save" target="_blank" rel="noopener">GitHub でトークンを作る</a>（「gist」だけにチェック。期限は好きな長さで）</li><li>できたトークン（ghp_ で始まる文字）を下に貼り付けて「つなぐ」</li><li>別の端末でも、同じトークンを貼り付けるだけで続きを読み込めます</li></ol>' +
      '<div class="row"><input type="password" id="gh-token" class="gh-token" autocomplete="off" spellcheck="false" placeholder="ghp_… を貼り付け" aria-label="GitHub のトークン"><button class="btn primary" data-act="ghConnect">つなぐ</button></div>' +
      '<p class="small muted" style="margin:6px 0 0">トークンはこの端末のブラウザの中だけに保存し、GitHub（api.github.com）とのやり取りにだけ使います。gist 以外の権限は付けないでください。</p>';
  }
  App.cloudSettingsHtml = function () {
    let h = '<h3>クラウドセーブ' + (B.name === 'gh' ? '（GitHub）' : '') + '</h3>';
    if (C.state === 'off') return h + '<p class="small muted" style="margin:4px 0 0">この環境ではクラウドセーブを使えません。下のセーブファイルで持ち運んでください。</p>';
    if (C.state === 'noid') return h + '<p class="small muted" style="margin:4px 0 0">サインインしていないため、クラウドセーブを使えません。</p>';
    if (B.name === 'gh' && (C.state === 'needtoken' || (C.state === 'idle' && !(ls().gh && ls().gh.token)))) {
      return h + (C.msg ? '<p class="small" style="margin:4px 0 8px;color:var(--red)">' + esc(C.msg) + '</p>' : '') + ghSetupHtml();
    }
    if (C.state === 'idle' && !C.enabled()) {
      return h + '<p class="small muted" style="margin:4px 0 8px">あなた専用の保存場所にセーブデータを預けて、スマホとパソコンなど別の端末で続きを遊べます。写真・ロゴ・保存チーム・登場曲もいっしょです。保存場所はあなたにしか見えません。</p>' +
        '<div class="row"><button class="btn primary" data-act="cloudStart">クラウドセーブを始める</button></div>';
    }
    if (C.state === 'idle' || C.state === 'loading') return h + '<p class="small muted" style="margin:4px 0 0">クラウドに接続しています…' + (C.slow ? '（まだつながりません。電波の状態を確認してください）' : '') + '</p>';
    if (C.state === 'error') return h + '<p class="small" style="margin:4px 0 8px;color:var(--red)">' + esc(C.msg) + '</p><div class="row"><button class="btn" data-act="cloudRetry">もう一度つなぐ</button>' + (B.name === 'gh' ? '<button class="btn" data-act="ghDisconnect">トークンを入れ直す</button>' : '') + '</div>';
    const m = C.meta;
    const status = m ? esc(when(m.at)) + ' に' + (m.dev === device() ? 'この端末' : '別の端末（' + esc(m.devName || 'ブラウザ') + '）') + 'から保存<br><span class="muted">' + esc(sumText(m)) + '</span>' : 'まだクラウドに保存していません。';
    if (B.name === 'gh' && C.login) h += '<p class="small muted" style="margin:4px 0 0">GitHub：' + esc(C.login) + ' の非公開 Gist</p>';
    h += '<p class="small cloud-status" style="margin:4px 0 8px">' + status + '</p>';
    if (C.newer) h += '<div class="cloud-note">' + (C.conflict ? 'この端末にも、クラウドに送っていない変更があります。どちらのデータを残すか選んでください（自動保存は止めています）。' : '別の端末で新しく保存されたデータがあります。読み込むと、続きから遊べます。') + '</div>';
    if (C.progress) h += '<p class="small cloud-prog">' + esc(C.progress) + '</p>';
    const dis = C.busy ? ' disabled' : '';
    h += '<div class="row"><button class="btn primary" data-act="cloudUp"' + dis + '>いまクラウドに保存</button><button class="btn" data-act="cloudDown"' + (C.busy || !m ? ' disabled' : '') + '>クラウドから読み込む</button></div>';
    h += '<div class="row" style="margin-top:8px"><button class="btn small ' + (C.auto() ? 'on' : '') + '" data-act="cloudAuto">自動保存 ' + (C.auto() ? 'ON' : 'OFF') + '</button><span class="small muted">' + (C.auto() ? '変更があると少し待ってから、またはページを閉じるときに保存します' : '「いまクラウドに保存」を押したときだけ保存します') + '</span></div>';
    if (C.dirty() && !C.busy) h += '<p class="small muted" style="margin:6px 0 0">クラウドに送っていない変更があります</p>';
    if (B.name === 'gh') h += '<div class="row" style="margin-top:8px"><button class="btn small" data-act="ghDisconnect">この端末から GitHub の接続を外す</button></div>';
    if (C.msg) h += '<p class="small" style="margin:6px 0 0;color:var(--red)">' + esc(C.msg) + '</p>';
    return h;
  };
  App.cloudBanner = function () {
    const m = C.meta;
    if (!C.newer || !m || C.dismissed) return '<div id="cloud-banner" hidden></div>';
    return '<div id="cloud-banner" class="cloud-banner" role="status"><div class="cb-t"><b>クラウドに新しいセーブがあります</b><span class="small">' + esc(when(m.at) + '・' + (m.devName || '別の端末') + '　' + sumText(m)) + '</span>' +
      (C.conflict ? '<span class="small">この端末にも、まだクラウドに送っていない変更があります</span>' : '') + '</div>' +
      '<div class="row"><button class="btn small primary" data-act="cloudDown">読み込む</button>' +
      (C.conflict ? '<button class="btn small" data-act="cloudUp" data-force="1">この端末のデータを残す</button>' : '<button class="btn small" data-act="cloudLater">あとで</button>') + '</div></div>';
  };
  function refresh() {
    const b = document.getElementById('cloud-box'); if (b) b.innerHTML = App.cloudSettingsHtml();
    const hb = document.getElementById('cloud-banner'); if (hb) hb.outerHTML = App.cloudBanner();
  }

  /* ---------------- 操作 ---------------- */
  function askFirst(m) {
    App.modal('<div class="stack"><p style="margin:0">クラウドには、すでにセーブがあります。</p><p class="small muted" style="margin:0">' + esc(when(m.at) + '・' + (m.devName || '別の端末') + '　' + sumText(m)) + '</p>' +
      '<div class="row" style="justify-content:flex-end">' + (App.world ? '<button class="btn" data-act="cloudUp" data-force="1">この端末のデータで上書き</button>' : '') + '<button class="btn primary" data-act="cloudDown" data-sure="1">クラウドのセーブを読み込む</button></div></div>', { title: 'クラウドセーブ' });
  }
  function afterConnect(ok) {
    if (!ok) { App.toast(C.state === 'noid' ? 'サインインしていないため、クラウドセーブを使えません' : C.msg || 'クラウドセーブを使えませんでした'); return; }
    if (C.meta && C.meta.at && C.meta.dev !== device()) askFirst(C.meta);
    else if (App.world) C.upload('manual');
  }
  A.cloudStart = function () { lsSet({ enabled: true }); C.init().then(afterConnect); };
  A.ghConnect = function () {
    const tk = ((document.getElementById('gh-token') || {}).value || '').trim();
    if (!/^(ghp_|github_pat_|gho_)[A-Za-z0-9_]{20,}$/.test(tk)) { App.toast('トークンの形が違うようです（ghp_ や github_pat_ で始まる文字を貼り付けてください）'); return; }
    GHK.connect(tk);
    lsSet({ enabled: true });
    C.state = 'idle'; C.msg = '';
    C.init().then(afterConnect);
  };
  A.ghDisconnect = function () {
    App.confirm('この端末から GitHub の接続を外します（トークンを消します）。GitHub 上のセーブは残ります。', '外す', function () { GHK.disconnect(); refresh(); App.toast('GitHub の接続を外しました'); });
  };
  A.cloudRetry = function () { C.state = 'idle'; C.init(); };
  A.cloudUp = function (el) {
    const force = el && el.dataset.force;
    const go = function () { App.closeModal(); C.upload(force || C.newer ? 'force' : 'manual'); };
    if (C.newer && !force) App.confirm('クラウドには、別の端末で保存した新しいデータがあります。この端末のデータで上書きしますか？', '上書きする', go);
    else go();
  };
  A.cloudDown = function (el) {
    const m = C.meta; if (!m) return;
    const go = function () { App.closeModal(); C.download(); };
    if (el && el.dataset.sure) { go(); return; }
    App.confirm('クラウドのセーブ（' + esc(when(m.at) + '・' + sumText(m)) + '）を読み込み、この端末のデータを置き換えます。', '読み込む', go);
  };
  A.cloudAuto = function () { lsSet({ auto: !C.auto() }); if (C.auto() && C.dirty()) markDirty(); refresh(); };
  A.cloudLater = function () { C.dismissed = true; refresh(); };
  // はじめての端末で「クラウドセーブから続ける」
  A.cloudResume = function () {
    if (B.name === 'gh' && !(ls().gh && ls().gh.token)) {
      App.modal('<div class="stack">' + ghSetupHtml() + '</div>', { title: 'GitHub のクラウドセーブから続ける' });
      return;
    }
    lsSet({ enabled: true });
    App.toast('クラウドに接続しています…');
    C.init().then(function (ok) {
      if (!ok) { App.toast(C.state === 'noid' ? 'サインインしていないため、クラウドセーブを使えません' : C.msg || 'クラウドセーブを使えませんでした'); return; }
      if (!C.meta || !C.meta.parts) { App.toast('クラウドにセーブがありません。別の端末で「クラウドセーブを始める」を押してください'); return; }
      C.download();
    });
  };
})(window);
