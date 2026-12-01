/* =========================================================
   クラウドセーブ
   ・Claude で開いたこのページの「自分専用の保存場所」（db の data/users/<自分のID>/）に保存する。
     同じアカウントなら、スマホとパソコンなど別の端末で続きを遊べる。ほかの人（ページの持ち主も）は読めない
   ・ワールド／写真／保存チーム／その他の4部品に分けて保存（1文書 256KB までなので分割）
   ・部品ごとに中身のハッシュを取り、変わった部品だけ送る
   ・新しい世代の文書を書いてから目録（meta）を差し替え、古い世代を消す。途中で閉じても前のセーブは壊れない
   ・別の端末で新しく保存されたら知らせ、勝手に上書きしない
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, App = G.App, A = App.actions;
  const esc = DS.esc;
  const CHUNK = 180000;                         // 1文書あたりの文字数
  const LSK = 'diamondSlot.cloud.v1';           // この端末の設定（有効・自動・最後に合わせた時刻など）
  const PARTS = ['w', 'p', 't', 'x'];           // ワールド・写真・保存チーム・その他
  const ZIP = { w: true, p: false, t: true, x: false };
  const C = App.cloud = { state: 'idle', uid: null, meta: null, busy: false, msg: '', newer: false, conflict: false, progress: '', dismissed: false };
  let db = null, timer = null, firstDirty = 0;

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
  function ref(id) { return db.doc('data/users/' + C.uid + '/' + id); }
  function chunkId(k, g, i) { return k + '-' + g + '-' + i; }
  // 一時的なエラーは少し待って1回だけやり直す
  function retry(fn) {
    return fn().catch(function (e) {
      if (!e || e.code !== 'unavailable') throw e;
      return new Promise(function (r) { setTimeout(r, 500 + Math.random() * 1000); }).then(fn);
    });
  }
  function errText(e) {
    const c = e && e.code;
    if (c === 'quota_exceeded') return 'クラウドの容量がいっぱいです。写真や保存チームを減らしてから保存してください';
    if (c === 'invalid_argument') return 'このページではクラウドに保存する権限がありません';
    if (c === 'resource_exhausted') return '混み合っています。少し待ってからもう一度お試しください';
    if (c === 'revoked') return 'このページへのアクセスが変わったため、クラウドセーブを使えなくなりました';
    if (e && e.message === 'missing') return 'クラウドのデータが途中までしかありません。保存した端末でもう一度保存してください';
    if (e && e.message === 'nocomp') return 'このブラウザは圧縮されたデータに対応していません';
    if (e && e.message === 'bad') return 'クラウドのデータが壊れているため読み込めませんでした';
    return 'クラウドにつながりませんでした。電波の状態を確認してください';
  }
  function sumText(m) {
    const s = (m && m.sum) || {}, c = (m && m.counts) || {};
    return [s.team, s.year ? s.year + '年' : '', s.rec, c.photos != null ? '写真' + c.photos + '枚' : '', c.teams != null ? '保存チーム' + c.teams : ''].filter(Boolean).join('　');
  }
  C.enabled = function () { return !!ls().enabled; };
  C.auto = function () { return ls().auto !== false; };
  C.dirty = function () { return !!ls().dirty; };

  /* ---------------- 接続 ---------------- */
  C.init = function () {
    if (C.state === 'ready' || C.state === 'loading') return C.ready;
    C.state = 'loading'; C.msg = ''; refresh();
    C.ready = Promise.all([App.cap('db'), App.cap('user')]).then(function (r) {
      db = r[0];
      const user = r[1];
      if (!db) { C.state = 'off'; refresh(); return false; }
      return Promise.resolve(user ? user.id() : null).then(function (id) {
        if (!id) { C.state = 'noid'; refresh(); return false; }
        C.uid = id;
        return new Promise(function (resolve) {
          let first = true;
          const slow = setTimeout(function () { if (first) { C.slow = true; refresh(); } }, 10000);
          ref('meta').onSnapshot(function (snap) {
            clearTimeout(slow);
            C.meta = snap.exists ? snap.data() : null;
            C.slow = false;
            if (first) { first = false; C.state = 'ready'; resolve(true); }
            check();
            refresh();
            if (C.dirty() && C.auto() && !C.newer && !C.busy) schedule(15000);
          }, function (e) {
            clearTimeout(slow);
            C.state = 'error'; C.msg = errText(e); refresh();
            if (first) { first = false; resolve(false); }
          });
        });
      });
    }).catch(function () { C.state = 'off'; refresh(); return false; });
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

  /* ---------------- 保存 ---------------- */
  C.upload = function (why) {
    if (C.state !== 'ready' || !App.world) return Promise.resolve(false);
    if (C.busy) { C.again = true; return Promise.resolve(false); }
    if ((why === 'auto' || why === 'hide') && C.newer) { refresh(); return Promise.resolve(false); } // 新しいクラウドのデータを勝手に上書きしない
    clearTimeout(timer);
    C.busy = true; C.progress = '保存の準備中…'; C.msg = ''; refresh();
    const prev = C.meta && C.meta.parts ? C.meta : null;
    const parts = {}, old = [];
    let sent = 0, changed = false;
    return App.backupParts().then(function (raw) {
      let p = Promise.resolve();
      PARTS.forEach(function (k) {
        p = p.then(function () {
          const h = hash(raw[k]);
          const pv = prev && prev.parts[k];
          if (pv && pv.h === h && pv.g) { parts[k] = pv; return; }
          changed = true;
          const enc = ZIP[k] ? App.zipText(raw[k]) : Promise.resolve({ z: -1, s: raw[k] });
          return enc.then(function (e) {
            const g = newGen(), n = Math.max(1, Math.ceil(e.s.length / CHUNK));
            let q = Promise.resolve();
            for (let i = 0; i < n; i++) (function (i) {
              q = q.then(function () {
                C.progress = 'クラウドに送信中…（' + (++sent) + '）'; refresh();
                return retry(function () { return ref(chunkId(k, g, i)).set({ d: e.s.slice(i * CHUNK, (i + 1) * CHUNK) }); });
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
      if (!changed && !C.newer && why !== 'force') { lsSet({ dirty: false, lastAt: prev ? prev.at : ls().lastAt }); return 'same'; }
      const at = Date.now();
      const meta = {
        v: 1, at: at, dev: device(), devName: deviceName(), parts: parts, sum: App.backupSummary() || {},
        counts: { photos: App.photo ? Object.keys(App.photo.pack()).length : 0, teams: App.teams ? App.teams.list.length : 0 }
      };
      return retry(function () { return ref('meta').set(meta); }).then(function () {
        C.meta = meta;
        lsSet({ lastAt: at, dirty: false, enabled: true });
        C.newer = false; C.conflict = false; firstDirty = 0;
        return cleanup((ls().gc || []).concat(old)).then(function () { return 'saved'; });
      });
    }).then(function (r) {
      C.busy = false; C.progress = ''; refresh();
      if (why === 'manual' || why === 'force') App.toast(r === 'same' ? 'クラウドはすでに最新です' : 'クラウドに保存しました');
      if (C.again) { C.again = false; schedule(5000); }
      return true;
    }, function (e) {
      C.busy = false; C.progress = ''; C.msg = errText(e); refresh();
      if (why !== 'hide') App.toast(C.msg);
      return false;
    });
  };
  // 古い世代の文書を消す。消せなかった分は次回に回す
  function cleanup(list) {
    const left = [];
    let p = Promise.resolve();
    list.forEach(function (o) {
      p = p.then(function () {
        let q = Promise.resolve();
        for (let i = 0; i < Math.min(o.n, 200); i++) (function (i) { q = q.then(function () { return ref(chunkId(o.k, o.g, i)).delete(); }); })(i);
        return q.catch(function () { left.push(o); });
      });
    });
    return p.then(function () { lsSet({ gc: left.slice(0, 50) }); });
  }

  /* ---------------- 読み込み ---------------- */
  C.download = function () {
    const m = C.meta;
    if (C.state !== 'ready' || !m || !m.parts || !m.parts.w) return Promise.reject(new Error('empty'));
    C.busy = true; C.progress = 'クラウドから受信中…'; C.msg = ''; refresh();
    const out = {};
    let got = 0;
    let p = Promise.resolve();
    PARTS.forEach(function (k) {
      const pt = m.parts[k]; if (!pt || !pt.g) return;
      p = p.then(function () {
        const bits = [];
        let q = Promise.resolve();
        for (let i = 0; i < Math.min(200, pt.n || 1); i++) (function (i) {
          q = q.then(function () { return retry(function () { return ref(chunkId(k, pt.g, i)).get(); }); }).then(function (d) {
            if (!d.exists) throw new Error('missing');
            const b = d.data();
            bits.push(b && typeof b.d === 'string' ? b.d : '');
            C.progress = 'クラウドから受信中…（' + (++got) + '）'; refresh();
          });
        })(i);
        return q.then(function () { const s = bits.join(''); return pt.z === -1 ? s : App.unzipText(s, pt.z); }).then(function (text) { out[k] = text; });
      });
    });
    return p.then(function () {
      let b;
      try { b = { world: JSON.parse(out.w), photos: out.p ? JSON.parse(out.p) : {}, teams: out.t ? JSON.parse(out.t) : [], extras: out.x ? JSON.parse(out.x) : {} }; } catch (e) { throw new Error('bad'); }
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
  function schedule(ms) { clearTimeout(timer); timer = setTimeout(function () { C.upload('auto'); }, ms); }
  function markDirty() {
    if (C.applying || !C.enabled() || !App.world) return;
    if (!C.dirty()) lsSet({ dirty: true });
    if (C.newer) C.conflict = true;
    if (!C.auto() || C.state !== 'ready') return;
    const now = Date.now();
    if (!firstDirty) firstDirty = now;
    schedule(now - firstDirty > 90000 ? 1500 : 20000); // 変更が落ち着いたら。続いても90秒ごとには送る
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
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden' && C.state === 'ready' && C.auto() && C.dirty() && !C.newer) C.upload('hide');
  });
  // 起動：この端末でクラウドセーブを使っていれば、つないで新しいデータがないか確かめる
  const start0 = App.start;
  App.start = function () { start0.apply(this, arguments); if (G.claude && C.enabled()) C.init(); };

  /* ---------------- 画面 ---------------- */
  App.cloudSettingsHtml = function () {
    let h = '<h3>クラウドセーブ</h3>';
    if (!G.claude) return h + '<p class="small muted" style="margin:4px 0 0">クラウドセーブは、Claude で開いたこのゲームのページで使えます。このファイルで遊んでいるときは、下のセーブファイルで持ち運んでください。</p>';
    if (C.state === 'off') return h + '<p class="small muted" style="margin:4px 0 0">この環境ではクラウドセーブを使えません。下のセーブファイルで持ち運んでください。</p>';
    if (C.state === 'noid') return h + '<p class="small muted" style="margin:4px 0 0">サインインしていないため、クラウドセーブを使えません。</p>';
    if (C.state === 'idle' && !C.enabled()) {
      return h + '<p class="small muted" style="margin:4px 0 8px">あなた専用の保存場所にセーブデータを預けて、スマホとパソコンなど別の端末で続きを遊べます。写真・ロゴ・保存チームもいっしょです。保存場所はあなたにしか見えません。</p>' +
        '<div class="row"><button class="btn primary" data-act="cloudStart">クラウドセーブを始める</button></div>';
    }
    if (C.state === 'idle' || C.state === 'loading') return h + '<p class="small muted" style="margin:4px 0 0">クラウドに接続しています…' + (C.slow ? '（まだつながりません。電波の状態を確認してください）' : '') + '</p>';
    if (C.state === 'error') return h + '<p class="small" style="margin:4px 0 8px;color:var(--red)">' + esc(C.msg) + '</p><div class="row"><button class="btn" data-act="cloudRetry">もう一度つなぐ</button></div>';
    const m = C.meta;
    const status = m ? esc(when(m.at)) + ' に' + (m.dev === device() ? 'この端末' : '別の端末（' + esc(m.devName || 'ブラウザ') + '）') + 'から保存<br><span class="muted">' + esc(sumText(m)) + '</span>' : 'まだクラウドに保存していません。';
    h += '<p class="small cloud-status" style="margin:4px 0 8px">' + status + '</p>';
    if (C.newer) h += '<div class="cloud-note">' + (C.conflict ? 'この端末にも、クラウドに送っていない変更があります。どちらのデータを残すか選んでください（自動保存は止めています）。' : '別の端末で新しく保存されたデータがあります。読み込むと、続きから遊べます。') + '</div>';
    if (C.progress) h += '<p class="small cloud-prog">' + esc(C.progress) + '</p>';
    const dis = C.busy ? ' disabled' : '';
    h += '<div class="row"><button class="btn primary" data-act="cloudUp"' + dis + '>いまクラウドに保存</button><button class="btn" data-act="cloudDown"' + (C.busy || !m ? ' disabled' : '') + '>クラウドから読み込む</button></div>';
    h += '<div class="row" style="margin-top:8px"><button class="btn small ' + (C.auto() ? 'on' : '') + '" data-act="cloudAuto">自動保存 ' + (C.auto() ? 'ON' : 'OFF') + '</button><span class="small muted">' + (C.auto() ? '変更があると少し待ってから、またはページを閉じるときに保存します' : '「いまクラウドに保存」を押したときだけ保存します') + '</span></div>';
    if (C.dirty() && !C.busy) h += '<p class="small muted" style="margin:6px 0 0">クラウドに送っていない変更があります</p>';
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
      '<div class="row" style="justify-content:flex-end"><button class="btn" data-act="cloudUp" data-force="1">この端末のデータで上書き</button><button class="btn primary" data-act="cloudDown" data-sure="1">クラウドのセーブを読み込む</button></div></div>', { title: 'クラウドセーブ' });
  }
  A.cloudStart = function () {
    lsSet({ enabled: true });
    C.init().then(function (ok) {
      if (!ok) { App.toast(C.state === 'noid' ? 'サインインしていないため、クラウドセーブを使えません' : C.msg || 'クラウドセーブを使えませんでした'); return; }
      if (C.meta && C.meta.at && C.meta.dev !== device()) askFirst(C.meta);
      else C.upload('manual');
    });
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
    lsSet({ enabled: true });
    App.toast('クラウドに接続しています…');
    C.init().then(function (ok) {
      if (!ok) { App.toast(C.state === 'noid' ? 'サインインしていないため、クラウドセーブを使えません' : C.msg || 'クラウドセーブを使えませんでした'); return; }
      if (!C.meta || !C.meta.parts) { App.toast('クラウドにセーブがありません。別の端末で「クラウドセーブを始める」を押してください'); return; }
      C.download();
    });
  };
})(window);
