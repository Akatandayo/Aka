/* =========================================================
   演出エンジン：効果音（WebAudio合成）・パーティクル・カットイン
   ========================================================= */
(function (G) {
  'use strict';
  const FX = G.FX = {};
  const RM = G.matchMedia && G.matchMedia('(prefers-reduced-motion: reduce)').matches;
  FX.reduced = RM;
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  FX.wait = wait;

  /* ---------------- 効果音 ---------------- */
  let muted = false;
  try { muted = localStorage.getItem('diamondSlot.mute') === '1'; } catch (e) { /* noop */ }
  let ac = null, master = null, noiseBuf = null;
  function ctx() {
    if (muted) return null;
    if (!ac) {
      const C = G.AudioContext || G.webkitAudioContext;
      if (!C) return null;
      try { ac = new C(); } catch (e) { return null; }
      master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') { try { ac.resume(); } catch (e) { /* noop */ } }
    return ac;
  }
  FX.isMuted = function () { return muted; };
  FX.audio = function () { return ctx(); }; // 登場曲・応援歌も同じ音の出口を使う（消音中は null）
  FX.setMuted = function (m) {
    muted = !!m;
    try { localStorage.setItem('diamondSlot.mute', muted ? '1' : '0'); } catch (e) { /* noop */ }
    if (muted && ac) { try { ac.suspend(); } catch (e) { /* noop */ } }
  };
  function tone(f, d, o) {
    o = o || {};
    const a = ctx(); if (!a) return;
    const t0 = a.currentTime + (o.at || 0);
    const osc = a.createOscillator(), g = a.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(f, t0);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t0 + d);
    const v = o.vol == null ? 0.08 : o.vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + (o.attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + d + 0.05);
  }
  function noise(d, o) {
    o = o || {};
    const a = ctx(); if (!a) return;
    const t0 = a.currentTime + (o.at || 0);
    const src = a.createBufferSource(); src.buffer = noiseBuf;
    const f = a.createBiquadFilter(); f.type = o.type || 'lowpass'; f.frequency.value = o.freq || 1000; f.Q.value = o.q || 0.8;
    const g = a.createGain();
    const v = o.vol == null ? 0.1 : o.vol;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + (o.swell ? d * 0.35 : 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0, Math.random()); src.stop(t0 + d + 0.05);
  }
  function seq(notes, o) {
    let t = (o && o.at) || 0;
    notes.forEach(function (n) {
      if (n[0]) {
        tone(n[0], n[1] * 1.1, { at: t, type: (o && o.type) || 'square', vol: (o && o.vol) || 0.07 });
        if (o && o.harm) tone(n[0] * 2, n[1], { at: t, type: 'triangle', vol: 0.03 });
      }
      t += n[1];
    });
  }
  const S = {
    tick: function () { tone(2200, 0.018, { vol: 0.02 }); },
    click: function () { tone(1400, 0.03, { vol: 0.05, type: 'triangle' }); },
    bet: function () { tone(880, 0.05, { vol: 0.06 }); tone(1320, 0.07, { at: 0.05, vol: 0.06 }); },
    lever: function () { noise(0.09, { vol: 0.22, freq: 1600 }); tone(110, 0.14, { type: 'sine', vol: 0.35, slide: 55 }); },
    stop: function () { tone(180, 0.05, { vol: 0.13 }); noise(0.035, { vol: 0.15, freq: 3200, type: 'highpass' }); },
    thud: function () { tone(70, 0.3, { type: 'sine', vol: 0.6, slide: 30 }); noise(0.15, { vol: 0.2, freq: 300 }); },
    reach: function () { for (let i = 0; i < 8; i++) tone(392 * Math.pow(2, i / 7), 0.08, { at: i * 0.07, vol: 0.06 }); },
    notice: function () { noise(0.25, { vol: 0.12, freq: 2400, type: 'bandpass', swell: true }); tone(1046, 0.12, { at: 0.08, vol: 0.06 }); tone(1568, 0.2, { at: 0.16, vol: 0.06 }); },
    peka: function () { tone(1568, 0.07, { type: 'sine', vol: 0.18 }); tone(2093, 0.35, { at: 0.06, type: 'sine', vol: 0.15 }); tone(3136, 0.25, { at: 0.12, type: 'sine', vol: 0.05 }); },
    coin: function () { tone(1319, 0.06, { vol: 0.06 }); tone(1760, 0.14, { at: 0.06, vol: 0.06 }); },
    win: function () { seq([[523, 0.08], [659, 0.08], [784, 0.08], [1047, 0.22]], { vol: 0.07 }); },
    big: function () {
      seq([[523, 0.1], [523, 0.1], [523, 0.1], [659, 0.3], [0, 0.05], [587, 0.1], [659, 0.1], [784, 0.5]], { vol: 0.08, harm: true });
      seq([[262, 0.3], [330, 0.3], [392, 0.35], [523, 0.5]], { type: 'sawtooth', vol: 0.03 });
    },
    gold: function () { for (let i = 0; i < 12; i++) tone(1046 * Math.pow(2, (i % 6) / 6), 0.1, { at: i * 0.045, type: 'sine', vol: 0.05 }); tone(2093, 0.6, { at: 0.55, type: 'triangle', vol: 0.06 }); },
    bad: function () { tone(220, 0.55, { type: 'sawtooth', vol: 0.1, slide: 60 }); noise(0.3, { vol: 0.15, freq: 500 }); },
    heart: function () { tone(55, 0.18, { type: 'sine', vol: 0.6, slide: 38 }); tone(52, 0.16, { at: 0.28, type: 'sine', vol: 0.45, slide: 36 }); },
    rush: function () { seq([[784, 0.07], [988, 0.07], [1175, 0.07], [1568, 0.07], [1175, 0.07], [1568, 0.25]], { vol: 0.06, harm: true }); },
    whoosh: function () { noise(0.35, { vol: 0.12, freq: 1800, type: 'bandpass', swell: true }); },
    drum: function () {
      for (let i = 0; i < 26; i++) noise(0.05, { at: i * 0.075, vol: 0.06 + i * 0.006, freq: 500 });
      noise(0.9, { at: 2.0, vol: 0.3, freq: 5000, type: 'highpass' }); tone(98, 0.5, { at: 2.0, type: 'sine', vol: 0.4 });
    },
    bat: function () { noise(0.05, { vol: 0.45, freq: 2600, type: 'highpass' }); tone(1100, 0.035, { type: 'triangle', vol: 0.16 }); },
    cheer: function () { noise(1.4, { vol: 0.12, freq: 1300, type: 'bandpass', swell: true, q: 0.4 }); },
    bigcheer: function () { noise(2.6, { vol: 0.22, freq: 1100, type: 'bandpass', swell: true, q: 0.3 }); noise(2.2, { at: 0.2, vol: 0.1, freq: 2600, type: 'bandpass', swell: true }); },
    groan: function () { noise(1.0, { vol: 0.1, freq: 400, type: 'lowpass', swell: true }); },
    strike: function () { tone(1600, 0.16, { type: 'sawtooth', vol: 0.04, slide: 400 }); noise(0.06, { vol: 0.12, freq: 3000, type: 'highpass' }); },
    jingle: function () { seq([[784, 0.12], [784, 0.12], [1047, 0.12], [1319, 0.24], [1175, 0.12], [1319, 0.5]], { vol: 0.07, harm: true }); },
    lose: function () { seq([[523, 0.2], [494, 0.2], [466, 0.2], [440, 0.6]], { type: 'triangle', vol: 0.08 }); },
    fanfare: function () { seq([[392, 0.12], [523, 0.12], [659, 0.12], [784, 0.3], [659, 0.12], [784, 0.6]], { vol: 0.08, harm: true }); seq([[196, 0.36], [262, 0.42], [330, 0.6]], { type: 'sawtooth', vol: 0.03 }); },
    slam: function () { noise(0.4, { vol: 0.35, freq: 900 }); tone(60, 0.4, { type: 'sine', vol: 0.5, slide: 35 }); }
  };
  FX.play = function (name) { try { if (S[name] && ctx()) S[name](); } catch (e) { /* noop */ } };
  FX.vibrate = function (p) { try { if (!muted && navigator.vibrate) navigator.vibrate(p); } catch (e) { /* noop */ } };

  /* ---------------- レイヤー ---------------- */
  function layer() {
    let l = document.getElementById('fx-layer');
    if (!l) { l = document.createElement('div'); l.id = 'fx-layer'; document.body.appendChild(l); }
    return l;
  }
  function el(html, cls) {
    const d = document.createElement('div');
    if (cls) d.className = cls;
    d.innerHTML = html;
    layer().appendChild(d);
    return d;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  FX.flash = function (color, dur) {
    if (RM) return;
    const d = el('', 'fx-flash');
    d.style.background = color || '#fff';
    d.style.animationDuration = (dur || 450) + 'ms';
    setTimeout(function () { d.remove(); }, (dur || 450) + 30);
  };
  FX.shake = function (power) {
    if (RM) return;
    const b = document.getElementById('view') || document.body;
    b.classList.remove('fx-shake', 'fx-shake2');
    void b.offsetWidth;
    b.classList.add(power > 1 ? 'fx-shake2' : 'fx-shake');
    setTimeout(function () { b.classList.remove('fx-shake', 'fx-shake2'); }, 650);
  };
  // 斜めの帯で流れるカットイン
  let activeCut = null;
  FX.cutin = function (text, o) {
    o = o || {};
    const pri = o.pri || 1;
    if (activeCut && activeCut.pri > pri) return wait(0);
    if (activeCut) activeCut.node.remove();
    const dur = o.dur || 1300;
    // o.face: 顔（似顔絵や写真のHTML）。o.who: 名前
    const faceH = o.face ? '<span class="ci-face img">' + o.face + '</span>' : (o.who ? '<span class="ci-face">' + esc(o.who.charAt(0)) + '</span>' : '');
    const who = (o.who || o.face) ? '<div class="ci-who">' + faceH + (o.who ? '<span>' + esc(o.who) + '</span>' : '') + '</div>' : '';
    const d = el('<div class="ci-band">' + who + '<div class="ci-text">' + esc(text) + '</div>' + (o.sub ? '<div class="ci-sub">' + esc(o.sub) + '</div>' : '') + '</div>', 'fx-cutin t-' + (o.theme || 'gold'));
    d.style.setProperty('--dur', dur + 'ms');
    const me = { node: d, pri: pri };
    activeCut = me;
    if (o.sound !== false) FX.play(o.sound || 'whoosh');
    return wait(dur).then(function () { d.remove(); if (activeCut === me) activeCut = null; });
  };
  // 中央に巨大文字
  FX.bigText = function (text, o) {
    o = o || {};
    const dur = o.dur || 1500;
    const d = el((o.face ? '<div class="bt-face">' + o.face + '</div>' : '') + '<div class="bt-text">' + esc(text) + '</div>' + (o.sub ? '<div class="bt-sub">' + esc(o.sub) + '</div>' : ''), 'fx-big t-' + (o.theme || 'gold'));
    d.style.setProperty('--dur', dur + 'ms');
    return wait(dur).then(function () { d.remove(); });
  };
  FX.stamp = function (text, o) {
    o = o || {};
    const dur = o.dur || 1200;
    const d = el('<div class="st-in">' + esc(text) + '</div>', 'fx-stamp t-' + (o.theme || 'red'));
    d.style.setProperty('--dur', dur + 'ms');
    if (o.sound !== false) FX.play('slam');
    return wait(dur).then(function () { d.remove(); });
  };
  FX.floatText = function (x, y, text, color, delay) {
    const d = el(esc(text), 'fx-float');
    d.style.left = x + 'px'; d.style.top = y + 'px';
    if (color) d.style.color = color;
    d.style.animationDelay = (delay || 0) + 'ms';
    setTimeout(function () { d.remove(); }, 1700 + (delay || 0));
  };
  // 特殊能力ゲットのカード（金は大きく、それ以外は小さく）
  const cardQueue = [];
  let cardBusy = false;
  FX.abilityCard = function (o) {
    return new Promise(function (resolve) {
      cardQueue.push({ o: o, resolve: resolve });
      if (!cardBusy) nextCard();
    });
  };
  function nextCard() {
    const it = cardQueue.shift();
    if (!it) { cardBusy = false; return; }
    cardBusy = true;
    const o = it.o;
    const gold = o.kind === 'g';
    const dur = o.dur || (gold ? 2600 : 1500);
    const d = el('<div class="ac-card k-' + o.kind + '"><div class="ac-label">' + esc(o.label) + '</div><div class="ac-name">' + esc(o.name) + '</div>' + (o.desc ? '<div class="ac-desc">' + esc(o.desc) + '</div>' : '') + (o.extra ? '<div class="ac-desc">' + esc(o.extra) + '</div>' : '') + '<div class="ac-shine"></div></div>', 'fx-acard' + (gold ? ' big' : ''));
    if (gold) {
      FX.play('gold'); FX.flash('#ffe27a', 500);
      const r = d.getBoundingClientRect();
      FX.sparkle(G.innerWidth / 2, G.innerHeight / 2, 60, ['#fff6c7', '#f5c542', '#ffe27a', '#ffffff']);
      void r;
    } else FX.play(o.kind === 'r' ? 'bad' : 'coin');
    let done = false;
    function close() { if (done) return; done = true; d.classList.add('out'); setTimeout(function () { d.remove(); it.resolve(); nextCard(); }, 260); }
    d.addEventListener('click', close);
    setTimeout(close, dur);
  }

  // タップで閉じるオーバーレイカード（ヒーローインタビュー、ラッシュ結果など）
  FX.overlay = function (html, o) {
    o = o || {};
    return new Promise(function (resolve) {
      const d = el('<div class="hero-card' + (o.cls ? ' ' + o.cls : '') + '">' + html + '<div class="hc-tap">タップで閉じる</div></div>', 'fx-hero');
      let done = false;
      function close() { if (done) return; done = true; d.remove(); resolve(); }
      d.addEventListener('click', close);
      setTimeout(close, o.dur || 4200);
    });
  };

  /* ---------------- パーティクル ---------------- */
  let cv = null, cx = null, parts = [], running = false, dpr = 1;
  function canvas() {
    if (cv) return true;
    cv = document.createElement('canvas'); cv.id = 'fx-canvas';
    document.body.appendChild(cv);
    cx = cv.getContext('2d');
    resize();
    G.addEventListener('resize', resize);
    return true;
  }
  function resize() { if (!cv) return; dpr = Math.min(2, G.devicePixelRatio || 1); cv.width = G.innerWidth * dpr; cv.height = G.innerHeight * dpr; }
  function run() {
    if (running) return;
    running = true;
    let last = performance.now();
    function frame(t) {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx.clearRect(0, 0, G.innerWidth, G.innerHeight);
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt;
        if (p.life <= 0) { parts.splice(i, 1); continue; }
        p.vy += p.g * dt; p.vx *= p.drag; p.vy *= p.drag;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        const a = Math.min(1, p.life / p.fade);
        cx.globalAlpha = a;
        cx.fillStyle = p.c;
        if (p.shape === 'rect') {
          cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.scale(1, Math.cos(p.rot * 2.3));
          cx.fillRect(-p.s, -p.s * 0.5, p.s * 2, p.s); cx.restore();
        } else if (p.shape === 'star') {
          cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot);
          cx.beginPath();
          for (let k = 0; k < 4; k++) { cx.lineTo(0, -p.s * 2); cx.rotate(Math.PI / 4); cx.lineTo(0, -p.s * 0.6); cx.rotate(Math.PI / 4); }
          cx.closePath(); cx.fill(); cx.restore();
        } else if (p.shape === 'coin') {
          cx.save(); cx.translate(p.x, p.y); cx.scale(Math.abs(Math.cos(p.rot)) + 0.15, 1);
          cx.beginPath(); cx.arc(0, 0, p.s, 0, Math.PI * 2); cx.fill();
          cx.fillStyle = '#fff6c7'; cx.beginPath(); cx.arc(-p.s * 0.3, -p.s * 0.3, p.s * 0.35, 0, Math.PI * 2); cx.fill(); cx.restore();
        } else {
          cx.beginPath(); cx.arc(p.x, p.y, p.s, 0, Math.PI * 2); cx.fill();
        }
      }
      cx.globalAlpha = 1;
      if (parts.length) requestAnimationFrame(frame);
      else { running = false; cx.clearRect(0, 0, G.innerWidth, G.innerHeight); }
    }
    requestAnimationFrame(frame);
  }
  function add(p) { parts.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, g: 600, drag: 0.99, rot: 0, vr: 0, s: 4, life: 2, fade: 0.6, c: '#fff', shape: 'dot' }, p)); }
  const CONF = ['#ffb52e', '#ff5a5f', '#3f8cff', '#3dbb6c', '#f5c542', '#ff6fd8', '#ffffff'];
  FX.confetti = function (o) {
    o = o || {};
    if (!canvas()) return;
    const n = RM ? 30 : (o.n || 140);
    const cols = o.colors || CONF;
    for (let i = 0; i < n; i++) {
      const fromL = o.x == null ? (i % 2 === 0) : null;
      const x = o.x != null ? o.x : (fromL ? -10 : G.innerWidth + 10);
      const y = o.y != null ? o.y : G.innerHeight * 0.55;
      const ang = o.x != null ? (-Math.PI / 2 + (Math.random() - 0.5) * 2.2) : (fromL ? -Math.PI / 3 - Math.random() * 0.5 : -Math.PI * 2 / 3 + Math.random() * 0.5);
      const sp = 380 + Math.random() * 620;
      add({ x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, g: 520, drag: 0.985, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, s: 3 + Math.random() * 4, life: 2.4 + Math.random() * 1.2, fade: 0.8, c: cols[i % cols.length], shape: 'rect' });
    }
    run();
  };
  FX.sparkle = function (x, y, n, cols) {
    if (!canvas()) return;
    cols = cols || ['#fff', '#ffe27a', '#f5c542'];
    n = RM ? Math.min(12, n) : n;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 380;
      add({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 120, drag: 0.96, s: 2 + Math.random() * 3, life: 0.9 + Math.random() * 0.8, fade: 0.5, c: cols[i % cols.length], shape: 'star', vr: (Math.random() - 0.5) * 8 });
    }
    run();
  };
  FX.coins = function (x, y, n) {
    if (!canvas()) return;
    n = RM ? 8 : (n || 24);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, sp = 260 + Math.random() * 420;
      add({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 900, drag: 0.995, s: 6 + Math.random() * 3, life: 1.6, fade: 0.4, c: '#f5c542', shape: 'coin', rot: Math.random() * 3, vr: 8 + Math.random() * 8 });
    }
    run();
  };
  FX.burst = function (x, y, cols, n) {
    if (!canvas()) return;
    n = RM ? 16 : (n || 70);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, sp = 160 + Math.random() * 120;
      add({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 140, drag: 0.97, s: 2.2, life: 1.3 + Math.random() * 0.4, fade: 0.6, c: cols[i % cols.length], shape: 'dot' });
    }
    run();
  };
  FX.fireworks = function (count, cols) {
    count = RM ? 2 : (count || 6);
    const palettes = cols ? [cols] : [['#ff5a5f', '#ffe27a', '#fff'], ['#3f8cff', '#9ec8ff', '#fff'], ['#3dbb6c', '#b6f08a', '#fff'], ['#ff6fd8', '#ffd1f2', '#fff'], ['#ffb52e', '#fff6c7', '#fff']];
    for (let i = 0; i < count; i++) {
      setTimeout(function () {
        const x = G.innerWidth * (0.15 + Math.random() * 0.7), y = G.innerHeight * (0.12 + Math.random() * 0.35);
        FX.burst(x, y, palettes[i % palettes.length], 80);
        FX.play('slam');
      }, i * 260 + Math.random() * 120);
    }
  };
  FX.centerOf = function (node) {
    if (!node) return { x: G.innerWidth / 2, y: G.innerHeight / 2 };
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
})(window);
