/* =========================================================
   登場曲・応援歌
   ・選手ごとに2曲：登場曲（打席に向かうとき／投手は登板するとき）と応援歌（打席のあいだ）
   ・読み込んだ曲から好きな範囲（最長20秒）を切り出し、モノラル 22,050Hz の
     IMA ADPCM（4bit）に圧縮して保存（12秒で約130KB）。ブラウザの対応形式に左右されず、
     どの端末でも同じように鳴る
   ・保存先は IndexedDB（photo.js の App.kv 'audio'）。保存チーム・セーブファイル・クラウドにも入る
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, App = G.App, A = App.actions, FX = G.FX;
  const esc = DS.esc, $ = App.$;
  const RATE = 22050, MAXLEN = 20, LENS = [5, 8, 12, 15, 20];
  const SLOTS = [['in', '登場曲', '打席に向かうとき（投手は登板するとき）に流れます'], ['ch', '応援歌', '打席のあいだ、1球目から結果が出るまでくり返し流れます']];
  const songs = {};

  /* ---------------- IMA ADPCM（4bit） ---------------- */
  const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
  const IDX = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];
  function encode(f) {
    const n = f.length, out = new Uint8Array(Math.ceil(n / 2));
    let pred = 0, idx = 0;
    for (let i = 0; i < n; i++) {
      const smp = Math.max(-32768, Math.min(32767, Math.round(f[i] * 32767)));
      let diff = smp - pred, code = 0;
      if (diff < 0) { code = 8; diff = -diff; }
      let step = STEP[idx], delta = step >> 3;
      if (diff >= step) { code |= 4; diff -= step; delta += step; }
      step >>= 1;
      if (diff >= step) { code |= 2; diff -= step; delta += step; }
      step >>= 1;
      if (diff >= step) { code |= 1; delta += step; }
      pred += (code & 8) ? -delta : delta;
      if (pred > 32767) pred = 32767; else if (pred < -32768) pred = -32768;
      idx += IDX[code]; if (idx < 0) idx = 0; else if (idx > 88) idx = 88;
      if (i & 1) out[i >> 1] |= code << 4; else out[i >> 1] = code;
    }
    return out;
  }
  function decode(u, n) {
    const f = new Float32Array(n);
    let pred = 0, idx = 0;
    for (let i = 0; i < n; i++) {
      const code = (i & 1) ? (u[i >> 1] >> 4) & 15 : u[i >> 1] & 15;
      const step = STEP[idx];
      let delta = step >> 3;
      if (code & 4) delta += step;
      if (code & 2) delta += step >> 1;
      if (code & 1) delta += step >> 2;
      pred += (code & 8) ? -delta : delta;
      if (pred > 32767) pred = 32767; else if (pred < -32768) pred = -32768;
      idx += IDX[code]; if (idx < 0) idx = 0; else if (idx > 88) idx = 88;
      f[i] = pred / 32768;
    }
    return f;
  }
  function b64(u) { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
  function unb64(t) { const bin = atob(t), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }

  /* ---------------- 曲データ ---------------- */
  function validClip(c) {
    return !!(c && typeof c === 'object' && c.codec === 'ima' && typeof c.d === 'string' && c.d.length < 420000 &&
      c.rate >= 8000 && c.rate <= 48000 && c.n > 0 && c.n <= c.rate * (MAXLEN + 1) && /^[A-Za-z0-9+/=]+$/.test(c.d));
  }
  function cleanClip(c) {
    if (!validClip(c)) return null;
    const n = c.n | 0, rate = c.rate | 0;
    return { v: 1, codec: 'ima', rate: rate, n: n, len: Math.round(n / rate * 10) / 10, name: String(c.name || '').replace(/[\u0000-\u001f]/g, '').slice(0, 40), d: c.d };
  }
  App.songs = {
    validClip: validClip, cleanClip: cleanClip, SLOTS: SLOTS,
    get: function (pid, slot) { return songs[pid + ':' + slot] || null; },
    has: function (pid) { return !!(songs[pid + ':in'] || songs[pid + ':ch']); },
    count: function () { return Object.keys(songs).length; },
    set: function (pid, slot, clip) { const k = pid + ':' + slot; songs[k] = clip; bufCache.delete(k); return App.kv.put('audio', k, clip); },
    remove: function (pid, slot) { const k = pid + ':' + slot; delete songs[k]; bufCache.delete(k); return App.kv.del('audio', k); },
    all: function () { const o = {}; Object.keys(songs).sort().forEach(function (k) { o[k] = songs[k]; }); return o; },
    // 選手ごと {in, ch}（保存チームに入れる用）
    ofPlayer: function (pid) { const o = {}; ['in', 'ch'].forEach(function (s) { if (songs[pid + ':' + s]) o[s] = songs[pid + ':' + s]; }); return Object.keys(o).length ? o : null; },
    replaceAll: function (obj) {
      const old = Object.keys(songs);
      old.forEach(function (k) { delete songs[k]; bufCache.delete(k); });
      return Promise.all(old.map(function (k) { return App.kv.del('audio', k); })).then(function () {
        let p = Promise.resolve();
        Object.keys(obj || {}).forEach(function (k) {
          const c = cleanClip(obj[k]);
          if (!c || !/^[A-Za-z0-9_:-]{1,80}:(in|ch)$/.test(k)) return;
          songs[k] = c;
          p = p.then(function () { return App.kv.put('audio', k, c); });
        });
        return p;
      });
    },
    gc: function (w) {
      if (!w || !w.players) return;
      Object.keys(songs).forEach(function (k) { const pid = k.replace(/:(in|ch)$/, ''); if (!w.players[pid]) App.songs.remove(pid, k.slice(-2)); });
    }
  };
  App.songs.ready = (App.photoReady || Promise.resolve()).then(function () { return App.kv.all('audio'); }).then(function (rows) {
    rows.forEach(function (r) { if (validClip(r.v)) songs[r.k] = r.v; });
    if (App.world) App.songs.gc(App.world); // もういない選手の曲を片付ける
  }).catch(function () { /* 曲なしで続ける */ });
  App.songs.codec = { encode: encode, decode: decode };

  /* ---------------- 再生 ---------------- */
  const bufCache = new Map();
  function audio() { return FX && FX.audio ? FX.audio() : null; }
  function bufferOf(clip, key) {
    if (key && bufCache.has(key)) return bufCache.get(key);
    const ac = audio(); if (!ac) return null;
    const f = decode(unb64(clip.d), clip.n);
    const buf = ac.createBuffer(1, clip.n, clip.rate);
    buf.getChannelData(0).set(f);
    if (key) { bufCache.set(key, buf); if (bufCache.size > 12) bufCache.delete(bufCache.keys().next().value); }
    return buf;
  }
  let cur = null;
  // 場内アナウンスの間だけ曲を小さくするための共通の音量つまみ
  let duckG = null;
  function outNode(ac) {
    if (!duckG || duckG.context !== ac) { duckG = ac.createGain(); duckG.gain.value = 1; duckG.connect(ac.destination); }
    return duckG;
  }
  function stop(fade) {
    const ac = audio();
    if (!cur || !ac) { cur = null; return; }
    const t = ac.currentTime, c = cur;
    cur = null;
    try {
      c.g.gain.cancelScheduledValues(t);
      c.g.gain.setValueAtTime(c.g.gain.value, t);
      c.g.gain.linearRampToValueAtTime(0, t + (fade || 0.3));
      c.src.stop(t + (fade || 0.3) + 0.05);
    } catch (e) { /* noop */ }
  }
  function play(buf, o) {
    const ac = audio(); if (!ac || !buf) return false;
    stop(0.25);
    const src = ac.createBufferSource(), g = ac.createGain();
    src.buffer = buf; src.loop = !!o.loop;
    const t = ac.currentTime, vol = o.vol || 0.85;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + (o.fadeIn || 0.2));
    src.connect(g); g.connect(outNode(ac));
    if (o.offset != null) src.start(t, o.offset, o.dur ? o.dur + 0.1 : undefined); else src.start(t);
    if (o.dur) {
      g.gain.setValueAtTime(vol, t + Math.max(0.3, o.dur - 0.6));
      g.gain.linearRampToValueAtTime(0, t + o.dur);
      src.stop(t + o.dur + 0.05);
    }
    cur = { src: src, g: g, kind: o.kind || '' };
    return true;
  }

  /* ---------------- 試合の中で ---------------- */
  const CAP = { slow: 6, normal: 4, fast: 1.8 };
  function on() { return App.sub.pen.music !== false && App.sub.pen.speed !== 'turbo' && !(FX && FX.isMuted()); }
  function playerOf(pb, pid) { return pb && pb.ctx ? pb.ctx.players[pid] : (App.world && App.world.players[pid]); }
  function clipOf(p, slot) {
    if (!p) return null;
    if (p._songs) return p._songs[slot] || null;
    return App.songs.get(p._orig || p.id, slot);
  }
  function keyOf(p, slot) { return (p._songs ? 'snap:' + (p.id) : (p._orig || p.id)) + ':' + slot; }
  App.music = {
    // 打席に向かうとき：登場曲。そのぶん1球目を待つ（ミリ秒を返す）
    atBat: function (pb, ev) {
      if (!on() || App.view !== (pb.view || 'pennant')) return 0;
      const p = playerOf(pb, ev.bat), clip = clipOf(p, 'in');
      if (!clip) return 0;
      const dur = Math.min(clip.len, CAP[App.sub.pen.speed] || 4);
      if (!play(bufferOf(clip, keyOf(p, 'in')), { dur: dur, vol: 0.9, kind: 'in' })) return 0;
      pb._walk = true;
      return Math.round(dur * 1000);
    },
    // 1球目から：応援歌（くり返し）
    cheer: function (pb, ev) {
      if (!on() || App.view !== (pb.view || 'pennant')) return;
      const p = playerOf(pb, ev.bat), clip = clipOf(p, 'ch');
      if (!clip) return;
      play(bufferOf(clip, keyOf(p, 'ch')), { loop: true, vol: 0.6, fadeIn: 0.5, kind: 'ch' });
    },
    paEnd: function () { if (cur && cur.kind === 'ch') stop(0.7); },
    pitcherIn: function (pb, pid) {
      if (!on() || App.view !== (pb.view || 'pennant')) return;
      const p = playerOf(pb, pid), clip = clipOf(p, 'in');
      if (clip) play(bufferOf(clip, keyOf(p, 'in')), { dur: Math.min(clip.len, (CAP[App.sub.pen.speed] || 4) + 1), vol: 0.9, kind: 'in' });
    },
    stop: function () { stop(0.3); },
    preview: function (clip) { play(bufferOf(clip, null), { dur: clip.len, vol: 0.9, kind: 'pv' }); },
    // 読み上げのあいだは曲を小さく（on=true）、終わったら戻す
    duck: function (on) {
      const ac = audio(); if (!ac || !duckG) return;
      try { const t = ac.currentTime; duckG.gain.cancelScheduledValues(t); duckG.gain.setTargetAtTime(on ? 0.25 : 1, t, on ? 0.06 : 0.25); } catch (e) { /* noop */ }
    }
  };
  // 画面を移ったら止める
  const go0 = App.go;
  App.go = function (v) { if (v !== App.view) App.music.stop(); return go0.apply(this, arguments); };

  /* =========================================================
     登場曲・応援歌の設定画面
     ========================================================= */
  let ED = null; // { pid, slot, buf, name, start, len }
  function fmt(t) { t = Math.max(0, t); return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); }
  function slotHtml(pid, s) {
    const c = App.songs.get(pid, s[0]);
    return '<section class="song-slot"><div class="ss-head"><b>' + s[1] + '</b><span class="small muted">' + s[2] + '</span></div>' +
      (c ? '<div class="ss-cur"><span class="ss-note">♪</span><span class="ss-name">' + esc(c.name || s[1]) + '</span><span class="small muted">' + c.len + '秒</span>' +
        '<button class="btn small" data-act="songPlay" data-id="' + pid + '" data-slot="' + s[0] + '">▶ 試聴</button><button class="btn small danger" data-act="songDel" data-id="' + pid + '" data-slot="' + s[0] + '">外す</button></div>'
        : '<div class="small muted">まだ設定していません</div>') +
      '<label class="btn small file-btn">' + (c ? '別の曲にする' : '曲を選ぶ') + '<input type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac" data-change="songFile" data-id="' + pid + '" data-slot="' + s[0] + '"></label></section>';
  }
  App.songEditor = function (pid) {
    const w = App.world, p = w.players[pid]; if (!p) return;
    App.music.stop();
    ED = null;
    App.modal('<div class="stack song-ed"><p class="small muted" style="margin:0">好きな曲（mp3・m4a・wav など）を読み込んで、流したい部分を最長20秒まで選びます。曲はこの端末に保存され、外には送信されません。</p>' +
      SLOTS.map(function (s) { return slotHtml(pid, s); }).join('') +
      '<div id="song-trim" hidden></div>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn" data-act="player" data-id="' + pid + '">選手データに戻る</button></div></div>',
    { title: esc(p.name) + 'の登場曲・応援歌', onClose: function () { App.music.stop(); ED = null; } });
  };
  function trimHtml() {
    const dur = ED.buf.duration;
    return '<div class="trim"><div class="tr-head"><b>' + (ED.slot === 'in' ? '登場曲' : '応援歌') + '：</b><span class="tr-name">' + esc(ED.name) + '</span><span class="small muted">（曲の長さ ' + fmt(dur) + '）</span></div>' +
      '<canvas id="tr-wave" width="640" height="84" aria-label="曲の波形。明るい部分が使う範囲"></canvas>' +
      '<label class="fld">使いはじめる位置 <span id="tr-pos" class="led">' + fmt(ED.start) + '</span><input type="range" id="tr-start" min="0" max="' + Math.max(0, dur - ED.len).toFixed(1) + '" step="0.1" value="' + ED.start + '"></label>' +
      '<div class="fld">長さ<div class="opts" id="tr-lens">' + LENS.map(function (l) { return '<button class="opt' + (ED.len === l ? ' on' : '') + '" data-act="songLen" data-v="' + l + '"' + (l > dur + 0.5 ? ' disabled' : '') + '>' + l + '秒</button>'; }).join('') + '</div></div>' +
      '<div class="row"><button class="btn" data-act="songTry">▶ この範囲を試聴</button><button class="btn" data-act="songStop">■ 止める</button><button class="btn primary" data-act="songSave">この部分で保存</button><button class="btn" data-act="songCancel">やめる</button></div></div>';
  }
  function drawWave() {
    const cv = $('#tr-wave'); if (!cv || !ED) return;
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, d = ED.buf.getChannelData(0), dur = ED.buf.duration;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0a1510'; ctx.fillRect(0, 0, W, H);
    const s0 = ED.start / dur * W, s1 = Math.min(W, (ED.start + ED.len) / dur * W);
    ctx.fillStyle = 'rgba(255, 181, 46, .16)'; ctx.fillRect(s0, 0, s1 - s0, H);
    const per = Math.max(1, Math.floor(d.length / W));
    for (let x = 0; x < W; x++) {
      let mx = 0;
      for (let i = x * per, e = Math.min(d.length, i + per); i < e; i += 8) { const v = Math.abs(d[i]); if (v > mx) mx = v; }
      const h = Math.max(1, mx * (H - 8));
      ctx.fillStyle = x >= s0 && x <= s1 ? '#ffb52e' : '#3f6352';
      ctx.fillRect(x, (H - h) / 2, 1, h);
    }
    ctx.strokeStyle = '#ffb52e'; ctx.lineWidth = 2; ctx.strokeRect(s0 + 1, 1, s1 - s0 - 2, H - 2);
  }
  function showTrim() {
    const box = $('#song-trim'); if (!box || !ED) return;
    box.hidden = false; box.innerHTML = trimHtml();
    drawWave();
    const r = $('#tr-start');
    if (r) r.addEventListener('input', function () { ED.start = Number(r.value); const pos = $('#tr-pos'); if (pos) pos.textContent = fmt(ED.start); drawWave(); });
    box.scrollIntoView({ block: 'nearest' });
  }
  // 読み込んだ曲の中で、いちばん盛り上がる（音が大きい）あたりを最初の位置にする
  function loudest(buf, len) {
    const d = buf.getChannelData(0), sr = buf.sampleRate, win = Math.floor(sr * len), stepN = Math.floor(sr * 0.5);
    if (d.length <= win) return 0;
    let best = 0, bv = -1;
    for (let s = 0; s + win <= d.length; s += stepN) {
      let e = 0;
      for (let i = s; i < s + win; i += 64) e += d[i] * d[i];
      if (e > bv) { bv = e; best = s; }
    }
    return Math.round(best / sr * 10) / 10;
  }
  A.songFile = function (el) {
    const f = el.files && el.files[0]; if (!f) return;
    el.value = '';
    const pid = el.dataset.id, slot = el.dataset.slot;
    if (f.size > 40 * 1024 * 1024) { App.toast('ファイルが大きすぎます（40MBまで）'); return; }
    const ac = audio();
    if (!ac) { App.toast(FX && FX.isMuted() ? '音がOFFになっています。上の「音OFF」を押してONにしてください' : 'このブラウザでは音声を扱えません'); return; }
    App.toast('曲を読み込んでいます…');
    f.arrayBuffer().then(function (ab) {
      return new Promise(function (resolve, reject) {
        try { const p = ac.decodeAudioData(ab, resolve, reject); if (p && p.then) p.then(resolve, reject); } catch (e) { reject(e); }
      });
    }).then(function (buf) {
      const len = Math.min(12, Math.floor(buf.duration));
      if (len < 1) { App.toast('曲が短すぎます'); return; }
      ED = { pid: pid, slot: slot, buf: buf, name: f.name.replace(/\.[^.]+$/, '').slice(0, 40), len: LENS.filter(function (l) { return l <= buf.duration + 0.5; }).pop() >= 12 ? 12 : Math.max(1, len), start: 0 };
      ED.start = loudest(buf, ED.len);
      showTrim();
    }, function () { App.toast('この曲は読み込めませんでした（mp3・m4a・wav などでお試しください）'); });
  };
  A.songLen = function (el) {
    if (!ED) return;
    ED.len = Number(el.dataset.v);
    ED.start = Math.min(ED.start, Math.max(0, ED.buf.duration - ED.len));
    showTrim();
  };
  A.songTry = function () { if (ED) play(ED.buf, { offset: ED.start, dur: ED.len, vol: 0.9, kind: 'pv' }); };
  A.songStop = function () { stop(0.2); };
  A.songCancel = function () { stop(0.2); ED = null; const b = $('#song-trim'); if (b) { b.hidden = true; b.innerHTML = ''; } };
  A.songPlay = function (el) { const c = App.songs.get(el.dataset.id, el.dataset.slot); if (c) App.music.preview(c); };
  A.songDel = function (el) {
    const pid = el.dataset.id, slot = el.dataset.slot;
    App.music.stop();
    App.songs.remove(pid, slot).then(function () { App.toast((slot === 'in' ? '登場曲' : '応援歌') + 'を外しました'); App.songEditor(pid); });
  };
  // 切り出し → モノラル22kHz → 音量をそろえる → フェード → ADPCM
  A.songSave = function () {
    if (!ED) return;
    stop(0.2);
    const e = ED, n = Math.ceil(e.len * RATE);
    const OAC = G.OfflineAudioContext || G.webkitOfflineAudioContext;
    if (!OAC) { App.toast('このブラウザでは曲を保存できません'); return; }
    App.toast('曲を保存しています…');
    let oc;
    try { oc = new OAC(1, n, RATE); } catch (x) { App.toast('このブラウザでは曲を保存できません'); return; }
    const src = oc.createBufferSource(); src.buffer = e.buf; src.connect(oc.destination); src.start(0, e.start, e.len);
    const done = function (out) {
      const d = out.getChannelData(0);
      let peak = 0; for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
      const gain = peak > 0.001 ? Math.min(4, 0.92 / peak) : 1;
      const fi = Math.floor(RATE * 0.04), fo = Math.floor(RATE * 0.35);
      for (let i = 0; i < d.length; i++) { let g = gain; if (i < fi) g *= i / fi; if (i > d.length - fo) g *= Math.max(0, (d.length - i) / fo); d[i] *= g; }
      const clip = { v: 1, codec: 'ima', rate: RATE, n: d.length, len: e.len, name: e.name, d: b64(encode(d)) };
      return App.songs.set(e.pid, e.slot, clip).then(function (ok) {
        if (ok === false) { App.toast('保存できませんでした（容量が足りない可能性があります）'); return; }
        App.toast((e.slot === 'in' ? '登場曲' : '応援歌') + 'を設定しました（' + Math.round(clip.d.length * 0.75 / 1024) + 'KB）');
        if (FX) FX.play('coin');
        App.songEditor(e.pid);
        App.music.preview(clip);
      });
    };
    const r = oc.startRendering();
    if (r && r.then) r.then(done, function () { App.toast('曲を保存できませんでした'); });
    else oc.oncomplete = function (ev) { done(ev.renderedBuffer); };
  };
  A.songEdit = function (el) { App.songEditor(el.dataset.id); };
  A.musicToggle = function () {
    App.sub.pen.music = App.sub.pen.music === false;
    try { localStorage.setItem('diamondSlot.music', App.sub.pen.music ? '1' : '0'); } catch (e) { /* noop */ }
    if (!App.sub.pen.music) App.music.stop();
    if (App.showSettings && document.getElementById('modal')) App.showSettings();
  };
  try { if (localStorage.getItem('diamondSlot.music') === '0') App.sub.pen.music = false; } catch (e) { /* noop */ }
})(window);
