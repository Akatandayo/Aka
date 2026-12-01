/* =========================================================
   リーグ：球団生成・オーダー自動編成・日程・成績・順位・表彰・翌年
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, EN = G.DS_ENGINE;
  const has = DS.has, clamp = DS.clamp;

  const CPU_TEAMS = [
    { name: '北都ブリザーズ', short: '北都', color: '#5aa9e6' },
    { name: '湾岸シャークス', short: '湾岸', color: '#3e7cb1' },
    { name: '紅葉フォクシーズ', short: '紅葉', color: '#e4572e' },
    { name: '火の国サラマンダーズ', short: '火国', color: '#d7263d' },
    { name: '桜坂ペンギンズ', short: '桜坂', color: '#f49cbb' },
    { name: '鉄橋ブルズ', short: '鉄橋', color: '#8d99ae' },
    { name: '雷鳴サンダーバーズ', short: '雷鳴', color: '#f6c90e' },
    { name: '天空ファルコンズ', short: '天空', color: '#7bd389' },
    { name: '白浜ドルフィンズ', short: '白浜', color: '#4ecdc4' },
    { name: '森林オウルズ', short: '森林', color: '#6b8f71' }
  ];
  const LEVELS = { easy: 52, normal: 60, hard: 66, oni: 72 };
  const LEVEL_NAMES = { easy: 'やさしい', normal: 'ふつう', hard: 'つよい', oni: '鬼' };

  const BAT_KEYS = ['G', 'PA', 'AB', 'H', 'D', 'T', 'HR', 'RBI', 'R', 'BB', 'HBP', 'SO', 'SB', 'CS', 'SH', 'SF', 'GDP', 'E'];
  const PIT_KEYS = ['pG', 'GS', 'W', 'L', 'SV', 'HLD', 'OUT', 'pH', 'pHR', 'pBB', 'pSO', 'pR', 'ER', 'CG', 'SHO', 'BF', 'NP'];

  /* ---------- 球団生成 ---------- */
  function genRoster(world, level) {
    const ids = [];
    function addP(p) { world.players[p.id] = p; ids.push(p.id); p.years = DS.ri(1, 12); }
    const regulars = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];
    regulars.forEach(function (pos) { addP(DS.genBatter(level + DS.ri(-2, 4), pos)); });
    addP(DS.genBatter(level - 3, 'C'));
    addP(DS.genBatter(level - 4, DS.pick(['2B', 'SS'])));
    addP(DS.genBatter(level - 4, DS.pick(['3B', '1B'])));
    addP(DS.genBatter(level - 3, DS.pick(['LF', 'CF', 'RF'])));
    addP(DS.genBatter(level - 1, DS.pick(['1B', 'LF', 'RF', '3B'])));
    for (let i = 0; i < 6; i++) addP(DS.genPitcher(level + (i < 3 ? 2 : -2), 'SP'));
    for (let i = 0; i < 6; i++) addP(DS.genPitcher(level + (i < 2 ? 2 : -3), 'RP'));
    addP(DS.genPitcher(level + 4, 'CP'));
    return ids;
  }
  function assignNumbers(world, team) {
    const used = {};
    team.roster.forEach(function (pid) { const p = world.players[pid]; if (p.num && !used[p.num]) used[p.num] = 1; else p.num = 0; });
    team.roster.forEach(function (pid) {
      const p = world.players[pid];
      if (p.num) return;
      const pool = p.type === 'P' ? [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 26, 28, 29, 41, 42, 43, 45, 46, 47, 48, 49] : p.pos === 'C' ? [2, 22, 27, 37, 39, 57] : [1, 3, 4, 5, 6, 7, 8, 9, 10, 23, 24, 25, 31, 33, 35, 44, 51, 55];
      let n = pool.find(function (x) { return !used[x]; });
      if (!n) { n = 60; while (used[n]) n++; }
      used[n] = 1; p.num = n;
    });
  }
  function createWorld(opt) {
    const world = {
      v: 1, settings: { dh: opt.dh !== false, games: opt.games || 60, level: opt.level || 'normal' },
      teams: [], userTid: 't0', players: {}, vault: [], season: null, history: [], success: null, successCount: 0, year: 2027
    };
    const lv = LEVELS[world.settings.level] || 56;
    const user = { id: 't0', name: opt.teamName || 'ダイヤモンズ', short: (opt.teamShort || (opt.teamName || 'ダイヤ').slice(0, 2)), color: opt.color || '#ffb52e', isUser: true };
    user.roster = genRoster(world, lv - 3);
    user.roster.forEach(function (pid) { world.players[pid].origin = 'init'; });
    world.teams.push(user);
    DS.shuffle(CPU_TEAMS.slice()).slice(0, 5).forEach(function (t, i) {
      const team = { id: 't' + (i + 1), name: t.name, short: t.short, color: t.color, isUser: false };
      team.roster = genRoster(world, lv + DS.ri(-3, 3));
      world.teams.push(team);
    });
    world.teams.forEach(function (t) { assignNumbers(world, t); autoArrange(world, t); });
    newSeason(world);
    return world;
  }

  /* ---------- オーダー自動編成 ---------- */
  function autoArrange(world, team, opt) {
    opt = opt || {};
    const st = world.season;
    const avail = function (pid) { return !(st && st.inj && st.inj[pid] > 0); };
    const ps = team.roster.map(function (id) { return world.players[id]; }).filter(Boolean);
    let bats = ps.filter(function (p) { return p.type === 'B' && (opt.ignoreInjury || avail(p.id)); });
    const pits = ps.filter(function (p) { return p.type === 'P'; });
    const order = ['C', 'SS', '2B', 'CF', '3B', 'RF', 'LF', '1B'];
    const chosen = {};
    const used = new Set();
    order.forEach(function (pos) {
      let best = null, bv = -1e9;
      bats.forEach(function (p) {
        if (used.has(p.id)) return;
        let v = DS.hitValue(p) * 0.55 + DS.defValue(p, pos) * 1.0 + (DS.canPlay(p, pos) ? 30 : 0);
        if (v > bv) { bv = v; best = p; }
      });
      if (best) { chosen[pos] = best; used.add(best.id); }
    });
    let dhP = null, dv = -1e9;
    bats.forEach(function (p) { if (!used.has(p.id)) { const v = DS.hitValue(p); if (v > dv) { dv = v; dhP = p; } } });
    if (dhP) { chosen.DH = dhP; used.add(dhP.id); }
    const nine = Object.keys(chosen).map(function (pos) { return { p: chosen[pos], pos: pos }; });
    team.lineup = battingOrder(nine).map(function (e) { return { pid: e.p.id, pos: e.pos }; });
    // 投手
    const sps = pits.filter(function (p) { return p.pos === 'SP'; }).sort(function (a, b) { return DS.overall(b) - DS.overall(a); });
    const others = pits.filter(function (p) { return p.pos !== 'SP'; });
    let rot = sps.slice(0, 6);
    if (rot.length < 5) {
      const extra = others.slice().sort(function (a, b) { return b.stam - a.stam; }).slice(0, 5 - rot.length);
      rot = rot.concat(extra);
    }
    team.rotation = rot.map(function (p) { return p.id; });
    const rest = pits.filter(function (p) { return team.rotation.indexOf(p.id) < 0; });
    const cps = rest.filter(function (p) { return p.pos === 'CP'; }).sort(function (a, b) { return DS.overall(b) - DS.overall(a); });
    const closer = cps[0] || rest.slice().sort(function (a, b) { return DS.overall(b) - DS.overall(a); })[0] || null;
    team.closer = closer ? closer.id : null;
    team.bullpen = rest.filter(function (p) { return !closer || p.id !== closer.id; }).sort(function (a, b) { return DS.overall(b) - DS.overall(a); }).map(function (p) { return p.id; });
  }
  function battingOrder(nine) {
    const H = nine.slice().sort(function (a, b) { return DS.hitValue(b.p) - DS.hitValue(a.p); });
    const top3 = H.slice(0, 3);
    const rest = H.slice(3);
    top3.sort(function (a, b) { return b.p.power - a.p.power; });
    const four = top3[0];
    const tr = top3.slice(1).sort(function (a, b) { return b.p.meet - a.p.meet; });
    const three = tr[0], five = tr[1];
    rest.sort(function (a, b) { return (b.p.meet + b.p.speed * 1.2) - (a.p.meet + a.p.speed * 1.2); });
    const one = rest.shift();
    rest.sort(function (a, b) { return b.p.meet - a.p.meet; });
    const two = rest.shift();
    rest.sort(function (a, b) { return DS.hitValue(b.p) - DS.hitValue(a.p); });
    return [one, two, three, four, five].concat(rest).filter(Boolean);
  }
  // ユーザーのオーダーが壊れていたら修復
  function validateTeam(world, team) {
    const inRoster = new Set(team.roster);
    let broken = false;
    const seen = new Set();
    (team.lineup || []).forEach(function (e) {
      if (!inRoster.has(e.pid) || seen.has(e.pid) || !world.players[e.pid] || world.players[e.pid].type !== 'B') broken = true;
      seen.add(e.pid);
    });
    if (!team.lineup || team.lineup.length !== 9) broken = true;
    const posSet = new Set((team.lineup || []).map(function (e) { return e.pos; }));
    ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'].forEach(function (p) { if (!posSet.has(p)) broken = true; });
    const pitOk = (team.rotation || []).every(function (id) { return inRoster.has(id); }) && (team.bullpen || []).every(function (id) { return inRoster.has(id); }) && (!team.closer || inRoster.has(team.closer));
    if (broken || !pitOk || !team.rotation || team.rotation.length < 4) { autoArrange(world, team, { ignoreInjury: true }); return true; }
    // 未所属の投手をブルペンへ
    team.roster.forEach(function (id) {
      const p = world.players[id];
      if (p.type === 'P' && team.rotation.indexOf(id) < 0 && team.bullpen.indexOf(id) < 0 && team.closer !== id) team.bullpen.push(id);
    });
    return false;
  }

  /* ---------- シーズン ---------- */
  function makeSchedule(tids, games) {
    const n = tids.length;
    const rounds = [];
    const arr = tids.slice();
    for (let r = 0; r < n - 1; r++) {
      const day = [];
      for (let i = 0; i < n / 2; i++) {
        const a = arr[i], b = arr[n - 1 - i];
        day.push(r % 2 === 0 ? [a, b] : [b, a]);
      }
      rounds.push(day);
      arr.splice(1, 0, arr.pop());
    }
    const days = [];
    let k = 0;
    while (days.length < games) {
      const base = rounds[k % rounds.length];
      const flip = Math.floor(k / rounds.length) % 2 === 1;
      days.push(base.map(function (g) { return flip ? [g[1], g[0]] : [g[0], g[1]]; }));
      k++;
    }
    return days; // [day][game] = [homeTid, awayTid]
  }
  function zeroTrend(tids) { const v = {}; tids.forEach(function (id) { v[id] = 0; }); return v; }
  function newSeason(world) {
    const tids = world.teams.map(function (t) { return t.id; });
    const rec = {};
    tids.forEach(function (id) { rec[id] = { W: 0, L: 0, T: 0, RS: 0, RA: 0, strk: '', hist: [] }; });
    world.season = {
      year: world.year, games: world.settings.games, dh: world.settings.dh, day: 0,
      schedule: makeSchedule(DS.shuffle(tids.slice()), world.settings.games),
      results: [], stats: {}, rec: rec, fat: {}, inj: {}, rot: {}, phase: 'regular', series: null, awards: null, att: 0,
      trend: [{ d: 0, v: zeroTrend(tids) }], news: []
    };
    world.teams.forEach(function (t) { world.season.rot[t.id] = 0; });
    Object.keys(world.players).forEach(function (id) { world.players[id].cond = 0; });
  }
  function S(world, pid) {
    const st = world.season.stats;
    if (!st[pid]) st[pid] = {};
    return st[pid];
  }
  function applyDeltas(world, d) {
    for (let i = 0; i < d.length; i++) {
      const x = d[i];
      const s = S(world, x[0]);
      s[x[1]] = (s[x[1]] || 0) + x[2];
    }
  }
  function applyBox(world, box) {
    Object.keys(box).forEach(function (pid) {
      const s = S(world, pid), b = box[pid];
      Object.keys(b).forEach(function (k) { s[k] = (s[k] || 0) + b[k]; });
    });
  }

  function seasonPhaseOf(world) {
    const st = world.season;
    if (st.phase === 'series') return { season: 'autumn', stage: 'series' };
    const f = st.day / Math.max(1, st.games);
    const season = f < 0.33 ? 'spring' : f < 0.5 ? null : f < 0.78 ? 'summer' : 'autumn';
    return { season: season, stage: st.day === 0 ? 'opening' : null };
  }
  function dateOf(world, day) {
    const st = world.season;
    const start = new Date(st.year, 2, 28);
    const span = 186;
    const d = new Date(start.getTime() + Math.floor(day * span / Math.max(1, st.games)) * 86400000);
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  /* ---------- 試合用のサイド構築 ---------- */
  function buildSide(world, team) {
    const st = world.season;
    const P = world.players;
    const injured = function (id) { return st.inj[id] > 0; };
    validateTeam(world, team);
    const lineupIds = new Set(team.lineup.map(function (e) { return e.pid; }));
    const benchPool = team.roster.map(function (id) { return P[id]; }).filter(function (p) { return p.type === 'B' && !lineupIds.has(p.id) && !injured(p.id); });
    const lineup = team.lineup.map(function (e) {
      let p = P[e.pid];
      if (injured(p.id)) {
        // 同じ守備位置で一番良い控えを出す
        let best = null, bv = -1e9;
        benchPool.forEach(function (q) {
          const v = e.pos === 'DH' ? DS.hitValue(q) : DS.hitValue(q) * 0.5 + DS.defValue(q, e.pos) + (DS.canPlay(q, e.pos) ? 30 : 0);
          if (v > bv) { bv = v; best = q; }
        });
        if (best) { benchPool.splice(benchPool.indexOf(best), 1); p = best; }
      }
      return { p: p, pos: e.pos };
    });
    // 先発
    const rot = team.rotation.map(function (id) { return P[id]; }).filter(Boolean);
    let sp = null;
    for (let i = 0; i < rot.length; i++) {
      const cand = rot[(st.rot[team.id] + i) % rot.length];
      if (!injured(cand.id) && (st.fat[cand.id] || 0) <= 18) { sp = cand; st.rot[team.id] = (st.rot[team.id] + i + 1) % rot.length; break; }
    }
    if (!sp) {
      const all = team.roster.map(function (id) { return P[id]; }).filter(function (p) { return p.type === 'P' && !injured(p.id); });
      all.sort(function (a, b) { return (st.fat[a.id] || 0) - (st.fat[b.id] || 0) || b.stam - a.stam; });
      sp = all[0];
      st.rot[team.id] = (st.rot[team.id] + 1) % Math.max(1, rot.length);
    }
    const ok = function (p) { return p && p !== sp && !injured(p.id) && (st.fat[p.id] || 0) < 45; };
    const bullpen = team.bullpen.map(function (id) { return P[id]; }).filter(ok);
    // ローテ投手で余裕のある者はロングリリーフ要員
    rot.forEach(function (p) { if (p !== sp && !injured(p.id) && (st.fat[p.id] || 0) <= 5 && bullpen.length < 5) bullpen.push(p); });
    bullpen.sort(function (a, b) { return DS.overall(b) - DS.overall(a); });
    const closer = team.closer && ok(P[team.closer]) ? P[team.closer] : null;
    return { team: { id: team.id, name: team.name, short: team.short, color: team.color }, lineup: lineup, bench: benchPool, sp: sp, bullpen: bullpen, closer: closer };
  }

  function todaysGames(world) {
    const st = world.season;
    if (st.phase === 'regular') {
      if (st.day >= st.schedule.length) return [];
      return st.schedule[st.day];
    }
    if (st.phase === 'series' && st.series && !st.series.done) {
      const s = st.series;
      const n = s.games.length;
      const homeIsA = [0, 1, 5, 6].indexOf(n) >= 0;
      return [homeIsA ? [s.a, s.b] : [s.b, s.a]];
    }
    return [];
  }
  function teamById(world, id) { return world.teams.find(function (t) { return t.id === id; }); }

  // 1日の全試合をシミュレート（結果はまだ適用しない）
  function simulateDay(world) {
    const ph = seasonPhaseOf(world);
    return todaysGames(world).map(function (g) {
      const home = teamById(world, g[0]), away = teamById(world, g[1]);
      const hs = buildSide(world, home), as = buildSide(world, away);
      const res = EN.simulateGame({ home: hs, away: as, dh: world.season.dh, season: ph.season, stage: ph.stage, maxInn: world.season.phase === 'series' ? 30 : 12 });
      res.home = home.id; res.away = away.id;
      res.att = attendance(world, home, hs);
      res.sides = [as, hs]; // スタメン発表用（保存はしない）
      return res;
    });
  }
  function attendance(world, home, side) {
    const r = world.season.rec[home.id];
    const pct = (r.W + r.L) ? r.W / (r.W + r.L) : 0.5;
    let pop = 0;
    side.lineup.forEach(function (e) { if (has(e.p, 'ninkimono')) pop += 2500; });
    if (side.sp && has(side.sp, 'ninkimono')) pop += 3000;
    return Math.round(clamp(21000 + pct * 14000 + pop + DS.ri(-3000, 3000), 9000, 46000) / 10) * 10;
  }

  // 試合結果の適用（statsApplied=true なら box は適用済み）
  function finalizeGame(world, res, statsApplied) {
    const st = world.season;
    if (!statsApplied) applyBox(world, res.box);
    detectNews(world, res);
    const hs = res.score[1], as = res.score[0];
    if (st.phase === 'regular') {
      const rh = st.rec[res.home], ra = st.rec[res.away];
      rh.RS += hs; rh.RA += as; ra.RS += as; ra.RA += hs;
      if (hs > as) { rh.W++; ra.L++; rh.hist.push('W'); ra.hist.push('L'); }
      else if (as > hs) { ra.W++; rh.L++; ra.hist.push('W'); rh.hist.push('L'); }
      else { rh.T++; ra.T++; rh.hist.push('T'); ra.hist.push('T'); }
      if (rh.hist.length > 10) rh.hist.shift(); if (ra.hist.length > 10) ra.hist.shift();
    } else if (st.phase === 'series') {
      const s = st.series;
      const winTid = hs > as ? res.home : as > hs ? res.away : null;
      s.games.push({ home: res.home, away: res.away, hs: hs, as: as, w: winTid });
      if (winTid === s.a) s.wa++; else if (winTid === s.b) s.wb++;
      if (s.wa >= 4 || s.wb >= 4 || s.games.length >= 9) { s.done = true; s.champ = s.wa > s.wb ? s.a : s.wb > s.wa ? s.b : s.a; }
    }
    st.results.push({ day: st.day, phase: st.phase, home: res.home, away: res.away, hs: hs, as: as, W: res.dec.W, L: res.dec.L, S: res.dec.S, inn: res.innings, att: res.att });
    // 疲労
    res.used.forEach(function (u) {
      if (u.starter) st.fat[u.pid] = 100;
      else st.fat[u.pid] = (st.fat[u.pid] || 0) + u.pitches * 1.6 + 6;
    });
    res.injuries.forEach(function (x) { if (!(st.inj[x.pid] > 0)) st.inj[x.pid] = x.days; });
  }
  // 1日の終わり：日付を進め、回復
  /* ---------- ニュース（記録・節目） ---------- */
  function detectNews(world, res) {
    const st = world.season;
    if (!st.news) st.news = [];
    const P = world.players;
    const out = [];
    function push(pid, text, big) { const t = teamOfPlayer(world, pid); out.push({ pid: pid, tid: t ? t.id : null, t: text, big: !!big }); }
    Object.keys(res.box).forEach(function (pid) {
      const b = res.box[pid], p = P[pid]; if (!p) return;
      const s = st.stats[pid] || {};
      const t = teamOfPlayer(world, pid); const nm = p.name + '（' + (t ? t.short : '') + '）';
      if ((b.H || 0) >= 4) push(pid, nm + 'が' + b.H + '安打の大当たり', false);
      else if ((b.H || 0) >= 3 && t && t.isUser) push(pid, nm + 'が猛打賞', false);
      if ((b.HR || 0) >= 2) push(pid, nm + 'が1試合' + b.HR + '本塁打', b.HR >= 3);
      const singles = (b.H || 0) - (b.D || 0) - (b.T || 0) - (b.HR || 0);
      if (singles >= 1 && b.D >= 1 && b.T >= 1 && b.HR >= 1) push(pid, nm + 'がサイクル安打を達成！', true);
      const hr = s.HR || 0, hr0 = hr - (b.HR || 0);
      [10, 20, 30, 40, 50, 60].forEach(function (m) { if (hr0 < m && hr >= m) push(pid, nm + 'が今季' + m + '号', m >= 40); });
      const h = s.H || 0, h0 = h - (b.H || 0);
      [100, 150, 200].forEach(function (m) { if (h0 < m && h >= m) push(pid, nm + 'が今季' + m + '安打', m >= 200); });
      if (b.W && [10, 15, 20, 25].indexOf(s.W || 0) >= 0) push(pid, nm + 'が今季' + s.W + '勝目', (s.W || 0) >= 20);
      if (b.SV && [20, 30, 40, 50].indexOf(s.SV || 0) >= 0) push(pid, nm + 'が今季' + s.SV + 'セーブ', false);
      if ((b.pSO || 0) >= 10) push(pid, nm + 'が' + b.pSO + '奪三振の快投', (b.pSO || 0) >= 15);
      // 歴代シーズン記録の更新（記録が残っている項目だけ）
      const R = world.records && world.records.season;
      if (R) {
        if (!st.recBroken) st.recBroken = {};
        Object.keys(REC_NAMES).forEach(function (k) {
          const top = R[k] && R[k][0];
          if (!top || !b[k] || st.recBroken[k + pid]) return;
          if ((s[k] || 0) > top.v && (s[k] || 0) - b[k] <= top.v) {
            st.recBroken[k + pid] = 1;
            push(pid, nm + 'がシーズン' + REC_NAMES[k] + 'の球界記録を更新！（' + s[k] + '）', true);
          }
        });
      }
    });
    [0, 1].forEach(function (si) {
      const tid = si === 0 ? res.away : res.home;
      const used = res.used.filter(function (u) { return u.team === tid; });
      if (used.length !== 1) return;
      const pid = used[0].pid, b = res.box[pid] || {};
      const p = P[pid]; if (!p) return;
      const t = teamOfPlayer(world, pid); const nm = p.name + '（' + (t ? t.short : '') + '）';
      if (res.hits[1 - si] === 0 && (b.OUT || 0) >= 24) {
        if (!(b.pBB || 0) && !res.errs[si]) push(pid, nm + 'が完全試合を達成！！', true);
        else push(pid, nm + 'がノーヒットノーランを達成！', true);
      } else if (res.winner === si && !(b.pR || 0)) push(pid, nm + 'が完封勝利', false);
    });
    out.forEach(function (x) { x.d = st.day; x.ph = st.phase; st.news.unshift(x); });
    if (st.news.length > 120) st.news.length = 120;
    return out;
  }

  /* ---------- チーム力・予告先発 ---------- */
  function teamPower(world, team) {
    validateTeam(world, team);
    const P = world.players;
    const lu = team.lineup.map(function (e) { return { p: P[e.pid], pos: e.pos }; }).filter(function (e) { return e.p; });
    const avg = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; };
    const bat = avg(lu.map(function (e) { return DS.hitValue(e.p); })) / 2.7;
    const fld = lu.filter(function (e) { return e.pos !== 'DH'; });
    const def = avg(fld.map(function (e) { return DS.defValue(e.p, e.pos); }));
    const spd = avg(lu.map(function (e) { return e.p.speed; }));
    const rot = team.rotation.map(function (id) { return P[id]; }).filter(Boolean);
    const pen = team.bullpen.map(function (id) { return P[id]; }).filter(Boolean).sort(function (a, b) { return DS.overall(b) - DS.overall(a); }).slice(0, 3);
    if (team.closer && P[team.closer]) pen.push(P[team.closer]);
    const pit = avg(rot.map(DS.overall)) * 0.7 + avg(pen.map(DS.overall)) * 0.3;
    return { bat: bat, pit: pit, def: def, spd: spd };
  }
  function probableStarter(world, team) {
    const st = world.season, P = world.players;
    const rot = (team.rotation || []).map(function (id) { return P[id]; }).filter(Boolean);
    for (let i = 0; i < rot.length; i++) {
      const c = rot[((st.rot[team.id] || 0) + i) % rot.length];
      if (!(st.inj[c.id] > 0) && (st.fat[c.id] || 0) <= 18) return c;
    }
    return rot[0] || null;
  }

  function endDay(world) {
    const st = world.season;
    const P = world.players;
    Object.keys(st.fat).forEach(function (pid) {
      const p = P[pid]; if (!p) { delete st.fat[pid]; return; }
      const rec = 20 + DS.rankNum(p, 'recover') * 3 + (has(p, 'gasoline') ? 10 : 0);
      st.fat[pid] = Math.max(0, st.fat[pid] - rec);
      if (st.fat[pid] === 0) delete st.fat[pid];
    });
    Object.keys(st.inj).forEach(function (pid) { st.inj[pid]--; if (st.inj[pid] <= 0) delete st.inj[pid]; });
    // 調子のゆらぎ
    world.teams.forEach(function (t) {
      t.roster.forEach(function (pid) {
        const p = P[pid]; if (!p) return;
        let c = p.cond || 0;
        const stable = has(p, p.type === 'B' ? 'bCondS' : 'pCondS'), ext = has(p, p.type === 'B' ? 'bCondX' : 'pCondX');
        const mv = ext ? 0.5 : stable ? 0.2 : 0.33;
        if (Math.random() < mv) c += Math.random() < 0.5 + (-c * 0.12) ? 1 : -1;
        c = clamp(c, stable ? -1 : -2, stable ? 1 : 2);
        if (has(p, 'tetsuwan') && c < 0) c = 0;
        p.cond = c;
      });
    });
    if (st.phase === 'regular') {
      st.day++;
      if (!st.trend) st.trend = [{ d: 0, v: zeroTrend(world.teams.map(function (t) { return t.id; })) }];
      const v = {};
      world.teams.forEach(function (t) { const r = st.rec[t.id]; v[t.id] = r.W - r.L; });
      st.trend.push({ d: st.day, v: v });
      if (st.day >= st.schedule.length) startSeries(world);
    } else if (st.phase === 'series') {
      st.day++;
      if (st.series.done) finishSeason(world);
    }
  }
  function standings(world) {
    const st = world.season;
    const arr = world.teams.map(function (t) {
      const r = st.rec[t.id];
      const pct = (r.W + r.L) ? r.W / (r.W + r.L) : 0;
      return { t: t, W: r.W, L: r.L, T: r.T, pct: pct, RS: r.RS, RA: r.RA, hist: r.hist };
    });
    arr.sort(function (a, b) { return b.pct - a.pct || (b.W - b.L) - (a.W - a.L) || (b.RS - b.RA) - (a.RS - a.RA); });
    const top = arr[0];
    arr.forEach(function (x) { x.gb = ((top.W - x.W) + (x.L - top.L)) / 2; });
    return arr;
  }
  // 優勝決定シリーズ進出（上位2球団）へのマジックナンバー。上位2位にいるときだけ
  // 自軍の勝ち＋ライバルの負けで減る。0 以下で進出決定
  function magicOf(world, tid) {
    const st = world.season;
    if (!st || st.phase !== 'regular') return null;
    const sd = standings(world);
    const idx = sd.findIndex(function (x) { return x.t.id === tid; });
    if (idx < 0 || idx > 1) return null;
    const me = sd[idx];
    const maxW = sd.filter(function (x) { return x.t.id !== tid; }).map(function (x) { return x.W + Math.max(0, st.games - (x.W + x.L + x.T)); }).sort(function (a, b) { return b - a; });
    const m = (maxW[1] || 0) - me.W + 1;
    return { m: m, clinched: m <= 0 };
  }
  function startSeries(world) {
    const st = world.season;
    const sd = standings(world);
    st.regularChamp = sd[0].t.id;
    st.phase = 'series';
    st.series = { a: sd[0].t.id, b: sd[1].t.id, wa: 0, wb: 0, games: [], done: false, champ: null };
  }

  /* ---------- 成績計算 ---------- */
  function teamOfPlayer(world, pid) { return world.teams.find(function (t) { return t.roster.indexOf(pid) >= 0; }); }
  function teamGames(world, tid) { const r = world.season.rec[tid]; return r.W + r.L + r.T; }
  function batLine(s) {
    s = s || {};
    const ab = s.AB || 0, h = s.H || 0;
    const tb = h + (s.D || 0) + 2 * (s.T || 0) + 3 * (s.HR || 0);
    const obpD = ab + (s.BB || 0) + (s.HBP || 0) + (s.SF || 0);
    const avg = ab ? h / ab : 0, obp = obpD ? (h + (s.BB || 0) + (s.HBP || 0)) / obpD : 0, slg = ab ? tb / ab : 0;
    return { avg: avg, obp: obp, slg: slg, ops: obp + slg };
  }
  function pitLine(s) {
    s = s || {};
    const outs = s.OUT || 0;
    return { era: outs ? (s.ER || 0) * 27 / outs : (s.ER ? 99 : 0), whip: outs ? ((s.pH || 0) + (s.pBB || 0)) * 3 / outs : 0, k9: outs ? (s.pSO || 0) * 27 / outs : 0 };
  }
  function leaders(world, key, n, opt) {
    opt = opt || {};
    const st = world.season;
    let out = [];
    world.teams.forEach(function (t) {
      const g = teamGames(world, t.id);
      t.roster.forEach(function (pid) {
        const p = world.players[pid]; const s = st.stats[pid];
        if (!p || !s) return;
        let v = null;
        if (key === 'avg' || key === 'obp' || key === 'ops' || key === 'slg') {
          if ((s.PA || 0) < Math.max(1, Math.floor(3.1 * g)) && !opt.all) return;
          v = batLine(s)[key];
        } else if (key === 'era' || key === 'whip') {
          if ((s.OUT || 0) < Math.max(3, 3 * g) && !opt.all) return;
          v = pitLine(s)[key];
        } else {
          v = s[key] || 0;
          if (!v) return;
        }
        out.push({ p: p, t: t, v: v, s: s });
      });
    });
    const asc = key === 'era' || key === 'whip';
    if (!asc && !opt.all) out = out.filter(function (x) { return x.v > 0; });
    out.sort(function (a, b) { return asc ? a.v - b.v : b.v - a.v; });
    return out.slice(0, n || 5);
  }

  /* ---------- 表彰・シーズン終了 ---------- */
  function finishSeason(world) {
    const st = world.season;
    st.phase = 'done';
    const aw = [];
    const top = function (key, label, fmt) { const l = leaders(world, key, 1); if (l.length) aw.push({ title: label, pid: l[0].p.id, tid: l[0].t.id, val: fmt ? fmt(l[0].v) : l[0].v }); };
    const f3 = function (v) { return DS.fmtAvg(Math.round(v * 1000), 1000); };
    top('avg', '首位打者', f3);
    top('HR', '本塁打王', function (v) { return v + '本'; });
    top('RBI', '打点王', function (v) { return v + '打点'; });
    top('SB', '盗塁王', function (v) { return v + '盗塁'; });
    top('obp', '最高出塁率', f3);
    top('W', '最多勝', function (v) { return v + '勝'; });
    top('era', '最優秀防御率', function (v) { return v.toFixed(2); });
    top('pSO', '最多奪三振', function (v) { return v + '奪三振'; });
    top('SV', '最多セーブ', function (v) { return v + 'S'; });
    top('HLD', '最優秀中継ぎ', function (v) { return v + 'H'; });
    // MVP
    let best = null, bv = -1e9;
    world.teams.forEach(function (t) {
      const g = teamGames(world, t.id);
      const champBonus = t.id === st.regularChamp ? 1.1 : 1;
      t.roster.forEach(function (pid) {
        const p = world.players[pid], s = st.stats[pid]; if (!s) return;
        let v = 0;
        if (p.type === 'B' && (s.PA || 0) >= 2.5 * g) { const b = batLine(s); v = (b.ops - 0.7) * (s.PA || 0) * 0.12 + (s.HR || 0) * 0.35 + (s.RBI || 0) * 0.08 + (s.SB || 0) * 0.05; }
        if (p.type === 'P' && (s.OUT || 0) > 0) { const pl = pitLine(s); v = (s.W || 0) * 1.1 + (s.SV || 0) * 0.45 + (3.8 - pl.era) * (s.OUT || 0) / 27 * 0.9 + (s.pSO || 0) * 0.02; }
        v *= champBonus;
        if (v > bv) { bv = v; best = { pid: pid, tid: t.id }; }
      });
    });
    if (best) aw.unshift({ title: 'MVP', pid: best.pid, tid: best.tid, val: '' });
    // ベストナイン
    const b9 = [];
    ['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'].forEach(function (pos) {
      let bp = null, bv2 = -1e9;
      world.teams.forEach(function (t) {
        const g = teamGames(world, t.id);
        t.roster.forEach(function (pid) {
          const p = world.players[pid], s = st.stats[pid]; if (!s) return;
          if (pos === 'P') {
            if (p.type !== 'P' || (s.OUT || 0) < 3 * g) return;
            const v = (s.W || 0) * 1.2 - pitLine(s).era * 2 + (s.pSO || 0) * 0.02;
            if (v > bv2) { bv2 = v; bp = { pid: pid, tid: t.id }; }
          } else {
            if (p.type !== 'B' || (s.PA || 0) < 3.1 * g) return;
            const lp = (t.lineup || []).find(function (e) { return e.pid === pid; });
            const myPos = lp ? lp.pos : p.pos;
            if (myPos !== pos) return;
            const v = batLine(s).ops + (s.HR || 0) * 0.002;
            if (v > bv2) { bv2 = v; bp = { pid: pid, tid: t.id }; }
          }
        });
      });
      if (bp) b9.push({ pos: pos, pid: bp.pid, tid: bp.tid });
    });
    st.awards = { list: aw, best9: b9 };
    const champ = st.series && st.series.champ;
    // 選手の記録
    aw.forEach(function (a) { const p = world.players[a.pid]; if (p) p.titles.push(st.year + ' ' + a.title); });
    b9.forEach(function (a) { const p = world.players[a.pid]; if (p) p.titles.push(st.year + ' ベストナイン'); });
    world.history.push({
      year: st.year, regular: st.regularChamp, champ: champ,
      standings: standings(world).map(function (x) { return { tid: x.t.id, name: x.t.name, W: x.W, L: x.L, T: x.T }; }),
      awards: aw.map(function (a) { return { title: a.title, name: (world.players[a.pid] || {}).name, team: (teamById(world, a.tid) || {}).short, val: a.val }; })
    });
  }

  function growthDelta(p) {
    const y = p.years || 1;
    if (p.growth === '早熟') return y <= 3 ? 3 : y <= 6 ? 0 : y <= 9 ? -2 : -4;
    if (p.growth === '晩成') return y <= 3 ? 1 : y <= 8 ? 3 : y <= 12 ? 0 : -2;
    return y <= 2 ? 2 : y <= 7 ? 1 : y <= 10 ? -1 : -3;
  }
  function agePlayer(p) {
    const base = growthDelta(p);
    const keys = p.type === 'B' ? ['meet', 'power', 'speed', 'arm', 'field', 'catch'] : ['ctrl', 'stam'];
    keys.forEach(function (k) { p[k] = clamp(Math.round(p[k] + base + DS.ri(-2, 2)), 1, 100); });
    if (p.type === 'P') {
      p.velo = clamp(Math.round(p.velo + base * 0.6 + DS.ri(-1, 1)), 110, 170);
      if (base > 0 && Math.random() < 0.3 && p.pitches.length) { const pt = DS.pick(p.pitches); if (pt.lv < 7) pt.lv++; }
      if (base < 0 && Math.random() < 0.3 && p.pitches.length) { const pt = DS.pick(p.pitches); if (pt.lv > 1) pt.lv--; }
    }
    if (p.type === 'B' && base > 0 && p.power >= 70 && p.traj < 3 && Math.random() < 0.25) p.traj++;
    p.years = (p.years || 1) + 1;
  }
  /* ---------- 記録室（歴代シーズン記録・引退選手の通算） ---------- */
  const REC_NAMES = { HR: '本塁打', H: '安打', RBI: '打点', SB: '盗塁', W: '勝利', SV: 'セーブ', HLD: 'ホールド', pSO: '奪三振' };
  const REC_CATS = {
    B: [['HR', '本塁打'], ['H', '安打'], ['RBI', '打点'], ['SB', '盗塁'], ['avg', '打率']],
    P: [['W', '勝利'], ['pSO', '奪三振'], ['SV', 'セーブ'], ['HLD', 'ホールド'], ['era', '防御率']]
  };
  // 今季の記録候補（シーズン途中でも使う）
  function seasonEntries(world) {
    const st = world.season, games = st.games || 60;
    const out = {};
    const add = function (k, e) { (out[k] = out[k] || []).push(e); };
    Object.keys(st.stats).forEach(function (pid) {
      const p = world.players[pid], s = st.stats[pid];
      if (!p || !s) return;
      const t = teamOfPlayer(world, pid);
      const base = { pid: pid, name: p.name, tid: t ? t.id : null, team: t ? t.short : '', y: st.year, g: games };
      Object.keys(REC_NAMES).forEach(function (k) { if (s[k] > 0) add(k, Object.assign({ v: s[k] }, base)); });
      if ((s.PA || 0) >= Math.round(games * 3.1) && s.AB) add('avg', Object.assign({ v: Math.round(s.H / s.AB * 1000) / 1000 }, base));
      if ((s.OUT || 0) >= games * 3) add('era', Object.assign({ v: Math.round((s.ER || 0) * 2700 / s.OUT) / 100 }, base));
    });
    return out;
  }
  function mergeTop(list, add, k, n) {
    const low = k === 'era';
    return (list || []).concat(add || []).sort(function (a, b) { return low ? a.v - b.v : b.v - a.v; }).slice(0, n || 10);
  }
  function careerSum(p) {
    const tot = {};
    (p.career || []).forEach(function (c) { Object.keys(c.s).forEach(function (k) { tot[k] = (tot[k] || 0) + c.s[k]; }); });
    return tot;
  }
  function retireRecord(world, p, team) {
    if (!world.records) world.records = { season: {}, retired: [] };
    const tot = careerSum(p);
    if (!((tot.H || 0) >= 30 || (tot.W || 0) >= 5 || (tot.SV || 0) >= 10 || (tot.HR || 0) >= 5 || (tot.pSO || 0) >= 80)) return;
    const keep = {};
    ['HR', 'H', 'RBI', 'SB', 'W', 'SV', 'HLD', 'pSO', 'G', 'pG'].forEach(function (k) { if (tot[k]) keep[k] = tot[k]; });
    world.records.retired.push({ name: p.name, team: team ? team.short : '', tid: team ? team.id : null, type: p.type, y: world.season.year, s: keep });
    if (world.records.retired.length > 300) world.records.retired.shift();
  }
  function archiveSeason(world) {
    const st = world.season;
    if (!world.records) world.records = { season: {}, retired: [] };
    const ent = seasonEntries(world);
    Object.keys(ent).forEach(function (k) { world.records.season[k] = mergeTop(world.records.season[k], ent[k], k, 10); });
    world.teams.forEach(function (t) {
      t.roster.forEach(function (pid) {
        const p = world.players[pid], s = st.stats[pid];
        if (!p || !s) return;
        const keep = {};
        Object.keys(s).forEach(function (k) { if (s[k]) keep[k] = s[k]; });
        p.career.push({ y: st.year, t: t.short, s: keep });
      });
    });
  }
  function nextSeason(world) {
    archiveSeason(world);
    world.year++;
    const lv = LEVELS[world.settings.level] || 56;
    // 成長・衰え
    Object.keys(world.players).forEach(function (id) { const p = world.players[id]; if (world.vault.indexOf(id) < 0) agePlayer(p); });
    // CPU球団の新陳代謝
    world.teams.forEach(function (t) {
      if (t.isUser) return;
      const retire = t.roster.filter(function (pid) { const p = world.players[pid]; return p.years > 13 && Math.random() < 0.5; });
      retire.forEach(function (pid) {
        const old = world.players[pid];
        retireRecord(world, old, t);
        t.roster = t.roster.filter(function (x) { return x !== pid; });
        const np = old.type === 'B' ? DS.genBatter(lv - 2 + DS.ri(-3, 6), old.pos) : DS.genPitcher(lv - 2 + DS.ri(-3, 6), old.pos);
        np.years = 1;
        world.players[np.id] = np; t.roster.push(np.id);
        delete world.players[pid];
      });
      // 補強：いちばん弱い野手・投手を有望株と入れ替える（年々少しずつ強くなる）
      ['B', 'P'].forEach(function (type) {
        const ps = t.roster.map(function (id) { return world.players[id]; }).filter(function (p) { return p.type === type; });
        ps.sort(function (a, b) { return DS.overall(a) - DS.overall(b); });
        const old = ps[0]; if (!old) return;
        const boost = lv + 4 + Math.min(10, (world.year - 2027) * 2) + DS.ri(0, 6);
        const np = type === 'B' ? DS.genBatter(boost, old.pos) : DS.genPitcher(boost, old.pos);
        np.years = 1;
        retireRecord(world, old, t);
        world.players[np.id] = np;
        t.roster = t.roster.map(function (id) { return id === old.id ? np.id : id; });
        delete world.players[old.id];
      });
      assignNumbers(world, t);
      autoArrange(world, t);
    });
    newSeason(world);
  }

  /* ---------- ロースター操作 ---------- */
  const ROSTER_MAX = 31;
  function rosterCounts(world, team) {
    let b = 0, p = 0;
    team.roster.forEach(function (id) { const x = world.players[id]; if (x && x.type === 'B') b++; else p++; });
    return { b: b, p: p, n: team.roster.length };
  }
  function canRemove(world, team, pid) {
    const c = rosterCounts(world, team);
    const p = world.players[pid];
    if (p.type === 'B' && c.b <= 10) return '野手は最低10人必要です';
    if (p.type === 'P' && c.p <= 9) return '投手は最低9人必要です';
    return '';
  }
  function addToTeam(world, team, pid) {
    if (team.roster.length >= ROSTER_MAX) return '登録できるのは' + ROSTER_MAX + '人までです';
    if (team.roster.indexOf(pid) >= 0) return '';
    team.roster.push(pid);
    world.vault = world.vault.filter(function (x) { return x !== pid; });
    const p = world.players[pid];
    if (p.type === 'P') { if (p.pos === 'SP' && team.rotation.length < 6) team.rotation.push(pid); else team.bullpen.push(pid); }
    assignNumbers(world, team);
    return '';
  }
  function removeFromTeam(world, team, pid, toVault) {
    const msg = canRemove(world, team, pid);
    if (msg) return msg;
    team.roster = team.roster.filter(function (x) { return x !== pid; });
    team.rotation = team.rotation.filter(function (x) { return x !== pid; });
    team.bullpen = team.bullpen.filter(function (x) { return x !== pid; });
    if (team.closer === pid) team.closer = null;
    const inLineup = team.lineup.some(function (e) { return e.pid === pid; });
    const p = world.players[pid];
    if (toVault || p.origin === 'success' || p.origin === 'import') { if (world.vault.indexOf(pid) < 0) world.vault.push(pid); }
    else delete world.players[pid];
    if (inLineup) validateTeam(world, team);
    if (!team.closer) {
      const rest = team.bullpen.map(function (id) { return world.players[id]; }).sort(function (a, b) { return DS.overall(b) - DS.overall(a); });
      if (rest[0]) { team.closer = rest[0].id; team.bullpen = team.bullpen.filter(function (x) { return x !== rest[0].id; }); }
    }
    return '';
  }

  G.DS_LEAGUE = {
    teamPower: teamPower, probableStarter: probableStarter, detectNews: detectNews,
    magicOf: magicOf, REC_CATS: REC_CATS, seasonEntries: seasonEntries, mergeTop: mergeTop, careerSum: careerSum, buildSide: buildSide,
    CPU_TEAMS: CPU_TEAMS, LEVELS: LEVELS, LEVEL_NAMES: LEVEL_NAMES, BAT_KEYS: BAT_KEYS, PIT_KEYS: PIT_KEYS, ROSTER_MAX: ROSTER_MAX,
    createWorld: createWorld, autoArrange: autoArrange, validateTeam: validateTeam, newSeason: newSeason, nextSeason: nextSeason,
    simulateDay: simulateDay, finalizeGame: finalizeGame, endDay: endDay, applyDeltas: applyDeltas, applyBox: applyBox,
    standings: standings, leaders: leaders, batLine: batLine, pitLine: pitLine, teamById: teamById, teamOfPlayer: teamOfPlayer,
    teamGames: teamGames, dateOf: dateOf, seasonPhaseOf: seasonPhaseOf, todaysGames: todaysGames,
    rosterCounts: rosterCounts, canRemove: canRemove, addToTeam: addToTeam, removeFromTeam: removeFromTeam, assignNumbers: assignNumbers
  };
})(typeof window !== 'undefined' ? window : globalThis);
