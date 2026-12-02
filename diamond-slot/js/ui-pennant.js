/* =========================================================
   UI：ペナント（オート試合のリアルタイム表示）
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, L = G.DS_LEAGUE, App = G.App, A = App.actions;
  const esc = DS.esc, $ = App.$;
  const PS = App.sub.pen;
  PS.speed = PS.speed || 'normal';
  PS.autoNext = PS.autoNext || false;
  try { if (localStorage.getItem('diamondSlot.intro') === '0') PS.intro = false; } catch (e) { /* noop */ }
  const SPEED = { slow: 1500, normal: 750, fast: 260, turbo: 45 };
  const SPEED_NAME = { slow: 'じっくり', normal: 'ふつう', fast: 'はやい', turbo: '爆速' };

  function W() { return App.world; }
  function team(id) { return L.teamById(W(), id); }
  function sn(p) { return DS.surname(p.name); }
  // 対戦モードでは pb.ctx（選手・球団の表）から引く。ペナントでは world から
  function PL(pb, id) { return pb && pb.ctx ? pb.ctx.players[id] : W().players[id]; }
  function TM(pb, id) { return pb && pb.ctx ? pb.ctx.teams[id] : team(id); }
  function teamIdOf(pb, pid) { if (pb && pb.ctx) return pb.ctx.teamOf[pid]; const t = L.teamOfPlayer(W(), pid); return t ? t.id : null; }
  function faceOf(pid, pb) { const p = pid && PL(pb, pid); return p ? App.avatar(p) : ''; }
  const FX = G.FX;
  // 演出の強さ（爆速は最小限）
  function lvl() { return PS.speed === 'turbo' ? 0 : PS.speed === 'fast' ? 1 : 2; }

  /* ---------- 球場ビュー ---------- */
  const FP = { P: [120, 132], C: [120, 167], '1B': [150, 124], '2B': [136, 108], SS: [104, 108], '3B': [90, 124], LF: [70, 80], CF: [120, 60], RF: [170, 80], LC: [92, 66], RC: [148, 66], LL: [54, 98], RL: [186, 98] };
  const HRP = { LF: [34, 42], LC: [66, 22], CF: [120, 10], RC: [174, 22], RF: [206, 42] };
  const BASES = [[148, 130], [120, 102], [92, 130]];
  function fieldHtml() {
    const fielders = ['P', 'C', '1B', '2B', 'SS', '3B', 'LF', 'CF', 'RF'].map(function (k) { return '<circle class="f-man" cx="' + FP[k][0] + '" cy="' + FP[k][1] + '" r="3.2"/>'; }).join('');
    const bases = BASES.map(function (b, i) { return '<rect class="f-base" x="' + (b[0] - 3.5) + '" y="' + (b[1] - 3.5) + '" width="7" height="7" transform="rotate(45 ' + b[0] + ' ' + b[1] + ')"/><circle class="f-run" id="f-run' + i + '" cx="' + b[0] + '" cy="' + (b[1] - 7) + '" r="5.5"/>'; }).join('');
    return '<div class="field-box"><svg id="field-svg" viewBox="0 0 240 178" role="img" aria-label="球場">' +
      '<defs><radialGradient id="g-grass" cx="50%" cy="90%" r="85%"><stop offset="0" stop-color="#3a9a5c"/><stop offset="1" stop-color="#1f6a3d"/></radialGradient></defs>' +
      '<rect x="0" y="0" width="240" height="178" fill="#07140d"/>' +
      '<path d="M120,160 L33,73 A123,123 0 0 1 207,73 Z" fill="#6a4a30"/>' +
      '<path d="M120,160 L37,77 A117,117 0 0 1 203,77 Z" fill="url(#g-grass)"/>' +
      '<path class="f-stripes" d="M120,160 L37,77 A117,117 0 0 1 203,77 Z"/>' +
      '<path d="M120,162 L80,122 A57,57 0 0 1 160,122 Z" fill="#b97a4f"/>' +
      '<polygon points="120,152 142,130 120,108 98,130" fill="#2f8a50"/>' +
      '<circle cx="120" cy="131" r="5" fill="#b97a4f"/>' +
      '<line x1="120" y1="160" x2="33" y2="73" class="f-line"/><line x1="120" y1="160" x2="207" y2="73" class="f-line"/>' +
      '<path d="M33,73 A123,123 0 0 1 207,73" class="f-fence"/>' +
      '<polygon points="116,158 124,158 124,161 120,164 116,161" fill="#fff"/>' +
      bases + '<g id="f-men">' + fielders + '</g>' +
      '<path id="f-trail" class="f-trail" d="M120,158"/>' +
      '<circle id="f-ball" class="f-ball" cx="120" cy="158" r="0"/>' +
      '<text id="f-label" class="f-label" x="120" y="150"></text>' +
      '</svg></div>';
  }
  function setBases(mask, color) {
    for (let i = 0; i < 3; i++) {
      const c = $('#f-run' + i); if (!c) continue;
      const on = !!(mask & (1 << i));
      c.classList.toggle('on', on);
      if (color) c.style.fill = color;
    }
  }
  function setFielders(color) { const g = $('#f-men'); if (g) g.style.fill = color; }
  function fieldSync(pb) {
    if (!pb || !$('#field-svg')) return;
    const cur = pb.cur || { b: 0, half: 0 };
    const bat = cur.half || 0;
    setBases(pb.finished ? 0 : cur.b, pb.colors[bat]);
    setFielders(pb.colors[1 - bat]);
  }
  function targetOf(ev) {
    if (ev.bk === 'HR') return HRP[ev.dir] || HRP.CF;
    let p = FP[ev.dir] || FP.CF;
    const deep = function (q, k) { return [120 + (q[0] - 120) * k, 158 + (q[1] - 158) * k]; };
    if (ev.bk === '2B' || ev.bk === '3B') p = deep(p, 1.17);
    else if (ev.bk === '1B' && !ev.inf && ['LF', 'CF', 'RF'].indexOf(ev.dir) >= 0) p = deep(p, 0.82);
    return p;
  }
  function arcOf(ev) {
    return { HR: 75, FO: 46, SF: 46, '2B': 24, '3B': 28, '1B': ev.inf ? 0 : 10, LO: 6 }[ev.bk] || 0;
  }
  function label(text, x, y, cls) {
    const t = $('#f-label'); if (!t) return;
    t.textContent = text; t.setAttribute('x', x); t.setAttribute('y', Math.max(14, y - 8));
    t.setAttribute('class', 'f-label show ' + (cls || ''));
    void t.getBoundingClientRect();
  }
  function animateBall(ev, dur, done) {
    const ball = $('#f-ball'), trail = $('#f-trail');
    if (!ball || !trail) { if (done) done(); return; }
    const s = [120, 156], e = targetOf(ev), h = arcOf(ev);
    const c = [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2 - h * 1.6];
    trail.setAttribute('d', 'M' + s + ' Q' + c + ' ' + e);
    const kind = ev.bk === 'HR' ? 'hr' : ev.hit ? 'hit' : 'out';
    trail.setAttribute('class', 'f-trail ' + kind);
    let len = 200;
    try { len = trail.getTotalLength(); } catch (x) { /* noop */ }
    trail.style.transition = 'none'; trail.style.strokeDasharray = len; trail.style.strokeDashoffset = len;
    void trail.getBoundingClientRect();
    trail.style.transition = 'stroke-dashoffset ' + dur + 'ms linear';
    trail.style.strokeDashoffset = 0;
    const t0 = performance.now();
    $('#f-label') && $('#f-label').setAttribute('class', 'f-label');
    function frame(now) {
      const t = Math.min(1, (now - t0) / dur);
      const x = (1 - t) * (1 - t) * s[0] + 2 * (1 - t) * t * c[0] + t * t * e[0];
      const y = (1 - t) * (1 - t) * s[1] + 2 * (1 - t) * t * c[1] + t * t * e[1];
      ball.setAttribute('cx', x.toFixed(1)); ball.setAttribute('cy', y.toFixed(1));
      ball.setAttribute('r', (2.6 + Math.sin(Math.PI * t) * h / 22).toFixed(2));
      if (t < 1) requestAnimationFrame(frame);
      else {
        const txt = ev.bk === 'HR' ? 'HOME RUN' : ev.bk === 'E' ? 'ERROR' : ev.bk === 'DP' ? 'DOUBLE PLAY' : ev.bk === 'SF' ? 'SAC FLY' : ev.bk === 'SH' ? 'BUNT' : ev.hit ? ({ '1B': 'HIT', '2B': 'TWO BASE', '3B': 'THREE BASE' }[ev.bk] || 'HIT') : 'OUT';
        label(txt, e[0], e[1], kind);
        if (ev.bk === 'HR') FX.burst && (function () { const svg = $('#field-svg'); if (!svg) return; const r = svg.getBoundingClientRect(); FX.burst(r.left + e[0] / 240 * r.width, r.top + e[1] / 178 * r.height, ['#ffe27a', '#fff', '#ff6fd8'], 40); })();
        if (done) done();
      }
    }
    requestAnimationFrame(frame);
  }

  /* ---------- 進行 ---------- */
  function stopTimers(pb) {
    pb = pb || App.pb;
    if (!pb) return;
    clearTimeout(pb.timer); clearTimeout(pb.nextTimer);
    pb.timer = null; pb.nextTimer = null;
  }
  App.pbStop = function () { stopTimers(); App.pb = null; };
  function startDay(play) {
    const w = W();
    stopTimers();
    if (w.season.phase === 'done') { App.pb = null; renderView(); return; }
    // オールスターを見ずに進むときは結果だけ記録
    if (App.allStar && App.allStar.pending(w)) App.allStar.quickAnnounce();
    const results = L.simulateDay(w);
    if (!results.length) { L.endDay(w); App.save(); renderView(); return; }
    const ut = App.userTeam();
    let fi = results.findIndex(function (r) { return r.home === ut.id || r.away === ut.id; });
    if (fi < 0) fi = 0;
    App.pb = {
      results: results, fi: fi, ev: 0, applied: [], box: {}, line: [[], []], hits: [0, 0], errs: [0, 0], log: [],
      playing: !!play, finished: false, cur: null, day: w.season.day, phase: w.season.phase, date: L.dateOf(w, w.season.day), timer: null, tick: 0
    };
    const fr = results[fi];
    App.pb.userSide = fr.away === ut.id ? 0 : fr.home === ut.id ? 1 : null;
    App.pb.colors = [team(fr.away).color, team(fr.home).color];
    renderView();
    const pb = App.pb;
    if (play) introThen(pb, function () { schedule(400, pb); });
  }
  // スタメン発表（じっくり・ふつうのとき）→ プレイボール
  function introThen(pb, fn) {
    const res = pb.results[pb.fi];
    const go = function () { if (!pb.dead && pb.playing && !pb.finished && pb.ev === 0) fn(); };
    if (lvl() < 2 || PS.intro === false || !res.sides || App.view !== (pb.view || 'pennant')) { go(); return; }
    const w = W(), st = w.season;
    const title = pb.ctx ? (pb.title || pb.tag || '対戦') : (st.phase === 'series' ? '優勝決定シリーズ 第' + (st.series.games.length + 1) + '戦' : st.day === 0 ? '開幕戦' : '第' + (st.day + 1) + '戦　' + pb.date);
    App.lineupIntro(res.sides, {
      title: title, dh: pb.ctx ? pb.ctx.dh : st.dh, dur: PS.speed === 'slow' ? 6500 : 4600,
      team: function (tid) { return TM(pb, tid); },
      stat: pb.ctx ? pb.ctx.stat : function (p) { const x = st.stats[p.id] || {}; return x.AB ? DS.fmtAvg(x.H || 0, x.AB) + ' ' + (x.HR || 0) + '本' : ''; },
      pstat: pb.ctx ? pb.ctx.pstat : function (p) { const x = st.stats[p.id] || {}; return x.OUT ? (x.W || 0) + '勝' + (x.L || 0) + '敗 ' + DS.fmtERA(x.ER || 0, x.OUT) : p.velo + 'km'; }
    }).then(go);
  }
  function schedule(ms, pb) {
    pb = pb || App.pb; if (!pb) return;
    clearTimeout(pb.timer);
    pb.timer = setTimeout(function () { tick(pb); }, ms);
  }
  function applyEvent(pb, ev) {
    const w = W();
    if (!pb.ctx) L.applyDeltas(w, ev.d); // 対戦モードはペナントの成績に入れない
    for (let i = 0; i < ev.d.length; i++) {
      const x = ev.d[i];
      if (!pb.ctx) pb.applied.push(x);
      if (!pb.box[x[0]]) pb.box[x[0]] = {};
      pb.box[x[0]][x[1]] = (pb.box[x[0]][x[1]] || 0) + x[2];
      if (x[1] === 'E' && ev.side != null) pb.errs[1 - ev.side] += x[2];
    }
    if (ev.t === 'inn') pb.line[ev.side][ev.inn - 1] = pb.line[ev.side][ev.inn - 1] || 0;
    if (ev.runs && ev.side != null) pb.line[ev.side][ev.inn - 1] = (pb.line[ev.side][ev.inn - 1] || 0) + ev.runs;
    if (ev.hit && ev.side != null) pb.hits[ev.side]++;
    if (ev.t !== 'sub' || ev.text) pb.cur = ev;
    if (ev.bat) pb.lastBat = ev.bat;
    if (ev.pit) pb.lastPit = ev.pit;
    if (ev.t === 'sub' && ev.d.length && ev.d[0][1] === 'pG') pb.lastPit = ev.d[0][0];
    if (ev.text) pb.log.unshift(lineHtml(ev));
    if (pb.log.length > 220) pb.log.length = 220;
  }
  /* ---------- 1球ごとの表示 ----------
     試合結果は1打席ずつ決まる。その打席の球数（エンジンの NP）と結果に合うように、
     ボール・ストライク・ファウルの並びと最後の1球を作って、1球ずつ見せる（成績は変わらない） */
  const PITCH_MS = { slow: 1050, normal: 560, fast: 190 };
  // PS.pitch … true：全打席 / 'key'：見どころの打席だけ / false：打席ごと
  try { const pv = localStorage.getItem('diamondSlot.pitch'); if (pv === '0') PS.pitch = false; else if (pv === 'key') PS.pitch = 'key'; } catch (e) { /* noop */ }
  function pitchMode() { return PS.pitch !== false && PS.speed !== 'turbo'; }
  // 見どころ：打席に入る前の状況だけで決める（結果は見ないので、ネタバレにならない）
  function keyPA(ev) {
    const si = ev.side; if (si == null) return false;
    const inn = ev.inn || 1, pre = ev.pre || 0;
    const s = ev.s || [0, 0], before = [s[0], s[1]];
    before[si] -= (ev.runs || 0);
    const lead = before[si] - before[1 - si]; // 攻撃側から見た点差
    if (pre & 6) return true;                                   // 得点圏に走者（チャンス・ピンチ）
    if (inn >= 7 && Math.abs(lead) <= 2) return true;           // 終盤の接戦
    if (inn >= 9 && lead < 0 && lead >= -3) return true;        // 最終回の反撃
    if (inn === 1 && ev.half === 0 && !(ev.preOuts || 0) && !pre && before[0] === 0) return true; // 試合開始の先頭打者
    return false;
  }
  function pitchFor(ev) { return pitchMode() && (PS.pitch !== 'key' || keyPA(ev)); }
  App.keyPA = keyPA;
  const PITCH_BY_NAME = {};
  Object.keys(DS.PITCHES).forEach(function (k) { PITCH_BY_NAME[DS.PITCHES[k].n] = k; });
  function npOf(ev) { for (let i = 0; i < ev.d.length; i++) if (ev.d[i][1] === 'NP') return ev.d[i][2]; return 3; }
  function pickKind(pit) {
    const ps = (pit && pit.pitches) || [];
    if (!ps.length || Math.random() < 0.45) return null; // null = ストレート
    return DS.wpick(ps, function (x) { return x.lv + 1; }).k;
  }
  function kmhOf(pit, k) {
    const v = (pit && pit.velo) || 140;
    if (!k) return Math.round(v - DS.ri(0, 4));
    const P = DS.PITCHES[k];
    const f = P.slow ? 0.79 : P.dir === 'S2' ? 0.97 : k === 'cutter' ? 0.95 : P.dir === 'R' ? 0.9 : P.dir === 'D' ? 0.89 : 0.91;
    return Math.round(v * f + DS.ri(-2, 2));
  }
  // コース（0〜1がストライクゾーン。横は投手側から見た向き）
  function spot(type, bat) {
    const r = Math.random;
    if (type === 'in') return { x: 0.1 + r() * 0.8, y: 0.1 + r() * 0.8 };
    if (type === 'edge') { const e = r() < 0.5 ? 0.03 + r() * 0.12 : 0.85 + r() * 0.12; return r() < 0.5 ? { x: e, y: 0.1 + r() * 0.8 } : { x: 0.1 + r() * 0.8, y: e }; }
    if (type === 'chase') return r() < 0.6 ? { x: 0.2 + r() * 0.6, y: 1.06 + r() * 0.22 } : { x: r() < 0.5 ? -0.08 - r() * 0.2 : 1.08 + r() * 0.2, y: 0.4 + r() * 0.6 };
    if (type === 'hbp') { const lefty = bat && (bat.bats === 'L'); return { x: lefty ? 1.42 : -0.42, y: 0.2 + r() * 0.5 }; }
    // ボール
    const k = r();
    if (k < 0.35) return { x: 0.1 + r() * 0.8, y: 1.08 + r() * 0.28 };
    if (k < 0.5) return { x: 0.1 + r() * 0.8, y: -0.08 - r() * 0.2 };
    return { x: r() < 0.5 ? -0.1 - r() * 0.3 : 1.1 + r() * 0.3, y: 0.05 + r() * 1.0 };
  }
  function makePitches(pb, ev) {
    const pit = PL(pb, ev.pit), bat = PL(pb, ev.bat);
    const bk = ev.bk, isK = bk === 'K', isBB = bk === 'BB', isHBP = bk === 'HBP';
    let n = Math.max(1, Math.round(npOf(ev)));
    if (isK) n = Math.max(n, 3);
    if (isBB) n = Math.max(n, 4);
    if (bk === 'SH') n = Math.min(n, 4);
    let B = isBB ? 3 : 0, S = isK ? 2 : 0, F = 0, extra = n - 1 - B - S;
    while (extra-- > 0) {
      const canB = !isBB && B < 3, canS = !isK && S < 2;
      if (canB && (Math.random() < 0.5 || !canS)) B++; else if (canS) S++; else F++;
    }
    const seq = [];
    for (let i = 0; i < B; i++) seq.push('b');
    for (let i = 0; i < S; i++) seq.push('s');
    DS.shuffle(seq);
    if (F) { // ファウルは2ストライクになってから
      let second = -1, c = 0;
      seq.forEach(function (t, i) { if (t === 's' && ++c === 2 && second < 0) second = i; });
      for (let i = 0; i < F; i++) seq.splice(second + 1 + Math.floor(Math.random() * (seq.length - second)), 0, 'f');
    }
    const out = [];
    let b = 0, st = 0;
    seq.forEach(function (t) {
      const k = pickKind(pit);
      if (t === 'b') { out.push({ r: 'ball', k: k, kmh: kmhOf(pit, k), at: spot('ball', bat), b: b, s: st }); b++; return; }
      if (t === 'f') { out.push({ r: 'foul', k: k, kmh: kmhOf(pit, k), at: spot(Math.random() < 0.7 ? 'in' : 'chase', bat), b: b, s: st }); return; }
      const x = Math.random();
      const rr = x < 0.38 ? 'called' : x < 0.66 ? 'swing' : 'foul';
      out.push({ r: rr, k: k, kmh: kmhOf(pit, k), at: spot(rr === 'called' ? 'edge' : rr === 'swing' ? (Math.random() < 0.4 ? 'chase' : 'in') : 'in', bat), b: b, s: st });
      st++;
    });
    // 最後の1球（三振は実況に出た球種に合わせる）
    let fk = pickKind(pit), fkmh = null, fr = 'play';
    if (isK) {
      const m = /(\d+)km\/hのストレート/.exec(ev.text || '');
      if (m) { fk = null; fkmh = Number(m[1]); }
      else { Object.keys(PITCH_BY_NAME).forEach(function (nm) { if ((ev.text || '').indexOf(nm + 'で') >= 0) fk = PITCH_BY_NAME[nm]; }); }
      fr = /見逃し三振/.test(ev.text || '') ? 'kl' : 'ks';
    } else if (isBB) fr = 'bb'; else if (isHBP) fr = 'hbp';
    out.push({ r: fr, k: fk, kmh: fkmh || kmhOf(pit, fk), at: spot(fr === 'kl' ? 'edge' : fr === 'ks' ? (Math.random() < 0.45 ? 'chase' : 'in') : fr === 'bb' ? 'ball' : fr === 'hbp' ? 'hbp' : 'in', bat), b: b, s: st, last: true });
    return out;
  }
  const PR_LABEL = { ball: 'ボール', called: '見逃し ストライク', swing: '空振り ストライク', foul: 'ファウル', ks: '空振り三振', kl: '見逃し三振', bb: 'フォアボール', hbp: 'デッドボール', play: '打った！' };
  const PR_CLS = { ball: 'b', called: 's', swing: 's', foul: 'f', ks: 'k', kl: 'k', bb: 'b', hbp: 'h', play: 'p' };
  function startPA(pb, ev) {
    pb.pq = makePitches(pb, ev); pb.pi = 0; pb.pz = []; pb.cnt = { b: 0, s: 0 }; pb.fc = 0; pb.vw = 0;
    pb.lastBat = ev.bat; pb.lastPit = ev.pit;
    const sb = $('#sb-box'); if (sb) sb.innerHTML = scoreboardHtml(pb);
    let wait = PITCH_MS[PS.speed] || 560;
    if (App.music) wait = Math.max(wait, App.music.atBat(pb, ev) || 0); // 登場曲のあいだは待つ
    if (App.voice) App.voice.batter(pb, ev); // 場内アナウンス（読み終わるまで1球目を待つ）
    if (pb.playing) schedule(wait, pb);
  }
  function showPitch(pb, p) {
    pb.pz.push(p);
    if (p.last) {
      const ev = pb.results[pb.fi].events[pb.ev];
      if (ev) ev._cnt = p.b + '-' + p.s;
    } else if (p.r === 'ball') pb.cnt.b = Math.min(3, pb.cnt.b + 1);
    else pb.cnt.s = Math.min(2, pb.cnt.s + 1);
    if (App.view !== (pb.view || 'pennant')) return;
    const sb = $('#sb-box'); if (sb) sb.innerHTML = scoreboardHtml(pb);
    if (FX && !p.last && lvl() > 0) FX.play(p.r === 'foul' ? 'tick' : 'thud');
    if (!p.last && pb.cnt.b === 3 && pb.cnt.s === 2 && !pb.fc) { pb.fc = 1; label('FULL COUNT', 120, 150, 'hit'); }
  }
  function bsoHtml(pb, outs, done) {
    const c = done ? { b: 0, s: 0 } : (pb.cnt || { b: 0, s: 0 });
    const row = function (k, n, on, cls) {
      let h = '<div class="bso-row"><span>' + k + '</span>';
      for (let i = 0; i < n; i++) h += '<i class="lamp ' + cls + (on > i ? ' on' : '') + '"></i>';
      return h + '</div>';
    };
    return '<div class="bso" aria-label="カウント ' + c.b + 'ボール ' + c.s + 'ストライク ' + outs + 'アウト">' + row('B', 3, c.b, 'b') + row('S', 2, c.s, 's') + row('O', 2, outs, 'o') + '</div>';
  }
  function zoneHtml(pb) {
    const pz = pb.pz || [];
    let h = '<svg class="zone" viewBox="0 0 80 92" role="img" aria-label="この打席の投球コース">';
    h += '<rect x="20" y="16" width="40" height="52" class="z-box"/>';
    h += '<path d="M33.3 16V68M46.7 16V68M20 33.3H60M20 50.7H60" class="z-grid"/>';
    pz.forEach(function (p, i) {
      const x = Math.max(4, Math.min(76, 20 + p.at.x * 40)), y = Math.max(4, Math.min(88, 16 + p.at.y * 52));
      h += '<g class="z-p r-' + PR_CLS[p.r] + (i === pz.length - 1 ? ' now' : '') + '"><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="6"/><text x="' + x.toFixed(1) + '" y="' + (y + 3).toFixed(1) + '">' + (i + 1) + '</text></g>';
    });
    return h + '</svg>';
  }
  function pitchLineHtml(pb) {
    const pz = pb.pz || [];
    if (!pz.length) return '<div class="pitch-line muted">' + (pb.pq ? 'プレイボール… 1球目を待っています' : PS.pitch === 'key' ? 'チャンス・ピンチ・終盤の接戦は1球ずつ表示します' : '') + '</div>';
    const p = pz[pz.length - 1];
    return '<div class="pitch-line"><span class="pn">' + pz.length + '球目</span><span class="kmh">' + p.kmh + '<small>km/h</small></span><span>' + esc(p.k ? DS.PITCHES[p.k].n : 'ストレート') + '</span><b class="pr pr-' + PR_CLS[p.r] + '">' + PR_LABEL[p.r] + '</b>' +
      (p.last ? '' : '<span class="cnt">' + (pb.cnt.b) + '-' + (pb.cnt.s) + '</span>') + '</div>';
  }
  function lineHtml(ev) {
    let cls = ev.t === 'inn' ? 'inn' : ev.t === 'sub' ? 'sub' : ev.t === 'end' ? 'end' : ev.t === 'info' ? 'info' : (ev.cls || '');
    if (ev.runs && cls !== 'hr') cls += ' scored';
    if (ev.runs && cls.indexOf('hit') < 0 && cls.indexOf('hr') < 0) cls += ' run';
    return '<div class="' + cls + '">' + esc(ev.text) + (ev._cnt ? '<span class="pc">（カウント' + ev._cnt + '）</span>' : '') + '</div>';
  }
  function tick(pb) {
    pb = pb || App.pb;
    if (!pb || pb.finished || pb.dead) return;
    const res = pb.results[pb.fi];
    const nx = res.events[pb.ev];
    let pitched = false;
    if (nx && nx.t === 'pa' && nx.bk && pitchMode() && (pb.pq || pitchFor(nx)) && App.view === (pb.view || 'pennant')) {
      if (!pb.pq) { startPA(pb, nx); return; }
      // 1球目は、場内アナウンスを読み終えるまで待つ（最長およそ8秒）
      if (pb.pi === 0 && App.voice && App.voice.busy() && pb.vw < 40) { pb.vw++; if (pb.playing) schedule(200, pb); return; }
      if (pb.pi < pb.pq.length - 1) {
        if (pb.pi === 0 && App.music) App.music.cheer(pb, nx);
        showPitch(pb, pb.pq[pb.pi++]);
        if (pb.playing) schedule(PITCH_MS[PS.speed] || 560, pb);
        return;
      }
      if (pb.pi === 0 && App.music) App.music.cheer(pb, nx);
      showPitch(pb, pb.pq[pb.pi]);
      pitched = true;
    }
    pb.pq = null;
    const ev = res.events[pb.ev++];
    if (ev.t === 'pa' && !pitched) { pb.pz = []; pb.cnt = { b: 0, s: 0 }; } // 打席ごとに見せた打席は、前の打席のコースを消す
    if (App.music && ev.t === 'pa') App.music.paEnd(pb);
    if (App.music && ev.t === 'sub' && ev.d.length && ev.d[0][1] === 'pG') App.music.pitcherIn(pb, ev.d[0][0]);
    if (App.voice) { if (ev.t === 'sub') App.voice.sub(pb, ev); else if (ev.t === 'pa') App.voice.track(pb, ev); }
    const prev = pb.cur ? pb.cur.s.slice() : [0, 0];
    applyEvent(pb, ev);
    pb.tick++;
    let extra = 1;
    if (App.view === (pb.view || 'pennant')) { updateLive(pb, ev); extra = fxForEvent(pb, ev, prev, res); }
    if (pb.ev >= res.events.length) { if (pb.onEnd) pb.onEnd(pb); else finishDay(); return; }
    if (pb.playing) {
      let ms = SPEED[PS.speed];
      if (ev.t === 'inn') ms *= 0.6;
      schedule(ms * extra, pb);
    }
  }
  function completeFeatured(pb) {
    const res = pb.results[pb.fi];
    pb.pq = null;
    if (App.music) App.music.stop();
    while (pb.ev < res.events.length) applyEvent(pb, res.events[pb.ev++]);
  }
  function finishDay(noAuto) {
    const pb = App.pb; if (!pb || pb.finished) return;
    const w = W();
    stopTimers();
    completeFeatured(pb);
    const res = pb.results[pb.fi];
    pb.line = [res.line[0].slice(), res.line[1].slice()];
    pb.hits = res.hits.slice(); pb.errs = res.errs.slice();
    const news0 = (w.season.news || [])[0] || null;
    const ut1 = App.userTeam();
    const mg0 = w.season.day >= w.season.games / 2 ? L.magicOf(w, ut1.id) : null;
    pb.results.forEach(function (r, i) { L.finalizeGame(w, r, i === pb.fi); });
    const mg1 = w.season.day >= w.season.games / 2 ? L.magicOf(w, ut1.id) : null;
    // 球界記録の更新（その日のニュースから拾う）
    const fresh = [];
    for (const x of (w.season.news || [])) { if (x === news0) break; fresh.push(x); }
    const recNews = fresh.filter(function (x) { return /球界記録/.test(x.t); });
    pb.applied = [];
    pb.finished = true; pb.playing = false;
    const phaseBefore = w.season.phase;
    L.endDay(w);
    App.save();
    if (App.view === 'pennant') renderView();
    let wait = PS.speed === 'turbo' ? 700 : Math.max(2400, (pb.endFx || 0) + (pb.userSide != null && pb.results[pb.fi].winner === pb.userSide ? 3600 : 400));
    if (App.view === 'pennant' && recNews.length && PS.speed !== 'turbo') {
      const ut0 = App.userTeam();
      const x = recNews.find(function (n) { return n.tid === ut0.id; }) || recNews[0];
      const at = wait;
      wait += 2600;
      setTimeout(function () {
        const mine = x.tid === ut0.id;
        if (mine) { FX.play('fanfare'); FX.fireworks(6); }
        FX.bigText('球界新記録!!', { theme: mine ? 'rainbow' : 'dark', dur: 2300, sub: x.t.replace(/がシーズン/, '　シーズン').replace(/の球界記録を更新！/, ' '), face: x.pid && W().players[x.pid] ? App.avatar(W().players[x.pid]) : '' });
      }, at - 300);
    }
    const ut = App.userTeam();
    if (App.view === 'pennant' && PS.speed !== 'turbo' && mg1 && (mg1.clinched ? !(mg0 && mg0.clinched) : mg1.m <= 15 && !(mg0 && mg0.m <= 15))) {
      const at2 = wait; wait += 2000;
      setTimeout(function () {
        if (mg1.clinched) { FX.play('fanfare'); FX.confetti(); FX.bigText('シリーズ進出決定!!', { theme: 'rainbow', dur: 2000, sub: ut.name }); }
        else { FX.play('win'); FX.cutin('マジック点灯!!', { theme: 'gold', dur: 1600, sub: 'シリーズ進出まで あと' + mg1.m, sound: false }); }
      }, at2 - 400);
    }
    if (App.view === 'pennant' && phaseBefore === 'regular' && w.season.phase === 'series') {
      const s = w.season.series;
      wait += 1800;
      setTimeout(function () {
        if (s.a === ut.id || s.b === ut.id) { FX.play('fanfare'); FX.confetti(); FX.cutin('優勝決定シリーズ進出!!', { theme: 'rainbow', dur: 1800, sub: team(s.a).short + ' vs ' + team(s.b).short, sound: false }); }
        else FX.cutin('レギュラーシーズン終了', { theme: 'blue', dur: 1500, sub: '優勝決定シリーズは ' + team(s.a).short + ' vs ' + team(s.b).short });
      }, 900);
    }
    if (App.view === 'pennant' && w.season.phase === 'done' && w.season.series && w.season.series.champ) {
      const champ = team(w.season.series.champ);
      setTimeout(function () {
        if (champ.isUser) { FX.play('fanfare'); FX.fireworks(10); FX.confetti(); FX.bigText('優勝!!', { theme: 'rainbow', dur: 2600, sub: champ.name + ' 日本一！' }); }
        else FX.cutin(champ.name + ' 優勝', { theme: 'dark', dur: 1600 });
      }, 1200);
    }
    if (!noAuto && PS.autoNext && w.season.phase !== 'done' && App.view === 'pennant') {
      pb.nextTimer = setTimeout(function () { if (App.view === 'pennant') startDay(true); }, wait);
    }
  }
  function skipDays(n, untilPhaseChange) {
    const w = W();
    stopTimers();
    if (App.pb && !App.pb.finished) finishDay(true);
    const startPhase = w.season.phase;
    let k = 0;
    App.pb = null;
    const box = $('#pen-main');
    function step() {
      for (let j = 0; j < 3; j++) {
        if (k >= n || w.season.phase === 'done' || (untilPhaseChange && w.season.phase !== startPhase)) { App.save(); App.busy = false; renderView(); return; }
        if (App.allStar && App.allStar.pending(w)) App.allStar.quick();
        const res = L.simulateDay(w);
        res.forEach(function (r) { L.finalizeGame(w, r, false); });
        L.endDay(w);
        k++;
      }
      if (box) box.innerHTML = '<section class="panel"><div class="empty">試合を進めています… <span class="led">' + k + '</span> 日目</div></section>';
      setTimeout(step, 0);
    }
    App.busy = true;
    step();
  }
  App.onLeave.pennant = function () {
    const pb = App.pb;
    if (pb) { stopTimers(); pb.playing = false; }
  };

  /* ---------- 描画 ---------- */
  function renderView() { if (App.view === 'pennant') App.render(); }
  function headerHtml() {
    const w = W(), st = w.season;
    let sub;
    if (st.phase === 'regular') sub = '第' + Math.min(st.day + 1, st.games) + '戦 / 全' + st.games + '試合　' + L.dateOf(w, Math.min(st.day, st.games - 1));
    else if (st.phase === 'series') { const s = st.series; sub = '優勝決定シリーズ（4勝先取）　' + esc(team(s.a).short) + ' ' + s.wa + ' - ' + s.wb + ' ' + esc(team(s.b).short); }
    else sub = 'シーズン終了';
    return '<div class="panel-h" style="margin:0"><h2>' + st.year + '年 ペナントレース' + App.magicChip() + '</h2><span class="small muted">' + sub + '　' + (st.dh ? 'DHあり' : 'DHなし') + '</span></div>';
  }
  // マジック表示（後半戦、15以下で点灯）
  App.magicChip = function () {
    const w = W(), st = w.season;
    const mg = L.magicOf(w, App.userTeam().id);
    if (!mg || st.day < st.games / 2) return '';
    if (mg.clinched) return '<span class="magic done">シリーズ進出決定</span>';
    return mg.m <= 15 ? '<span class="magic" title="シリーズ進出へのマジックナンバー">M<b>' + mg.m + '</b></span>' : '';
  };
  function scoreboardHtml(pb, flashSide) {
    const res = pb.results[pb.fi];
    const aw = TM(pb, res.away), hm = TM(pb, res.home);
    const cur = pb.cur || { inn: 1, half: 0, outs: 0, b: 0, s: [0, 0], bn: ['', '', ''] };
    const n = Math.max(9, pb.line[0].length, pb.line[1].length);
    let h = '<div class="sb"><div class="sb-wrap"><table><tr><th></th>';
    for (let i = 1; i <= n; i++) h += '<th>' + i + '</th>';
    h += '<th class="rhe">R</th><th>H</th><th>E</th></tr>';
    [0, 1].forEach(function (si) {
      const t = si === 0 ? aw : hm;
      const runs = pb.finished ? res.score[si] : cur.s[si];
      h += '<tr><td class="tm">' + App.teamMark(t) + esc(t.short) + '</td>';
      for (let i = 0; i < n; i++) {
        const v = pb.line[si][i];
        const isCur = !pb.finished && cur.inn === i + 1 && cur.half === si;
        h += '<td class="' + (isCur ? 'cur' : '') + (isCur && flashSide === si ? ' flash' : '') + '">' + (v == null ? '' : v) + '</td>';
      }
      h += '<td class="tot rhe' + (flashSide === si ? ' flash' : '') + '">' + runs + '</td><td class="tot">' + pb.hits[si] + '</td><td class="tot">' + pb.errs[si] + '</td></tr>';
    });
    h += '</table></div>';
    // 状況
    const outs = pb.finished ? 3 : cur.outs;
    const b = pb.finished ? 0 : cur.b;
    let status = pb.finished ? '試合終了' : (cur.inn + '回' + (cur.half === 0 ? '表' : '裏'));
    if (pb.phase === 'series') status = '決定シリーズ ' + status;
    if (pb.tag) status = pb.tag + '　' + status;
    h += '<div class="sb-status"><span class="inn-led">' + status + '</span>' +
      bsoHtml(pb, outs, pb.finished || !pb.pz || !pb.pz.length && !pb.pq) +
      '<div class="diamond" aria-label="走者"><i class="b2' + (b & 2 ? ' on' : '') + '"></i><i class="b3' + (b & 4 ? ' on' : '') + '"></i><i class="b1' + (b & 1 ? ' on' : '') + '"></i><i class="hm"></i></div>' +
      (pitchMode() && !pb.finished ? zoneHtml(pb) : '') +
      matchupHtml(pb) + '</div>' + (pitchMode() && !pb.finished ? pitchLineHtml(pb) : '');
    if (res.att) h += '<div class="small muted" style="margin-top:6px">' + esc(hm.name) + 'の本拠地　観衆 ' + res.att.toLocaleString() + '人</div>';
    return h + '</div>';
  }
  function todayBat(pb, pid) {
    const b = pb.box[pid] || {};
    let t = (b.AB || 0) + '打数' + (b.H || 0) + '安打';
    if (b.HR) t += ' ' + b.HR + '本塁打';
    if (b.RBI) t += ' ' + b.RBI + '打点';
    if (b.BB || b.HBP) t += ' ' + ((b.BB || 0) + (b.HBP || 0)) + '四死球';
    return t;
  }
  function todayPit(pb, pid) {
    const b = pb.box[pid] || {};
    return DS.fmtIPja(b.OUT || 0) + '回 ' + (b.NP || 0) + '球 ' + (b.pH || 0) + '安打 ' + (b.pSO || 0) + '奪三振 ' + (b.pR || 0) + '失点';
  }
  function matchupHtml(pb) {
    const w = W();
    const bp = pb.lastBat && PL(pb, pb.lastBat), pp = pb.lastPit && PL(pb, pb.lastPit);
    const btn = function (p) { return pb.ctx ? '<span class="mu-ava">' + App.avatar(p) + '</span>' : '<button class="mu-ava" data-act="player" data-id="' + p.id + '" aria-label="' + esc(p.name) + 'の詳細">' + App.avatar(p) + '</button>'; };
    let h = '<div class="matchup">';
    if (bp && pb.ctx) {
      const s = pb.ctx.stats[bp.id] || {};
      h += '<div class="mu-row">' + btn(bp) + '<div><span class="muted small">打者</span> <b>' + esc(bp.name) + '</b> <span class="small">' + todayBat(pb, bp.id) + '</span><br><span class="small muted">弾' + bp.traj + ' ミート' + DS.rankOf(bp.meet) + ' パワー' + DS.rankOf(bp.power) + ' 走力' + DS.rankOf(bp.speed) + (s.AB && pb.ctx.series ? '　シリーズ ' + DS.fmtAvg(s.H || 0, s.AB) + ' ' + (s.HR || 0) + '本' : '') + '</span></div></div>';
    } else if (bp) {
      const s = w.season.stats[bp.id] || {};
      h += '<div class="mu-row">' + btn(bp) + '<div><span class="muted small">打者</span> <b>' + esc(bp.name) + '</b> <span class="small">' + todayBat(pb, bp.id) + '</span><br><span class="small muted">今季 打率' + DS.fmtAvg(s.H || 0, s.AB || 0) + ' ' + (s.HR || 0) + '本 ' + (s.RBI || 0) + '打点</span></div></div>';
    }
    if (pp && pb.ctx) {
      h += '<div class="mu-row">' + btn(pp) + '<div><span class="muted small">投手</span> <b>' + esc(pp.name) + '</b> <span class="small">' + todayPit(pb, pp.id) + '</span><br><span class="small muted">' + pp.velo + 'km コントロール' + DS.rankOf(pp.ctrl) + ' スタミナ' + DS.rankOf(pp.stam) + ' 変化球' + DS.breakSum(pp) + '</span></div></div>';
    } else if (pp) {
      const s = w.season.stats[pp.id] || {};
      h += '<div class="mu-row">' + btn(pp) + '<div><span class="muted small">投手</span> <b>' + esc(pp.name) + '</b> <span class="small">' + todayPit(pb, pp.id) + '</span><br><span class="small muted">今季 ' + (s.W || 0) + '勝' + (s.L || 0) + '敗' + (s.SV ? s.SV + 'S' : '') + ' 防御率' + DS.fmtERA(s.ER || 0, s.OUT || 0) + '</span></div></div>';
    }
    if (!bp && !pp) h += '<div class="small muted">プレイボールを待っています</div>';
    return h + '</div>';
  }
  function controlsHtml() {
    const pb = App.pb, st = W().season;
    const sp = function (v) { return '<button class="' + (PS.speed === v ? 'on' : '') + '" data-act="penSpeed" data-v="' + v + '">' + SPEED_NAME[v] + '</button>'; };
    let h = '<section class="panel row" id="pctrl">';
    if (st.phase === 'done') {
      h += '<button class="btn primary" data-act="nextSeason">次のシーズンへ</button>';
    } else if (!pb || pb.finished) {
      h += '<button class="btn primary" data-act="penStart">' + (pb ? '次の試合へ' : 'プレイボール') + '</button>';
      h += '<button class="btn" data-act="penQuick">結果だけ見る</button>';
    } else {
      h += '<button class="btn primary" data-act="penToggle">' + (pb.playing ? '一時停止' : '再生') + '</button>';
      h += '<button class="btn" data-act="penSkip">試合終了まで</button>';
    }
    if (st.phase !== 'done') {
      h += '<button class="btn small" data-act="penDays" data-n="6">6日進める</button>';
      h += '<button class="btn small" data-act="penDays" data-n="9999" data-phase="1">' + (st.phase === 'regular' ? 'レギュラーシーズン終了まで' : 'シリーズ終了まで') + '</button>';
    }
    h += '<div class="seg" style="margin-left:auto">' + sp('slow') + sp('normal') + sp('fast') + sp('turbo') + '</div>';
    h += '<button class="btn small ' + (PS.autoNext ? 'on' : '') + '" data-act="penAuto" title="試合が終わったら自動で次の試合へ">連続観戦 ' + (PS.autoNext ? 'ON' : 'OFF') + '</button>';
    h += '<button class="btn small ' + (PS.intro !== false ? 'on' : '') + '" data-act="penIntro" title="じっくり・ふつうのとき、試合前にスタメンを発表">スタメン発表 ' + (PS.intro !== false ? 'ON' : 'OFF') + '</button>';
    h += App.pitchToggle();
    return h + '</section>';
  }
  function previewHtml() {
    const w = W(), st = w.season;
    const g = L.todaysGames(w);
    const ut = App.userTeam();
    const mine = g.find(function (x) { return x[0] === ut.id || x[1] === ut.id; }) || g[0];
    if (!mine) return '<section class="panel"><div class="empty">今日の試合はありません</div></section>';
    return '<section class="panel"><div class="eyebrow" style="margin-bottom:8px">' + (st.phase === 'series' ? '優勝決定シリーズ 第' + (st.series.games.length + 1) + '戦' : '次の試合　' + L.dateOf(w, st.day)) + '</div>' +
      App.vsCard(mine[1], mine[0], { note: '先攻 ' + esc(team(mine[1]).short) + ' / 後攻 ' + esc(team(mine[0]).short) + '（本拠地）。他球場の試合も同時に進み、終わると順位表に反映されます。' }) + '</section>';
  }
  function finalBoxBtn(pb) {
    return pb && pb.finished ? '<button class="btn small" data-act="penBox">スコア詳細</button>' : '';
  }
  function otherGamesHtml() {
    const w = W(), pb = App.pb;
    let h = '';
    if (pb) {
      h += '<h4 class="small muted" style="margin:0 0 6px">' + pb.date + ' の他球場</h4><div class="news">';
      pb.results.forEach(function (r, i) {
        if (i === pb.fi) return;
        const a = team(r.away), hm = team(r.home);
        if (!pb.finished) h += '<div>' + esc(a.short) + ' - ' + esc(hm.short) + '　<span class="muted">試合中…</span></div>';
        else h += '<div>' + esc(a.short) + ' <b class="num">' + r.score[0] + ' - ' + r.score[1] + '</b> ' + esc(hm.short) + '　<span class="small muted">勝 ' + esc(r.dec.W ? sn(w.players[r.dec.W]) : '-') + ' 敗 ' + esc(r.dec.L ? sn(w.players[r.dec.L]) : '-') + (r.dec.S ? ' S ' + esc(sn(w.players[r.dec.S])) : '') + '</span></div>';
      });
      h += '</div>';
    }
    const ut = App.userTeam();
    const mine = w.season.results.filter(function (x) { return x.home === ut.id || x.away === ut.id; }).slice(-12).reverse();
    h += '<h4 class="small muted" style="margin:12px 0 6px">' + esc(ut.short) + 'の最近の結果</h4><div class="news">' + (mine.length ? mine.map(function (x) {
      const home = x.home === ut.id; const my = home ? x.hs : x.as, op = home ? x.as : x.hs;
      const opp = team(home ? x.away : x.home);
      return '<div>' + (my > op ? '<b style="color:var(--lamp-b)">○</b>' : my < op ? '<b style="color:var(--red)">●</b>' : '△') + ' ' + my + '-' + op + ' vs ' + esc(opp.short) + '　<span class="small muted">勝 ' + esc(x.W ? sn(w.players[x.W] || { name: '-' }) : '-') + (x.S ? ' S ' + esc(sn(w.players[x.S] || { name: '-' })) : '') + '</span></div>';
    }).join('') : '<div class="muted">まだありません</div>') + '</div>';
    return h;
  }
  function leadersHtml() {
    const w = W(), ut = App.userTeam();
    const f3 = function (v) { return DS.fmtAvg(Math.round(v * 1000), 1000); };
    const box = function (title, key, fmt) {
      const l = L.leaders(w, key, 5);
      return '<div class="lead-box"><h4>' + title + '</h4><ol>' + (l.length ? l.map(function (x, i) {
        return '<li class="' + (x.t.id === ut.id ? 'mine' : '') + '"><span class="muted small">' + (i + 1) + '</span><button class="nm" style="background:none;border:0;padding:0;text-align:left;color:inherit" data-act="player" data-id="' + x.p.id + '"><span class="mini-ava">' + App.avatar(x.p) + '</span>' + esc(sn(x.p)) + ' <span class="small muted">' + esc(x.t.short) + '</span></button><span class="v">' + (fmt ? fmt(x.v) : x.v) + '</span></li>';
      }).join('') : '<li class="muted small">規定到達者なし</li>') + '</ol></div>';
    };
    const tabs = '<div class="seg" style="margin-bottom:8px"><button class="' + (PS.lead === 'bat' ? 'on' : '') + '" data-act="penLead" data-v="bat">打撃</button><button class="' + (PS.lead === 'pit' ? 'on' : '') + '" data-act="penLead" data-v="pit">投手</button></div>';
    if (PS.lead === 'pit') return tabs + '<div class="leaders">' + box('防御率', 'era', function (v) { return v.toFixed(2); }) + box('勝利', 'W') + box('奪三振', 'pSO') + box('セーブ', 'SV') + box('ホールド', 'HLD') + box('WHIP', 'whip', function (v) { return v.toFixed(2); }) + '</div>';
    return tabs + '<div class="leaders">' + box('打率', 'avg', f3) + box('本塁打', 'HR') + box('打点', 'RBI') + box('盗塁', 'SB') + box('OPS', 'ops', function (v) { return v.toFixed(3); }) + box('安打', 'H') + '</div>';
  }
  function myStatsHtml() {
    const w = W(), t = App.userTeam();
    const ps = t.roster.map(function (id) { return w.players[id]; });
    const bats = ps.filter(function (p) { const s = w.season.stats[p.id]; return p.type === 'B' && s && s.PA; }).sort(function (a, b) { return (w.season.stats[b.id].PA || 0) - (w.season.stats[a.id].PA || 0); });
    const pits = ps.filter(function (p) { const s = w.season.stats[p.id]; return p.type === 'P' && s && s.pG; }).sort(function (a, b) { return (w.season.stats[b.id].OUT || 0) - (w.season.stats[a.id].OUT || 0); });
    let h = '<div class="tbl-wrap"><table class="tbl"><tr><th class="l">野手</th><th>試合</th><th>打席</th><th>打率</th><th>本</th><th>点</th><th>盗</th><th>OPS</th></tr>';
    bats.forEach(function (p) { const s = w.season.stats[p.id]; h += '<tr class="click" data-act="player" data-id="' + p.id + '"><td class="l"><span class="mini-ava">' + App.avatar(p) + '</span>' + esc(p.name) + '</td><td>' + (s.G || 0) + '</td><td>' + s.PA + '</td><td>' + DS.fmtAvg(s.H || 0, s.AB || 0) + '</td><td>' + (s.HR || 0) + '</td><td>' + (s.RBI || 0) + '</td><td>' + (s.SB || 0) + '</td><td>' + (s.AB ? L.batLine(s).ops.toFixed(3) : '-') + '</td></tr>'; });
    if (!bats.length) h += '<tr><td class="l muted" colspan="8">まだ出場記録がありません</td></tr>';
    h += '</table></div><div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><tr><th class="l">投手</th><th>登板</th><th>勝</th><th>敗</th><th>S</th><th>H</th><th>回</th><th>防御率</th><th>奪三振</th></tr>';
    pits.forEach(function (p) { const s = w.season.stats[p.id]; h += '<tr class="click" data-act="player" data-id="' + p.id + '"><td class="l"><span class="mini-ava">' + App.avatar(p) + '</span>' + esc(p.name) + '</td><td>' + (s.pG || 0) + '</td><td>' + (s.W || 0) + '</td><td>' + (s.L || 0) + '</td><td>' + (s.SV || 0) + '</td><td>' + (s.HLD || 0) + '</td><td>' + DS.fmtIP(s.OUT || 0) + '</td><td>' + DS.fmtERA(s.ER || 0, s.OUT || 0) + '</td><td>' + (s.pSO || 0) + '</td></tr>'; });
    if (!pits.length) h += '<tr><td class="l muted" colspan="9">まだ登板記録がありません</td></tr>';
    return h + '</table></div>';
  }
  function sideHtml() {
    const tabs = [['stand', '順位'], ['trend', '推移'], ['lead', '個人成績'], ['mine', '自軍成績'], ['news', 'ニュース'], ['other', '他球場']];
    let body;
    if (PS.tab === 'trend') body = App.trendChart() + '<div class="row" style="margin-top:8px"><button class="btn small" data-act="penTrendTbl">' + (PS.trendTbl ? '表を閉じる' : '表で見る') + '</button></div>' + (PS.trendTbl ? App.trendTable() : '');
    else if (PS.tab === 'news') body = App.newsHtml(30);
    else if (PS.tab === 'lead') body = leadersHtml();
    else if (PS.tab === 'mine') body = myStatsHtml();
    else if (PS.tab === 'other') body = otherGamesHtml();
    else body = standTable();
    return '<div class="tabs">' + tabs.map(function (t) { return '<button class="' + (PS.tab === t[0] ? 'on' : '') + '" data-act="penTab" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' + body;
  }
  function standTable() {
    const sd = L.standings(W());
    return '<div class="tbl-wrap"><table class="tbl"><tr><th class="l">順</th><th class="l">球団</th><th>勝</th><th>敗</th><th>分</th><th>勝率</th><th>差</th><th class="l">直近</th></tr>' + sd.map(function (x, i) {
      return '<tr class="' + (x.t.isUser ? 'me' : '') + '"><td class="l">' + (i + 1) + '</td><td class="l">' + App.teamMark(x.t) + esc(x.t.short) + '</td><td>' + x.W + '</td><td>' + x.L + '</td><td>' + x.T + '</td><td>' + x.pct.toFixed(3).replace(/^0/, '') + '</td><td>' + (i === 0 ? '-' : x.gb.toFixed(1)) + '</td><td class="l"><span class="form">' + x.hist.map(function (h) { return '<i class="' + h + '"></i>'; }).join('') + '</span></td></tr>';
    }).join('') + '</table></div>';
  }
  function seasonDoneHtml() {
    const w = W(), st = w.season;
    const s = st.series;
    const champ = s && s.champ ? team(s.champ) : null;
    const aw = st.awards || { list: [], best9: [] };
    const P = function (id) { return w.players[id] || { name: '-' }; };
    return '<section class="hero"><div class="eyebrow">' + st.year + ' CHAMPION</div><h1>' + esc(champ ? champ.name : '-') + '</h1><p>優勝決定シリーズ ' + (s ? esc(team(s.a).short) + ' ' + s.wa + ' - ' + s.wb + ' ' + esc(team(s.b).short) : '') + '　リーグ1位：' + esc(team(st.regularChamp).name) + '</p>' +
      '<div class="row"><button class="btn primary" data-act="saveTeamNow">' + esc(App.userTeam().short) + 'の' + st.year + '年チームを保存</button><span class="small muted">保存したチームは「対戦」で使えます</span></div></section>' +
      '<div class="grid2"><section class="panel"><h3 style="margin-bottom:8px">タイトル</h3><div class="tbl-wrap"><table class="tbl">' + aw.list.map(function (a) { return '<tr class="click' + (team(a.tid).isUser ? ' me' : '') + '" data-act="player" data-id="' + a.pid + '"><td class="l">' + esc(a.title) + '</td><td class="l">' + esc(P(a.pid).name) + ' <span class="small muted">' + esc(team(a.tid).short) + '</span></td><td>' + esc(a.val) + '</td></tr>'; }).join('') + '</table></div></section>' +
      '<section class="panel"><h3 style="margin-bottom:8px">ベストナイン</h3><div class="tbl-wrap"><table class="tbl">' + aw.best9.map(function (a) { return '<tr class="click' + (team(a.tid).isUser ? ' me' : '') + '" data-act="player" data-id="' + a.pid + '"><td class="l">' + DS.POS[a.pos].n + '</td><td class="l">' + esc(P(a.pid).name) + ' <span class="small muted">' + esc(team(a.tid).short) + '</span></td></tr>'; }).join('') + '</table></div></section></div>';
  }

  App.after = App.after || {};
  App.after.pennant = function () { if (App.pb) fieldSync(App.pb); };
  App.views.pennant = function () {
    const w = W(), pb = App.pb;
    let main = '';
    if (w.season.phase === 'done') main = seasonDoneHtml();
    else if (pb) main = '<div class="game-grid"><div id="sb-box">' + scoreboardHtml(pb) + '</div>' + fieldHtml() + '</div>';
    else main = previewHtml();
    const pbp = pb ? '<div class="pbp" id="pbp">' + pb.log.join('') + '</div>' : '<div class="empty">試合が始まると、ここに実況が流れます</div>';
    const asHtml = App.allStar && (!pb || pb.finished) ? App.allStar.panelHtml() : '';
    return '<div class="stack">' + headerHtml() + asHtml + '<div id="pen-main" class="stack">' + main + '</div>' + controlsHtml() +
      '<div class="grid2 wide-l"><section class="panel"><div class="panel-h"><h3>実況</h3>' + finalBoxBtn(pb) + '</div>' + pbp + '</section>' +
      '<section class="panel" id="pen-side">' + sideHtml() + '</section></div></div>';
  };
  function updateLive(pb, ev) {
    const sb = $('#sb-box'); if (sb) sb.innerHTML = scoreboardHtml(pb, ev.runs ? ev.side : -1);
    // 球場
    if ($('#field-svg')) {
      const batSide = ev.side != null ? ev.side : (pb.cur ? pb.cur.half : 0);
      if (ev.t === 'inn') { setBases(0, pb.colors[ev.side]); setFielders(pb.colors[1 - ev.side]); const l = $('#f-label'); if (l) l.setAttribute('class', 'f-label'); }
      else if (ev.t === 'pa' && lvl() > 0 && ev.bk && ['K', 'BB', 'HBP'].indexOf(ev.bk) < 0) {
        const dur = ev.bk === 'HR' ? (PS.speed === 'slow' ? 1600 : PS.speed === 'fast' ? 650 : 1150) : (PS.speed === 'slow' ? 950 : PS.speed === 'fast' ? 300 : 620);
        const mask = ev.b;
        animateBall(ev, dur, function () { setBases(mask, pb.colors[batSide]); });
      } else {
        setBases(ev.b, pb.colors[batSide]);
        if (ev.t === 'pa' && lvl() > 0 && (ev.bk === 'K' || ev.bk === 'BB' || ev.bk === 'HBP')) label(ev.bk === 'K' ? 'STRIKE OUT' : ev.bk === 'BB' ? 'BALL FOUR' : 'DEAD BALL', 120, 150, ev.bk === 'K' ? 'out' : 'hit');
      }
    }
    const log = $('#pbp');
    if (log && ev.text) log.insertAdjacentHTML('afterbegin', lineHtml(ev));
    if (log && log.children.length > 220) log.lastElementChild.remove();
    const every = PS.speed === 'turbo' ? 6 : 1;
    if (pb.onLive) { if (pb.tick % every === 0) pb.onLive(pb, ev); }
    else if (pb.tick % every === 0 && (PS.tab === 'lead' || PS.tab === 'mine')) { const side = $('#pen-side'); if (side) side.innerHTML = sideHtml(); }
  }

  /* ---------- 試合演出 ---------- */
  function fxForEvent(pb, ev, prev, res) {
    const L2 = lvl();
    if (!FX) return 1;
    const us = pb.userSide;
    const mine = us != null && ev.side === us;
    const opp = us != null && ev.side != null && ev.side !== us;
    const w = W();
    let extra = 1;
    if (ev.t === 'inn' && L2 === 2 && ev.inn >= 7) {
      const fieldSide = 1 - ev.side;
      const hitsAgainst = pb.hits[ev.side];
      if (hitsAgainst === 0 && !(pb.nh && pb.nh[ev.inn + '-' + ev.side])) {
        pb.nh = pb.nh || {}; pb.nh[ev.inn + '-' + ev.side] = 1;
        FX.cutin('ノーヒットノーラン継続中…', { theme: 'dark', dur: 1300, sub: TM(pb, fieldSide === 0 ? res.away : res.home).name + ' ' + ev.inn + '回まで無安打', sound: 'heart' });
        extra = 2;
      }
    }
    if (ev.t === 'start' && L2 === 2) { FX.cutin('PLAY BALL!', { theme: 'blue', dur: 1000, sub: TM(pb, res.away).name + ' vs ' + TM(pb, res.home).name }); extra = 1.6; }
    if (ev.t === 'pa') {
      if (ev.bk && ['K', 'BB', 'HBP'].indexOf(ev.bk) < 0 && L2 > 0) FX.play('bat');
      const bat = PL(pb, ev.bat);
      if (ev.bk === 'HR') {
        extra = L2 === 2 ? 3.2 : L2 === 1 ? 2.4 : 1;
        if (L2 > 0) {
          const s = pb.ctx ? { HR: ((pb.ctx.stats[ev.bat] || {}).HR || 0) + ((pb.box[ev.bat] || {}).HR || 0) } : (w.season.stats[ev.bat] || {});
          const kinds = ev.runs === 4 ? '満塁ホームラン' : ev.runs === 1 ? 'ソロ' : ev.runs + 'ラン';
          setTimeout(function () {
            FX.play(opp ? 'groan' : 'bigcheer');
            FX.flash(opp ? '#300' : '#fff', 420); FX.shake(opp ? 1 : 2);
            if (!opp) FX.fireworks(L2 === 2 ? 5 : 2, mine ? [pb.colors[ev.side], '#fff', '#ffe27a'] : null);
            const ms = !pb.ctx && (s.HR || 0) % 10 === 0 && s.HR ? '　節目の' : '　';
            const num = pb.ctx ? (pb.ctx.series && s.HR > 1 ? 'シリーズ' + s.HR + '本目 ' : '') : '第' + (s.HR || 1) + '号 ';
            FX.bigText(ev.runs === 4 ? 'GRAND SLAM!!' : 'HOME RUN!!', { theme: opp ? 'dark' : (ev.runs === 4 || ms !== '　' ? 'rainbow' : 'gold'), dur: L2 === 2 ? 1700 : 1000, sub: (bat ? sn(bat) : '') + ms + num + kinds, face: L2 === 2 ? faceOf(ev.bat, pb) : '' });
          }, PS.speed === 'slow' ? 1500 : PS.speed === 'fast' ? 600 : 1050);
        }
      } else if (ev.hit) {
        if (L2 > 0) FX.play(mine || us == null ? 'cheer' : 'tick');
        if (ev.runs && L2 === 2 && !opp) { FX.cutin('タイムリー!!', { theme: 'orange', dur: 1100, sub: (bat ? sn(bat) : '') + '　' + ev.runs + '点', face: faceOf(ev.bat, pb), sound: false }); extra = 1.9; }
        else if (ev.bk === '3B' && L2 === 2) { FX.cutin('スリーベース!!', { theme: 'green', dur: 900, sound: false }); extra = 1.5; }
      } else if (ev.bk === 'K') {
        if (L2 > 0) FX.play('strike');
        if (L2 === 2 && opp) { FX.stamp('三振!', { theme: 'blue', dur: 800, sound: false }); extra = 1.3; }
      } else if (ev.bk === 'DP' && L2 === 2 && opp) { FX.cutin('ゲッツー!!', { theme: 'green', dur: 900 }); extra = 1.5; }
      else if (ev.bk === 'E' && L2 === 2) { FX.play('groan'); }
      // 試合中の記録
      if (L2 === 2 && ev.bat && pb.box[ev.bat]) {
        const b = pb.box[ev.bat];
        pb.ms = pb.ms || {};
        const key = function (k) { const kk = ev.bat + k; if (pb.ms[kk]) return false; pb.ms[kk] = 1; return true; };
        const singles = (b.H || 0) - (b.D || 0) - (b.T || 0) - (b.HR || 0);
        const delay = ev.bk === 'HR' ? 2900 : 1000;
        if (singles >= 1 && b.D >= 1 && b.T >= 1 && b.HR >= 1 && key('cyc')) { setTimeout(function () { FX.play('fanfare'); FX.fireworks(6); FX.bigText('サイクル安打!!', { theme: 'rainbow', dur: 1900, sub: bat ? bat.name : '', face: faceOf(ev.bat, pb) }); }, delay); extra = Math.max(extra, 4.5); }
        else if ((b.HR || 0) === 2 && ev.bk === 'HR' && key('hr2')) { setTimeout(function () { FX.cutin('本日2本目!!', { theme: opp ? 'dark' : 'gold', dur: 1200, pri: 2, sub: bat ? sn(bat) : '', face: faceOf(ev.bat, pb) }); }, delay + 200); extra = Math.max(extra, 4); }
        else if ((b.H || 0) === 3 && ev.hit && key('h3')) { setTimeout(function () { FX.cutin('猛打賞!!', { theme: opp ? 'dark' : 'green', dur: 1100, pri: 1, sub: bat ? sn(bat) + '　3安打目' : '', face: faceOf(ev.bat, pb) }); }, delay); extra = Math.max(extra, 2.4); }
      }
    } else if (ev.t === 'sb' && ev.cls === 'run' && mine && L2 === 2) {
      FX.cutin('盗塁成功!', { theme: 'green', dur: 800 }); extra = 1.4;
    } else if (ev.t === 'sub' && L2 === 2 && ev.side === us && /投手交代/.test(ev.text)) {
      FX.cutin('投手交代', { theme: 'blue', dur: 900, sub: ev.text.replace(/^【投手交代】[^：]*：/, ''), pri: 0, face: ev.d.length && ev.d[0][1] === 'pG' ? faceOf(ev.d[0][0], pb) : '' }); extra = 1.4;
    } else if (ev.t === 'sub' && L2 === 2 && ev.side === us && /代打/.test(ev.text)) {
      FX.cutin('代打！', { theme: 'orange', dur: 900, sub: ev.text.replace(/^【代打】[^：]*：/, ''), pri: 0 }); extra = 1.4;
    }
    // 終盤のチャンス・ピンチ（7回以降、同点か2点差以内で得点圏に走者）
    if (L2 === 2 && us != null && (ev.t === 'pa' || ev.t === 'sb') && ev.inn >= 7 && ev.outs < 3 && (ev.b & 6) && !ev.runs) {
      const bs = ev.half;
      const diff = ev.s[bs] - ev.s[1 - bs];
      const key = ev.inn + '-' + ev.half;
      pb.cp = pb.cp || {};
      if (diff <= 0 && diff >= -2 && !pb.cp[key]) {
        pb.cp[key] = 1;
        const mineBat = bs === us;
        const runners = ['', '一塁', '二塁', '一二塁', '三塁', '一三塁', '二三塁', '満塁'][ev.b];
        const sub = ev.inn + '回' + (ev.half ? '裏' : '表') + '　' + ev.outs + 'アウト' + runners + (diff === 0 ? '　同点' : '　' + (-diff) + '点差');
        setTimeout(function () { FX.cutin(mineBat ? 'チャンス!!' : 'ピンチ!!', { theme: mineBat ? 'red' : 'dark', dur: 1000, pri: 0, sub: sub, sound: mineBat ? 'notice' : 'heart' }); }, ev.bk ? 700 : 300);
        extra = Math.max(extra, 1.8);
      }
    }
    // 逆転・勝ち越し
    if (ev.runs && ev.side != null && L2 > 0) {
      const bs = ev.side;
      const before = prev[bs] - prev[1 - bs], after = ev.s[bs] - ev.s[1 - bs];
      if (before <= 0 && after > 0 && !(ev.half === 1 && ev.inn >= 9)) {
        const word = before < 0 ? '逆転!!' : (prev[0] === 0 && prev[1] === 0) ? '先制!!' : '勝ち越し!!';
        setTimeout(function () { FX.cutin(word, { theme: opp ? 'dark' : 'red', dur: 1300, pri: 2, sub: TM(pb, bs === 0 ? res.away : res.home).name }); }, ev.bk === 'HR' ? 2600 : 900);
        extra = Math.max(extra, ev.bk === 'HR' ? 4 : 2.6);
      } else if (before < 0 && after === 0 && L2 === 2) {
        setTimeout(function () { FX.cutin('同点!!', { theme: opp ? 'dark' : 'orange', dur: 1100, pri: 2 }); }, ev.bk === 'HR' ? 2600 : 900);
        extra = Math.max(extra, ev.bk === 'HR' ? 4 : 2.2);
      }
    }
    // 試合終了
    if (ev.t === 'end') {
      const pas = res.events.filter(function (x) { return x.t === 'pa' || x.t === 'wp'; });
      const last = pas[pas.length - 1];
      const walkoff = res.winner === 1 && last && last.half === 1 && last.inn >= 9 && last.runs > 0;
      const won = us != null && res.winner === us, lost = us != null && res.winner === 1 - us;
      const t0 = walkoff && L2 > 0 ? 1800 : 300;
      if (walkoff && L2 > 0) {
        FX.play(us === 0 ? 'groan' : 'bigcheer'); FX.shake(2);
        if (us !== 0) FX.fireworks(4);
        FX.bigText('サヨナラ!!', { theme: us === 0 ? 'dark' : 'rainbow', dur: 1700, sub: (PL(pb, last.bat) ? sn(PL(pb, last.bat)) : ''), face: faceOf(last.bat, pb) });
      }
      // 投手の大記録
      let rec = null;
      [0, 1].forEach(function (si) {
        const used = res.used.filter(function (u) { return u.team === (si === 0 ? res.away : res.home); });
        if (used.length !== 1 || res.winner !== si) return;
        const b = pb.box[used[0].pid] || {};
        const nm = PL(pb, used[0].pid) ? PL(pb, used[0].pid).name : '';
        if (res.hits[1 - si] === 0) rec = { t: !(b.pBB || 0) && !res.errs[si] ? '完全試合!!!' : 'ノーヒットノーラン!!', nm: nm, big: true, mineSide: si === us, pid: used[0].pid };
        else if (!(b.pR || 0)) rec = { t: '完封勝利!!', nm: nm, big: false, mineSide: si === us, pid: used[0].pid };
      });
      let t1 = t0;
      if (rec && L2 > 0) {
        t1 += rec.big ? 2200 : 1300;
        setTimeout(function () {
          if (rec.big) { FX.play('fanfare'); FX.fireworks(8); FX.bigText(rec.t, { theme: rec.mineSide || us == null ? 'rainbow' : 'dark', dur: 2000, sub: rec.nm, face: faceOf(rec.pid, pb) }); }
          else FX.cutin(rec.t, { theme: rec.mineSide || us == null ? 'gold' : 'dark', dur: 1200, sub: rec.nm, pri: 2, face: faceOf(rec.pid, pb) });
        }, t0);
      }
      pb.endFx = t1 + 1800;
      setTimeout(function () {
        if (won) { FX.play('jingle'); FX.confetti({ colors: [pb.colors[us], '#ffffff', '#ffe27a', '#ffb52e'] }); FX.stamp('勝利!!', { theme: 'gold', dur: 1600, sound: false }); if (L2 > 0) setTimeout(function () { heroInterview(pb, res, us, walkoff ? last.bat : null); }, 1700); }
        else if (lost) { FX.play('lose'); FX.stamp('敗戦', { theme: 'dark', dur: 1300, sound: false }); }
        else if (us != null) FX.stamp('引き分け', { theme: 'blue', dur: 1200 });
        else FX.stamp('GAME SET', { theme: 'red', dur: 1100 });
      }, t1);
    }
    return extra;
  }
  /* ---------- ヒーローインタビュー ---------- */
  function heroInterview(pb, res, us, walkoffBat) {
    const w = W();
    const tid = us === 0 ? res.away : res.home;
    let best = null, bv = -1;
    Object.keys(pb.box).forEach(function (pid) {
      if (teamIdOf(pb, pid) !== tid) return;
      const b = pb.box[pid];
      let v = 0;
      if (b.PA) v += (b.H || 0) * 1.2 + (b.HR || 0) * 3 + (b.RBI || 0) * 1.6 + (b.SB || 0) * 0.6 + (b.BB || 0) * 0.3;
      if (b.pG) v += (b.OUT || 0) / 3 * 0.55 + (b.pSO || 0) * 0.2 - (b.pR || 0) * 0.9 + (res.dec.W === pid ? 2.5 : 0) + (res.dec.S === pid ? 1.5 : 0);
      if (pid === walkoffBat) v += 6;
      if (v > bv) { bv = v; best = pid; }
    });
    const p = best && PL(pb, best); if (!p) return;
    const b = pb.box[best];
    let line, q;
    if (b.pG && (b.OUT || 0) >= 3 && !(b.PA && (b.H || 0) > 0 && (b.OUT || 0) < 15)) {
      line = DS.fmtIPja(b.OUT || 0) + '回 ' + (b.pR || 0) + '失点 ' + (b.pSO || 0) + '奪三振' + (res.dec.W === best ? '　勝利投手' : res.dec.S === best ? '　セーブ' : '');
      q = res.used.filter(function (u) { return u.team === tid; }).length === 1 ? '最後まで投げ切れて最高です！ キャッチャーのリードのおかげです！' : res.dec.S === best ? '最後はしっかり締めました！ 任されたところは絶対に抑えます！' : '野手のみんなが打ってくれたので、思い切り腕を振れました！';
    } else {
      line = (b.AB || 0) + '打数' + (b.H || 0) + '安打' + (b.HR ? ' ' + b.HR + '本塁打' : '') + (b.RBI ? ' ' + b.RBI + '打点' : '');
      q = best === walkoffBat ? 'サヨナラは最高です！！ ファンの皆さんの声援が背中を押してくれました！' : (b.HR || 0) >= 2 ? '2本とも完璧でした！ まだまだ打ちますよ！' : b.HR ? '打った瞬間、いったと思いました！' : (b.RBI || 0) >= 3 ? 'チャンスで回ってくると燃えるんです！' : (b.H || 0) >= 3 ? '今日は球がよく見えていました！' : 'チーム一丸でつかんだ勝利です！';
    }
    FX.play('cheer');
    FX.overlay('<div class="hc-k">HERO INTERVIEW</div><div class="hc-ava">' + App.avatar(p) + '</div><div class="hc-name">' + esc(p.name) + '</div><div class="hc-line">' + esc(line) + '</div><div class="hc-q">「' + esc(q) + '」<br><span class="small">明日も応援よろしくお願いします！</span></div>', { dur: PS.autoNext ? 3600 : 6000 });
  }

  /* ---------- アクション ---------- */
  A.penStart = function () { if (App.busy) return; startDay(true); };
  A.penQuick = function () { if (App.busy) return; startDay(false); finishDay(true); renderView(); };
  A.penToggle = function () {
    const pb = App.pb; if (!pb || pb.finished) return;
    pb.playing = !pb.playing;
    if (pb.playing) schedule(100); else stopTimers();
    const c = $('#pctrl'); if (c) c.outerHTML = controlsHtml();
  };
  A.penSkip = function () { if (App.pb && !App.pb.finished) finishDay(true); };
  A.penDays = function (el) { if (App.busy) return; skipDays(Number(el.dataset.n), !!el.dataset.phase); };
  A.penSpeed = function (el) {
    PS.speed = el.dataset.v;
    const c = $('#pctrl'); if (c) c.outerHTML = controlsHtml();
  };
  A.penAuto = function () {
    PS.autoNext = !PS.autoNext;
    const c = $('#pctrl'); if (c) c.outerHTML = controlsHtml();
    const pb = App.pb;
    if (PS.autoNext && pb && pb.finished && W().season.phase !== 'done') startDay(true);
  };
  App.penControls = controlsHtml;
  const PITCH_LABEL = { all: '全打席', key: '見どころ', off: 'OFF' };
  function pitchKey() { return PS.pitch === false ? 'off' : PS.pitch === 'key' ? 'key' : 'all'; }
  App.pitchToggle = function () {
    const k = pitchKey();
    return '<button class="btn small ' + (k !== 'off' ? 'on' : '') + '" data-act="penPitch" title="1球ごとにカウントとコースを表示。「見どころ」はチャンス・ピンチ・終盤の接戦だけ1球ずつ（爆速のときは打席ごと）">1球ずつ：' + PITCH_LABEL[k] + '</button>' +
      (App.voiceToggle ? App.voiceToggle() : '');
  };
  // 全打席 → 見どころ → OFF → 全打席…
  A.penPitch = function () {
    const k = pitchKey();
    PS.pitch = k === 'all' ? 'key' : k === 'key' ? false : true;
    try { localStorage.setItem('diamondSlot.pitch', PS.pitch === 'key' ? 'key' : PS.pitch ? '1' : '0'); } catch (e) { /* noop */ }
    App.toast(PS.pitch === 'key' ? '1球ずつ表示：チャンス・ピンチ・終盤の接戦だけ' : PS.pitch ? '1球ずつ表示：すべての打席' : '1球ずつ表示：OFF（打席ごと）');
    const c = $('#pctrl'); if (c) c.outerHTML = controlsHtml();
    const v = $('#vctrl'); if (v && App.vsControls) v.outerHTML = App.vsControls();
    const pb = App.view === 'versus' ? App.vpb : App.pb;
    const sb = $('#sb-box'); if (sb && pb && pb.results) sb.innerHTML = scoreboardHtml(pb);
  };
  A.penIntro = function () {
    PS.intro = PS.intro === false;
    try { localStorage.setItem('diamondSlot.intro', PS.intro ? '1' : '0'); } catch (e) { /* noop */ }
    const c = $('#pctrl'); if (c) c.outerHTML = controlsHtml();
    const v = $('#vctrl'); if (v && App.vsControls) v.outerHTML = App.vsControls();
  };
  A.penTrendTbl = function () { PS.trendTbl = !PS.trendTbl; const s = $('#pen-side'); if (s) s.innerHTML = sideHtml(); };
  A.penTab = function (el) { PS.tab = el.dataset.v; const s = $('#pen-side'); if (s) s.innerHTML = sideHtml(); };
  A.penLead = function (el) { PS.lead = el.dataset.v; const s = $('#pen-side'); if (s) s.innerHTML = sideHtml(); };
  A.nextSeason = function () {
    const w = W();
    App.confirm('次のシーズン（' + (w.year + 1) + '年・' + w.settings.games + '試合・DH' + (w.settings.dh ? 'あり' : 'なし') + '）へ進みます。選手は1年分成長・衰えし、今季の成績は通算成績に記録されます。試合数とDHは設定から変えられます。', '進む', function () {
      App.pbStop();
      L.nextSeason(w);
      App.save();
      App.render();
      App.toast(w.year + '年シーズン開幕！');
    });
  };
  A.penBox = function () { boxModal(App.pb); };
  function boxModal(pb) {
    if (!pb) return;
    const res = pb.results[pb.fi];
    const order = [];
    res.events.forEach(function (ev) { if (ev.bat && order.indexOf(ev.bat) < 0) order.push(ev.bat); });
    let h = '';
    [0, 1].forEach(function (si) {
      const tid = si === 0 ? res.away : res.home;
      const tm = TM(pb, tid);
      h += '<h3 style="margin:10px 0 6px">' + App.teamMark(tm) + esc(tm.name) + '　' + res.score[si] + '点</h3><div class="tbl-wrap"><table class="tbl"><tr><th class="l">打者</th><th>打数</th><th>安打</th><th>本</th><th>打点</th><th>四死</th><th>三振</th></tr>';
      order.forEach(function (pid) {
        if (teamIdOf(pb, pid) !== tid) return;
        const b = pb.box[pid] || {};
        h += '<tr><td class="l">' + esc(PL(pb, pid).name) + '</td><td>' + (b.AB || 0) + '</td><td>' + (b.H || 0) + '</td><td>' + (b.HR || 0) + '</td><td>' + (b.RBI || 0) + '</td><td>' + ((b.BB || 0) + (b.HBP || 0)) + '</td><td>' + (b.SO || 0) + '</td></tr>';
      });
      h += '</table></div><div class="tbl-wrap"><table class="tbl"><tr><th class="l">投手</th><th>回</th><th>球数</th><th>安打</th><th>三振</th><th>四死</th><th>失点</th><th>自責</th></tr>';
      res.used.filter(function (u) { return u.team === tid; }).forEach(function (u) {
        const b = pb.box[u.pid] || {};
        const mark = res.dec.W === u.pid ? '（勝）' : res.dec.L === u.pid ? '（敗）' : res.dec.S === u.pid ? '（S）' : res.dec.H.indexOf(u.pid) >= 0 ? '（H）' : '';
        h += '<tr><td class="l">' + esc(PL(pb, u.pid).name) + mark + '</td><td>' + DS.fmtIPja(b.OUT || 0) + '</td><td>' + (b.NP || 0) + '</td><td>' + (b.pH || 0) + '</td><td>' + (b.pSO || 0) + '</td><td>' + (b.pBB || 0) + '</td><td>' + (b.pR || 0) + '</td><td>' + (b.ER || 0) + '</td></tr>';
      });
      h += '</table></div>';
    });
    App.modal(h, { title: esc(TM(pb, res.away).short) + ' ' + res.score[0] + ' - ' + res.score[1] + ' ' + esc(TM(pb, res.home).short) });
  }
  /* ---------- スタメン発表 ---------- */
  // sides: [先攻, 後攻]（buildSide の形）。opt: { title, dh, dur, team(tid), stat(p), pstat(p) }
  App.lineupIntro = function (sides, opt) {
    opt = opt || {};
    return new Promise(function (resolve) {
      const col = function (sd, si) {
        if (!sd || !sd.lineup) return '';
        const order = [];
        sd.lineup.forEach(function (e) { if (opt.dh !== false || e.pos !== 'DH') order.push(e); });
        if (opt.dh === false && sd.sp) order.push({ p: sd.sp, pos: 'P' });
        const tm = opt.team ? (opt.team(sd.team.id) || sd.team) : sd.team;
        const row = function (e, i) {
          return '<li style="--i:' + i + '"><span class="lu-n">' + (i + 1) + '</span><span class="lu-pos">' + DS.POS[e.pos].s + '</span><span class="lu-ava">' + App.avatar(e.p) + '</span><span class="lu-nm">' + esc(e.p.name) + '</span><span class="lu-st">' + esc(opt.stat ? opt.stat(e.p) : '') + '</span></li>';
        };
        return '<div class="lu-col" style="--tc:' + esc(sd.team.color) + '"><div class="lu-team">' + App.teamMark(tm) + '<b>' + esc(sd.team.name) + '</b><span>' + (si === 0 ? '先攻' : '後攻') + '</span></div>' +
          '<ol>' + order.map(row).join('') + '</ol>' +
          (sd.sp ? '<div class="lu-sp" style="--i:10"><span class="lu-k">先発</span><span class="lu-ava">' + App.avatar(sd.sp) + '</span><span class="lu-nm">' + esc(sd.sp.name) + '</span><span class="lu-st">' + esc(opt.pstat ? opt.pstat(sd.sp) : '') + '</span></div>' : '') + '</div>';
      };
      const d = document.createElement('div');
      d.className = 'lu-intro';
      d.setAttribute('role', 'dialog');
      d.setAttribute('aria-label', 'スタメン発表');
      d.innerHTML = '<div class="lu-box"><div class="lu-head"><span class="lu-eb">STARTING LINEUP</span><b>' + esc(opt.title || 'スタメン発表') + '</b></div>' +
        '<div class="lu-cols">' + col(sides[0], 0) + '<div class="lu-vs">VS</div>' + col(sides[1], 1) + '</div><div class="lu-tap">タップでプレイボール</div></div>';
      document.body.appendChild(d);
      if (FX) FX.play('drum');
      setTimeout(function () { if (FX && d.isConnected) FX.play('slam'); }, 900);
      let done = false;
      const close = function () { if (done) return; done = true; d.classList.add('out'); setTimeout(function () { d.remove(); resolve(); }, 240); };
      d.addEventListener('click', close);
      setTimeout(close, opt.dur || 4600);
    });
  };

  // 対戦モード（ui-versus.js）と共有する部品
  App.gameKit = {
    PS: PS, SPEED_NAME: SPEED_NAME, lvl: lvl,
    tick: tick, schedule: schedule, stopTimers: stopTimers, applyEvent: applyEvent, introThen: introThen,
    fieldHtml: fieldHtml, fieldSync: fieldSync, scoreboardHtml: scoreboardHtml, boxModal: boxModal
  };
})(window);
