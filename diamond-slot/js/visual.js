/* =========================================================
   ビジュアル部品：選手の顔（オリジナル似顔絵）・トレカ・VSカード・順位推移グラフ
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, AB = G.DS_ABIL, ABIL = AB.ABIL, L = G.DS_LEAGUE, App = G.App;
  const esc = DS.esc;

  /* ---------- 似顔絵 ---------- */
  function hash(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { return function () { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const SKIN = ['#f6d7bb', '#eec6a2', '#e2b18a', '#cf9a70', '#b57e56', '#94603d'];
  const HAIR = ['#1a1714', '#2b2018', '#4a3020', '#6a4428', '#8a6a3a', '#3a3a3a'];
  function darken(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const f = function (c) { return Math.max(0, Math.min(255, Math.round(c * k))); };
    return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (c) { return f(c).toString(16).padStart(2, '0'); }).join('');
  }
  function teamColorOf(p) {
    if (p._tc) return p._tc;
    const w = App.world;
    const t = w && L.teamOfPlayer(w, p.id);
    return t ? t.color : '#3e7cb1';
  }
  App.avatar = function (p, opt) {
    opt = opt || {};
    // 写真が設定されていれば写真を使う（opt.photo: プレビュー用URL / null で写真を使わない）
    // 対戦で使う複製選手は _ph（写真URL）・_tc（球団カラー）・_mark（帽子マーク）を持つ
    const ph = opt.photo !== undefined ? opt.photo : (p._ph !== undefined ? p._ph : (App.photo ? App.photo.url(p.id) : null));
    if (ph) return '<img class="ava ava-photo" src="' + esc(ph) + '" alt="" draggable="false">';
    const r = rng(hash(p.id || p.name));
    const skin = SKIN[Math.floor(r() * SKIN.length)];
    const hair = HAIR[Math.floor(r() * HAIR.length)];
    const tc = opt.color || teamColorOf(p);
    const tcd = darken(tc, 0.72);
    const eyes = Math.floor(r() * 5), brows = Math.floor(r() * 4), mouth = Math.floor(r() * 4);
    const eyeBlack = r() < 0.16, stubble = r() < 0.14 && (p.years || 1) > 4, sideburn = r() < 0.5;
    const face = r() < 0.5 ? 15 : 14;
    const sk2 = darken(skin, 0.82);
    let s = '<svg class="ava" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" aria-hidden="true">';
    // ユニフォーム
    s += '<path d="M6,64 C8,50 19,45.5 32,45.5 C45,45.5 56,50 58,64 Z" fill="#f2efe6"/>';
    s += '<path d="M6,64 C8,50 19,45.5 32,45.5 C45,45.5 56,50 58,64" fill="none" stroke="' + tc + '" stroke-width="1.6"/>';
    s += '<path d="M25.5,45.8 L32,54 L38.5,45.8" fill="none" stroke="' + tc + '" stroke-width="2.4" stroke-linejoin="round"/>';
    if (p.num) s += '<text x="46" y="61" font-size="8" font-weight="900" text-anchor="middle" fill="' + tc + '" font-family="sans-serif">' + p.num + '</text>';
    // 首・耳・顔
    s += '<rect x="27" y="38" width="10" height="10" rx="3" fill="' + sk2 + '"/>';
    s += '<ellipse cx="' + (32 - face - 1.5) + '" cy="31" rx="3" ry="4" fill="' + skin + '"/><ellipse cx="' + (32 + face + 1.5) + '" cy="31" rx="3" ry="4" fill="' + skin + '"/>';
    s += '<ellipse cx="32" cy="30" rx="' + face + '" ry="16" fill="' + skin + '"/>';
    if (sideburn) s += '<path d="M' + (32 - face + 0.5) + ',24 L' + (32 - face + 0.8) + ',31 L' + (32 - face + 3) + ',28 Z" fill="' + hair + '"/><path d="M' + (32 + face - 0.5) + ',24 L' + (32 + face - 0.8) + ',31 L' + (32 + face - 3) + ',28 Z" fill="' + hair + '"/>';
    if (stubble) s += '<path d="M21,36 Q32,48 43,36 Q41,44 32,45.5 Q23,44 21,36 Z" fill="' + hair + '" opacity=".22"/>';
    // 帽子
    s += '<path d="M' + (32 - face - 1) + ',24 C' + (32 - face - 1) + ',8 ' + (32 + face + 1) + ',8 ' + (32 + face + 1) + ',24 Z" fill="' + tc + '"/>';
    s += '<path d="M' + (32 - face - 2) + ',23.5 Q32,19.5 ' + (32 + face + 2) + ',23.5 Q32,28.5 ' + (32 - face - 2) + ',23.5 Z" fill="' + tcd + '"/>';
    s += '<path d="M24,14 Q32,10.5 40,14" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="1.2"/>';
    s += '<circle cx="32" cy="9.6" r="1.4" fill="' + tcd + '"/>';
    const mark = opt.mark || p._mark || (App.world && L.teamOfPlayer(App.world, p.id) ? L.teamOfPlayer(App.world, p.id).short.charAt(0) : '◆');
    s += '<text x="32" y="20.5" font-size="7.5" font-weight="900" text-anchor="middle" fill="#fff" font-family="sans-serif">' + esc(mark) + '</text>';
    // 眉
    const by = 26.5;
    const bw = brows === 3 ? 2 : 1.4;
    const bt = [[-1, 0], [1.4, -0.6], [-1.2, 0.6], [0.6, 0]][brows];
    s += '<path d="M23.5,' + (by + bt[0]) + ' L29,' + (by + bt[1]) + '" stroke="' + hair + '" stroke-width="' + bw + '" stroke-linecap="round"/>';
    s += '<path d="M40.5,' + (by + bt[0]) + ' L35,' + (by + bt[1]) + '" stroke="' + hair + '" stroke-width="' + bw + '" stroke-linecap="round"/>';
    // 目
    const ey = 31;
    if (eyeBlack) s += '<rect x="22.5" y="34" width="6.5" height="1.8" rx=".8" fill="#111"/><rect x="35" y="34" width="6.5" height="1.8" rx=".8" fill="#111"/>';
    if (eyes === 0) s += '<circle cx="26.3" cy="' + ey + '" r="1.7" fill="#1a1a1a"/><circle cx="37.7" cy="' + ey + '" r="1.7" fill="#1a1a1a"/><circle cx="26.8" cy="' + (ey - 0.6) + '" r=".5" fill="#fff"/><circle cx="38.2" cy="' + (ey - 0.6) + '" r=".5" fill="#fff"/>';
    else if (eyes === 1) s += '<path d="M24,' + ey + ' L28.6,' + (ey - 0.6) + '" stroke="#1a1a1a" stroke-width="1.8" stroke-linecap="round"/><path d="M40,' + ey + ' L35.4,' + (ey - 0.6) + '" stroke="#1a1a1a" stroke-width="1.8" stroke-linecap="round"/>';
    else if (eyes === 2) s += '<ellipse cx="26.3" cy="' + ey + '" rx="2.6" ry="2.1" fill="#fff"/><ellipse cx="37.7" cy="' + ey + '" rx="2.6" ry="2.1" fill="#fff"/><circle cx="26.6" cy="' + ey + '" r="1.3" fill="#1a1a1a"/><circle cx="37.4" cy="' + ey + '" r="1.3" fill="#1a1a1a"/>';
    else if (eyes === 3) s += '<path d="M24,' + (ey + 0.6) + ' Q26.3,' + (ey - 1.8) + ' 28.6,' + (ey + 0.6) + '" fill="none" stroke="#1a1a1a" stroke-width="1.5" stroke-linecap="round"/><path d="M35.4,' + (ey + 0.6) + ' Q37.7,' + (ey - 1.8) + ' 40,' + (ey + 0.6) + '" fill="none" stroke="#1a1a1a" stroke-width="1.5" stroke-linecap="round"/>';
    else s += '<path d="M23.8,' + ey + ' Q26.3,' + (ey - 2.2) + ' 28.8,' + (ey - 0.4) + ' Q26.3,' + (ey + 1.6) + ' 23.8,' + ey + ' Z" fill="#1a1a1a"/><path d="M40.2,' + ey + ' Q37.7,' + (ey - 2.2) + ' 35.2,' + (ey - 0.4) + ' Q37.7,' + (ey + 1.6) + ' 40.2,' + ey + ' Z" fill="#1a1a1a"/>';
    // 鼻・口
    s += '<path d="M32.4,32 Q30.6,36.2 32.8,36.8" fill="none" stroke="' + sk2 + '" stroke-width="1.2" stroke-linecap="round"/>';
    if (mouth === 0) s += '<path d="M27.5,40 Q32,43.2 36.5,40" fill="none" stroke="#6a2a20" stroke-width="1.4" stroke-linecap="round"/>';
    else if (mouth === 1) s += '<path d="M28.5,40.6 L35.5,40.6" stroke="#6a2a20" stroke-width="1.4" stroke-linecap="round"/>';
    else if (mouth === 2) s += '<path d="M27,39.4 Q32,45 37,39.4 Z" fill="#6a2a20"/><path d="M28,39.8 L36,39.8 L35.6,41 L28.4,41 Z" fill="#fff"/>';
    else s += '<ellipse cx="32" cy="40.8" rx="2" ry="1.6" fill="#6a2a20"/>';
    s += '</svg>';
    return s;
  };

  /* ---------- レアリティとトレカ ---------- */
  App.rarity = function (ov) {
    if (ov >= 100) return { k: 'L', n: 'LEGEND' };
    if (ov >= 90) return { k: 'S', n: 'SUPER STAR' };
    if (ov >= 80) return { k: 'A', n: 'STAR' };
    if (ov >= 70) return { k: 'B', n: 'REGULAR' };
    if (ov >= 60) return { k: 'C', n: 'PLAYER' };
    return { k: 'N', n: 'ROOKIE' };
  };
  App.tcard = function (p, opt) {
    opt = opt || {};
    const ov = DS.overall(p);
    const rr = App.rarity(ov);
    const w = App.world;
    const team = p._team || (w ? L.teamOfPlayer(w, p.id) : null);
    const tc = team ? team.color : '#3e7cb1';
    const abs = p.sp.slice().sort(function (a, b) { const o = { g: 0, b: 1, br: 2, gr: 3, r: 4 }; return o[ABIL[a].k] - o[ABIL[b].k]; }).slice(0, 3);
    let mini;
    if (p.type === 'B') mini = '<span>弾' + p.traj + '</span><span>ミ' + App.rk(p.meet) + '</span><span>パ' + App.rk(p.power) + '</span><span>走' + App.rk(p.speed) + '</span><span>肩' + App.rk(p.arm) + '</span><span>守' + App.rk(p.field) + '</span>';
    else mini = '<span>' + p.velo + 'km</span><span>コ' + App.rk(p.ctrl) + '</span><span>ス' + App.rk(p.stam) + '</span><span>変' + DS.breakSum(p) + '</span>';
    const tag = opt.button === false ? 'div' : 'button';
    return '<' + tag + ' class="tcard r-' + rr.k + (opt.big ? ' big' : '') + '"' + (tag === 'button' ? ' data-act="player" data-id="' + p.id + '"' : '') + ' style="--tc:' + tc + '">' +
      '<div class="tc-in"><div class="tc-top"><span class="tc-pos">' + DS.POS[p.pos].s + '</span><span class="tc-rar">' + rr.n + '</span><span class="tc-ov">' + App.rk(ov) + '<b>' + ov + '</b></span></div>' +
      '<div class="tc-ava">' + App.avatar(p, opt.photo !== undefined ? { photo: opt.photo } : null) + '</div>' +
      '<div class="tc-name">' + esc(p.name) + '</div>' +
      '<div class="tc-sub">' + esc(team ? team.short + '所属' : '名鑑') + (p.draft ? '・' + esc(p.draft.replace('ドラフト', 'D')) : '') + '</div>' +
      '<div class="tc-stats">' + mini + '</div>' +
      '<div class="tc-ab">' + (abs.length ? abs.map(function (id) { return '<span class="ab ab-' + ABIL[id].k + '">' + esc(App.abName(p, id)) + '</span>'; }).join('') : '<span class="muted small">特能なし</span>') + '</div>' +
      '</div><div class="tc-holo"></div></' + tag + '>';
  };

  /* ---------- VSカード ---------- */
  function bar(label, a, b, ca, cb) {
    const tot = Math.max(1, a + b);
    return '<div class="vs-row"><span class="vs-v num">' + Math.round(a) + '</span><div class="vs-bar"><i style="width:' + (a / tot * 100).toFixed(1) + '%;background:' + ca + '"></i><i style="width:' + (b / tot * 100).toFixed(1) + '%;background:' + cb + '"></i></div><span class="vs-v num">' + Math.round(b) + '</span><span class="vs-k">' + label + '</span></div>';
  }
  App.vsCard = function (awayId, homeId, opt) {
    opt = opt || {};
    const w = App.world;
    const aw = L.teamById(w, awayId), hm = L.teamById(w, homeId);
    const pa = L.teamPower(w, aw), ph = L.teamPower(w, hm);
    const sa = L.probableStarter(w, aw), sh = L.probableStarter(w, hm);
    const ra = w.season.rec[aw.id], rh = w.season.rec[hm.id];
    const side = function (t, rec, sp) {
      const s = sp ? (w.season.stats[sp.id] || {}) : {};
      return '<div class="vs-team"><div class="vs-name">' + App.teamMark(t) + esc(t.name) + '</div><div class="small muted">' + rec.W + '勝' + rec.L + '敗' + (rec.T ? rec.T + '分' : '') + '</div>' +
        (sp ? '<div class="vs-sp"><div class="vs-ava">' + App.avatar(sp) + '</div><div><div class="small muted">予告先発</div><b>' + esc(sp.name) + '</b><div class="small muted">' + (s.W || 0) + '勝' + (s.L || 0) + '敗 防' + DS.fmtERA(s.ER || 0, s.OUT || 0) + '</div></div></div>' : '') + '</div>';
    };
    return '<div class="vscard">' +
      '<div class="vs-head">' + side(aw, ra, sa) + '<div class="vs-mid led">VS</div>' + side(hm, rh, sh) + '</div>' +
      '<div class="vs-bars">' + bar('打撃', pa.bat, ph.bat, aw.color, hm.color) + bar('投手', pa.pit, ph.pit, aw.color, hm.color) + bar('守備', pa.def, ph.def, aw.color, hm.color) + bar('走力', pa.spd, ph.spd, aw.color, hm.color) + '</div>' +
      (opt.note ? '<p class="small muted" style="margin:8px 0 0">' + opt.note + '</p>' : '') + '</div>';
  };

  /* ---------- 順位推移グラフ（自軍を強調、他球団は控えめなグレー） ---------- */
  const TREND_ME = '#d98a1c', TREND_OTHER = '#6f8f7e';
  App.trendChart = function () {
    const w = App.world, st = w.season;
    const tr = st.trend || [];
    if (tr.length < 2) return '<div class="empty">数試合こなすと、貯金の推移がここに表示されます</div>';
    const me = App.userTeam();
    const W0 = 600, H0 = 250, ml = 36, mr = 74, mt = 14, mb = 26;
    const pw = W0 - ml - mr, ph = H0 - mt - mb;
    let lo = 0, hi = 0;
    tr.forEach(function (x) { Object.keys(x.v).forEach(function (k) { lo = Math.min(lo, x.v[k]); hi = Math.max(hi, x.v[k]); }); });
    const span = Math.max(4, hi - lo);
    const step = span <= 8 ? 2 : span <= 20 ? 5 : span <= 40 ? 10 : 20;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    if (hi === lo) hi = lo + step;
    const n = tr.length - 1;
    const X = function (i) { return ml + (n ? i / n : 0) * pw; };
    const Y = function (v) { return mt + (hi - v) / (hi - lo) * ph; };
    let s = '<svg class="trend-svg" viewBox="0 0 ' + W0 + ' ' + H0 + '" role="img" aria-label="貯金の推移" data-n="' + n + '" data-ml="' + ml + '" data-pw="' + pw + '">';
    for (let v = lo; v <= hi; v += step) {
      s += '<line x1="' + ml + '" x2="' + (ml + pw) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" class="tg-grid' + (v === 0 ? ' zero' : '') + '"/>';
      s += '<text x="' + (ml - 6) + '" y="' + (Y(v) + 4) + '" class="tg-tick" text-anchor="end">' + (v > 0 ? '+' + v : v) + '</text>';
    }
    const xt = n <= 10 ? 1 : n <= 40 ? 10 : 20;
    for (let i = 0; i <= n; i += xt) s += '<text x="' + X(i) + '" y="' + (H0 - 8) + '" class="tg-tick" text-anchor="middle">' + i + '</text>';
    const teams = w.teams.slice().sort(function (a, b) { return (a.id === me.id) - (b.id === me.id); });
    teams.forEach(function (t) {
      const pts = tr.map(function (x, i) { return X(i).toFixed(1) + ',' + Y(x.v[t.id] || 0).toFixed(1); }).join(' ');
      const mine = t.id === me.id;
      s += '<polyline points="' + pts + '" class="tg-line' + (mine ? ' me' : '') + '" style="stroke:' + (mine ? TREND_ME : TREND_OTHER) + '"/>';
    });
    // 自軍の終点（ドット＋ラベル）
    const lastV = tr[n].v[me.id] || 0;
    s += '<circle cx="' + X(n) + '" cy="' + Y(lastV) + '" r="4.5" fill="' + TREND_ME + '" class="tg-dot"/>';
    s += '<text x="' + (X(n) + 9) + '" y="' + (Y(lastV) + 4) + '" class="tg-label">' + esc(me.short) + ' ' + (lastV > 0 ? '+' + lastV : lastV) + '</text>';
    s += '<line class="tg-cross" x1="0" x2="0" y1="' + mt + '" y2="' + (mt + ph) + '" visibility="hidden"/>';
    s += '<rect class="tg-hit" x="' + ml + '" y="' + mt + '" width="' + pw + '" height="' + ph + '" fill="transparent"/>';
    s += '</svg>';
    const legend = '<div class="tg-legend small"><span><i style="background:' + TREND_ME + '"></i>' + esc(me.name) + '</span><span><i style="background:' + TREND_OTHER + '"></i>他の5球団（なぞると球団名と数値）</span><span class="muted">縦軸＝貯金（勝ち−負け）、横軸＝試合数</span></div>';
    return '<div class="trend-wrap" id="trend-wrap">' + legend + '<div class="trend-plot">' + s + '<div class="tg-tip" hidden></div></div></div>';
  };
  App.trendTable = function () {
    const w = App.world, tr = w.season.trend || [];
    if (tr.length < 2) return '';
    const idx = [];
    for (let i = 0; i < tr.length; i += Math.max(1, Math.round(tr.length / 8))) idx.push(i);
    if (idx[idx.length - 1] !== tr.length - 1) idx.push(tr.length - 1);
    return '<div class="tbl-wrap"><table class="tbl"><tr><th class="l">球団</th>' + idx.map(function (i) { return '<th>' + i + '試合</th>'; }).join('') + '</tr>' +
      w.teams.map(function (t) { return '<tr class="' + (t.isUser ? 'me' : '') + '"><td class="l">' + esc(t.short) + '</td>' + idx.map(function (i) { const v = tr[i].v[t.id] || 0; return '<td>' + (v > 0 ? '+' + v : v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>';
  };
  /* ---------- 選手カードを画像（PNG）にする ---------- */
  const RK_COL = { S: '#ff6fd8', A: '#ff5a5f', B: '#ff8c42', C: '#ffc53d', D: '#d4dc4a', E: '#7ed957', F: '#4cb3ff', G: '#98a3ae' };
  const FRAME = {
    N: ['#6a7a72', '#2c3a33', '#56665e'],
    C: ['#e0a070', '#8a5028', '#d08a58'],
    B: ['#f4f6f8', '#8f9aa6', '#e6eaee', '#7c8792'],
    A: ['#fff1a8', '#f5c542', '#a8730e', '#ffe27a'],
    S: ['#ff9ae0', '#ffe27a', '#9ec8ff', '#ff6fd8'],
    L: ['#ff3b3b', '#ffb52e', '#f5e642', '#3dbb6c', '#3f8cff', '#a07cff', '#ff3b3b']
  };
  const AB_COL = { g: ['#ffe27a', '#c8901a', '#3a2603'], b: ['#2d6fe0', '#2d6fe0', '#fff'], r: ['#d9363e', '#d9363e', '#fff'], br: ['#2d6fe0', '#d9363e', '#fff'], gr: ['#23874b', '#23874b', '#fff'] };
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function loadImg(src) { return new Promise(function (res) { const im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = src; }); }
  function mixHex(a, b, k) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const c = [16, 8, 0].map(function (sh) { return Math.round(((pa >> sh) & 255) * k + ((pb >> sh) & 255) * (1 - k)); });
    return '#' + c.map(function (v) { return v.toString(16).padStart(2, '0'); }).join('');
  }
  function fitFont(ctx, text, maxW, size, tpl) {
    let sz = size;
    ctx.font = tpl.replace('%s', sz);
    while (ctx.measureText(text).width > maxW && sz > 12) { sz -= 2; ctx.font = tpl.replace('%s', sz); }
  }
  async function drawCard(p, withFace) {
    const W0 = 600, H0 = 840;
    const cv = document.createElement('canvas'); cv.width = W0; cv.height = H0;
    const ctx = cv.getContext('2d');
    const IMPACT = '"Dela Gothic One", "Hiragino Sans", sans-serif', LED = '"DotGothic16", monospace', BODY = '"Zen Kaku Gothic New", "Hiragino Sans", "Yu Gothic", sans-serif';
    const w = App.world, ov = DS.overall(p), rar = App.rarity(ov);
    const team = p._team || (w ? L.teamOfPlayer(w, p.id) : null), tc = team ? team.color : '#3e7cb1';
    // 外枠
    const st = FRAME[rar.k];
    const g = ctx.createLinearGradient(0, 0, W0, H0);
    st.forEach(function (c, i) { g.addColorStop(i / (st.length - 1), c); });
    rrect(ctx, 0, 0, W0, H0, 36); ctx.fillStyle = g; ctx.fill();
    // 内側
    const ix = 18, iy = 18, iw = W0 - 36, ih = H0 - 36;
    ctx.save(); rrect(ctx, ix, iy, iw, ih, 26); ctx.clip();
    const g2 = ctx.createLinearGradient(0, iy, 0, iy + ih);
    g2.addColorStop(0, mixHex(tc, '#0d1a14', 0.5)); g2.addColorStop(0.56, '#0d1a14'); g2.addColorStop(1, '#08120d');
    ctx.fillStyle = g2; ctx.fillRect(ix, iy, iw, ih);
    ctx.globalAlpha = 0.09; ctx.fillStyle = '#fff';
    for (let i = 0; i < 18; i++) {
      const a0 = i / 18 * Math.PI * 2, a1 = a0 + Math.PI / 30;
      ctx.beginPath(); ctx.moveTo(W0 / 2, 270);
      ctx.lineTo(W0 / 2 + Math.cos(a0) * 700, 270 + Math.sin(a0) * 700); ctx.lineTo(W0 / 2 + Math.cos(a1) * 700, 270 + Math.sin(a1) * 700);
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    // 上段：守備位置・レア度・総合
    ctx.textBaseline = 'middle';
    rrect(ctx, 40, 40, 78, 42, 10); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '900 24px ' + BODY; ctx.textAlign = 'center'; ctx.fillText(DS.POS[p.pos].s, 79, 62);
    ctx.textAlign = 'left'; ctx.font = '22px ' + IMPACT; ctx.fillText(rar.n, 132, 62);
    const rk = DS.rankOf(ov);
    ctx.textAlign = 'right'; ctx.font = '40px ' + LED; ctx.fillStyle = '#fff'; ctx.fillText(String(ov), W0 - 40, 63);
    const nw = ctx.measureText(String(ov)).width;
    ctx.font = '50px ' + LED; ctx.fillStyle = RK_COL[rk]; ctx.fillText(rk, W0 - 50 - nw, 61);
    // 顔
    const cx = W0 / 2, cy = 272, R = 160;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#16281f'; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    const bg = ctx.createRadialGradient(cx, cy - 70, 10, cx, cy, R);
    bg.addColorStop(0, 'rgba(255,255,255,.3)'); bg.addColorStop(1, 'rgba(0,0,0,.3)');
    ctx.fillStyle = bg; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    let im = null;
    const purl = p._ph !== undefined ? p._ph : (App.photo && App.photo.url(p.id));
    if (purl) im = await loadImg(purl);
    else if (withFace) im = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(App.avatar(p, { photo: null })));
    if (im) ctx.drawImage(im, cx - R, cy - R, R * 2, R * 2);
    else { ctx.fillStyle = tc; ctx.font = '150px ' + IMPACT; ctx.textAlign = 'center'; ctx.fillText(p.name.charAt(0), cx, cy + 8); }
    ctx.restore();
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(255,255,255,.4)';
    ctx.beginPath(); ctx.arc(cx, cy, R + 3.5, 0, Math.PI * 2); ctx.stroke();
    if (p.num) {
      const bx = cx + R * 0.58, by = cy + R * 0.62;
      rrect(ctx, bx, by, 84, 50, 12); ctx.fillStyle = '#ffb52e'; ctx.fill();
      ctx.fillStyle = '#1d1405'; ctx.font = '32px ' + LED; ctx.textAlign = 'center'; ctx.fillText(String(p.num), bx + 42, by + 26);
    }
    // 名前
    ctx.textAlign = 'center';
    fitFont(ctx, p.name, iw - 60, 52, '%spx ' + IMPACT);
    ctx.lineJoin = 'round'; ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(0,0,0,.6)';
    ctx.strokeText(p.name, cx, 490); ctx.fillStyle = '#fff'; ctx.fillText(p.name, cx, 490);
    const sub = [team ? team.name : '名鑑', DS.POS[p.pos].n, DS.handStr(p)].concat(p.draft ? [p.draft] : []).join('・');
    fitFont(ctx, sub, iw - 60, 21, '700 %spx ' + BODY);
    ctx.fillStyle = '#b9cdc1'; ctx.fillText(sub, cx, 534);
    // 能力
    const cells = p.type === 'B'
      ? [['弾道', null, String(p.traj)], ['ミート', p.meet], ['パワー', p.power], ['走力', p.speed], ['肩力', p.arm], ['守備', p.field]]
      : [['球速', null, p.velo + 'km'], ['コントロール', p.ctrl], ['スタミナ', p.stam], ['変化球', null, String(DS.breakSum(p))]];
    const cols = p.type === 'B' ? 3 : 4, cw = (iw - 44 - (cols - 1) * 8) / cols, ch = 62;
    cells.forEach(function (c, i) {
      const x = ix + 22 + (i % cols) * (cw + 8), y = 566 + Math.floor(i / cols) * (ch + 8);
      rrect(ctx, x, y, cw, ch, 10); ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fill();
      ctx.textAlign = 'left'; ctx.fillStyle = '#94ad9f'; ctx.font = '700 15px ' + BODY; ctx.fillText(c[0], x + 10, y + 16);
      if (c[1] != null) {
        const r2 = DS.rankOf(c[1]);
        ctx.font = '34px ' + LED; ctx.fillStyle = RK_COL[r2]; ctx.fillText(r2, x + 10, y + 42);
        ctx.font = '24px ' + LED; ctx.fillStyle = '#edf3ea'; ctx.textAlign = 'right'; ctx.fillText(String(c[1]), x + cw - 10, y + 43);
      } else { ctx.font = '28px ' + LED; ctx.fillStyle = '#ffb52e'; ctx.textAlign = 'right'; ctx.fillText(c[2], x + cw - 10, y + 42); }
    });
    let y0 = 566 + Math.ceil(cells.length / cols) * (ch + 8) + 6;
    if (p.type === 'P' && p.pitches.length) {
      const txt = p.pitches.map(function (x) { return DS.PITCHES[x.k].n + x.lv; }).join('  ');
      ctx.textAlign = 'center'; fitFont(ctx, txt, iw - 50, 18, '700 %spx ' + BODY); ctx.fillStyle = '#c7d8cd'; ctx.fillText(txt, cx, y0 + 10); y0 += 30;
    }
    // 特殊能力チップ（最大2行）
    const order = { g: 0, b: 1, br: 2, gr: 3, r: 4 };
    const abs = p.sp.filter(function (id) { return ABIL[id]; }).sort(function (a, b) { return order[ABIL[a].k] - order[ABIL[b].k]; });
    ctx.font = '700 17px ' + BODY;
    const chips = abs.map(function (id) { const n = App.abName(p, id); return { n: n, k: ABIL[id].k, w: ctx.measureText(n).width + 22 }; });
    const rows = [[]]; let rowW = 0; const maxW = iw - 40;
    chips.forEach(function (c) {
      if (rowW + c.w > maxW && rows[rows.length - 1].length) { if (rows.length >= 2) return; rows.push([]); rowW = 0; }
      if (rowW + c.w > maxW) return;
      rows[rows.length - 1].push(c); rowW += c.w + 6;
    });
    const shown = rows.reduce(function (n, r) { return n + r.length; }, 0);
    rows.forEach(function (r, ri) {
      if (!r.length) return;
      const tw = r.reduce(function (s2, c) { return s2 + c.w; }, 0) + (r.length - 1) * 6;
      let x = cx - tw / 2; const y = y0 + ri * 36;
      r.forEach(function (c) {
        const col = AB_COL[c.k];
        const gg = ctx.createLinearGradient(x, 0, x + c.w, 0);
        if (c.k === 'br') { gg.addColorStop(0, col[0]); gg.addColorStop(0.5, col[0]); gg.addColorStop(0.5, col[1]); gg.addColorStop(1, col[1]); }
        else { gg.addColorStop(0, col[0]); gg.addColorStop(1, col[1]); }
        rrect(ctx, x, y, c.w, 30, 7); ctx.fillStyle = gg; ctx.fill();
        ctx.fillStyle = col[2]; ctx.textAlign = 'center'; ctx.fillText(c.n, x + c.w / 2, y + 16);
        x += c.w + 6;
      });
    });
    if (!abs.length) { ctx.fillStyle = '#6c8577'; ctx.textAlign = 'center'; ctx.fillText('特殊能力なし', cx, y0 + 16); }
    else if (shown < abs.length) { ctx.fillStyle = '#94ad9f'; ctx.font = '700 15px ' + BODY; ctx.textAlign = 'center'; ctx.fillText('ほか ' + (abs.length - shown) + '個', cx, y0 + rows.length * 36 + 10); }
    // フッター
    ctx.font = '17px ' + IMPACT; ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.textAlign = 'left'; ctx.fillText('DIAMOND SLOT', 44, H0 - 46);
    ctx.textAlign = 'right'; ctx.font = '18px ' + LED; ctx.fillText((w ? w.year : '') + (p.titles && p.titles.length ? '  ★' + p.titles.length : ''), W0 - 44, H0 - 46);
    // ホロ
    if ('ASL'.indexOf(rar.k) >= 0) {
      ctx.save(); rrect(ctx, ix, iy, iw, ih, 26); ctx.clip();
      const hg = ctx.createLinearGradient(0, 0, W0, H0);
      hg.addColorStop(0.3, 'rgba(255,255,255,0)'); hg.addColorStop(0.45, rar.k === 'A' ? 'rgba(255,240,180,.16)' : 'rgba(255,150,230,.18)');
      hg.addColorStop(0.52, 'rgba(160,210,255,.16)'); hg.addColorStop(0.66, 'rgba(255,255,255,0)');
      ctx.fillStyle = hg; ctx.fillRect(0, 0, W0, H0); ctx.restore();
    }
    return cv.toDataURL('image/png');
  }
  App.cardImage = async function (p) {
    try {
      if (document.fonts && document.fonts.load) await Promise.all(['40px "Dela Gothic One"', '30px "DotGothic16"', '700 20px "Zen Kaku Gothic New"', '900 20px "Zen Kaku Gothic New"'].map(function (f) { return document.fonts.load(f).catch(function () { return null; }); }));
    } catch (e) { /* 読めなくても既定フォントで描く */ }
    try { return await drawCard(p, true); }
    catch (e) {
      try { return await drawCard(p, false); } catch (e2) { return null; }
    }
  };
  let lastCard = null;
  function dataToFile(d, name) {
    try {
      const bin = atob(d.slice(d.indexOf(',') + 1));
      const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return new File([u], name, { type: 'image/png' });
    } catch (e) { return null; }
  }
  App.actions.cardImage = function (el) {
    const w = App.world, pid = el.dataset.id;
    const p = w.players[pid] || (w.success && w.success.p && w.success.p.id === pid ? w.success.p : null);
    if (!p) return;
    App.toast('カード画像を作っています…');
    App.cardImage(p).then(function (url) {
      if (!url) { App.toast('カード画像を作れませんでした'); return; }
      const fname = (p.name.replace(/[\s\\/:*?"<>|]+/g, '') || 'player') + '_card.png';
      const file = dataToFile(url, fname);
      let canShare = false;
      // 共有シートは単体のブラウザで開いたときだけ（Claude のページ内では使えない）
      try { canShare = !G.claude && !!(file && navigator.canShare && navigator.canShare({ files: [file] })); } catch (e) { canShare = false; }
      lastCard = { file: file, name: p.name, fname: fname };
      App.modal('<div class="cardimg-wrap"><img class="cardimg" src="' + url + '" alt="' + esc(p.name) + 'の選手カード"></div>' +
        '<p class="small muted" style="margin:10px 0">保存ボタンが効かないときは、画像を長押し（パソコンは右クリック）して保存してください。</p>' +
        '<div class="row"><button class="btn primary" data-act="cardSave">画像を保存</button>' + (canShare ? '<button class="btn" data-act="cardShare">共有する</button>' : '') +
        (w.players[pid] ? '<button class="btn" data-act="player" data-id="' + pid + '">選手データへ</button>' : '') + '<button class="btn" data-act="closeModal">閉じる</button></div>', { title: '選手カード' });
      if (G.FX) G.FX.play('coin');
    });
  };
  App.actions.cardSave = function () {
    if (!lastCard || !lastCard.file) return;
    App.saveFile(lastCard.fname, lastCard.file);
  };
  App.actions.cardShare = function () {
    if (!lastCard || !lastCard.file) return;
    try { navigator.share({ files: [lastCard.file], title: lastCard.name }).catch(function () { /* キャンセル */ }); }
    catch (e) { App.toast('この環境では共有できませんでした'); }
  };

  // ホバー／タップで十字線とツールチップ
  function trendHover(e) {
    const svg = e.target.closest && e.target.closest('.trend-svg');
    if (!svg) return;
    const w = App.world, tr = w.season.trend || [];
    const n = Number(svg.dataset.n), ml = Number(svg.dataset.ml), pw = Number(svg.dataset.pw);
    const rect = svg.getBoundingClientRect();
    const vx = (e.clientX - rect.left) / rect.width * 600;
    const i = Math.max(0, Math.min(n, Math.round((vx - ml) / pw * n)));
    const x = ml + (n ? i / n : 0) * pw;
    const cross = svg.querySelector('.tg-cross');
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
    const tip = svg.parentNode.querySelector('.tg-tip');
    const rows = w.teams.map(function (t) { return { t: t, v: (tr[i] && tr[i].v[t.id]) || 0 }; }).sort(function (a, b) { return b.v - a.v; });
    tip.innerHTML = '<div class="small muted">' + i + '試合時点</div>' + rows.map(function (r) { return '<div class="tg-row' + (r.t.isUser ? ' me' : '') + '">' + App.teamMark(r.t) + esc(r.t.short) + '<b class="num">' + (r.v > 0 ? '+' + r.v : r.v) + '</b></div>'; }).join('');
    tip.hidden = false;
    const px = x / 600 * rect.width;
    tip.style.left = (px > rect.width * 0.6 ? px - tip.offsetWidth - 12 : px + 12) + 'px';
  }
  document.addEventListener('pointermove', trendHover);
  document.addEventListener('pointerdown', trendHover);
  document.addEventListener('pointerleave', function () { /* noop */ }, true);
  document.addEventListener('pointerout', function (e) {
    const svg = e.target.closest && e.target.closest('.trend-svg');
    if (!svg || (e.relatedTarget && svg.contains(e.relatedTarget))) return;
    const c = svg.querySelector('.tg-cross'); if (c) c.setAttribute('visibility', 'hidden');
    const tip = svg.parentNode.querySelector('.tg-tip'); if (tip) tip.hidden = true;
  });
})(window);
