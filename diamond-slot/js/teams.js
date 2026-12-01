/* =========================================================
   保存チーム：ペナントのチームを写真・ロゴ込みで保存し、対戦に使う
   ・保存先は IndexedDB（photo.js の App.kv）
   ・共有：チームコード（圧縮した文字列）／チームファイル（.json）／オンライン対戦ロビー（db）
   ・読み込んだチームはすべて検証してから使う（他人が作ったデータとして扱う）
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, AB = G.DS_ABIL, ABIL = AB.ABIL, L = G.DS_LEAGUE, App = G.App;
  const STORE = 'teams';
  const MAX_SAVED = 40;
  const PHOTO = 128;                   // 保存チームの写真の一辺(px)
  const POS_B = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
  const POS_P = ['SP', 'RP', 'CP'];
  const LINE_POS = POS_B.concat(['DH']);
  const STAT_KEYS = ['G', 'PA', 'AB', 'H', 'D', 'T', 'HR', 'RBI', 'SB', 'BB', 'SO', 'pG', 'GS', 'W', 'L', 'SV', 'HLD', 'OUT', 'pH', 'pBB', 'pSO', 'pR', 'ER'];

  const T = App.teams = { list: [], loaded: false, MAX: MAX_SAVED };

  /* ---------------- 小物 ---------------- */
  function newId() { return 'sv' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
  function num(v, lo, hi, d) { v = Number(v); return isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d; }
  function str(v, n, d) { return typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : d; }
  function cleanPlayer(p) {
    const c = JSON.parse(JSON.stringify(p, function (k, v) { return k.charAt(0) === '_' ? undefined : v; }));
    delete c.career; delete c.cond;
    c.titles = (c.titles || []).slice(-8);
    return c;
  }
  function statLine(s) {
    if (!s) return null;
    const o = {};
    STAT_KEYS.forEach(function (k) { if (s[k]) o[k] = s[k]; });
    return Object.keys(o).length ? o : null;
  }
  function recOf(w, team) {
    const r = w.season.rec[team.id] || { W: 0, L: 0, T: 0 };
    const sd = L.standings(w);
    return { W: r.W, L: r.L, T: r.T, rank: sd.findIndex(function (x) { return x.t.id === team.id; }) + 1 };
  }

  /* ---------------- ペナントのチーム → スナップショット ---------------- */
  function baseSnap(team) {
    const w = App.world;
    L.validateTeam(w, team);
    const players = team.roster.map(function (id) { return w.players[id]; }).filter(Boolean).map(cleanPlayer);
    const stats = {};
    players.forEach(function (p) { const l = statLine(w.season.stats[p.id]); if (l) stats[p.id] = l; });
    return {
      v: 1, name: team.name, short: team.short, color: team.color, year: w.season.year, rec: recOf(w, team),
      dh: w.season.dh, players: players,
      lineup: team.lineup.map(function (e) { return { pid: e.pid, pos: e.pos }; }),
      rotation: team.rotation.slice(), closer: team.closer || null, bullpen: team.bullpen.slice(),
      stats: stats, photos: {}, logo: null
    };
  }
  // いまの球団をそのまま使う（写真は名鑑のものを参照。保存はしない）
  T.liveSnap = function (team) {
    const s = baseSnap(team);
    s.id = 'live-' + team.id; s.live = true; s.tid = team.id;
    s.origin = team.isUser ? 'mine' : 'cpu';
    s.label = team.name;
    return s;
  };
  // 好きな選手を集めたチーム（オールスターなど）。写真は名鑑のものを参照
  T.customSnap = function (id, name, short, color, players) {
    const w = App.world;
    const s = {
      v: 1, id: id, live: true, tid: id, name: name, short: short, color: color, year: w.season.year, rec: { W: 0, L: 0, T: 0 },
      origin: 'cpu', dh: true, players: players.map(cleanPlayer), lineup: [], rotation: [], closer: null, bullpen: [], stats: {}, photos: {}, logo: null, label: name
    };
    T.normalize(s);
    return s;
  };
  // 保存用（写真とロゴを小さくして中に入れる）
  T.fromWorld = function (team, label) {
    const s = baseSnap(team);
    s.id = newId(); s.origin = 'mine'; s.savedAt = Date.now();
    s.label = str(label, 24, team.name + ' ' + s.year);
    const jobs = s.players.map(function (p) {
      if (!App.photo || !App.photo.has(p.id)) return Promise.resolve();
      return App.shrinkImage(App.photo.url(p.id), PHOTO, false).then(function (d) { if (d) s.photos[p.id] = d; });
    });
    if (App.photo && App.photo.has('team:' + team.id)) {
      jobs.push(App.shrinkImage(App.photo.url('team:' + team.id), PHOTO, true).then(function (d) { s.logo = d; }));
    }
    // 登場曲・応援歌もいっしょに
    if (App.songs) {
      s.players.forEach(function (p) { const o = App.songs.ofPlayer(p.id); if (o) { s.songs = s.songs || {}; s.songs[p.id] = o; } });
    }
    return Promise.all(jobs).then(function () { return s; });
  };

  /* ---------------- 検証（他人のデータを安全な形に作り直す） ---------------- */
  function sanitizePlayer(r) {
    if (!r || typeof r !== 'object') return null;
    const type = r.type === 'P' ? 'P' : r.type === 'B' ? 'B' : null;
    if (!type) return null;
    const id = typeof r.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(r.id) ? r.id : null;
    if (!id) return null;
    const pos = type === 'B' ? (POS_B.indexOf(r.pos) >= 0 ? r.pos : 'LF') : (POS_P.indexOf(r.pos) >= 0 ? r.pos : 'RP');
    const p = {
      id: id, name: str(r.name, 16, '名無し'), type: type, pos: pos,
      sub: type === 'B' && Array.isArray(r.sub) ? r.sub.filter(function (x, i, a) { return POS_B.indexOf(x) >= 0 && x !== pos && a.indexOf(x) === i; }).slice(0, 3) : [],
      throws: r.throws === 'L' ? 'L' : 'R', bats: ['L', 'R', 'S'].indexOf(r.bats) >= 0 ? r.bats : 'R',
      traj: num(r.traj, 1, 4, 2),
      meet: num(r.meet, 1, 100, 40), power: num(r.power, 1, 100, 40), speed: num(r.speed, 1, 100, 40),
      arm: num(r.arm, 1, 100, 40), field: num(r.field, 1, 100, 40), catch: num(r.catch, 1, 100, 40),
      velo: num(r.velo, 100, 175, 135), ctrl: num(r.ctrl, 1, 100, 40), stam: num(r.stam, 1, 100, 40),
      pitches: [], sp: [], ranks: {}, killerTeam: null,
      growth: ['早熟', '普通', '晩成'].indexOf(r.growth) >= 0 ? r.growth : '普通',
      talent: ['S', 'A', 'B', 'C'].indexOf(r.talent) >= 0 ? r.talent : 'B',
      origin: 'import', years: num(r.years, 1, 40, 1), num: num(r.num, 0, 999, 0), draft: str(r.draft, 24, ''),
      career: [], titles: Array.isArray(r.titles) ? r.titles.filter(function (t) { return typeof t === 'string'; }).slice(-8).map(function (t) { return t.slice(0, 30); }) : [],
      color: num(r.color, 0, 7, 0)
    };
    if (Array.isArray(r.pitches)) {
      const seen = {};
      r.pitches.forEach(function (x) { if (x && typeof x.k === 'string' && DS.PITCHES[x.k] && !seen[x.k] && p.pitches.length < 7) { seen[x.k] = 1; p.pitches.push({ k: x.k, lv: num(x.lv, 1, 7, 1) }); } });
    }
    if (Array.isArray(r.sp)) {
      r.sp.forEach(function (a) { if (typeof a === 'string' && ABIL[a] && ABIL[a].t === type && p.sp.indexOf(a) < 0 && p.sp.length < 60) p.sp.push(a); });
    }
    if (r.ranks && typeof r.ranks === 'object') {
      Object.keys(AB.RANK_ABIL).forEach(function (k) { const v = r.ranks[k]; if (typeof v === 'string' && AB.RANK_LETTERS.indexOf(v) >= 0) p.ranks[k] = v; });
    }
    return p;
  }
  T.sanitize = function (raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.players)) throw new Error('bad');
    const players = [], seen = {};
    raw.players.slice(0, 40).forEach(function (r) { const p = sanitizePlayer(r); if (p && !seen[p.id]) { seen[p.id] = 1; players.push(p); } });
    const bats = players.filter(function (p) { return p.type === 'B'; }), pits = players.filter(function (p) { return p.type === 'P'; });
    if (bats.length < 9 || pits.length < 5) throw new Error('few');
    const isP = function (id) { return seen[id] && players.find(function (p) { return p.id === id; }).type === 'P'; };
    const idList = function (a) { return Array.isArray(a) ? a.filter(function (id, i) { return typeof id === 'string' && isP(id) && a.indexOf(id) === i; }) : []; };
    const r = raw.rec && typeof raw.rec === 'object' ? raw.rec : {};
    const snap = {
      v: 1, id: newId(), origin: 'code', savedAt: Date.now(),
      name: str(raw.name, 16, 'チーム'), short: str(raw.short, 3, 'チ'),
      color: typeof raw.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.color) ? raw.color : '#3e7cb1',
      year: num(raw.year, 1900, 9999, 2027), dh: raw.dh !== false,
      rec: { W: num(r.W, 0, 999, 0), L: num(r.L, 0, 999, 0), T: num(r.T, 0, 999, 0), rank: num(r.rank, 0, 99, 0) },
      players: players,
      lineup: Array.isArray(raw.lineup) ? raw.lineup.filter(function (e) { return e && seen[e.pid] && LINE_POS.indexOf(e.pos) >= 0; }).slice(0, 9).map(function (e) { return { pid: e.pid, pos: e.pos }; }) : [],
      rotation: idList(raw.rotation).slice(0, 6), closer: isP(raw.closer) ? raw.closer : null, bullpen: idList(raw.bullpen),
      stats: {}, photos: {}, logo: App.isPhotoData(raw.logo) ? raw.logo : null
    };
    snap.label = str(raw.label, 24, snap.name + ' ' + snap.year);
    if (raw.stats && typeof raw.stats === 'object') {
      players.forEach(function (p) {
        const s = raw.stats[p.id]; if (!s || typeof s !== 'object') return;
        const o = {}; STAT_KEYS.forEach(function (k) { const v = num(s[k], 0, 99999, 0); if (v) o[k] = v; });
        if (Object.keys(o).length) snap.stats[p.id] = o;
      });
    }
    if (raw.photos && typeof raw.photos === 'object') {
      players.forEach(function (p) { if (App.isPhotoData(raw.photos[p.id])) snap.photos[p.id] = raw.photos[p.id]; });
    }
    if (raw.songs && typeof raw.songs === 'object' && App.songs) {
      players.forEach(function (p) {
        const o = raw.songs[p.id]; if (!o || typeof o !== 'object') return;
        const c = {};
        ['in', 'ch'].forEach(function (k) { const x = App.songs.cleanClip(o[k]); if (x) c[k] = x; });
        if (Object.keys(c).length) { snap.songs = snap.songs || {}; snap.songs[p.id] = c; }
      });
    }
    T.normalize(snap);
    return snap;
  };
  // オーダーと投手陣が壊れていたら組み直す
  function fakeWorld(players) { return { players: players, season: { inj: {}, fat: {}, rot: {}, stats: {} } }; }
  function teamLike(snap, pre) {
    pre = pre || '';
    return {
      id: pre + 'T', name: snap.name, short: snap.short, color: snap.color,
      roster: snap.players.map(function (p) { return pre + p.id; }),
      lineup: snap.lineup.map(function (e) { return { pid: pre + e.pid, pos: e.pos }; }),
      rotation: snap.rotation.map(function (id) { return pre + id; }), closer: snap.closer ? pre + snap.closer : null,
      bullpen: snap.bullpen.map(function (id) { return pre + id; })
    };
  }
  function playerMap(snap) { const m = {}; snap.players.forEach(function (p) { m[p.id] = p; }); return m; }
  T.normalize = function (snap) {
    const tm = teamLike(snap);
    L.validateTeam(fakeWorld(playerMap(snap)), tm);
    snap.lineup = tm.lineup; snap.rotation = tm.rotation; snap.closer = tm.closer; snap.bullpen = tm.bullpen;
  };

  /* ---------------- 表示用のまとめ ---------------- */
  const sumCache = {};
  T.summary = function (snap) {
    const key = snap.id + '|' + (snap.savedAt || 0) + '|' + snap.players.length;
    if (!snap.live && sumCache[key]) return sumCache[key];
    const pm = playerMap(snap);
    const tm = teamLike(snap);
    const pw = L.teamPower(fakeWorld(pm), tm);
    const avg = function (a) { return a.length ? Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length) : 0; };
    const bat = avg(tm.lineup.map(function (e) { return DS.overall(pm[e.pid]); }));
    const pit = avg(tm.rotation.map(function (id) { return DS.overall(pm[id]); }));
    const stars = snap.players.slice().sort(function (a, b) { return DS.overall(b) - DS.overall(a); }).slice(0, 6);
    const out = { pw: pw, bat: bat, pit: pit, ov: Math.round((bat + pit) / 2), stars: stars, photos: Object.keys(snap.photos || {}).length };
    if (!snap.live) sumCache[key] = out;
    return out;
  };

  /* ---------------- 写真・ロゴの表示URL ---------------- */
  const urlCache = {};
  T.photoUrl = function (snap, pid) {
    if (snap.live) return App.photo ? App.photo.url(pid) : null;
    const d = snap.photos && snap.photos[pid];
    if (!d) return null;
    const k = snap.id + '|' + pid;
    if (!urlCache[k]) urlCache[k] = App.blobURL(d);
    return urlCache[k];
  };
  T.logoUrl = function (snap) {
    if (snap.live) return App.photo ? App.photo.url('team:' + snap.tid) : null;
    if (!snap.logo) return null;
    const k = snap.id + '|logo';
    if (!urlCache[k]) urlCache[k] = App.blobURL(snap.logo);
    return urlCache[k];
  };
  T.mark = function (snap, cls) { return App.teamMark({ id: 'snap-' + snap.id, color: snap.color, _logo: T.logoUrl(snap) }, cls); };

  /* ---------------- 対戦用の複製 ---------------- */
  // slot 'a' / 'b' を ID の頭につけて、同じチーム同士でも別人として扱う
  T.matchTeam = function (snap, slot) {
    const pre = slot + ':';
    const tid = pre + 'T';
    const players = {}, teamOf = {};
    const teamInfo = { name: snap.name, short: snap.short, color: snap.color };
    snap.players.forEach(function (p) {
      const c = cleanPlayer(p);
      c.id = pre + p.id; c.cond = null;
      c._ph = T.photoUrl(snap, p.id); c._tc = snap.color; c._mark = snap.short.charAt(0); c._team = teamInfo; c._orig = p.id;
      if (snap.songs && snap.songs[p.id]) c._songs = snap.songs[p.id];
      players[c.id] = c; teamOf[c.id] = tid;
    });
    return {
      snap: snap, slot: slot, players: players, teamOf: teamOf, tm: teamLike(snap, pre),
      team: { id: tid, name: snap.name, short: snap.short, color: snap.color, _logo: T.logoUrl(snap), isUser: slot === 'a' }
    };
  };
  // gameIdx 試合目の出場メンバー（先発はローテーション順）
  T.side = function (mt, gameIdx) {
    const fw = fakeWorld(mt.players);
    fw.season.rot[mt.tm.id] = gameIdx % Math.max(1, mt.tm.rotation.length);
    Object.keys(mt.players).forEach(function (id) { mt.players[id].cond = null; });
    const sd = L.buildSide(fw, mt.tm);
    sd.team = { id: mt.team.id, name: mt.team.name, short: mt.team.short, color: mt.team.color };
    return sd;
  };

  /* ---------------- 保存・読み込み ---------------- */
  T.load = function () {
    if (!App.kv) { T.loaded = true; return Promise.resolve(T.list); }
    return App.kv.all(STORE).then(function (rows) {
      T.list = rows.map(function (r) { return r.v; }).filter(function (v) { return v && Array.isArray(v.players) && v.id; })
        .sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); });
      T.loaded = true;
      return T.list;
    });
  };
  T.get = function (id) { return T.list.find(function (x) { return x.id === id; }) || null; };
  T.put = function (snap) {
    const i = T.list.findIndex(function (x) { return x.id === snap.id; });
    if (i >= 0) T.list[i] = snap;
    else { if (T.list.length >= MAX_SAVED) return Promise.resolve('full'); T.list.unshift(snap); }
    return App.kv.put(STORE, snap.id, snap).then(function (ok) { return ok ? 'ok' : 'fail'; });
  };
  T.remove = function (id) {
    T.list = T.list.filter(function (x) { return x.id !== id; });
    Object.keys(urlCache).forEach(function (k) { if (k.indexOf(id + '|') === 0) { try { URL.revokeObjectURL(urlCache[k]); } catch (e) { /* noop */ } delete urlCache[k]; } });
    return App.kv.del(STORE, id);
  };

  // バックアップから戻す（ID・出どころ・保存日時は保つ）
  T.restore = function (raw) {
    const snap = T.sanitize(raw);
    if (typeof raw.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(raw.id)) snap.id = raw.id;
    if (['mine', 'code', 'lobby'].indexOf(raw.origin) >= 0) snap.origin = raw.origin;
    snap.savedAt = num(raw.savedAt, 0, 1e15, Date.now());
    if (raw.lobby && typeof raw.lobby.uid === 'string' && typeof raw.lobby.key === 'string') snap.lobby = { uid: raw.lobby.uid.slice(0, 80), key: raw.lobby.key.slice(0, 40) };
    return snap;
  };
  T.replaceAll = function (rawList) {
    return (T.loaded ? Promise.resolve() : T.load()).then(function () {
      return Promise.all(T.list.slice().map(function (x) { return T.remove(x.id); }));
    }).then(function () {
      let p = Promise.resolve();
      rawList.slice(0, MAX_SAVED).forEach(function (raw) {
        let snap = null;
        try { snap = T.restore(raw); } catch (e) { snap = null; }
        if (snap) p = p.then(function () { return T.put(snap); });
      });
      return p;
    }).then(function () { T.list.sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); }); });
  };

  /* ---------------- チームコード・チームファイル ---------------- */
  function exportObj(snap, withPhotos, withSongs) {
    return {
      kind: 'diamond-slot-team', v: 1, name: snap.name, short: snap.short, color: snap.color, label: snap.label,
      year: snap.year, rec: snap.rec, dh: snap.dh, players: snap.players, lineup: snap.lineup, rotation: snap.rotation,
      closer: snap.closer, bullpen: snap.bullpen, stats: snap.stats || {},
      photos: withPhotos ? (snap.photos || {}) : {}, logo: withPhotos ? (snap.logo || null) : null,
      songs: withSongs ? (snap.songs || {}) : {}
    };
  }
  T.exportObj = exportObj;
  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(t) {
    const bin = atob(t);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function pipe(bytes, stream) {
    return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  T.toCode = function (snap, withPhotos) {
    const raw = new TextEncoder().encode(JSON.stringify(exportObj(snap, withPhotos)));
    if (G.CompressionStream) {
      return pipe(raw, new CompressionStream('deflate-raw')).then(function (z) { return 'DST1:' + b64(z); }, function () { return 'DST0:' + b64(raw); });
    }
    return Promise.resolve('DST0:' + b64(raw));
  };
  T.toFileText = function (snap) { return JSON.stringify(exportObj(snap, true, true)); };
  // 文字列の圧縮・展開（クラウドセーブでも使う）。z=1 は deflate、z=0 は圧縮なしの base64
  App.zipText = function (text) {
    const raw = new TextEncoder().encode(text);
    if (G.CompressionStream) return pipe(raw, new CompressionStream('deflate-raw')).then(function (z) { return { z: 1, s: b64(z) }; }, function () { return { z: 0, s: b64(raw) }; });
    return Promise.resolve({ z: 0, s: b64(raw) });
  };
  App.unzipText = function (s, z) {
    const u = unb64(s);
    if (!z) return Promise.resolve(new TextDecoder().decode(u));
    if (!G.DecompressionStream) return Promise.reject(new Error('nocomp'));
    return pipe(u, new DecompressionStream('deflate-raw')).then(function (x) { return new TextDecoder().decode(x); });
  };
  // コード・ファイルの中身 → 検証済みスナップショット
  T.parse = function (text) {
    const t = String(text || '').trim();
    return Promise.resolve().then(function () {
      if (t.charAt(0) === '{') return t;
      const c = t.replace(/\s+/g, '');
      if (c.indexOf('DST1:') === 0) {
        if (!G.DecompressionStream) throw new Error('nocomp');
        return pipe(unb64(c.slice(5)), new DecompressionStream('deflate-raw')).then(function (u) { return new TextDecoder().decode(u); });
      }
      if (c.indexOf('DST0:') === 0) return new TextDecoder().decode(unb64(c.slice(5)));
      throw new Error('prefix');
    }).then(function (json) { return T.sanitize(JSON.parse(json)); });
  };

  /* =========================================================
     オンライン対戦ロビー（Claude で共有したページで使える db）
     lobby/<viewer id>                … その人の登録チーム一覧と挑戦結果
     lobby/<viewer id>/teams/<key>    … チーム本体（写真なし）
     lobby/<viewer id>/photos/<key>_n … 写真（容量を分けて保存）
     ========================================================= */
  const LB = T.lobby = { state: 'idle', db: null, user: null, uid: null, canWrite: null, isOwner: false, entries: [], slow: false, err: '', names: {}, onChange: null };
  function changed() { if (LB.onChange) LB.onChange(); }
  LB.init = function () {
    if (LB.state !== 'idle') return;
    LB.state = 'loading'; changed();
    Promise.all([App.cap('db'), App.cap('user')]).then(function (r) {
      const db = r[0], user = r[1];
      if (!db) { LB.state = 'off'; changed(); return; }
      LB.db = db; LB.user = user;
      return Promise.all([user ? user.id() : null, user ? user.can('data.write') : null, user ? user.isOwner() : false]).then(function (x) {
        LB.uid = x[0]; LB.canWrite = x[1]; LB.isOwner = !!x[2];
        const timer = setTimeout(function () { if (LB.state === 'loading') { LB.slow = true; changed(); } }, 10000);
        LB.unsub = db.collection('lobby').onSnapshot(function (snap) {
          clearTimeout(timer);
          LB.entries = snap.docs.filter(function (d) { return d.exists; }).map(function (d) { return { uid: d.id, data: d.data() || {} }; });
          if (!snap.metadata || !snap.metadata.fromCache) LB.slow = false;
          LB.state = 'ready';
          resolveNames();
          changed();
        }, function (e) { clearTimeout(timer); LB.state = 'error'; LB.err = (e && e.code) || 'unavailable'; changed(); });
      });
    }).catch(function () { LB.state = 'off'; changed(); });
  };
  function resolveNames() {
    if (!LB.user || !LB.entries.length) return;
    const ids = LB.entries.map(function (e) { return e.uid; });
    Promise.resolve(LB.user.profiles(ids)).then(function (ps) {
      let diff = false;
      ids.forEach(function (id) { const n = (ps && ps[id] && ps[id].name) || ''; if (LB.names[id] !== n) { LB.names[id] = n; diff = true; } });
      if (diff) changed();
    }).catch(function () { /* 名前なしで表示 */ });
  }
  LB.mine = function () { const e = LB.entries.find(function (x) { return x.uid === LB.uid; }); return (e && e.data) || {}; };
  LB.teamsOf = function (e) {
    const list = Array.isArray(e.data.teams) ? e.data.teams : [];
    return list.filter(function (t) { return t && typeof t.key === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(t.key); }).slice(0, 3).map(function (t) {
      return {
        uid: e.uid, key: t.key, name: str(t.name, 16, 'チーム'), short: str(t.short, 3, 'チ'), label: str(t.label, 24, ''),
        color: typeof t.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(t.color) ? t.color : '#3e7cb1',
        ov: num(t.ov, 0, 150, 0), bat: num(t.bat, 0, 150, 0), pit: num(t.pit, 0, 150, 0), n: num(t.n, 0, 40, 0),
        ph: num(t.ph, 0, 40, 0), at: num(t.at, 0, 1e15, 0), logo: App.isPhotoData(t.logo) ? t.logo : null
      };
    });
  };
  LB.allTeams = function () { let out = []; LB.entries.forEach(function (e) { out = out.concat(LB.teamsOf(e)); }); return out.sort(function (a, b) { return b.at - a.at; }); };
  LB.results = function () {
    let out = [];
    LB.entries.forEach(function (e) {
      (Array.isArray(e.data.res) ? e.data.res : []).slice(-40).forEach(function (r) {
        if (!r || typeof r.vs !== 'string') return;
        out.push({ by: e.uid, vs: r.vs, r: r.r === 'W' || r.r === 'L' ? r.r : 'T', s: str(r.s, 12, ''), mine: str(r.mine, 16, ''), at: num(r.at, 0, 1e15, 0) });
      });
    });
    return out.sort(function (a, b) { return b.at - a.at; });
  };
  // そのチーム側から見た戦績（挑戦者の勝ち＝チームの負け）
  LB.recordOf = function (uid, key) {
    const id = uid + '/' + key;
    const rec = { W: 0, L: 0, T: 0 };
    LB.results().forEach(function (r) { if (r.vs !== id) return; if (r.r === 'W') rec.L++; else if (r.r === 'L') rec.W++; else rec.T++; });
    return rec;
  };
  function writeMine(teams, res) {
    return LB.db.doc('lobby/' + LB.uid).set({ teams: teams, res: res, at: Date.now() });
  }
  LB.post = function (snap) {
    if (!LB.db || !LB.uid) return Promise.reject({ code: 'no_id' });
    const mine = LB.mine();
    const teams = Array.isArray(mine.teams) ? mine.teams.slice() : [];
    if (teams.length >= 3) return Promise.reject({ code: 'full' });
    const key = 'k' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    const base = 'lobby/' + LB.uid;
    const body = exportObj(snap, false);
    body.logo = snap.logo || null;
    const chunks = [];
    let cur = {}, size = 0;
    Object.keys(snap.photos || {}).forEach(function (pid) {
      const d = snap.photos[pid];
      if (size && size + d.length > 190000) { chunks.push(cur); cur = {}; size = 0; }
      cur[pid] = d; size += d.length + pid.length + 8;
    });
    if (size) chunks.push(cur);
    body.photoChunks = chunks.length;
    const sm = T.summary(snap);
    let p = LB.db.doc(base + '/teams/' + key).set(body);
    chunks.forEach(function (c, i) { p = p.then(function () { return LB.db.doc(base + '/photos/' + key + '_' + i).set({ p: c }); }); });
    return p.then(function () { return snap.logo ? App.shrinkImage(T.logoUrl(snap), 48, true) : null; }).then(function (smallLogo) {
      teams.push({ key: key, name: snap.name, short: snap.short, color: snap.color, label: snap.label || '', ov: sm.ov, bat: Math.round(sm.pw.bat), pit: Math.round(sm.pw.pit), n: snap.players.length, ph: sm.photos, at: Date.now(), logo: smallLogo || null });
      return writeMine(teams, Array.isArray(mine.res) ? mine.res : []);
    }).then(function () { return key; });
  };
  LB.unpost = function (uid, key) {
    const e = LB.entries.find(function (x) { return x.uid === uid; });
    if (!e) return Promise.resolve();
    const all = Array.isArray(e.data.teams) ? e.data.teams : [];
    const t = all.find(function (x) { return x && x.key === key; });
    const base = 'lobby/' + uid;
    return LB.db.doc(base + '/teams/' + key).get().then(function (d) {
      const n = d.exists ? num((d.data() || {}).photoChunks, 0, 10, 0) : 0;
      let p = LB.db.doc(base + '/teams/' + key).delete();
      for (let i = 0; i < n; i++) (function (i) { p = p.then(function () { return LB.db.doc(base + '/photos/' + key + '_' + i).delete(); }); })(i);
      return p;
    }).then(function () {
      const rest = all.filter(function (x) { return x !== t; });
      return LB.db.doc(base).set({ teams: rest, res: Array.isArray(e.data.res) ? e.data.res : [], at: Date.now() });
    });
  };
  LB.fetch = function (uid, key) {
    const base = 'lobby/' + uid;
    return LB.db.doc(base + '/teams/' + key).get().then(function (d) {
      if (!d.exists) throw new Error('gone');
      const raw = Object.assign({}, d.data());
      raw.photos = {};
      const n = num(raw.photoChunks, 0, 10, 0);
      let p = Promise.resolve();
      for (let i = 0; i < n; i++) (function (i) {
        p = p.then(function () { return LB.db.doc(base + '/photos/' + key + '_' + i).get(); }).then(function (c) {
          const body = c.exists ? c.data() : null;
          if (body && body.p && typeof body.p === 'object') Object.keys(body.p).forEach(function (k) { raw.photos[k] = body.p[k]; });
        });
      })(i);
      return p.then(function () {
        const snap = T.sanitize(raw);
        snap.origin = 'lobby'; snap.lobby = { uid: uid, key: key };
        return snap;
      });
    });
  };
  LB.report = function (entry) {
    if (!LB.db || !LB.uid || LB.canWrite === false) return Promise.resolve(false);
    const mine = LB.mine();
    const res = (Array.isArray(mine.res) ? mine.res : []).concat([entry]).slice(-40);
    return writeMine(Array.isArray(mine.teams) ? mine.teams : [], res).then(function () { return true; }, function () { return false; });
  };
})(window);
