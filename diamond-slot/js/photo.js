/* =========================================================
   写真アイコン：画像の取り込み・トリミング・保存
   ・選手の顔写真（キー＝選手ID）と球団ロゴ（キー＝'team:'+球団ID）
   ・IndexedDB に保存。使えない環境では localStorage、それも無理なら開いている間だけ保持
   ・描画には短い blob URL を使う（何十枚並んでも HTML が重くならない）
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, App = G.App, A = App.actions, L = G.DS_LEAGUE;
  const esc = DS.esc, $ = App.$;
  const FULL = 256;                       // 保存する画像の一辺(px)
  const DB_NAME = 'diamondSlot', STORE = 'photos', TEAMS = 'teams', LS_KEY = 'diamondSlot.photos.v1';
  const DATA_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  const MAX_DATA = 600000;                // 取り込みを許す data URL の長さ
  const recs = {};                        // key -> { f: dataURL, t: 保存時刻 }
  const urls = {};                        // key -> blob URL
  let mode = 'idb';                       // 'idb' | 'ls' | 'mem'
  let dbp = null;

  /* ---------------- 保存先 ---------------- */
  function openDB() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve) {
      try {
        if (!G.indexedDB) { resolve(null); return; }
        const rq = G.indexedDB.open(DB_NAME, 3);
        rq.onupgradeneeded = function () {
          const db = rq.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
          if (!db.objectStoreNames.contains(TEAMS)) db.createObjectStore(TEAMS); // 保存チーム
          if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio'); // 登場曲・応援歌
        };
        rq.onsuccess = function () { resolve(rq.result); };
        rq.onerror = function () { resolve(null); };
        rq.onblocked = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
    return dbp;
  }
  function idb(fn, store) {
    return openDB().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          const t = db.transaction(store || STORE, 'readwrite');
          fn(t.objectStore(store || STORE));
          t.oncomplete = function () { resolve(true); };
          t.onerror = t.onabort = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    });
  }
  function lsWrite() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(recs)); return true; } catch (e) { return false; }
  }
  function lsRead() {
    try { const o = JSON.parse(localStorage.getItem(LS_KEY) || '{}'); Object.keys(o).forEach(function (k) { if (o[k] && DATA_RE.test(o[k].f)) recs[k] = o[k]; }); return true; } catch (e) { return false; }
  }
  function persist(key) {
    const rec = recs[key];
    if (mode === 'idb') return idb(function (st) { if (rec) st.put(rec, key); else st.delete(key); });
    if (mode === 'ls') return Promise.resolve(lsWrite());
    return Promise.resolve(true);
  }
  function load() {
    return openDB().then(function (db) {
      if (!db) {
        mode = 'ls';
        if (!lsRead()) mode = 'mem';
        return;
      }
      return new Promise(function (resolve) {
        try {
          const t = db.transaction(STORE, 'readonly');
          const rq = t.objectStore(STORE).openCursor();
          rq.onsuccess = function () {
            const c = rq.result;
            if (!c) return;
            if (c.value && typeof c.value.f === 'string' && DATA_RE.test(c.value.f)) recs[c.key] = c.value;
            c.continue();
          };
          t.oncomplete = function () { resolve(); };
          t.onerror = t.onabort = function () { resolve(); };
        } catch (e) { resolve(); }
      });
    });
  }

  // 保存チームなど、写真以外の保存にも使う小さなKV
  // IndexedDB が使えない環境（ファイルを直接開いたときの一部ブラウザなど）では localStorage、それも無理ならメモリ
  const memKV = {};
  let kvMode = null; // 'ls' | 'mem'
  function kvKey(store) { return 'diamondSlot.kv.' + store; }
  function kvLoad(store) {
    if (memKV[store]) return memKV[store];
    memKV[store] = {};
    try { const o = JSON.parse(localStorage.getItem(kvKey(store)) || '{}'); if (o && typeof o === 'object') memKV[store] = o; kvMode = 'ls'; } catch (e) { kvMode = 'mem'; }
    return memKV[store];
  }
  function kvSave(store) {
    if (kvMode === 'mem') return false;
    try { localStorage.setItem(kvKey(store), JSON.stringify(memKV[store] || {})); return true; } catch (e) { return false; }
  }
  App.kv = {
    all: function (store) {
      return openDB().then(function (db) {
        if (!db) { const m = kvLoad(store); return Object.keys(m).map(function (k) { return { k: k, v: m[k] }; }); }
        return new Promise(function (resolve) {
          const out = [];
          try {
            const t = db.transaction(store, 'readonly');
            const rq = t.objectStore(store).openCursor();
            rq.onsuccess = function () { const c = rq.result; if (!c) return; out.push({ k: c.key, v: c.value }); c.continue(); };
            t.oncomplete = function () { resolve(out); };
            t.onerror = t.onabort = function () { resolve(out); };
          } catch (e) { resolve(out); }
        });
      });
    },
    put: function (store, key, val) {
      return openDB().then(function (db) {
        if (!db) {
          const m = kvLoad(store), prev = m[key];
          m[key] = val;
          if (kvSave(store)) return true;
          if (kvMode === 'mem') return true; // このページを開いている間だけ
          if (prev === undefined) delete m[key]; else m[key] = prev; // 容量オーバー
          return false;
        }
        return idb(function (st) { st.put(val, key); }, store);
      });
    },
    del: function (store, key) {
      return openDB().then(function (db) {
        if (!db) { const m = kvLoad(store); delete m[key]; kvSave(store); return true; }
        return idb(function (st) { st.delete(key); }, store);
      });
    },
    persistent: function () { return openDB().then(function (db) { if (db) return true; kvLoad('teams'); return kvMode === 'ls'; }); }
  };
  // 画像を小さくする（保存チーム・共有用）。透過を残すときは keepAlpha
  App.shrinkImage = function (src, size, keepAlpha) {
    return new Promise(function (resolve) {
      if (!src) { resolve(null); return; }
      const im = new Image();
      im.onload = function () {
        try {
          const c = document.createElement('canvas'); c.width = c.height = size;
          const cx = c.getContext('2d');
          cx.imageSmoothingEnabled = true;
          try { cx.imageSmoothingQuality = 'high'; } catch (e) { /* noop */ }
          if (!keepAlpha) { cx.fillStyle = '#0d1a14'; cx.fillRect(0, 0, size, size); }
          const s = Math.min(im.naturalWidth, im.naturalHeight);
          cx.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, size, size);
          let d = '';
          if (keepAlpha) {
            try { d = c.toDataURL('image/webp', 0.86); } catch (e) { d = ''; }
            if (d.indexOf('data:image/webp') !== 0) d = c.toDataURL('image/png');
          } else d = c.toDataURL('image/jpeg', 0.8);
          resolve(d);
        } catch (e) { resolve(null); }
      };
      im.onerror = function () { resolve(null); };
      im.src = src;
    });
  };
  App.isPhotoData = function (d) { return typeof d === 'string' && d.length < MAX_DATA && DATA_RE.test(d); };
  App.blobURL = function (d) { return toBlobURL(d); };

  /* ---------------- 表示用URL ---------------- */
  function toBlobURL(d) {
    try {
      const i = d.indexOf(',');
      const mime = d.slice(5, d.indexOf(';'));
      const bin = atob(d.slice(i + 1));
      const u = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
      return URL.createObjectURL(new Blob([u], { type: mime }));
    } catch (e) { return d; }
  }
  function urlOf(key) {
    if (!key || !recs[key]) return null;
    if (!urls[key]) urls[key] = toBlobURL(recs[key].f);
    return urls[key];
  }
  function dropURL(key) {
    const u = urls[key];
    delete urls[key];
    // 表示中の画像が消えないよう、少し待ってから解放
    if (u && u.indexOf('blob:') === 0) setTimeout(function () { try { URL.revokeObjectURL(u); } catch (e) { /* noop */ } }, 4000);
  }

  function setRec(key, data) {
    if (!DATA_RE.test(data) || data.length > MAX_DATA) return Promise.resolve(false);
    recs[key] = { f: data, t: Date.now() };
    dropURL(key);
    return persist(key);
  }
  function removeRec(key) {
    if (!recs[key]) return Promise.resolve(true);
    delete recs[key];
    dropURL(key);
    return persist(key);
  }

  App.photo = {
    url: urlOf,
    has: function (key) { return !!recs[key]; },
    data: function (key) { return recs[key] ? recs[key].f : null; },
    count: function () { return Object.keys(recs).filter(function (k) { return k.indexOf('team:') !== 0; }).length; },
    mode: function () { return mode; },
    set: setRec,
    remove: removeRec,
    clear: function () {
      Object.keys(recs).forEach(function (k) { delete recs[k]; dropURL(k); });
      if (mode === 'idb') return idb(function (st) { st.clear(); });
      if (mode === 'ls') { try { localStorage.removeItem(LS_KEY); } catch (e) { /* noop */ } }
      return Promise.resolve(true);
    },
    // セーブコード用にまとめる／戻す
    pack: function () { const o = {}; Object.keys(recs).forEach(function (k) { o[k] = recs[k].f; }); return o; },
    unpack: function (o) {
      if (!o || typeof o !== 'object') return Promise.resolve(0);
      const keys = Object.keys(o).filter(function (k) { return typeof o[k] === 'string'; });
      return Promise.all(keys.map(function (k) { return setRec(k, o[k]); })).then(function (r) { return r.filter(Boolean).length; });
    },
    // もういない選手・球団の写真を片付ける
    gc: function (w) {
      if (!w || !w.players) return;
      const keep = new Set(Object.keys(w.players));
      if (w.success && w.success.p) keep.add(w.success.p.id);
      (w.teams || []).forEach(function (t) { keep.add('team:' + t.id); });
      Object.keys(recs).forEach(function (k) { if (!keep.has(k)) removeRec(k); });
    }
  };

  /* ---------------- 球団マーク（ロゴがあればロゴ、なければカラーの丸） ---------------- */
  App.teamMark = function (t, cls) {
    if (!t) return '';
    const u = t._logo !== undefined ? t._logo : urlOf('team:' + t.id);
    if (u) return '<img class="tm-logo' + (cls ? ' ' + cls : '') + '" src="' + u + '" alt="" draggable="false">';
    return '<span class="tm-dot' + (cls ? ' ' + cls : '') + '" style="background:' + esc(t.color) + '"></span>';
  };

  /* =========================================================
     写真エディター（トリミング・拡大・回転・仕上げ）
     ========================================================= */
  const FILTERS = [['none', 'そのまま'], ['vivid', '鮮やか'], ['mono', 'モノクロ'], ['sepia', 'セピア'], ['dot', 'ドット絵']];
  const ED = { key: null, kind: 'player', target: null, img: null, w: 0, h: 0, zoom: 1, ox: 0, oy: 0, rot: 0, fx: 'none', onDone: null, pv: 0, raf: 0 };
  const STAGE = 480;
  const CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 8.2h3.4l1.7-2.6h6.8l1.7 2.6h3.4v10.6H3.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13.3" r="3.3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  App.CAM_ICON = CAM;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rdims() { return ED.rot % 2 ? [ED.h, ED.w] : [ED.w, ED.h]; }
  function limits() {
    const d = rdims(), m = Math.min(d[0], d[1]);
    return [Math.max(0, (d[0] / m * ED.zoom - 1) / 2), Math.max(0, (d[1] / m * ED.zoom - 1) / 2)];
  }
  function clampOff() { const lm = limits(); ED.ox = clamp(ED.ox, -lm[0], lm[0]); ED.oy = clamp(ED.oy, -lm[1], lm[1]); }
  function setZoom(z) {
    z = clamp(z, 1, 5);
    const k = z / ED.zoom;
    ED.ox *= k; ED.oy *= k; ED.zoom = z;
    clampOff();
    const s = $('#ph-zoom'); if (s && Number(s.value) !== z) s.value = z;
  }

  function posterize(a, lv) {
    const st = 255 / (lv - 1);
    for (let i = 0; i < a.length; i += 4) {
      a[i] = Math.round(a[i] / st) * st; a[i + 1] = Math.round(a[i + 1] / st) * st; a[i + 2] = Math.round(a[i + 2] / st) * st;
    }
  }
  function applyFilter(ctx, size, fx) {
    if (fx === 'none') return;
    if (fx === 'dot') {
      const n = 40;
      const t = document.createElement('canvas'); t.width = t.height = n;
      const tc = t.getContext('2d');
      tc.imageSmoothingEnabled = true;
      tc.drawImage(ctx.canvas, 0, 0, size, size, 0, 0, n, n);
      const id = tc.getImageData(0, 0, n, n);
      const a = id.data;
      for (let i = 0; i < a.length; i += 4) { // 少し鮮やかに
        const y = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
        a[i] = clamp(y + (a[i] - y) * 1.35, 0, 255); a[i + 1] = clamp(y + (a[i + 1] - y) * 1.35, 0, 255); a[i + 2] = clamp(y + (a[i + 2] - y) * 1.35, 0, 255);
      }
      posterize(a, 6);
      tc.putImageData(id, 0, 0);
      ctx.save(); ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(t, 0, 0, n, n, 0, 0, size, size);
      ctx.restore();
      return;
    }
    const id = ctx.getImageData(0, 0, size, size), a = id.data;
    for (let i = 0; i < a.length; i += 4) {
      const r = a[i], g = a[i + 1], b = a[i + 2];
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      if (fx === 'mono') { const v = clamp((y - 128) * 1.18 + 128, 0, 255); a[i] = a[i + 1] = a[i + 2] = v; }
      else if (fx === 'sepia') {
        a[i] = clamp(r * 0.393 + g * 0.769 + b * 0.189, 0, 255);
        a[i + 1] = clamp(r * 0.349 + g * 0.686 + b * 0.168, 0, 255);
        a[i + 2] = clamp(r * 0.272 + g * 0.534 + b * 0.131, 0, 255);
      } else if (fx === 'vivid') {
        a[i] = clamp(((y + (r - y) * 1.5) - 128) * 1.1 + 132, 0, 255);
        a[i + 1] = clamp(((y + (g - y) * 1.5) - 128) * 1.1 + 132, 0, 255);
        a[i + 2] = clamp(((y + (b - y) * 1.5) - 128) * 1.1 + 132, 0, 255);
      }
    }
    ctx.putImageData(id, 0, 0);
  }
  // 現在の位置合わせで正方形に描く
  function paint(cv, size, opt) {
    opt = opt || {};
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    if (opt.bg !== false) { ctx.fillStyle = '#0d1a14'; ctx.fillRect(0, 0, size, size); }
    if (!ED.img) return;
    const d = rdims();
    const s = size / Math.min(d[0], d[1]) * ED.zoom;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    try { ctx.imageSmoothingQuality = 'high'; } catch (e) { /* noop */ }
    ctx.translate(size / 2 + ED.ox * size, size / 2 + ED.oy * size);
    ctx.rotate(ED.rot * Math.PI / 2);
    ctx.scale(s, s);
    ctx.drawImage(ED.img, -ED.w / 2, -ED.h / 2);
    ctx.restore();
    if (opt.fx !== false) applyFilter(ctx, size, ED.fx);
  }
  function draw() {
    if (ED.raf) return;
    ED.raf = requestAnimationFrame(function () {
      ED.raf = 0;
      const cv = $('#ph-cv'); if (!cv) return;
      paint(cv, STAGE);
    });
  }
  function output() {
    const c = document.createElement('canvas'); c.width = c.height = FULL;
    const team = ED.kind === 'team';
    paint(c, FULL, { bg: !team });
    let d = '';
    if (team) {
      try { d = c.toDataURL('image/webp', 0.9); } catch (e) { d = ''; }
      if (d.indexOf('data:image/webp') !== 0) d = c.toDataURL('image/png');
    } else d = c.toDataURL('image/jpeg', 0.86);
    return d;
  }
  function schedulePreview() {
    clearTimeout(ED.pv);
    ED.pv = setTimeout(updatePreview, 140);
  }
  function previewHtml(url) {
    if (ED.kind === 'team') {
      const t = ED.target;
      const mark = url ? '<img class="tm-logo" src="' + url + '" alt="">' : App.teamMark(t);
      return '<div class="ph-pv-team"><div class="ph-pv-big">' + (url ? '<img src="' + url + '" alt="">' : '<span class="muted small">ロゴ未設定</span>') + '</div>' +
        '<div class="small muted">表示例</div><div class="ph-pv-chip">' + mark + '<b>' + esc(t.short) + '</b> <span class="muted">32-20 1位</span></div>' +
        '<div class="ph-pv-chip">' + mark + esc(t.name) + '</div></div>';
    }
    const p = ED.target;
    const ava = function (cls) { return '<span class="ph-pv-ico ' + cls + '">' + App.avatar(p, { photo: url || null }) + '</span>'; };
    return '<div class="ph-pv-p"><div class="ph-pv-card">' + App.tcard(p, { button: false, photo: url || null }) + '</div>' +
      '<div class="ph-pv-icons"><span class="small muted">アイコン</span>' + ava('s64') + ava('s40') + ava('s24') + '</div></div>';
  }
  function updatePreview() {
    const box = $('#ph-prev'); if (!box) return;
    let url = null;
    if (ED.img) { try { url = output(); } catch (e) { url = null; } }
    box.innerHTML = previewHtml(url);
  }
  function setLoaded(on) {
    const st = $('#ph-stage'); if (st) st.classList.toggle('has', on);
    const em = $('#ph-empty'); if (em) em.hidden = on;
    ['#ph-save', '#ph-zoom', '#ph-rot', '#ph-center'].forEach(function (s) { const b = $(s); if (b) b.disabled = !on; });
  }
  function useImage(src) {
    return new Promise(function (resolve) {
      const im = new Image();
      im.onload = function () {
        const w = im.naturalWidth, h = im.naturalHeight;
        if (!w || !h) { App.toast('この画像は読み込めませんでした'); resolve(false); return; }
        // 大きい写真は先に縮小（操作を軽くする）
        const k = Math.min(1, 1400 / Math.max(w, h));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        const cx = c.getContext('2d');
        cx.imageSmoothingEnabled = true;
        try { cx.imageSmoothingQuality = 'high'; } catch (e) { /* noop */ }
        cx.drawImage(im, 0, 0, c.width, c.height);
        ED.img = c; ED.w = c.width; ED.h = c.height; ED.zoom = 1; ED.ox = 0; ED.oy = 0; ED.rot = 0;
        // 縦長の写真は顔が上にあることが多いので、少し上寄りで切り出す
        if (h > w * 1.15) { const lm = limits(); ED.oy = lm[1] * 0.55; }
        const s = $('#ph-zoom'); if (s) s.value = 1;
        setLoaded(true);
        draw(); schedulePreview();
        resolve(true);
      };
      im.onerror = function () { App.toast('この画像は読み込めませんでした（HEICなど一部の形式は読めないことがあります。JPEGかPNGでお試しください）'); resolve(false); };
      im.src = src;
    });
  }
  function useFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type || '')) { App.toast('画像ファイルを選んでください'); return; }
    if (file.size > 40 * 1024 * 1024) { App.toast('画像が大きすぎます（40MBまで）'); return; }
    let u;
    try { u = URL.createObjectURL(file); } catch (e) { App.toast('画像を開けませんでした'); return; }
    useImage(u).then(function () { setTimeout(function () { URL.revokeObjectURL(u); }, 1000); });
  }

  /* ---------------- 操作（ドラッグ・ピンチ・ホイール・キー） ---------------- */
  const ptrs = new Map();
  let pinch = null;
  function dist() { const v = Array.from(ptrs.values()); return Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y) || 1; }
  function bindStage() {
    const st = $('#ph-stage'); if (!st) return;
    st.addEventListener('pointerdown', function (e) {
      if (!ED.img || e.target.closest('button')) return;
      try { st.setPointerCapture(e.pointerId); } catch (x) { /* noop */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) pinch = { d: dist(), z: ED.zoom };
      st.classList.add('drag');
    });
    st.addEventListener('pointermove', function (e) {
      if (!ptrs.has(e.pointerId)) return;
      const prev = ptrs.get(e.pointerId), cur = { x: e.clientX, y: e.clientY };
      ptrs.set(e.pointerId, cur);
      if (ptrs.size === 1) {
        const r = st.getBoundingClientRect();
        ED.ox += (cur.x - prev.x) / r.width; ED.oy += (cur.y - prev.y) / r.height;
        clampOff(); draw();
      } else if (ptrs.size === 2 && pinch) {
        setZoom(pinch.z * dist() / pinch.d); draw();
      }
    });
    const up = function (e) {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (!ptrs.size) st.classList.remove('drag');
      schedulePreview();
    };
    st.addEventListener('pointerup', up);
    st.addEventListener('pointercancel', up);
    st.addEventListener('wheel', function (e) {
      if (!ED.img) return;
      e.preventDefault();
      setZoom(ED.zoom * Math.exp(-e.deltaY * 0.0016)); draw(); schedulePreview();
    }, { passive: false });
    st.addEventListener('keydown', function (e) {
      if (!ED.img) return;
      const k = e.key, step = e.shiftKey ? 0.06 : 0.02;
      if (k === 'ArrowLeft') ED.ox -= step; else if (k === 'ArrowRight') ED.ox += step;
      else if (k === 'ArrowUp') ED.oy -= step; else if (k === 'ArrowDown') ED.oy += step;
      else if (k === '+' || k === '=') setZoom(ED.zoom * 1.08);
      else if (k === '-') setZoom(ED.zoom / 1.08);
      else return;
      e.preventDefault(); clampOff(); draw(); schedulePreview();
    });
    st.addEventListener('dragover', function (e) { e.preventDefault(); st.classList.add('over'); });
    st.addEventListener('dragleave', function () { st.classList.remove('over'); });
    st.addEventListener('drop', function (e) {
      e.preventDefault(); st.classList.remove('over');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) useFile(f);
    });
    const z = $('#ph-zoom');
    if (z) z.addEventListener('input', function () { setZoom(Number(z.value)); draw(); schedulePreview(); });
  }
  function onPaste(e) {
    if (!$('#ph-stage')) return;
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind === 'file' && /^image\//.test(it.type)) { e.preventDefault(); useFile(it.getAsFile()); return; }
    }
  }

  /* ---------------- エディターを開く ---------------- */
  // o: { key, kind: 'player'|'team', target: 選手 or 球団, title, onDone }
  App.photoEditor = function (o) {
    ED.key = o.key; ED.kind = o.kind || 'player'; ED.target = o.target; ED.onDone = o.onDone || null;
    ED.img = null; ED.w = ED.h = 0; ED.zoom = 1; ED.ox = ED.oy = 0; ED.rot = 0; ED.fx = 'none';
    ptrs.clear(); pinch = null;
    const has = App.photo.has(o.key);
    const team = ED.kind === 'team';
    const html = '<div class="ph-ed">' +
      '<div class="ph-left">' +
      '<div class="ph-stage" id="ph-stage" tabindex="0" aria-label="写真の位置合わせ。ドラッグで移動、ホイールかピンチで拡大。矢印キーとプラス・マイナスでも操作できます">' +
      '<canvas id="ph-cv" width="' + STAGE + '" height="' + STAGE + '"></canvas><div class="ph-ring' + (team ? ' sq' : '') + '"></div>' +
      '<button class="ph-empty" id="ph-empty" data-act="photoPick"><span class="ph-cam-big">' + CAM + '</span><b>画像を選ぶ</b><span class="small">タップで選択・ドラッグ＆ドロップ・貼り付け（Ctrl+V）</span></button>' +
      '</div>' +
      '<label class="ph-zoom"><span class="small muted">拡大</span><input type="range" id="ph-zoom" min="1" max="5" step="0.01" value="1" disabled aria-label="拡大率"></label>' +
      '<div class="row ph-tools"><button class="btn small" id="ph-rot" data-act="photoRot" disabled>↻ 回転</button><button class="btn small" id="ph-center" data-act="photoCenter" disabled>中央に戻す</button><button class="btn small" data-act="photoPick">' + (has ? '別の画像を選ぶ' : '画像を選ぶ') + '</button></div>' +
      '<div class="fld">仕上げ<div class="opts" id="ph-fx">' + FILTERS.map(function (f) { return '<button class="opt' + (f[0] === 'none' ? ' on' : '') + '" data-act="photoFx" data-v="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div></div>' +
      '</div>' +
      '<div class="ph-right"><div class="small muted" style="margin-bottom:6px">プレビュー</div><div id="ph-prev"></div></div>' +
      '<input type="file" id="ph-file" accept="image/*" hidden data-change="photoFile">' +
      '<p class="small muted ph-note">' + (team ? 'ロゴは四角いまま保存されます（透過PNGもそのまま使えます）。' : '丸い枠の内側がアイコンに使われます。') +
      '画像はこのブラウザの中だけに保存され、どこにも送信されません。' + (App.photo.mode() === 'mem' ? '<br><b style="color:var(--red)">この環境では画像を保存できないため、ページを閉じると消えます。</b>' : '') + '</p>' +
      '<div class="row ph-acts">' + (has ? '<button class="btn danger" data-act="photoRemove">' + (team ? 'ロゴを外す' : '似顔絵に戻す') + '</button>' : '') +
      '<button class="btn" data-act="photoCancel" style="margin-left:auto">やめる</button><button class="btn primary" id="ph-save" data-act="photoSave" disabled>この写真にする</button></div>' +
      '</div>';
    App.modal(html, { title: o.title || '写真を設定', onClose: function () { document.removeEventListener('paste', onPaste); clearTimeout(ED.pv); } });
    document.addEventListener('paste', onPaste);
    bindStage();
    $('#ph-prev').innerHTML = previewHtml(null);
    paint($('#ph-cv'), STAGE);
    if (has) useImage(urlOf(o.key));
  };
  function finish() {
    const f = ED.onDone; ED.onDone = null;
    App.closeModal();
    if (f) f();
  }
  A.photoPick = function () { const f = $('#ph-file'); if (f) { f.value = ''; f.click(); } };
  A.photoFile = function (el) { const f = el.files && el.files[0]; if (f) useFile(f); };
  A.photoRot = function () { if (!ED.img) return; ED.rot = (ED.rot + 1) % 4; const ox = ED.ox; ED.ox = -ED.oy; ED.oy = ox; clampOff(); draw(); schedulePreview(); };
  A.photoCenter = function () { if (!ED.img) return; ED.ox = ED.oy = 0; setZoom(1); draw(); schedulePreview(); };
  A.photoFx = function (el) {
    ED.fx = el.dataset.v;
    document.querySelectorAll('#ph-fx .opt').forEach(function (b) { b.classList.toggle('on', b.dataset.v === ED.fx); });
    draw(); schedulePreview();
  };
  A.photoCancel = function () { finish(); }; // 保存せずに元の画面へ戻る
  A.photoSave = function () {
    if (!ED.img) { App.toast('先に画像を選んでください'); return; }
    let data;
    try { data = output(); } catch (e) { App.toast('画像を書き出せませんでした'); return; }
    const key = ED.key, team = ED.kind === 'team';
    App.photo.set(key, data).then(function (ok) {
      if (G.FX) { G.FX.play('coin'); G.FX.sparkle(G.innerWidth / 2, G.innerHeight / 2, 40, ['#fff6c7', '#ffe27a', '#ffffff']); }
      App.toast(ok ? (team ? 'ロゴを設定しました' : '写真を設定しました') : '容量の都合で保存できませんでした（このページを開いている間だけ表示されます）');
      finish();
    });
  };
  A.photoRemove = function () {
    const key = ED.key, team = ED.kind === 'team';
    App.photo.remove(key).then(function () { App.toast(team ? 'ロゴを外しました' : '似顔絵に戻しました'); finish(); });
  };

  /* ---------------- 入口 ---------------- */
  function findPlayer(pid) {
    const w = App.world; if (!w) return null;
    if (w.players[pid]) return w.players[pid];
    if (w.success && w.success.p && w.success.p.id === pid) return w.success.p;
    return null;
  }
  A.photoEdit = function (el) {
    const pid = el.dataset.id;
    const p = findPlayer(pid); if (!p) return;
    if (App.succBusy && App.view === 'success' && App.succBusy()) { App.toast('スロットが止まってから設定してください'); return; }
    const fromModal = !!el.closest('#modal');
    App.photoEditor({
      key: pid, kind: 'player', target: p, title: esc(p.name) + 'の写真',
      onDone: function () { if (fromModal && App.world.players[pid]) App.showPlayer(pid); else App.render(); }
    });
  };
  A.teamLogo = function (el) {
    const t = L.teamById(App.world, el.dataset.id); if (!t) return;
    App.photoEditor({ key: 'team:' + t.id, kind: 'team', target: t, title: esc(t.name) + 'のロゴ', onDone: function () { App.render(); App.showSettings(); } });
  };

  /* ---------------- 起動時に読み込み ---------------- */
  App.photoReady = load().then(function () {
    if (App.world) App.photo.gc(App.world);
    if (Object.keys(recs).length && App.world && !document.getElementById('modal')) App.render();
  });
})(window);
