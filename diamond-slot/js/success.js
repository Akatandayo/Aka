/* =========================================================
   サクセス：高校3年間をスロットで育成
   練習を選ぶ → 3リールを回す → 出目で能力・特殊能力が伸びる
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, AB = G.DS_ABIL, ABIL = AB.ABIL;
  const has = DS.has, clamp = DS.clamp;
  const R = Math.random;

  /* ---------- シンボル ---------- */
  const SYM = {
    str: { ch: '筋', n: '筋力', cls: 's-str' },
    agi: { ch: '敏', n: '敏捷', cls: 's-agi' },
    tec: { ch: '技', n: '技術', cls: 's-tec' },
    def: { ch: '守', n: '守備', cls: 's-def' },
    brk: { ch: '変', n: '変化球', cls: 's-brk' },
    spi: { ch: '心', n: '精神', cls: 's-spi' },
    star: { ch: '★', n: 'スター', cls: 's-star' },
    seven: { ch: '7', n: 'セブン', cls: 's-seven' },
    skull: { ch: '☠', n: 'ドクロ', cls: 's-skull' }
  };
  function symList(type) { return ['str', 'agi', 'tec', type === 'B' ? 'def' : 'brk', 'spi', 'star', 'seven', 'skull']; }

  /* ---------- 練習メニュー ---------- */
  const MENU = {
    B: [
      { id: 'bat', n: '打撃', sym: 'tec', d: 'ミート・捕球' },
      { id: 'mus', n: '筋力', sym: 'str', d: 'パワー・弾道・肩力' },
      { id: 'run', n: '走塁', sym: 'agi', d: '走力・守備力' },
      { id: 'def', n: '守備', sym: 'def', d: '守備力・捕球・肩力' },
      { id: 'men', n: '精神', sym: 'spi', d: 'ランク特能・★が出やすい' },
      { id: 'rest', n: '休養', sym: null, d: '体力回復' }
    ],
    P: [
      { id: 'pit', n: '投球', sym: 'tec', d: 'コントロール' },
      { id: 'mus', n: '筋力', sym: 'str', d: '球速・スタミナ' },
      { id: 'run', n: '走り込み', sym: 'agi', d: 'スタミナ' },
      { id: 'brk', n: '変化球', sym: 'brk', d: '変化量・新球種' },
      { id: 'men', n: '精神', sym: 'spi', d: 'ランク特能・★が出やすい' },
      { id: 'rest', n: '休養', sym: null, d: '体力回復' }
    ]
  };

  /* ---------- カレンダー ---------- */
  function buildCalendar() {
    const cal = [];
    for (let y = 1; y <= 3; y++) {
      [4, 5, 6].forEach(function (m) { cal.push({ y: y, m: m, kind: 'practice' }); });
      cal.push({ y: y, m: 7, kind: 'summer' });
      if (y === 3) { cal.push({ y: 3, m: 10, kind: 'draft' }); break; }
      cal.push({ y: y, m: 8, kind: 'practice', camp: true });
      cal.push({ y: y, m: 9, kind: 'practice' });
      cal.push({ y: y, m: 10, kind: 'autumn' });
      [11, 12, 1, 2].forEach(function (m) { cal.push({ y: y, m: m, kind: 'practice' }); });
      cal.push({ y: y, m: 3, kind: 'spring' });
    }
    return cal;
  }
  const CAL = buildCalendar();
  const MOOD_NAME = { 2: '絶好調', 1: '好調', 0: '普通', '-1': '不調', '-2': '絶不調' };
  const MOOD_MUL = { 2: 1.2, 1: 1.1, 0: 1, '-1': 0.88, '-2': 0.75 };
  const TALENT_MUL = { S: 1.25, A: 1.12, B: 1.0, C: 0.9 };
  const GROWTH_MUL = { '早熟': [1.25, 1.05, 0.85], '普通': [1.0, 1.05, 1.05], '晩成': [0.82, 1.0, 1.35] };

  /* ---------- 新規 ---------- */
  const SCHOOLS = ['桜ヶ丘', '明星', '白鷺', '青嵐', '黒潮', '北辰', '南陵', '東雲', '西海', '朱雀', '玄武', '白虎', '青龍', '鳳凰', '翔洋', '大和', '武蔵', '美浜', '霧島', '金剛', '星城', '常盤', '若葉', '紅陵', '蒼天', '雷門', '鷲尾', '新緑'];
  const SUFFIX = ['高校', '学園', '実業', '工業', '商業', '学院', '大付属'];
  function school() { return DS.pick(SCHOOLS) + DS.pick(SUFFIX); }
  // 練習レベル（同じ練習を続けると上がる）
  const LV_EXP = [0, 2, 5, 9, 14];
  function plevel(run, id) {
    const e = (run.pexp && run.pexp[id]) || 0;
    let lv = 1;
    for (let i = 1; i < LV_EXP.length; i++) if (e >= LV_EXP[i]) lv = i + 1;
    return lv;
  }
  function newRun(o) {
    const p = DS.blankPlayer(o.type, o.pos);
    p.name = o.name || DS.genName();
    p.throws = o.throws || 'R';
    p.bats = o.bats || 'R';
    p.origin = 'success';
    p.sp = []; p.ranks = {};
    p.talent = DS.wpick(['S', 'A', 'B', 'C'], function (t) { return { S: 7, A: 22, B: 45, C: 26 }[t]; });
    p.growth = DS.pick(['早熟', '普通', '普通', '晩成']);
    const tb = { S: 8, A: 4, B: 0, C: -3 }[p.talent];
    if (o.type === 'B') {
      const tilt = {
        C: { catch: 6, arm: 4 }, '1B': { power: 5 }, '2B': { field: 5, speed: 3 }, '3B': { arm: 4, power: 3 },
        SS: { field: 5, arm: 4, speed: 3 }, LF: { power: 3, meet: 3 }, CF: { speed: 6, field: 3 }, RF: { arm: 6, power: 2 }
      }[o.pos] || {};
      ['meet', 'power', 'speed', 'arm', 'field', 'catch'].forEach(function (k) { p[k] = clamp(DS.ri(16, 34) + tb + (tilt[k] || 0), 5, 60); });
      p.traj = p.power >= 32 ? 2 : 1;
      p.velo = 120; p.ctrl = 20; p.stam = 20; p.pitches = [];
    } else {
      p.velo = DS.ri(121, 131) + Math.round(tb / 2);
      p.ctrl = clamp(DS.ri(16, 34) + tb, 5, 60);
      p.stam = clamp(DS.ri(18, 34) + tb + (o.pos === 'SP' ? 6 : 0), 5, 60);
      const d1 = DS.pick(['R', 'DR', 'D', 'DL', 'L']);
      p.pitches = [{ k: DS.pick(DS.pitchesOfDir(d1)), lv: DS.ri(1, 2) }];
      p.meet = DS.ri(10, 30); p.power = DS.ri(10, 35); p.speed = DS.ri(25, 50); p.arm = DS.ri(45, 70); p.field = DS.ri(30, 50); p.catch = DS.ri(30, 50); p.traj = 1;
    }
    return {
      p: p, turn: 0, hp: 100, mood: 0, rush: 0, injured: 0, eval: 0, teamBonus: 0,
      trajG: 0, brkG: 0, log: [], gets: [], records: [], pending: null, done: false, draft: null,
      senbatsu: false, flags: {}, spins: 0,
      pexp: {}, data: { g: 0, big: 0, gold: 0, hamari: 0 }, rushSum: null,
      rival: { school: school(), name: DS.genName() }
    };
  }
  function stage(run) { return CAL[Math.min(run.turn, CAL.length - 1)]; }
  // 実際に行う内容（センバツに選ばれていない春は練習）
  function kindOf(run) {
    const st = stage(run);
    if (st.kind === 'spring' && !run.senbatsu) return 'practice';
    return st.kind;
  }
  function endTournament(run) {
    run.turn++;
    if (!run.pending && R() < 0.2 && kindOf(run) === 'practice') run.pending = pickEvent(run);
  }
  function yearIdx(run) { return stage(run).y - 1; }
  function stageLabel(st) { return '高校' + st.y + '年 ' + st.m + '月'; }

  /* ---------- 伸び ---------- */
  function dr(v) { return v < 40 ? 1.3 : v < 60 ? 1.1 : v < 70 ? 0.9 : v < 80 ? 0.7 : v < 90 ? 0.5 : 0.32; }
  function drV(v) { return v < 140 ? 1.2 : v < 146 ? 1.0 : v < 151 ? 0.75 : v < 156 ? 0.5 : v < 161 ? 0.32 : 0.2; }
  function bump(p, k, amt, gains) {
    if (amt <= 0) return;
    const before = p[k];
    let nv = before + amt;
    // 端数は確率で切り上げ
    const fl = Math.floor(nv);
    nv = fl + (R() < nv - fl ? 1 : 0);
    nv = clamp(nv, 1, 100);
    if (nv > before) { p[k] = nv; gains[k] = (gains[k] || 0) + (nv - before); }
  }
  function multiplier(run) {
    const p = run.p;
    return (MOOD_MUL[run.mood] || 1) * (TALENT_MUL[p.talent] || 1) * (GROWTH_MUL[p.growth] || GROWTH_MUL['普通'])[yearIdx(run)] * (stage(run).camp ? 1.5 : 1);
  }
  // pts を伸びに変換
  function applyPoints(run, sym, pts, gains, msgs) {
    const p = run.p;
    if (pts <= 0) return;
    if (p.type === 'B') {
      if (sym === 'str') {
        bump(p, 'power', 1.6 * pts * dr(p.power), gains); bump(p, 'arm', 0.5 * pts * dr(p.arm), gains);
        run.trajG += 5 * pts;
        while (run.trajG >= 100 && p.traj < 4) { run.trajG -= 100; p.traj++; gains.traj = (gains.traj || 0) + 1; msgs.push({ t: '弾道が' + p.traj + 'に上がった！', c: 'up' }); }
        if (p.traj >= 4) run.trajG = Math.min(run.trajG, 99);
      } else if (sym === 'agi') {
        bump(p, 'speed', 1.6 * pts * dr(p.speed), gains); bump(p, 'field', 0.5 * pts * dr(p.field), gains);
      } else if (sym === 'tec') {
        bump(p, 'meet', 1.6 * pts * dr(p.meet), gains); bump(p, 'catch', 0.5 * pts * dr(p.catch), gains);
      } else if (sym === 'def') {
        bump(p, 'field', 1.1 * pts * dr(p.field), gains); bump(p, 'catch', 1.1 * pts * dr(p.catch), gains); bump(p, 'arm', 0.65 * pts * dr(p.arm), gains);
      } else if (sym === 'spi') spiritPoints(run, pts, msgs);
    } else {
      if (sym === 'str') {
        const v0 = p.velo;
        let nv = v0 + 0.85 * pts * drV(v0);
        const fl = Math.floor(nv); nv = fl + (R() < nv - fl ? 1 : 0);
        p.velo = clamp(nv, 110, 170);
        if (p.velo > v0) gains.velo = (gains.velo || 0) + (p.velo - v0);
        bump(p, 'stam', 0.6 * pts * dr(p.stam), gains);
      } else if (sym === 'agi') {
        bump(p, 'stam', 1.6 * pts * dr(p.stam), gains);
      } else if (sym === 'tec') {
        bump(p, 'ctrl', 1.8 * pts * dr(p.ctrl), gains);
      } else if (sym === 'brk') {
        run.brkG += 14 * pts;
        while (run.brkG >= 100) { run.brkG -= 100; pitchUp(run, msgs, gains); }
      } else if (sym === 'spi') spiritPoints(run, pts, msgs);
    }
  }
  function pitchUp(run, msgs, gains) {
    const p = run.p;
    const have = p.pitches.map(function (x) { return DS.PITCHES[x.k].dir; });
    const free = DS.PITCH_DIRS.filter(function (d) { return have.indexOf(d) < 0 && d !== 'S2'; });
    const wantNew = free.length && (p.pitches.length < 2 || (p.pitches.length < 5 && R() < 0.3));
    if (wantNew) {
      const dir = DS.pick(free);
      const k = DS.pick(DS.pitchesOfDir(dir));
      p.pitches.push({ k: k, lv: 1 });
      msgs.push({ t: '新球種「' + DS.PITCHES[k].n + '」を習得！', c: 'up' });
      gains.brk = (gains.brk || 0) + 1;
      return;
    }
    const cand = p.pitches.filter(function (x) { return x.lv < 7; });
    if (!cand.length) return;
    const pt = cand.sort(function (a, b) { return a.lv - b.lv; })[R() < 0.6 ? 0 : DS.ri(0, cand.length - 1)];
    pt.lv++;
    gains.brk = (gains.brk || 0) + 1;
    msgs.push({ t: DS.PITCHES[pt.k].n + 'の変化量が' + pt.lv + 'に！', c: 'up' });
  }
  function spiritPoints(run, pts, msgs) {
    const p = run.p;
    let n = pts;
    while (n > 0) {
      const chance = Math.min(1, n) * 0.5;
      n -= 1;
      if (R() >= chance) continue;
      // 赤特の治療（20%）
      const reds = p.sp.filter(function (id) { return ABIL[id].k === 'r'; });
      if (reds.length && R() < 0.2) {
        const id = DS.pick(reds); DS.removeAbility(p, id);
        msgs.push({ t: '赤特「' + ABIL[id].n + '」を克服した！', c: 'up' });
        continue;
      }
      const keys = DS.rankKeys(p).filter(function (k) { return !(AB.UPGRADE_RANK[k] && has(p, AB.UPGRADE_RANK[k])); });
      const k = DS.wpick(keys, function (k) { const v = AB.rankVal(DS.rankOfAbil(p, k)); return v < 0 ? 3 : v < 2 ? 2 : v < 3 ? 1 : 0.3; });
      if (!k) continue;
      const cur = DS.rankOfAbil(p, k);
      if (cur === 'A') {
        // A からさらに → 金特へ
        if (R() < 0.35 && AB.UPGRADE_RANK[k]) {
          const r = DS.addAbility(p, AB.UPGRADE_RANK[k]);
          if (r.ok) { msgs.push({ t: '金特「' + ABIL[AB.UPGRADE_RANK[k]].n + '」を習得！！', c: 'gold' }); run.gets.push(AB.UPGRADE_RANK[k]); }
        }
        continue;
      }
      const r = DS.changeRank(p, k, 1);
      if (r.ok) msgs.push({ t: AB.RANK_ABIL[k].n + ' ' + r.from + '→' + r.to, c: AB.rankVal(r.to) > 0 ? 'blue' : 'up' });
    }
  }

  /* ---------- 特能の抽選 ---------- */
  function giveBlue(run, msgs, focusSym) {
    const p = run.p;
    const r = R();
    let kind = r < 0.12 ? 'gr' : r < 0.19 ? 'br' : 'b';
    let pool = AB.listBy(p.type, kind).filter(function (id) { return DS.eligible(p, id) && !has(p, id) && !(AB.UPGRADE[id] && has(p, AB.UPGRADE[id])); });
    if (!pool.length) { kind = 'b'; pool = AB.listBy(p.type, 'b').filter(function (id) { return DS.eligible(p, id) && !has(p, id) && !(AB.UPGRADE[id] && has(p, AB.UPGRADE[id])); }); }
    for (let tries = 0; tries < 8 && pool.length; tries++) {
      const id = DS.pick(pool);
      const opt = {};
      if (id === 'killer') opt.killerTeam = run.killerTeam || null;
      const res = DS.addAbility(p, id, opt);
      if (res.ok) {
        const label = AB.KIND_NAME[ABIL[id].k];
        msgs.push({ t: label + '「' + ABIL[id].n + '」を習得！' + (res.msg ? ' ' + res.msg : ''), c: ABIL[id].k === 'gr' ? 'green' : ABIL[id].k === 'br' ? 'br' : 'blue' });
        run.gets.push(id);
        return id;
      }
      pool = pool.filter(function (x) { return x !== id; });
    }
    // 取れるものがなければランクアップ
    spiritPoints(run, 2, msgs);
    return null;
  }
  function giveGold(run, msgs) {
    const p = run.p;
    const pool = AB.listBy(p.type, 'g').filter(function (id) { return DS.eligible(p, id) && !has(p, id); });
    const tried = new Set();
    for (let t = 0; t < 10 && tried.size < pool.length; t++) {
      const id = DS.wpick(pool.filter(function (x) { return !tried.has(x); }), function (id) {
        const a = ABIL[id];
        if (a.up && has(p, a.up)) return 10;
        if (a.upRank && AB.rankVal(DS.rankOfAbil(p, a.upRank)) >= 2) return 8;
        return 1;
      });
      tried.add(id);
      const res = DS.addAbility(p, id);
      if (res.ok) {
        msgs.push({ t: '金特「' + ABIL[id].n + '」を習得！！' + (res.msg ? ' ' + res.msg : ''), c: 'gold' });
        run.gets.push(id);
        return id;
      }
    }
    return giveBlue(run, msgs);
  }
  function giveRed(run, msgs) {
    const p = run.p;
    if (R() < 0.45) {
      const keys = DS.rankKeys(p).filter(function (k) { return !(AB.UPGRADE_RANK[k] && has(p, AB.UPGRADE_RANK[k])); });
      if (keys.length) {
        const k = DS.pick(keys);
        const r = DS.changeRank(p, k, -2);
        if (r.ok) { msgs.push({ t: AB.RANK_ABIL[k].n + ' ' + r.from + '→' + r.to + '…', c: 'red' }); return; }
      }
    }
    const pool = AB.listBy(p.type, 'r').filter(function (id) { return DS.eligible(p, id) && !has(p, id); });
    for (let t = 0; t < 8 && pool.length; t++) {
      const id = DS.pick(pool);
      const res = DS.addAbility(p, id);
      if (res.ok) { msgs.push({ t: '赤特「' + ABIL[id].n + '」が付いてしまった…', c: 'red' }); return; }
    }
    msgs.push({ t: 'なんとか悪いクセはつかずに済んだ', c: '' });
  }

  /* ---------- スロット ---------- */
  function weights(run, focus) {
    const p = run.p;
    const w = { str: 10, agi: 10, tec: 10, def: 10, brk: 10, spi: 8, star: 7, seven: 2.4, skull: 3 };
    if (focus) w[focus] += 17;
    if (focus === 'spi') w.star += 4;
    if (run.hp < 40) w.skull *= 2;
    if (run.hp < 20) w.skull *= 2;
    if (run.hp <= 0) w.skull *= 1.8;
    w.star *= 1 + run.mood * 0.12;
    w.seven *= 1 + run.mood * 0.1;
    if (p.talent === 'S') w.star *= 1.2;
    if (run.rush > 0) { w.star *= 2.5; w.seven *= 3; w.skull = 0; }
    const out = {};
    symList(p.type).forEach(function (s) { out[s] = w[s]; });
    return out;
  }
  function drawReel(w) {
    const keys = Object.keys(w);
    return DS.wpick(keys, function (k) { return w[k]; });
  }
  // 役の抽選（先に当たりを決める）
  function lottery(run) {
    const rush = run.rush > 0;
    if (R() < 1 / 400) return 'freeze';
    if (R() < (rush ? 1 / 12 : 1 / 80)) return 'seven';
    if (R() < (rush ? 1 / 14 : 1 / 60)) return 'star';
    if (!rush) {
      const sk = run.hp <= 0 ? 1 / 4 : run.hp < 20 ? 1 / 7 : run.hp < 40 ? 1 / 22 : 1 / 160;
      if (R() < sk) return 'skull';
    }
    return null;
  }

  // 1ターン練習（スロット）を実行
  function practice(run, menuId) {
    const p = run.p;
    const st = stage(run);
    const menu = MENU[p.type].find(function (m) { return m.id === menuId; }) || MENU[p.type][0];
    const msgs = [];
    const gains = {};
    const res = { reels: null, role: null, menu: menu, msgs: msgs, gains: gains, label: stageLabel(st), camp: !!st.camp };
    run.spins++;

    if (run.injured > 0) {
      run.injured--;
      run.hp = Math.min(100, run.hp + 35);
      msgs.push({ t: 'ケガの治療に専念した…（体力回復）', c: '' });
      res.reels = ['skull', 'skull', 'skull'];
      res.role = 'injured';
      finishTurn(run, res);
      return res;
    }
    if (menu.id === 'rest') {
      const heal = 45 + DS.ri(0, 10);
      run.hp = Math.min(100, run.hp + heal);
      msgs.push({ t: 'しっかり休んだ（体力+' + heal + '）', c: '' });
      if (R() < 0.3 && run.mood < 2) { run.mood++; msgs.push({ t: 'リフレッシュできた！ やる気アップ', c: 'up' }); }
      res.reels = null; res.role = 'rest';
      finishTurn(run, res);
      return res;
    }

    const cost = (menu.id === 'men' ? 12 : 18) + (st.camp ? 8 : 0);
    run.hp = Math.max(0, run.hp - cost);
    const mul = multiplier(run);
    const inRush = run.rush > 0;
    const lv = plevel(run, menu.id);
    res.lv = lv;
    const w = weights(run, menu.sym);
    const role = lottery(run);
    let reels;
    if (role === 'freeze') reels = ['seven', 'seven', 'seven'];
    else if (role) reels = [role, role, role];
    else {
      reels = [drawReel(w), drawReel(w), drawReel(w)];
      if (reels[0] === reels[1] && reels[1] === reels[2] && (reels[0] === 'seven' || reels[0] === 'star' || reels[0] === 'skull')) {
        const w2 = Object.assign({}, w); delete w2[reels[0]];
        reels[2] = drawReel(w2);
      }
    }
    res.reels = reels; res.role = role;
    const cnt = {};
    reels.forEach(function (s) { cnt[s] = (cnt[s] || 0) + 1; });
    res.reach = reels[0] === reels[1];

    const PTS = [0, 1, 2.6, 6];
    const trainSyms = symList(p.type).slice(0, 5);
    // 7とフリーズ
    let allBonus = 0;
    if (role === 'freeze') {
      allBonus = 6;
      msgs.push({ t: '――球場が静まり返った…　伝説の一振り！！', c: 'gold' });
      giveGold(run, msgs); giveGold(run, msgs);
      run.mood = 2;
      if (inRush) { run.rush += 5; res.uwa = 5; msgs.push({ t: '上乗せ +5G！！', c: 'gold' }); }
      else { run.rush = 5; run.rushSum = { g: 0, gains: {} }; msgs.push({ t: '覚醒ラッシュ突入！（5回）', c: 'gold' }); }
    } else if (cnt.seven === 3) {
      allBonus = 4;
      msgs.push({ t: '７７７　覚醒！！ 全能力が大きく伸びた', c: 'gold' });
      giveGold(run, msgs);
      giveBlue(run, msgs);
      if (run.mood < 2) run.mood++;
      if (inRush) { run.rush += 3; res.uwa = 3; msgs.push({ t: '上乗せ +3G！！', c: 'gold' }); }
      else { run.rush = 3; run.rushSum = { g: 0, gains: {} }; msgs.push({ t: '覚醒ラッシュ突入！（3回）', c: 'gold' }); }
    } else if (cnt.seven === 2) {
      allBonus = 1.5;
      msgs.push({ t: 'リーチ！ 惜しい…けど調子が上がった', c: 'up' });
    } else if (cnt.seven === 1) {
      allBonus = 0.5;
    }
    trainSyms.forEach(function (s) {
      const n = cnt[s] || 0;
      let pts = PTS[n] + allBonus;
      if (!pts) return;
      if (s === menu.sym) pts *= 1.3 * (1 + 0.1 * (lv - 1));
      if (n === 3) msgs.push({ t: SYM[s].n + 'トリプル！ 大成功！', c: 'up' });
      applyPoints(run, s, pts * mul, gains, msgs);
    });
    // ★
    if (cnt.star === 3) { msgs.push({ t: '★★★　特殊能力の大チャンス！', c: 'gold' }); giveGold(run, msgs); }
    else if (cnt.star === 2) { giveBlue(run, msgs, menu.sym); if (R() < 0.3) giveBlue(run, msgs, menu.sym); }
    else if (cnt.star === 1) { if (R() < 0.4) giveBlue(run, msgs, menu.sym); else msgs.push({ t: 'コツをつかみかけた…', c: '' }); }
    // ドクロ
    if (cnt.skull === 3) {
      msgs.push({ t: '大ケガをしてしまった！！', c: 'red' });
      run.injured = 2; run.mood = Math.max(-2, run.mood - 1);
      giveRed(run, msgs);
      loseStat(run, 4, gains);
    } else if (cnt.skull === 2) {
      msgs.push({ t: 'ケガをしてしまった…', c: 'red' });
      run.injured = 1; run.hp = Math.max(0, run.hp - 15);
      run.mood = Math.max(-2, run.mood - 1);
      loseStat(run, 2, gains);
    } else if (cnt.skull === 1) {
      run.hp = Math.max(0, run.hp - 8);
      msgs.push({ t: '少し体を痛めた（体力-8）', c: '' });
    }
    // ラッシュ中の上乗せ
    if (inRush && role !== 'freeze' && cnt.seven !== 3 && (cnt.star === 2 || cnt.seven === 2)) {
      const add = cnt.seven === 2 ? DS.ri(2, 4) : DS.ri(1, 2);
      run.rush += add; res.uwa = add;
      msgs.push({ t: '上乗せ +' + add + 'G！', c: 'gold' });
    }
    // ラッシュの獲得集計
    if (inRush && run.rushSum) {
      run.rushSum.g++;
      Object.keys(gains).forEach(function (k) { run.rushSum.gains[k] = (run.rushSum.gains[k] || 0) + gains[k]; });
    }
    if (run.rush > 0 && inRush && role !== 'freeze' && !(cnt.seven === 3)) {
      run.rush--;
      if (run.rush === 0) { msgs.push({ t: '覚醒ラッシュ終了', c: '' }); res.rushEnd = run.rushSum || { g: 0, gains: {} }; run.rushSum = null; }
    }
    // データカウンター
    if (!run.data) run.data = { g: 0, big: 0, gold: 0, hamari: 0 };
    run.data.g++;
    if (role === 'freeze' || cnt.seven === 3) { run.data.big++; run.data.hamari = 0; } else run.data.hamari++;
    if (cnt.star === 3) run.data.gold++;
    // 練習レベル
    if (!run.pexp) run.pexp = {};
    run.pexp[menu.id] = (run.pexp[menu.id] || 0) + 1;
    const nlv = plevel(run, menu.id);
    if (nlv > lv) { res.lvUp = nlv; msgs.push({ t: menu.n + '練習がLv' + nlv + 'に上がった！', c: 'up' }); }
    finishTurn(run, res);
    return res;
  }
  function loseStat(run, amt, gains) {
    const p = run.p;
    const keys = p.type === 'B' ? ['meet', 'power', 'speed', 'arm', 'field', 'catch'] : ['ctrl', 'stam'];
    const k = DS.pick(keys);
    p[k] = Math.max(1, p[k] - amt);
    gains[k] = (gains[k] || 0) - amt;
  }
  function finishTurn(run, res) {
    run.turn++;
    // ランダムイベント
    if (!run.pending && R() < 0.3 && kindOf(run) === 'practice') run.pending = pickEvent(run);
  }

  /* ---------- イベント ---------- */
  const EVENTS = [
    {
      id: 'secret', who: '先輩', title: '先輩の秘密特訓', text: '「今夜、河川敷で特訓するけど来るか？」先輩が声をかけてきた。',
      choices: [
        { t: '参加する（体力-15）', f: function (run, m, g) { run.hp = Math.max(0, run.hp - 15); applyPoints(run, focusFor(run), 2 * multiplier(run), g, m); if (R() < 0.35) giveBlue(run, m); } },
        { t: '今日は休む（体力+8）', f: function (run, m) { run.hp = Math.min(100, run.hp + 8); m.push({ t: '体を休めた', c: '' }); } }
      ]
    },
    { id: 'coach', who: '監督', title: '監督の期待', text: '監督「お前のこと、期待してるぞ」', auto: function (run, m) { if (run.mood < 2) run.mood++; run.eval += 3; m.push({ t: 'やる気が上がった！', c: 'up' }); } },
    { id: 'scout', who: 'スカウト', title: 'スカウトの視察', text: 'バックネット裏にプロのスカウトの姿が見える…', auto: function (run, m) { const ov = DS.overall(run.p); run.eval += 6 + Math.floor(ov / 10); m.push({ t: 'スカウトの評価が上がった', c: 'up' }); if (ov >= 60 && run.mood < 2) { run.mood++; m.push({ t: 'やる気が上がった！', c: 'up' }); } } },
    { id: 'rain', who: 'マネージャー', title: '雨で練習中止', text: '朝から土砂降り。今日の練習は中止だ。', auto: function (run, m) { run.hp = Math.min(100, run.hp + 20); m.push({ t: '体力が回復した（+20）', c: '' }); } },
    { id: 'night', who: '自分', title: '夜の自主練', text: '寮の消灯後、こっそり自主練をした。', auto: function (run, m, g) { applyPoints(run, 'tec', 1 * multiplier(run), g, m); run.hp = Math.max(0, run.hp - 5); } },
    {
      id: 'rival', who: 'ライバル', title: 'ライバル出現', text: '他校のエースが「勝負しろ」と挑発してきた！',
      choices: [
        { t: '受けて立つ', f: function (run, m) { const win = R() < 0.35 + DS.overall(run.p) / 250; if (win) { m.push({ t: '勝負に勝った！', c: 'up' }); if (run.mood < 2) run.mood++; run.eval += 5; if (R() < 0.6) giveBlue(run, m); } else { m.push({ t: '勝負に負けた…', c: 'red' }); run.mood = Math.max(-2, run.mood - 1); } } },
        { t: '相手にしない', f: function (run, m) { m.push({ t: '無駄な体力は使わない', c: '' }); } }
      ]
    },
    { id: 'snack', who: 'マネージャー', title: 'マネージャーの差し入れ', text: 'マネージャーが手作りのおにぎりを持ってきてくれた！', auto: function (run, m) { run.hp = Math.min(100, run.hp + 15); if (run.mood < 2) run.mood++; m.push({ t: '体力+15・やる気アップ', c: 'up' }); } },
    { id: 'oversleep', who: '自分', title: '寝坊', text: '目覚ましが鳴らなかった…朝練に遅刻だ。', auto: function (run, m) { run.mood = Math.max(-2, run.mood - 1); m.push({ t: 'やる気が下がった', c: 'red' }); } },
    {
      id: 'pain', who: '自分', title: '体の違和感', text: 'ひじに少し違和感がある…', cond: function (run) { return run.hp < 45; },
      choices: [
        { t: '病院に行く（体力+15）', f: function (run, m) { run.hp = Math.min(100, run.hp + 15); m.push({ t: '大事には至らなかった', c: '' }); } },
        { t: '無理して練習する', f: function (run, m, g) { applyPoints(run, focusFor(run), 2.2 * multiplier(run), g, m); if (R() < 0.4) { run.injured = 1; m.push({ t: 'やはりケガをしてしまった…', c: 'red' }); if (R() < 0.3) giveRed(run, m); } } }
      ]
    },
    {
      id: 'convert', who: '監督', title: 'コンバートの打診', text: '監督「別のポジションも守れるようにしておけ」', cond: function (run) { return run.p.type === 'B' && run.p.sub.length < 2; },
      auto: function (run, m) {
        const p = run.p;
        const c = DS.FIELD_POS.filter(function (x) { return x !== p.pos && p.sub.indexOf(x) < 0 && x !== 'C'; });
        const np = DS.pick(c); p.sub.push(np);
        m.push({ t: 'サブポジション「' + DS.POS[np].n + '」を習得！', c: 'up' });
      }
    },
    {
      id: 'newpitch', who: '自分', title: '新球種のヒント', text: 'プロ野球中継を見ていて、新しい握りを思いついた。', cond: function (run) { return run.p.type === 'P'; },
      auto: function (run, m, g) { run.brkG += 60; while (run.brkG >= 100) { run.brkG -= 100; pitchUp(run, m, g); } if (!m.length) m.push({ t: '変化球のコツをつかんだ', c: 'up' }); }
    },
    {
      id: 'love', who: 'クラスメイト', title: '恋の予感', text: '帰り道、クラスメイトに呼び止められた。「あの…ちょっといい？」',
      choices: [
        { t: '話を聞く', f: function (run, m) { if (R() < 0.6) { run.mood = 2; run.flags.love = true; m.push({ t: '付き合うことになった！ やる気が最高潮に！', c: 'up' }); } else { run.mood = Math.max(-2, run.mood - 1); m.push({ t: '…ただの落とし物だった', c: '' }); } } },
        { t: '野球に集中する', f: function (run, m, g) { applyPoints(run, 'spi', 1 * multiplier(run), g, m); m.push({ t: '気持ちを引き締めた', c: '' }); } }
      ]
    },
    { id: 'hero', who: '商店街の人', title: '地元のヒーロー', text: '商店街に応援のポスターが貼られていた。', cond: function (run) { return run.eval >= 25 && run.p.type === 'B'; }, auto: function (run, m) { const r = DS.addAbility(run.p, 'ninkimono'); if (r.ok) { m.push({ t: '緑特「人気者」を習得！', c: 'green' }); run.gets.push('ninkimono'); } else m.push({ t: '照れくさいけどうれしい', c: '' }); if (run.mood < 2) run.mood++; } },
    {
      id: 'mystery', who: '謎のコーチ', title: '謎のコーチ', text: 'グラウンドの隅で、サングラスの男が手招きしている…',
      choices: [
        { t: '教わってみる', f: function (run, m) { const r = R(); if (r < 0.14) { m.push({ t: '「…筋がいい」', c: '' }); giveGold(run, m); } else if (r < 0.62) giveBlue(run, m); else if (r < 0.74) { m.push({ t: '変なクセを教えられた…', c: 'red' }); giveRed(run, m); } else m.push({ t: '男はいつの間にか消えていた', c: '' }); } },
        { t: '怪しいので帰る', f: function (run, m) { m.push({ t: '君子危うきに近寄らず', c: '' }); } }
      ]
    },
    { id: 'gym', who: '自分', title: '筋トレ漬けの一日', text: 'ジムにこもって一日中トレーニングした。', auto: function (run, m, g) { applyPoints(run, 'str', 1.6 * multiplier(run), g, m); run.hp = Math.max(0, run.hp - 10); m.push({ t: '体力-10', c: '' }); } },
    { id: 'mentor', who: '恩師', title: '恩師の言葉', text: '中学時代の恩師から手紙が届いた。', cond: function (run) { return run.p.sp.some(function (id) { return ABIL[id].k === 'r'; }); }, auto: function (run, m) { const reds = run.p.sp.filter(function (id) { return ABIL[id].k === 'r'; }); const id = DS.pick(reds); DS.removeAbility(run.p, id); m.push({ t: '赤特「' + ABIL[id].n + '」を克服した！', c: 'up' }); } },
    { id: 'campnight', who: 'チームメイト', title: '合宿の夜', text: '仲間と夜遅くまで野球談義をした。', cond: function (run) { return run.turn > 0 && CAL[run.turn - 1] && CAL[run.turn - 1].camp; }, auto: function (run, m, g) { applyPoints(run, 'spi', 1.5, g, m); run.teamBonus += 3; m.push({ t: 'チームの結束が強まった', c: 'up' }); } },
    { id: 'team', who: 'キャプテン', title: 'チームメイトの成長', text: '同級生たちもめきめき力をつけている。', auto: function (run, m) { run.teamBonus += 4; m.push({ t: 'チーム力が上がった', c: 'up' }); } }
  ];
  function focusFor(run) {
    const p = run.p;
    if (p.type === 'B') return DS.pick(['str', 'agi', 'tec', 'def']);
    return DS.pick(['str', 'agi', 'tec', 'brk']);
  }
  function pickEvent(run) {
    const pool = EVENTS.filter(function (e) { return !e.cond || e.cond(run); });
    const e = DS.pick(pool);
    return e.id;
  }
  function eventById(id) { return EVENTS.find(function (e) { return e.id === id; }); }
  function resolveEvent(run, choiceIdx) {
    const e = eventById(run.pending);
    run.pending = null;
    const msgs = [], gains = {};
    if (!e) return { msgs: msgs, gains: gains };
    if (e.auto) e.auto(run, msgs, gains);
    else if (e.choices) (e.choices[choiceIdx] || e.choices[0]).f(run, msgs, gains);
    return { msgs: msgs, gains: gains, title: e.title };
  }

  /* ---------- 大会 ---------- */
  function teamPower(run) {
    return 30 + (stage(run).y) * 6 + DS.overall(run.p) * 0.35 + run.teamBonus;
  }
  function tournament(run) {
    const st = stage(run);
    const p = run.p;
    const rounds = [];
    let names, opp0, name, kosh = false;
    if (st.kind === 'summer') { name = '夏の地方大会'; names = ['1回戦', '2回戦', '3回戦', '準々決勝', '準決勝', '決勝']; opp0 = 30; }
    else if (st.kind === 'autumn') { name = '秋季大会'; names = ['1回戦', '2回戦', '準々決勝', '準決勝', '決勝']; opp0 = 33; }
    else { name = '春のセンバツ'; names = ['1回戦', '2回戦', '準々決勝', '準決勝', '決勝']; opp0 = 54; kosh = true; }
    const msgs = [], gains = {};
    let alive = true, wins = 0;
    function playRounds(list, base, stageName) {
      for (let i = 0; i < list.length && alive; i++) {
        const opp = base + i * 4 + DS.ri(-6, 6);
        const tp = teamPower(run);
        const pw = 1 / (1 + Math.exp(-(tp - opp) / 7));
        const win = R() < pw;
        const perf = perfLine(p);
        let a, b;
        if (win) { a = DS.ri(2, 9); b = DS.ri(0, a - 1); } else { b = DS.ri(2, 8); a = DS.ri(0, b - 1); }
        rounds.push({ stage: stageName, round: list[i], win: win, score: a + '-' + b, perf: perf.text, good: perf.good });
        run.eval += perf.good ? 4 : 1;
        if (win) { wins++; applyPoints(run, focusFor(run), 0.8 * multiplier(run), gains, msgs); }
        else alive = false;
      }
    }
    if (st.kind === 'spring' && !run.senbatsu) {
      return { name: '春季練習', rounds: [], msgs: [{ t: 'センバツには選ばれなかった…。春の練習に励んだ', c: '' }], gains: gains, skipped: true };
    }
    playRounds(names, opp0, name);
    let result = '';
    if (st.kind === 'summer') {
      if (alive) {
        msgs.push({ t: '地方大会優勝！ 甲子園出場決定！！', c: 'gold' });
        run.eval += 20; if (run.mood < 2) run.mood++;
        run.records.push(st.y + '年夏 甲子園出場');
        playRounds(['1回戦', '2回戦', '3回戦', '準々決勝', '準決勝', '決勝'], 54, '夏の甲子園');
        if (alive) {
          msgs.push({ t: '甲子園優勝！！！ 全国の頂点に立った！', c: 'gold' });
          run.eval += 50; run.records.push(st.y + '年夏 甲子園優勝');
          giveGold(run, msgs);
          result = '甲子園優勝';
        } else result = '夏の甲子園 ' + rounds[rounds.length - 1].round + '敗退';
      } else result = name + ' ' + rounds[rounds.length - 1].round + '敗退';
    } else if (st.kind === 'autumn') {
      const reached = rounds.length;
      if (reached >= 4) { run.senbatsu = true; msgs.push({ t: '秋季大会ベスト4以上！ センバツ出場が有力だ', c: 'up' }); }
      result = alive ? '秋季大会優勝' : name + ' ' + rounds[rounds.length - 1].round + '敗退';
      if (alive) run.eval += 10;
    } else {
      run.records.push(st.y + 1 + '年春 センバツ出場');
      if (alive) { msgs.push({ t: 'センバツ優勝！！', c: 'gold' }); run.eval += 35; giveGold(run, msgs); result = 'センバツ優勝'; run.records.push(st.y + 1 + '年春 センバツ優勝'); }
      else result = 'センバツ ' + rounds[rounds.length - 1].round + '敗退';
      run.senbatsu = false;
    }
    if (wins >= 3 && R() < 0.5) giveBlue(run, msgs);
    return { name: name, rounds: rounds, msgs: msgs, gains: gains, result: result };
  }
  function perfLine(p) {
    if (p.type === 'B') {
      const avg = 0.18 + p.meet * 0.0032;
      let h = 0, hr = 0;
      for (let i = 0; i < 4; i++) {
        if (R() < avg) { h++; if (R() < 0.04 + p.power * 0.0035 + (p.traj - 2) * 0.03) hr++; }
      }
      return { text: '4打数' + h + '安打' + (hr ? ' ' + hr + '本塁打' : ''), good: h >= 2 || hr > 0 };
    }
    const k = Math.max(0, Math.round((p.velo - 120) / 4 + DS.breakSum(p) / 2 + DS.ri(-3, 3)));
    const r = Math.max(0, Math.round(5 - p.ctrl / 22 - (p.velo - 125) / 12 + DS.ri(-2, 3)));
    const ip = p.pos === 'SP' ? 9 : DS.ri(2, 4);
    return { text: ip + '回 ' + k + '奪三振 ' + r + '失点', good: r <= 2 };
  }

  /* ---------- ドラフト ---------- */
  function draft(run) {
    const p = run.p;
    const ov = DS.overall(p);
    const score = run.eval + ov * 2;
    let rank;
    if (score >= 280) rank = 'ドラフト1位（' + DS.ri(3, 8) + '球団競合）';
    else if (score >= 220) rank = 'ドラフト1位';
    else if (score >= 180) rank = 'ドラフト2位';
    else if (score >= 150) rank = 'ドラフト3位';
    else if (score >= 120) rank = 'ドラフト' + DS.ri(4, 5) + '位';
    else if (score >= 95) rank = 'ドラフト' + DS.ri(6, 8) + '位';
    else rank = '育成ドラフト' + DS.ri(1, 3) + '位';
    run.draft = rank;
    p.draft = rank;
    p.years = 1;
    run.done = true;
    return { rank: rank, score: score, overall: ov };
  }

  /* ---------- オート時の練習選択 ---------- */
  function autoPick(run) {
    const p = run.p;
    if (run.hp < 32) return 'rest';
    if (R() < 0.12) return 'men';
    if (p.type === 'B') {
      const pos = p.pos;
      const want = {
        bat: p.meet - (pos === '1B' || pos === 'LF' ? 4 : 0),
        mus: p.power - (pos === '1B' || pos === 'LF' || pos === 'RF' || pos === '3B' ? 6 : 0) + (p.traj < 2 ? -6 : 0),
        run: p.speed + 4 - (pos === 'CF' || pos === 'SS' || pos === '2B' ? 8 : 0),
        def: (p.field + p.catch + p.arm) / 3 + 6 - (pos === 'C' || pos === 'SS' ? 10 : 0)
      };
      return Object.keys(want).sort(function (a, b) { return (want[a] + R() * 8) - (want[b] + R() * 8); })[0];
    }
    const sp = p.pos === 'SP';
    const want = {
      pit: p.ctrl,
      mus: (p.velo - 110) * 2 - 4,
      run: p.stam + (sp ? 0 : 25),
      brk: Math.min(100, DS.breakSum(p) * 7.5) + 2
    };
    return Object.keys(want).sort(function (a, b) { return (want[a] + R() * 8) - (want[b] + R() * 8); })[0];
  }

  G.DS_SUCCESS = {
    SYM: SYM, MENU: MENU, CAL: CAL, MOOD_NAME: MOOD_NAME, symList: symList,
    newRun: newRun, stage: stage, kindOf: kindOf, endTournament: endTournament, stageLabel: stageLabel, practice: practice, resolveEvent: resolveEvent, eventById: eventById,
    plevel: plevel, LV_EXP: LV_EXP, school: school,
    tournament: tournament, draft: draft, autoPick: autoPick, multiplier: multiplier, teamPower: teamPower
  };
})(typeof window !== 'undefined' ? window : globalThis);
