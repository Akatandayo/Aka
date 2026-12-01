/* =========================================================
   試合エンジン：1打席ずつ確率で進める。特殊能力は状況別に効果を発揮。
   出力：イベント列（実況・成績差分）＋スコア＋勝敗投手
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, AB = G.DS_ABIL;
  const has = DS.has, clamp = DS.clamp;
  const R = Math.random;

  const POSF = { P: 'ピッチャー', C: 'キャッチャー', '1B': 'ファースト', '2B': 'セカンド', '3B': 'サード', SS: 'ショート', LF: 'レフト', CF: 'センター', RF: 'ライト', DH: 'DH' };
  const TRAJ_HR = { 1: 0.55, 2: 0.85, 3: 1.1, 4: 1.35 };
  const TRAJ_GB = { 1: 0.12, 2: 0.04, 3: -0.05, 4: -0.11 };
  const GAP = { 'レフト線': 'LL', '左中間': 'LC', '右中間': 'RC', 'ライト線': 'RL', 'センターオーバー': 'CF' };

  function sn(p) { return DS.surname(p.name); }
  // 高い数値ほど伸びが鈍る（極端な成績を防ぐ）
  function soft(x) { return x <= 85 ? x : 85 + (x - 85) * 0.55; }
  function rv(p, key) { return DS.rankNum(p, key); } // A=3…G=-3, 金特=4
  function batSide(bat, pit) { return bat.bats === 'S' ? (pit.throws === 'L' ? 'R' : 'L') : bat.bats; }

  function condRoll(p) {
    const stable = has(p, p.type === 'B' ? 'bCondS' : 'pCondS'), extreme = has(p, p.type === 'B' ? 'bCondX' : 'pCondX');
    const w = stable ? [3, 20, 54, 20, 3] : extreme ? [20, 15, 30, 15, 20] : [8, 22, 40, 22, 8];
    let r = R() * 100, i = 0;
    for (; i < 4; i++) { r -= w[i]; if (r <= 0) break; }
    let c = 2 - i;
    if (has(p, 'tetsuwan') && c < 0) c = 0;
    return c;
  }

  /* ---------- 投手の予算（球数） ---------- */
  function budgetOf(p, isStarter) {
    if (isStarter) return 60 + p.stam * 0.8;
    return 14 + p.stam * 0.42;
  }

  function simulateGame(opt) {
    const sides = [opt.away, opt.home]; // 0=先攻(ビジター) 1=後攻(ホーム)
    const dh = opt.dh !== false;
    const maxInn = opt.maxInn || 12;
    const stage = opt.stage || null; // 'opening' | 'series'
    const season = opt.season || null; // 'spring' | 'summer' | 'autumn'
    const textOn = opt.text !== false;
    const events = [];
    const box = {};
    const line = [[], []];
    const score = [0, 0];
    const hits = [0, 0];
    const errs = [0, 0];
    const gp = {}; // 当日の個人状態
    const injuries = [];
    const pitchUse = {};

    function B(pid) { if (!box[pid]) box[pid] = {}; return box[pid]; }
    function add(d, pid, k, n) { d.push([pid, k, n]); const b = B(pid); b[k] = (b[k] || 0) + n; }
    function G_(pid) { if (!gp[pid]) gp[pid] = { PA: 0, H: 0, HR: 0, outVs: {} }; return gp[pid]; }

    /* ---- チーム状態の構築 ---- */
    const T = sides.map(function (s, si) {
      const lineup = [];
      s.lineup.forEach(function (e) { if (dh || e.pos !== 'DH') lineup.push({ p: e.p, pos: e.pos }); });
      if (!dh) lineup.push({ p: s.sp, pos: 'P' });
      const t = {
        si: si, team: s.team, lineup: lineup, bench: s.bench.slice(), bullpen: s.bullpen.slice(), closer: s.closer || null,
        idx: 0, pit: null, ps: null, pstates: [], needPitcher: false, usedClosers: false, leadChange: null
      };
      lineup.forEach(function (e) { e.p.cond = e.p.cond != null ? e.p.cond : condRoll(e.p); });
      t.bench.forEach(function (p) { p.cond = p.cond != null ? p.cond : condRoll(p); });
      return t;
    });

    function teamFlags(t) {
      // ムード系（出場中の野手）
      let mood = 0, moodO = 0;
      t.lineup.forEach(function (e) {
        if (has(e.p, 'seishinShichu')) mood += 5;
        else if (has(e.p, 'moodO')) moodO++;
        if (has(e.p, 'moodX')) mood -= 3;
      });
      mood += Math.min(2, moodO) * 3;
      let def = 0, n = 0, cat = 0, of = [], catcher = null, errAvg = 0;
      t.lineup.forEach(function (e) {
        if (e.pos === 'DH' || e.pos === 'P') return;
        def += DS.defValue(e.p, e.pos); n++;
        errAvg += e.p.catch;
        if (e.pos === 'C') catcher = e.p;
        if (e.pos === 'LF' || e.pos === 'CF' || e.pos === 'RF') of.push(e.p);
        if (has(e.p, 'majutsu')) cat -= 0.006; else if (has(e.p, 'shubiShokunin')) cat -= 0.003;
        if (has(e.p, 'sekkyokuShubi')) cat -= 0.002;
      });
      def = n ? def / n : 50; errAvg = n ? errAvg / n : 50;
      let ofArm = 0; of.forEach(function (p) { ofArm += p.arm + (has(p, 'kosokuLaser') ? 25 : has(p, 'laser') ? 12 : 0); });
      ofArm = of.length ? ofArm / of.length : 55;
      return { mood: mood, defBabip: (def - 55) * 0.0012 - cat, catcher: catcher, errAvg: errAvg, ofArm: ofArm };
    }
    T.forEach(function (t) { t.flags = teamFlags(t); });

    function newPS(p, isStarter, entryInfo) {
      const ps = {
        p: p, isStarter: isStarter, pitches: 0, outs: 0, bf: 0, runs: 0, er: 0, h: 0, bb: 0, so: 0, hr: 0,
        budget: budgetOf(p, isStarter), rattled: false, rancho: false, innEntered: entryInfo.inn,
        midInning: entryInfo.mid, entryLead: entryInfo.lead, exitLead: null, outsAtEntry: 0, battedHit: false
      };
      if (p.cond == null) p.cond = condRoll(p);
      return ps;
    }

    // 先発投手
    T.forEach(function (t, si) {
      const sp = sides[si].sp;
      t.pit = sp; t.ps = newPS(sp, true, { inn: 1, mid: false, lead: 0 }); t.pstates.push(t.ps);
    });

    /* ---- 開始イベント ---- */
    (function () {
      const d = [];
      T.forEach(function (t) {
        t.lineup.forEach(function (e) { if (e.pos !== 'P') add(d, e.p.id, 'G', 1); });
        add(d, t.pit.id, 'pG', 1); add(d, t.pit.id, 'GS', 1);
      });
      events.push({ t: 'start', inn: 1, half: 0, outs: 0, b: 0, s: [0, 0], text: '試合開始！ 先発は ' + sn(T[0].pit) + '（' + T[0].team.short + '）と ' + sn(T[1].pit) + '（' + T[1].team.short + '）', d: d });
    })();

    let inn = 1, half = 0, outs = 0;
    let bases = [null, null, null]; // {p, resp(ps), earned}
    let gameOver = false;
    let innRunsAllowed = 0;

    function leadOf(si) { return score[si] - score[1 - si]; }
    function basesMask() { return (bases[0] ? 1 : 0) | (bases[1] ? 2 : 0) | (bases[2] ? 4 : 0); }
    function runnersOn() { return (bases[0] ? 1 : 0) + (bases[1] ? 1 : 0) + (bases[2] ? 1 : 0); }
    function snap(ev) {
      ev.inn = inn; ev.half = half; ev.outs = outs; ev.b = basesMask(); ev.s = [score[0], score[1]];
      ev.bn = [bases[0] ? sn(bases[0].p) : '', bases[1] ? sn(bases[1].p) : '', bases[2] ? sn(bases[2].p) : ''];
      return ev;
    }
    function push(ev) { events.push(snap(ev)); }

    function pickPitchName(p) {
      const ps = p.pitches || [];
      if (!ps.length || R() < 0.32) return Math.round(p.velo - DS.ri(0, 3)) + 'km/hのストレート';
      const pt = DS.wpick(ps, function (x) { return x.lv + 1; });
      return DS.PITCHES[pt.k] ? DS.PITCHES[pt.k].n : '変化球';
    }

    /* ---- 得点処理 ---- */
    function scoreRun(runner, d, bt, ft) {
      score[bt.si]++;
      add(d, runner.p.id, 'R', 1);
      const rp = runner.resp;
      rp.runs++;
      add(d, rp.p.id, 'pR', 1);
      if (runner.earned) { rp.er++; add(d, rp.p.id, 'ER', 1); }
      line[bt.si][inn - 1] = (line[bt.si][inn - 1] || 0) + 1;
      innRunsAllowed++;
      // 勝ち越し判定
      const l = leadOf(bt.si);
      if (l === 1) {
        bt.leadChange = { winCand: bt.pit, loseCand: rp.p };
        ft.leadChange = null;
        lastLead = { side: bt.si, win: bt.pit, lose: rp.p };
      } else if (l === 0) { lastLead = null; }
    }
    let lastLead = null; // {side, win, lose}

    /* ---- 投手交代 ---- */
    function bestReliever(ft, kind) {
      const list = ft.bullpen.filter(function (p) { return !p._usedToday; });
      if (!list.length) return null;
      if (kind === 'setup') return list[0];
      if (kind === 'long') return list[list.length - 1];
      return list[Math.min(list.length - 1, Math.floor(list.length / 2))];
    }
    function changePitcher(ft, np, reason) {
      const old = ft.pit;
      ft.ps.exitLead = leadOf(ft.si);
      np._usedToday = true;
      ft.bullpen = ft.bullpen.filter(function (p) { return p !== np; });
      ft.pit = np;
      const mid = outs > 0 || runnersOn() > 0;
      ft.ps = newPS(np, false, { inn: inn, mid: mid && half !== null, lead: leadOf(ft.si) });
      ft.pstates.push(ft.ps);
      if (!dh) {
        const slot = ft.lineup.find(function (e) { return e.pos === 'P'; });
        if (slot) slot.p = np;
      }
      ft.needPitcher = false;
      const d = [];
      add(d, np.id, 'pG', 1);
      if (textOn) push({ t: 'sub', text: '【投手交代】' + ft.team.short + '：' + sn(old) + ' → ' + sn(np) + (reason ? '（' + reason + '）' : ''), d: d, side: ft.si });
      else push({ t: 'sub', text: '', d: d, side: ft.si });
    }
    function considerPitching(ft, atInningStart) {
      const ps = ft.ps, p = ft.pit;
      const lead = leadOf(ft.si);
      const f = ps.pitches / ps.budget;
      const thr = has(p, 'poker') ? 1.1 : 1.0;
      let want = null;
      if (ft.needPitcher) want = 'need';
      else if (ps.isStarter) {
        if (f >= thr) want = 'tired';
        else if (inn >= 6 && f >= thr - 0.1 && runnersOn() > 0) want = 'tired';
        else if (ps.runs >= 6 || (ps.runs >= 5 && inn <= 5) || (ps.rattled && ps.runs >= 4)) want = 'ko';
        else if (atInningStart && inn >= 9 && lead > 0 && lead <= 3 && ft.closer && !ft.closer._usedToday && f > 0.75 && ps.runs > 0) want = 'close';
      } else {
        const isCloser = p === ft.closer;
        if (f >= 1.0) want = 'tired';
        else if (atInningStart && !isCloser && ps.outs >= 3) {
          const cont = has(p, 'matagi') && f < 0.5;
          if (!cont) want = 'next';
        } else if (ps.runs >= 4) want = 'ko';
      }
      if (!want) return;
      // 誰を出すか
      let np = null;
      const closerOK = ft.closer && !ft.closer._usedToday && ft.pit !== ft.closer;
      if (inn >= 9 && lead > 0 && lead <= 3 && closerOK) np = ft.closer;
      else if (inn >= 9 && lead === 0 && ft.si === 1 && closerOK) np = ft.closer;
      else if (inn >= 7 && lead > 0 && lead <= 3) np = bestReliever(ft, 'setup');
      else if (lead < -3 || lead > 5) np = bestReliever(ft, 'long');
      else np = bestReliever(ft, 'mid');
      if (!np && closerOK && inn >= 8) np = ft.closer;
      if (!np) { ft.needPitcher = false; return; }
      const reasons = { tired: '疲れが見える', ko: 'KO', next: '', close: '', need: '' };
      changePitcher(ft, np, reasons[want]);
    }

    /* ---- 代打 ---- */
    function considerPinch(bt) {
      if (!bt.bench.length) return;
      const e = bt.lineup[bt.idx];
      const p = e.p;
      const lead = leadOf(bt.si);
      if (has(p, 'fullShutsujo')) return;
      let doIt = false;
      if (e.pos === 'P') {
        const ps = bt.ps;
        const good = ps && ps.isStarter && ps.runs <= 2 && ps.pitches / ps.budget < 0.78;
        if (inn >= 8) doIt = !(good && lead > 0);
        else if (inn >= 6 && (runnersOn() > 0 || lead < 0)) doIt = !good;
        else if (inn >= 4 && lead <= -4) doIt = true;
      }
      const best = bt.bench.slice().sort(function (a, b) { return phValue(b) - phValue(a); })[0];
      if (!doIt && inn >= 7 && Math.abs(lead) <= 2 && (bases[1] || bases[2])) {
        if (phValue(best) > DS.hitValue(p) + 25) doIt = true;
      }
      if (!doIt || !best) return;
      bt.bench = bt.bench.filter(function (x) { return x !== best; });
      if (e.pos === 'P') bt.needPitcher = true;
      e.p = best;
      e.ph = true;
      const d = []; add(d, best.id, 'G', 1);
      G_(best.id).ph = true;
      push({ t: 'sub', text: '【代打】' + bt.team.short + '：' + sn(p) + ' → ' + sn(best), d: d, side: bt.si });
    }
    function phValue(p) {
      return DS.hitValue(p) + (has(p, 'daidaKami') ? 40 : has(p, 'daidaO') ? 22 : 0);
    }

    /* ---- 状況コンテキスト ---- */
    function context(bt, ft, bat) {
      const lead = leadOf(bt.si);
      const ro = runnersOn();
      const pit = ft.pit;
      const side = batSide(bat, pit);
      const pitOv = pit._ov || (pit._ov = DS.overall(pit));
      const batOv = bat._ov || (bat._ov = DS.overall(bat));
      const nextBat = bt.lineup[(bt.idx + 1) % bt.lineup.length].p;
      return {
        lead: lead, ro: ro, risp: !!(bases[1] || bases[2]), loaded: ro === 3, empty: ro === 0,
        on1: !!bases[0], late: inn >= 7, inn: inn,
        walkoff: bt.si === 1 && inn >= 9 && lead <= 0 && lead + ro + 1 > 0,
        goAhead: inn >= 6 && ((lead === 0 && ro > 0) || (lead < 0 && ro >= -lead)),
        side: side, pitL: pit.throws === 'L', batL: side === 'L',
        pitIsAce: pitOv >= 72, batIsSlugger: bat.power >= 78 || batOv >= 78,
        iatsu: has(bat, 'iatsuB') || has(nextBat, 'iatsuB'), sonzai: has(bat, 'sonzaiB') || has(nextBat, 'sonzaiB'),
        runnerTrick: bases.some(function (r) { return r && has(r.p, 'trickster'); }),
        runnerKaku: bases.some(function (r) { return r && has(r.p, 'kakuran'); }),
        denkoOn1: bases[0] && has(bases[0].p, 'denko')
      };
    }

    function batterMods(bat, bt, ft, c) {
      const m = { dm: 0, dp: 0, kMul: 1, bbMul: 1, hrMul: 1, babip: 0, gb: 0, hbpMul: 1, d2b: 0, ifh: 0 };
      const g = G_(bat.id);
      const cond = bat.cond || 0;
      m.dm += cond * 3; m.dp += cond * 3;
      // チームのムード
      m.dm += bt.flags.mood; m.dp += bt.flags.mood;
      // 味方投手の運
      const myP = bt.pit;
      if (myP) {
        if (has(myP, 'shoriHoshi')) { m.dm += 5; m.dp += 5; } else if (has(myP, 'kachiun')) m.dp += 5;
        if (has(myP, 'makeun')) m.dp -= 5;
      }
      // チャンス
      if (c.risp) {
        if (has(bat, 'shobushi')) { m.dm += 20; m.dp += 15; }
        else { const r = rv(bat, 'chance'); m.dm += r * 3; m.dp += r * 3; }
        if (c.late && has(bat, 'ibushi')) m.babip += 0.03;
      }
      if (c.pitL) {
        if (has(bat, 'wanKiller')) { m.dm += 20; m.dp += 15; }
        else { const r = rv(bat, 'vsL'); m.dm += r * 3; m.dp += r * 3; }
      }
      if (c.pitIsAce) { if (has(bat, 'aceKiller')) { m.dm += 15; m.dp += 15; } else if (has(bat, 'vsAce')) { m.dm += 10; m.dp += 10; } }
      if (has(bat, 'ikkyu')) { m.dm += 8; m.dp += 8; } else if (has(bat, 'shokyu')) { m.dm += 5; m.dp += 2; }
      if (c.loaded) { if (has(bat, 'kyoufuManrui')) { m.dm += 20; m.dp += 20; } else if (has(bat, 'manrui')) { m.dm += 15; m.dp += 15; } }
      if (c.empty) { if (has(bat, 'kirikomi')) { m.dm += 15; m.dp += 10; } else if (has(bat, 'chanceMaker')) { m.dm += 10; m.dp += 5; } }
      if (g.ph) { if (has(bat, 'daidaKami')) { m.dm += 25; m.dp += 20; } else if (has(bat, 'daidaO')) { m.dm += 15; m.dp += 15; } }
      if (c.walkoff) {
        if (has(bat, 'densetsuSayonara')) { m.dm += 20; m.dp += 20; }
        else if (has(bat, 'sayonara')) { m.dp += 15; if (c.risp) m.dm += 15; }
      }
      if (g.H >= 2 && g.PA >= 2) { if (has(bat, 'metta')) { m.dm += 20; m.dp += 5; } else if (has(bat, 'katame')) { m.dm += 10; m.dp += 5; } }
      if (c.late && c.lead < 0) { if (has(bat, 'kajiba')) { m.dm += 20; m.dp += 20; } else if (has(bat, 'gyakkyo')) { m.dm += 15; m.dp += 15; } }
      if (g.outVs[ft.pit.id]) { if (has(bat, 'gyakushu')) { m.dm += 10; m.dp += 5; } else if (has(bat, 'revenge')) m.dm += 10; }
      if (has(bat, 'heatUp')) { m.dm += 7; m.dp += 7; } else if (has(bat, 'kyuchi')) { m.dm += 3.5; m.dp += 3.5; }
      if (c.goAhead) { if (has(bat, 'konshin')) m.dm += 12; else if (has(bat, 'kesshoda')) m.dm += 5; }
      if (c.late && c.lead >= 4 && has(bat, 'dameoshi')) m.dp += 10;
      if (g.HR >= 1 && has(bat, 'multi')) m.dp += 10;
      if (g.H === 0 && g.PA >= 2 && c.lead >= 5 && has(bat, 'chojiri')) m.dm += 15;
      // 季節・舞台
      if (season === 'spring' && has(bat, 'haruOtoko')) { m.dm += 10; m.dp += 5; }
      if (season === 'summer' && has(bat, 'natsuOtoko')) { m.dm += 10; m.dp += 5; }
      if (season === 'autumn' && has(bat, 'akiOtoko')) { m.dm += 10; m.dp += 5; }
      if (stage && has(bat, 'omatsuri')) { m.dm += 10; m.dp += 5; }
      if (stage === 'series') { if (has(bat, 'kokusaiO')) { m.dm += 8; m.dp += 8; } if (has(bat, 'kokusaiX')) { m.dm -= 8; m.dp -= 8; } }
      if (bat.killerTeam && bat.killerTeam === ft.team.id && has(bat, 'killer')) { m.dm += 10; m.dp += 10; }
      // 得意コース
      const pit = ft.pit;
      const lowP = has(pit, 'seimitsu') || has(pit, 'hikume');
      const inP = has(pit, 'naikakuMuso') || has(pit, 'naikakuZeme');
      if (has(bat, 'teikyuH')) { m.dm += 4; m.dp += 4; if (lowP) { m.dm += 4; m.dp += 6; } } else if (has(bat, 'lowball')) { m.dm += 2; m.dp += 2; if (lowP) { m.dm += 2; m.dp += 3; } }
      if (has(bat, 'kokyuH')) { m.dm += 4; m.dp += 4; } else if (has(bat, 'highball')) { m.dm += 2; m.dp += 2; }
      if (has(bat, 'naikakuH')) { m.dm += 4; m.dp += 4; if (inP) { m.dm += 4; m.dp += 6; } } else if (has(bat, 'incourse')) { m.dm += 2; m.dp += 2; if (inP) { m.dm += 2; m.dp += 3; } }
      if (has(bat, 'gaikakuH')) { m.dm += 4; m.dp += 4; } else if (has(bat, 'outcourse')) { m.dm += 2; m.dp += 2; }
      const brk = DS.breakSum(pit);
      if (has(bat, 'vsStraight') && (brk <= 8 || has(pit, 'sokyuChushin'))) m.dm += 8;
      if (has(bat, 'vsBreak') && (brk >= 12 || has(pit, 'henkaChushin'))) m.dm += 8;
      // 相手捕手のささやき
      const cat = ft.flags.catcher;
      if (cat && c.risp && has(cat, 'sasayaki') && !has(bat, 'sasayakiYaburi')) { m.dm -= 5; m.dp -= 5; }
      // 相手リリーフの威圧感
      if (!ft.ps.isStarter) {
        if (has(pit, 'iatsuP')) { m.dm -= 10; m.dp -= 10; } else if (has(pit, 'sonzaiP')) { m.dm -= 5; m.dp -= 5; }
      }
      // 投打躍動（投手の打撃）
      if (bat.type === 'P' && bt.ps && bt.ps.p === bat && bt.ps.outs >= 9 && bt.ps.runs <= 1) {
        if (has(bat, 'choTouda')) { m.dm += 20; m.dp += 10; } else if (has(bat, 'touda')) { m.dm += 10; m.dp += 5; }
      }
      // 打球の質
      if (has(bat, 'archist')) m.hrMul *= 1.3; else if (has(bat, 'powerHitter')) m.hrMul *= 1.15;
      if (has(bat, 'hipparu')) m.hrMul *= 1.15; else if (has(bat, 'pull')) m.hrMul *= 1.07;
      if (has(bat, 'kokakuho')) { m.hrMul *= 1.12; m.babip += 0.008; } else if (has(bat, 'kokaku')) { m.hrMul *= 1.05; m.babip += 0.005; }
      if (has(bat, 'lineDrive')) { m.hrMul *= 0.9; m.babip += 0.012; m.d2b += 0.06; }
      if (has(bat, 'anseiki')) m.babip += 0.03; else if (has(bat, 'average')) m.babip += 0.015;
      if (has(bat, 'geijutsu')) m.babip += 0.02; else if (has(bat, 'nagashi')) m.babip += 0.01;
      if (has(bat, 'rocket')) m.ifh += 0.016; else if (has(bat, 'naiyaAnda')) m.ifh += 0.008;
      if (has(bat, 'kihaku')) m.ifh += 0.008; else if (has(bat, 'headSlide')) m.ifh += 0.004;
      if (has(bat, 'cut')) m.kMul *= 0.9;
      if (has(bat, 'nebari')) { m.kMul *= 0.88; m.bbMul *= 1.08; }
      if (has(bat, 'sanshin')) m.kMul *= 1.15;
      if (has(bat, 'senpuki')) m.kMul *= 1.3;
      if (has(bat, 'akkyu')) { m.bbMul *= 0.6; m.kMul *= 0.9; }
      if (has(bat, 'deadball')) { m.hbpMul *= 3; m.hrMul *= 0.92; }
      if (has(bat, 'senkyugan')) { m.bbMul *= 1.25; m.kMul *= 0.96; }
      if (has(bat, 'sekkyokuDaho')) { m.bbMul *= 0.85; m.kMul *= 0.95; m.babip += 0.005; }
      if (has(bat, 'shinchoDaho')) { m.bbMul *= 1.15; m.kMul *= 1.05; }
      if (has(bat, 'kyoshinTayo')) { m.hrMul *= 1.12; m.kMul *= 1.1; }
      if (has(bat, 'meetTayo')) { m.hrMul *= 0.85; m.kMul *= 0.88; m.babip += 0.006; }
      if (has(bat, 'heisatsu') && c.on1) m.gb += 0.08;
      // 意外性・大番狂わせ
      if (c.late && c.lead <= 0) {
        if (has(bat, 'ohban')) m.powerFloor = 90; else if (has(bat, 'igai')) m.powerFloor = 80;
      }
      return m;
    }

    function pitcherMods(ps, bt, ft, bat, c) {
      const p = ps.p;
      const m = { dv: 0, dc: 0, db: 0, ds: 0, kMul: 1, bbMul: 1, hrMul: 1, babip: 0, gb: 0, cost: 1 };
      const cond = p.cond || 0;
      m.dc += cond * 3; m.ds += cond * 3;
      const lead = leadOf(ft.si);
      if (c.risp) {
        if (has(p, 'kyoshinzo')) { m.dv += 2; m.db += 3; m.dc += 5; }
        else { const r = rv(p, 'pinch'); m.dv += r; m.dc += r * 3; m.db += r * 0.5; }
        if (has(p, 'nomi')) { m.db -= 3; m.ds -= 3; }
        if (has(p, 'kanzen')) { m.ds += 10; m.cost *= 1.3; } else if (has(p, 'zenkai')) { m.ds += 6; m.cost *= 1.5; }
        if (c.late) { if (has(p, 'tokon')) m.ds += 8; else if (has(p, 'toshi')) m.ds += 4; }
      }
      if (c.batL) {
        if (has(p, 'hidariKiller')) { m.dv += 3; m.dc += 7; }
        else { const r = rv(p, 'vsLB'); m.dc += r * 3; m.ds += r * 2; }
      }
      if (has(p, 'kaido')) m.ds += 12; else m.ds += rv(p, 'nobi') * 2.5;
      if (has(p, 'highSpin')) m.ds += 8; else if (has(p, 'gyro')) m.ds += 4;
      if (inn >= 5 && lead >= 0 && has(p, 'gearChange')) { m.dv += 2; m.dc += 10; }
      else if (c.late && lead > 0 && has(p, 'yosho')) { m.dv += 2; m.dc += 5; }
      if (ps.isStarter) {
        if (inn >= 7) { if (has(p, 'shubanryoku')) { m.dv += 4; m.dc += 10; m.db += 2; } else if (has(p, 'shiriagari')) { m.dv += 2; m.dc += 5; m.db += 1; } }
        if (inn <= 2) {
          if (has(p, 'topGear')) { m.dv += 4; m.dc += 13; m.db += 2; }
          else if (has(p, 'tachiagari')) { if (inn === 1) { m.dv += 4; m.dc += 13; } else { m.dv += 2; m.dc += 7; } }
          if (has(p, 'slowStarter')) { if (inn === 1) { m.dv -= 4; m.dc -= 13; m.db -= 2; } else { m.dv -= 2; m.dc -= 7; } }
        }
        if (ps.rancho) m.dc -= 20;
      }
      if (has(p, 'drK')) { m.kMul *= 1.22; m.ds += 3; } else if (has(p, 'dassanshin')) m.kMul *= 1.1;
      if (c.batIsSlugger) { if (has(p, 'shuhoKiller')) { m.dv += 3; m.db += 1; m.ds += 3; } else if (has(p, 'vsSlugger')) { m.dv += 2; m.db += 1; } }
      const diag = (p.throws === 'L' && !c.batL) || (p.throws !== 'L' && c.batL);
      if (diag) { if (has(p, 'crossCannon')) m.ds += 8; else if (has(p, 'crossFire')) m.ds += 4; }
      const slow = (p.pitches || []).some(function (x) { return DS.PITCHES[x.k] && DS.PITCHES[x.k].slow; });
      if (slow) { if (has(p, 'hengen')) m.ds += 10; else if (has(p, 'kankyu')) m.ds += 5; }
      if (has(p, 'kyoiKire')) { m.kMul *= 1.13; m.db += 2; } else if (has(p, 'kire')) { m.kMul *= 1.06; m.db += 1; }
      if (has(p, 'kaibutsuKyui')) { m.hrMul *= 0.68; m.babip -= 0.01; } else if (has(p, 'omoi')) { m.hrMul *= 0.85; m.babip -= 0.004; }
      if (has(p, 'karui')) { m.hrMul *= 1.22; m.babip += 0.008; }
      const batLow = has(bat, 'teikyuH') || has(bat, 'lowball');
      const batIn = has(bat, 'naikakuH') || has(bat, 'incourse');
      if (has(p, 'seimitsu')) { m.dc += 8; if (!batLow) m.hrMul *= 0.82; } else if (has(p, 'hikume')) { m.dc += 3; if (!batLow) m.hrMul *= 0.92; }
      if (has(p, 'nukedama')) { m.hrMul *= 1.12; m.bbMul *= 1.05; }
      if (has(p, 'naikakuMuso')) { m.dc += 8; if (!batIn) { m.ds += 4; m.hrMul *= 0.92; } } else if (has(p, 'naikakuZeme')) { m.dc += 4; if (!batIn) m.hrMul *= 0.96; }
      if (has(p, 'hrGengin')) m.hrMul *= 0.78; else if (has(p, 'nigedama')) m.hrMul *= 0.9;
      if (has(p, 'ippatsu')) m.hrMul *= 1.25;
      if (has(p, 'delayed')) { m.kMul *= 1.08; m.babip -= 0.008; } else if (has(p, 'tamamochi')) { m.kMul *= 1.04; m.babip -= 0.004; }
      if (has(p, 'release')) m.kMul *= 1.04;
      if (has(p, 'kyusokuAntei')) m.dv += 2;
      if (has(p, 'abare')) { m.ds += 8; m.kMul *= 1.1; m.bbMul *= 1.1; } else if (has(p, 'are')) { m.kMul *= 1.07; m.bbMul *= 1.15; }
      if (has(p, 'goroP')) { m.gb += 0.12; m.hrMul *= 0.85; m.babip += 0.006; }
      if (has(p, 'flyP')) { m.gb -= 0.1; m.hrMul *= 1.12; m.kMul *= 1.03; m.babip -= 0.008; }
      if (has(p, 'chikaraHaibun') && DS.hitValue(bat) < 105) { m.ds -= 4; m.cost *= 0.75; }
      if (c.on1 && !bases[1]) { if (has(p, 'vsRunner')) m.dc += 5; if (has(p, 'vsRunnerX')) { m.dc -= 5; m.dv -= 1; } }
      if (lead >= 4 && has(p, 'anzenken')) m.dc += 8;
      if (innRunsAllowed > 0 && runnersOn() > 0 && has(p, 'hikeshi')) { m.dv += 2; m.db += 1; }
      if (has(p, 'strikeSenko')) { m.bbMul *= 0.85; m.kMul *= 1.02; m.babip += 0.004; }
      if (has(p, 'ballSenko')) m.bbMul *= 1.2;
      if (has(p, 'yonkyu')) m.bbMul *= 1.25;
      if (has(p, 'shootKaiten')) { m.hrMul *= 1.1; m.babip += 0.006; }
      if (has(p, 'naturalShoot')) m.gb += 0.05;
      if (has(p, 'massura')) m.babip -= 0.004;
      if (inn >= 9 && lead > 0 && lead <= 3 && has(p, 'sunzen')) { m.dv -= 2; m.dc -= 10; }
      if (!ps.isStarter && ps.midInning && ps.outs < 3 && has(p, 'kinkyu')) m.dc += 10;
      if (!ps.isStarter && ps.outs >= 3 && has(p, 'matagi')) m.cost *= 0.7;
      if (has(p, 'sokyuChushin')) { m.kMul *= 0.95; m.hrMul *= 0.95; }
      if (has(p, 'henkaChushin')) { m.kMul *= 1.05; m.bbMul *= 1.05; }
      if ((has(p, 'posL') && c.batL) || (has(p, 'posR') && !c.batL)) m.ds += 2;
      if (has(p, 'dakyuHanno')) m.babip -= 0.004;
      if (ps.battedHit) { if (has(p, 'choTouda')) m.ds += 10; else if (has(p, 'touda')) m.ds += 5; }
      // 捕手
      const cat = ft.flags.catcher;
      if (cat) {
        if (has(cat, 'zuno')) { m.dc += 15; m.cost *= 0.89; }
        else { const r = rv(cat, 'catcher'); m.dc += r * 2.5; m.cost *= (1 - 0.03 * r); }
        if (has(cat, 'framingW')) { m.kMul *= 1.06; m.bbMul *= 0.9; } else if (has(cat, 'framingO')) { m.kMul *= 1.03; m.bbMul *= 0.95; }
      }
      // 相手打者の威圧感・存在感
      const immune = has(p, 'toshi') || has(p, 'tokon');
      if (!immune) {
        if (c.iatsu) { m.dv -= 2; m.dc -= 10; m.cost *= 1.25; }
        else if (c.sonzai) { m.dc -= 5; m.cost *= 1.1; }
      }
      if (c.runnerTrick) { m.dc -= 5; m.cost *= 1.12; } else if (c.runnerKaku) { m.dc -= 3; m.cost *= 1.06; }
      if (c.denkoOn1) m.dc -= 5;
      // 動揺
      if (ps.rattled) { m.dc -= 12; m.ds -= 5; if (has(p, 'tanki')) m.dc -= 10; }
      // 疲労
      const f = ps.pitches / ps.budget;
      if (f > 0.8) {
        let pen = (f - 0.8) * 100;
        if (has(p, 'dokonjo')) pen *= 0.25; else if (has(p, 'konjo')) pen *= 0.6;
        m.dv -= pen * 0.12; m.dc -= pen * 0.5; m.ds -= pen * 0.4;
      }
      return m;
    }

    /* ---- 1打席 ---- */
    function plateAppearance(bt, ft) {
      const e = bt.lineup[bt.idx];
      const bat = e.p;
      const ps = ft.ps, pit = ps.p;
      const c = context(bt, ft, bat);
      const bm = batterMods(bat, bt, ft, c);
      const pm = pitcherMods(ps, bt, ft, bat, c);
      const g = G_(bat.id);

      let meet = bat.meet + bm.dm, power = bat.power + bm.dp;
      if (bm.powerFloor && power < bm.powerFloor) power = bm.powerFloor;
      meet = soft(meet); power = soft(power);
      const velo = pit.velo + pm.dv;
      const ctrl = clamp(pit.ctrl + pm.dc, 1, 130);
      const brk = Math.max(0, DS.breakSum(pit) + pm.db);
      const veloS = (velo - 110) * 2;
      const brkS = Math.min(108, brk * 7.5);
      const stuff = soft(veloS * 0.55 + brkS * 0.45 + pm.ds);

      let pK = 0.185 * Math.exp((stuff - meet) / 70) * bm.kMul * pm.kMul;
      pK = clamp(pK, 0.03, 0.48);
      let pBB = 0.078 * Math.exp((50 - ctrl) / 45) * (1 + (bat.meet - 50) / 400) * bm.bbMul * pm.bbMul;
      pBB = clamp(pBB, 0.012, 0.22);
      const pHBP = clamp(0.0075 * bm.hbpMul * (ctrl < 40 ? 1.3 : 1), 0.002, 0.04);
      const trickDef = c.runnerTrick ? 0.004 : c.runnerKaku ? 0.002 : 0;
      const pHRbip = clamp(0.037 * Math.exp((power - 60) / 28) * (TRAJ_HR[bat.traj] || 1) * Math.exp(-(stuff - 65) / 90) * bm.hrMul * pm.hrMul, 0.002, 0.105);
      let babip = 0.288 + (meet - 55) * 0.0021 + (bat.speed - 50) * 0.0006 - (stuff - 65) * 0.0011 - ft.flags.defBabip + bm.babip + pm.babip + trickDef;
      if (has(ft.pit, 'tempo')) babip -= 0.003;
      babip += bm.ifh * (0.6 + bat.speed / 100);
      babip = clamp(babip, 0.17, 0.40);

      // 球数
      let np = 3.4;
      const r = R();
      let out;
      if (r < pK) out = 'K';
      else if (r < pK + pBB) out = 'BB';
      else if (r < pK + pBB + pHBP) out = 'HBP';
      else {
        if (R() < pHRbip) out = 'HR';
        else if (R() < babip) {
          const p3 = Math.max(0.004, 0.018 + (bat.speed - 55) * 0.0009);
          const p2 = clamp(0.18 + (power - 55) * 0.0025 + (bat.speed - 50) * 0.001 + bm.d2b, 0.06, 0.4);
          const x = R();
          out = x < p3 ? '3B' : x < p3 + p2 ? '2B' : '1B';
        } else {
          const gb = clamp(0.46 + (TRAJ_GB[bat.traj] || 0) + bm.gb + pm.gb, 0.15, 0.8);
          const x = R();
          out = x < gb ? 'GO' : x < gb + 0.12 ? 'LO' : 'FO';
        }
      }
      if (out === 'K') np = 4.6; else if (out === 'BB') np = 5.4; else if (out === 'HBP') np = 3;
      np = Math.max(1, np + (R() * 2 - 1)) * pm.cost;
      ps.pitches += np;
      pitchUse[pit.id] = (pitchUse[pit.id] || 0) + np;
      return resolveOutcome(out, bt, ft, bat, pit, ps, c, Math.round(np));
    }

    function dirFor(bat, pit, kind) {
      const side = batSide(bat, pit);
      const pull = has(bat, 'pull') || has(bat, 'hipparu');
      const oppo = has(bat, 'kokaku') || has(bat, 'kokakuho') || has(bat, 'nagashi') || has(bat, 'geijutsu');
      let w;
      if (kind === 'IF') w = side === 'L' ? { '1B': 3, '2B': 4, SS: 2.5, '3B': 1.5, P: 0.8 } : { '3B': 3, SS: 4, '2B': 2.5, '1B': 1.5, P: 0.8 };
      else w = side === 'L' ? { RF: 4, CF: 3.5, LF: 2.5 } : { LF: 4, CF: 3.5, RF: 2.5 };
      if (pull) { Object.keys(w).forEach(function (k) { if ((side === 'L' && (k === 'RF' || k === '1B' || k === '2B')) || (side !== 'L' && (k === 'LF' || k === '3B' || k === 'SS'))) w[k] *= 1.6; }); }
      if (oppo) { Object.keys(w).forEach(function (k) { if ((side === 'L' && (k === 'LF' || k === '3B' || k === 'SS')) || (side !== 'L' && (k === 'RF' || k === '1B' || k === '2B'))) w[k] *= 1.6; }); }
      return DS.wpick(Object.keys(w), function (k) { return w[k]; });
    }
    function fielderAt(ft, pos) {
      const e = ft.lineup.find(function (x) { return x.pos === pos; });
      if (e) return e.p;
      if (pos === 'P') return ft.pit;
      return null;
    }

    function advanceForced(runnerBatter) {
      // 四死球：押し出しのみ進む
      const scored = [];
      if (bases[0]) {
        if (bases[1]) {
          if (bases[2]) scored.push(bases[2]);
          bases[2] = bases[1];
        }
        bases[1] = bases[0];
      }
      bases[0] = runnerBatter;
      return scored;
    }

    function resolveOutcome(out, bt, ft, bat, pit, ps, c, np) {
      const d = [];
      const g = G_(bat.id);
      const batId = bat.id, pid = pit.id;
      g.PA++;
      add(d, batId, 'PA', 1); add(d, pid, 'BF', 1); add(d, pid, 'NP', np);
      ps.bf++;
      const runner = { p: bat, resp: ps, earned: true };
      let text = '', cls = 'out', rbi = 0, scored = [];
      let bk = out, bdir = null, binf = false;
      const nameB = sn(bat);
      let isHit = false;
      const pre = basesMask(), preOuts = outs;
      const ofArm = ft.flags.ofArm;
      const cat = ft.flags.catcher;
      const homeBlock = cat ? (has(cat, 'tetsuKabe') ? 0.12 : has(cat, 'homeShishu') ? 0.06 : 0) : 0;
      function runAdv(r) {
        if (!r) return 0;
        let v = (r.p.speed - 50) * 0.008 + rv(r.p, 'run') * 0.04;
        if (has(r.p, 'kosokuBase')) v += 0.12;
        if (has(r.p, 'sekkyokuSorui')) v += 0.05;
        if (has(r.p, 'jusensha')) v += 0.08; else if (has(r.p, 'homeTotsu')) v += 0.04;
        v -= (ofArm - 55) * 0.004;
        return v;
      }

      if (out === 'K') {
        g.outVs[pid] = true;
        outs++; ps.outs++;
        add(d, batId, 'AB', 1); add(d, batId, 'SO', 1); add(d, pid, 'pSO', 1); add(d, pid, 'OUT', 1);
        const look = R() < 0.25;
        text = nameB + '、' + pickPitchName(pit) + 'で' + (look ? '見逃し三振' : '空振り三振');
        cls = 'k';
      } else if (out === 'BB' || out === 'HBP') {
        scored = advanceForced(runner);
        if (out === 'BB') { add(d, batId, 'BB', 1); text = nameB + '、フォアボール'; }
        else { add(d, batId, 'HBP', 1); text = nameB + '、デッドボール'; }
        add(d, pid, 'pBB', 1);
        cls = 'bb';
        rbi = scored.length;
        if (rbi) text += '（押し出し）';
      } else if (out === 'HR') {
        isHit = true;
        add(d, batId, 'AB', 1); add(d, batId, 'H', 1); add(d, batId, 'HR', 1);
        add(d, pid, 'pH', 1); add(d, pid, 'pHR', 1);
        scored = bases.filter(Boolean); scored.push(runner);
        bases = [null, null, null];
        rbi = scored.length;
        g.H++; g.HR++;
        const where = DS.pick(batSide(bat, pit) === 'L' ? ['ライトスタンド', 'ライトスタンド', 'バックスクリーン', 'センター右', 'レフトスタンド'] : ['レフトスタンド', 'レフトスタンド', 'バックスクリーン', 'センター左', 'ライトスタンド']);
        bdir = { 'ライトスタンド': 'RF', 'バックスクリーン': 'CF', 'センター右': 'RC', 'センター左': 'LC', 'レフトスタンド': 'LF' }[where];
        const dist = Math.round(110 + bat.power * 0.25 + R() * 25);
        const kind = rbi === 4 ? '満塁ホームラン' : rbi === 1 ? 'ソロホームラン' : rbi + 'ランホームラン';
        text = nameB + '、' + where + 'へ' + kind + '！（推定' + dist + 'm）';
        cls = 'hr';
      } else if (out === '1B' || out === '2B' || out === '3B') {
        isHit = true;
        g.H++;
        add(d, batId, 'AB', 1); add(d, batId, 'H', 1); add(d, pid, 'pH', 1);
        if (out === '2B') add(d, batId, 'D', 1);
        if (out === '3B') add(d, batId, 'T', 1);
        const r1 = bases[0], r2 = bases[1], r3 = bases[2];
        bases = [null, null, null];
        if (out === '1B') {
          const inf = R() < 0.09 + (bat.speed - 50) * 0.002 + (has(bat, 'rocket') ? 0.06 : has(bat, 'naiyaAnda') ? 0.03 : 0);
          const dir = inf ? dirFor(bat, pit, 'IF') : dirFor(bat, pit, 'OF');
          if (r3) scored.push(r3);
          if (r2) {
            const p = (inf ? -0.6 : 0.55) + runAdv(r2) + (outs === 2 ? 0.2 : 0) - homeBlock;
            if (R() < p) scored.push(r2); else bases[2] = r2;
          }
          if (r1) {
            const p = (inf ? -0.6 : 0.25) + runAdv(r1) * 0.8 + (dir === 'RF' ? 0.1 : 0);
            if (!bases[2] && R() < p) bases[2] = r1; else bases[1] = r1;
          }
          bases[0] = runner;
          text = inf ? nameB + '、' + POSF[dir] + 'への内野安打' : nameB + '、' + POSF[dir] + '前ヒット';
          bdir = dir; binf = inf;
        } else if (out === '2B') {
          const where = DS.pick(['レフト線', '左中間', '右中間', 'ライト線', 'センターオーバー']);
          if (r3) scored.push(r3);
          if (r2) scored.push(r2);
          if (r1) {
            const p = 0.4 + runAdv(r1) + (outs === 2 ? 0.2 : 0) - homeBlock;
            if (R() < p) scored.push(r1); else bases[2] = r1;
          }
          bases[1] = runner;
          text = nameB + '、' + where + 'へツーベースヒット';
          bdir = GAP[where];
        } else {
          const where = DS.pick(['右中間', '左中間', 'ライト線', 'センターオーバー']);
          if (r3) scored.push(r3); if (r2) scored.push(r2); if (r1) scored.push(r1);
          bases[2] = runner;
          text = nameB + '、' + where + 'を破るスリーベース！';
          bdir = GAP[where];
        }
        rbi = scored.length;
        cls = 'hit';
      } else {
        // 凡打（GO/LO/FO）
        let kind = out;
        let pos;
        if (kind === 'GO') pos = dirFor(bat, pit, 'IF');
        else if (kind === 'LO') pos = R() < 0.5 ? dirFor(bat, pit, 'IF') : dirFor(bat, pit, 'OF');
        else pos = R() < 0.25 ? dirFor(bat, pit, 'IF') : dirFor(bat, pit, 'OF');
        const fielder = fielderAt(ft, pos);
        bdir = pos;
        // エラー
        let errP = 0.016 * (1 + (55 - ft.flags.errAvg) / 40);
        if (fielder) {
          if (has(fielder, 'strikeSokyu')) errP *= 0.3; else errP *= (1 - 0.15 * rv(fielder, 'throw'));
          if (c.risp && has(fielder, 'error')) errP *= 3;
          if (has(fielder, 'sekkyokuShubi')) errP *= 1.15;
        }
        if (kind === 'LO') errP *= 0.3;
        errP = clamp(errP, 0.003, 0.08);
        if (fielder && R() < errP) {
          add(d, fielder.id, 'E', 1);
          errs[ft.si]++;
          add(d, batId, 'AB', 1);
          const r1 = bases[0], r2 = bases[1], r3 = bases[2];
          bases = [null, null, null];
          if (r3) scored.push(r3);
          if (r2) { if (R() < 0.5) scored.push(r2); else bases[2] = r2; }
          if (r1) { if (!bases[2] && R() < 0.3) bases[2] = r1; else bases[1] = r1; }
          runner.earned = false;
          bases[0] = runner;
          text = nameB + '、' + POSF[pos] + 'のエラーで出塁';
          bk = 'E';
          cls = 'bb';
          g.outVs[pid] = false;
        } else {
          g.outVs[pid] = true;
          add(d, batId, 'AB', 1);
          const label = kind === 'GO' ? 'ゴロ' : kind === 'LO' ? 'ライナー' : 'フライ';
          text = nameB + '、' + POSF[pos] + label;
          // 併殺
          if (kind === 'GO' && bases[0] && outs < 2) {
            let dp = 0.3 * (1.35 - bat.speed / 100);
            if (has(bat, 'heisatsu')) dp *= 1.6;
            if (has(bases[0].p, 'pressureRun')) dp *= 0.75;
            if (pos === 'P' || pos === 'C') dp *= 0.8;
            if (R() < dp) {
              outs += 2; ps.outs += 2;
              add(d, pid, 'OUT', 2); add(d, batId, 'GDP', 1);
              bases[0] = null;
              // 2・3塁走者は進む（2死になった場合も得点は3アウト未満なら有効）
              if (outs < 3) {
                const r2 = bases[1], r3 = bases[2];
                bases[1] = null; bases[2] = null;
                if (r3) scored.push(r3);
                if (r2) bases[2] = r2;
              }
              text = nameB + '、' + POSF[pos] + 'ゴロ ダブルプレー';
              bk = 'DP';
              cls = 'out';
            } else {
              outs++; ps.outs++; add(d, pid, 'OUT', 1);
              // 野選（一塁走者が二塁で封殺、打者は一塁へ） or 打者アウトで走者進塁
              if (R() < 0.6) {
                const r2 = bases[1], r3 = bases[2];
                bases = [runner, null, null];
                if (outs < 3) {
                  if (r2) bases[2] = r2; // 二塁走者は三塁へフォース
                  if (r3) {
                    if (r2) scored.push(r3); // 満塁なら押し出される
                    else if (R() < 0.45) scored.push(r3);
                    else bases[2] = r3;
                  }
                }
                text += '（一塁走者封殺）';
              } else {
                const r1 = bases[0], r2 = bases[1], r3 = bases[2];
                bases = [null, null, null];
                if (outs < 3) {
                  if (r3) scored.push(r3);
                  if (r2) bases[2] = r2;
                  if (r1) bases[1] = r1;
                  text += '（走者進塁）';
                }
              }
            }
          } else {
            outs++; ps.outs++; add(d, pid, 'OUT', 1);
            if (outs < 3) {
              const tp = has(bat, 'teamPlayO') ? 0.12 : has(bat, 'teamPlayX') ? -0.12 : 0;
              if (kind === 'FO' && bases[2] && pos !== 'P' && pos.length === 2 && pos.charAt(1) === 'F') {
                const p = 0.62 + runAdv(bases[2]) * 0.6 + tp - homeBlock;
                if (R() < p) {
                  scored.push(bases[2]); bases[2] = null;
                  add(d, batId, 'SF', 1); add(d, batId, 'AB', -1);
                  text = nameB + '、' + POSF[pos] + 'への犠牲フライ';
                  bk = 'SF';
                }
                if (bases[1] && !bases[2] && R() < 0.35 + runAdv(bases[1])) { bases[2] = bases[1]; bases[1] = null; }
              } else if (kind === 'GO') {
                if (bases[2] && R() < 0.42 + tp + runAdv(bases[2]) * 0.5) { scored.push(bases[2]); bases[2] = null; }
                if (bases[1] && !bases[2] && R() < 0.55 + tp) { bases[2] = bases[1]; bases[1] = null; }
              }
            }
          }
        }
      }

      // 得点（3アウト目のプレーでの得点は無効）
      let runsNow = 0;
      if (!(outs >= 3 && !isHit && out !== 'BB' && out !== 'HBP')) {
        scored.forEach(function (rn) { scoreRun(rn, d, bt, ft); runsNow++; });
      }
      // 打点（エラー・併殺は除外）
      if (runsNow && text.indexOf('エラー') < 0 && text.indexOf('ダブルプレー') < 0) {
        add(d, batId, 'RBI', runsNow);
        if (out === '1B' || out === '2B' || out === '3B') text += '【' + (runsNow > 1 ? runsNow + '点' : '') + 'タイムリー】';
        else if (out !== 'HR' && out !== 'BB' && out !== 'HBP' && text.indexOf('犠牲') < 0) text += '（' + runsNow + '点）';
      } else if (runsNow && text.indexOf('ダブルプレー') >= 0) {
        text += '（その間に' + runsNow + '点）';
      }
      if (isHit) { hits[bt.si]++; ps.h++; }
      if (out === 'HR' && bat.type === 'P' && bt.ps && bt.ps.p === bat) bt.ps.battedHit = true;
      if (isHit && bat.type === 'P' && bt.ps && bt.ps.p === bat) bt.ps.battedHit = true;

      // 動揺
      if ((isHit || out === 'BB') && (runsNow > 0 || c.risp) && !ps.rattled) {
        let ch = 0.16 * (1 - 0.22 * Math.max(-3, Math.min(3, rv(pit, 'uchare'))));
        if (has(pit, 'fukutsu')) ch = 0.02;
        if (has(pit, 'glassHeart')) ch *= 2;
        if (has(pit, 'poker')) ch *= 0.5;
        if (has(pit, 'toshi') || has(pit, 'tokon')) ch *= 0.6;
        if (R() < ch) { ps.rattled = true; text += ' …' + sn(pit) + 'は動揺している'; }
      }
      // 季節の流れの中での付け足し
      let suffix = '';
      if (runsNow) suffix = '　' + T[0].team.short + ' ' + score[0] + ' - ' + score[1] + ' ' + T[1].team.short;
      push({ t: 'pa', text: text + suffix, cls: cls, d: d, bat: batId, pit: pid, runs: runsNow, hit: isHit ? 1 : 0, side: bt.si, pre: pre, preOuts: preOuts, bk: bk, dir: bdir, inf: binf });
      return out;
    }

    /* ---- 盗塁 ---- */
    function maybeSteal(bt, ft) {
      if (outs >= 3) return;
      const pit = ft.pit;
      const cat = ft.flags.catcher;
      let target = -1;
      if (bases[0] && !bases[1]) target = 0;
      else if (bases[1] && !bases[2] && outs < 2 && R() < 0.15) target = 1;
      if (target < 0) return;
      const rn = bases[target];
      const p = rn.p;
      const lead = leadOf(bt.si);
      let att = 0.02 + Math.max(0, p.speed - 50) * 0.006 + rv(p, 'steal') * 0.03;
      if (has(p, 'denko')) att += 0.08;
      if (has(p, 'sekkyokuTorui')) att += 0.04;
      if (has(p, 'shinchoTorui')) att *= 0.4;
      if (has(pit, 'kensei')) att *= 0.7;
      if (has(pit, 'kugizuke')) att *= 0.6;
      if (Math.abs(lead) >= 5 || (inn >= 8 && lead < -1)) att *= 0.3;
      att = clamp(att, 0, 0.35);
      if (p.speed < 50 && !has(p, 'denko')) att *= 0.2;
      if (R() >= att) return;
      let succ = 0.62 + (p.speed - 50) * 0.006 + rv(p, 'steal') * 0.04;
      if (has(p, 'denko')) succ += 0.1;
      if (cat) { succ -= (cat.arm - 50) * 0.004; if (has(cat, 'bazooka')) succ -= 0.1; }
      if (has(pit, 'kugizuke')) succ -= 0.15; else succ -= rv(pit, 'quick') * 0.03;
      if (has(pit, 'kensei')) succ -= 0.04;
      if (target === 1) succ -= 0.06;
      succ = clamp(succ, 0.25, 0.97);
      const d = [];
      if (R() < succ) {
        bases[target + 1] = rn; bases[target] = null;
        add(d, p.id, 'SB', 1);
        push({ t: 'sb', text: sn(p) + '、' + (target === 0 ? '二盗' : '三盗') + '成功！', cls: 'run', d: d, side: bt.si });
      } else {
        bases[target] = null;
        outs++; ft.ps.outs++;
        add(d, p.id, 'CS', 1); add(d, ft.pit.id, 'OUT', 1);
        push({ t: 'sb', text: sn(p) + '、' + (target === 0 ? '二盗' : '三盗') + '失敗' + (cat ? '（' + sn(cat) + 'の好送球）' : ''), cls: 'out', d: d, side: bt.si });
      }
    }

    /* ---- 暴投 ---- */
    function maybeWildPitch(bt, ft) {
      if (!runnersOn() || outs >= 3) return;
      const pit = ft.pit;
      let p = 0.0055 * (pit.ctrl < 40 ? 1.5 : 1);
      if (has(pit, 'are') || has(pit, 'abare')) p *= 1.4;
      const cat = ft.flags.catcher;
      if (cat && has(cat, 'blocking')) p *= 0.5;
      if (R() >= p) return;
      const d = [];
      const sc = [];
      if (bases[2]) sc.push(bases[2]);
      bases = [null, bases[0], bases[1]];
      sc.forEach(function (rn) { scoreRun(rn, d, bt, ft); });
      push({ t: 'wp', text: sn(pit) + '、ワイルドピッチ！ 走者進塁' + (sc.length ? '（1点）' : ''), cls: sc.length ? 'run' : 'bb', d: d, runs: sc.length, side: bt.si });
    }

    /* ---- 送りバント ---- */
    function maybeBunt(bt, ft) {
      if (outs >= 2 || !bases[0] && !bases[1]) return false;
      if (bases[2] && outs >= 1) return false;
      const e = bt.lineup[bt.idx];
      const bat = e.p;
      const lead = leadOf(bt.si);
      let want = false;
      if (e.pos === 'P' && outs === 0) want = true;
      else if (e.pos === 'P' && outs === 1 && bases[0] && !bases[1]) want = R() < 0.5;
      else if (inn >= 7 && Math.abs(lead) <= 1 && outs === 0 && bases[0] && !bases[2] && DS.hitValue(bat) < 132) want = R() < 0.5;
      else if (outs === 0 && bases[0] && !bases[1] && DS.hitValue(bat) < 115) want = R() < 0.3;
      if (!want) return false;
      if (has(bat, 'teamPlayX') && R() < 0.5) return false;
      let succ = 0.72 + (has(bat, 'buntShokunin') ? 0.18 : has(bat, 'buntO') ? 0.1 : 0) + (has(bat, 'teamPlayO') ? 0.05 : 0);
      const chg = ft.lineup.some(function (x) { return (x.pos === '1B' || x.pos === '3B') && has(x.p, 'charge'); });
      if (chg) succ -= 0.12;
      const d = [];
      const ps = ft.ps;
      ps.pitches += 3; pitchUse[ps.p.id] = (pitchUse[ps.p.id] || 0) + 3;
      add(d, bat.id, 'PA', 1); add(d, ps.p.id, 'BF', 1); add(d, ps.p.id, 'NP', 3);
      G_(bat.id).PA++;
      if (R() < succ) {
        outs++; ps.outs++;
        add(d, bat.id, 'SH', 1); add(d, ps.p.id, 'OUT', 1);
        if (bases[1]) { bases[2] = bases[1]; bases[1] = null; }
        if (bases[0]) { bases[1] = bases[0]; bases[0] = null; }
        push({ t: 'pa', text: sn(bat) + '、送りバント成功', cls: 'out', d: d, bat: bat.id, pit: ps.p.id, side: bt.si, bk: 'SH', dir: 'P' });
      } else {
        outs++; ps.outs++;
        add(d, bat.id, 'AB', 1); add(d, ps.p.id, 'OUT', 1);
        // 先の走者がアウト、打者は一塁
        if (bases[1]) { bases[1] = bases[0] ? bases[0] : null; bases[0] = { p: bat, resp: ps, earned: true }; }
        else { bases[0] = { p: bat, resp: ps, earned: true }; }
        push({ t: 'pa', text: sn(bat) + '、バント失敗（走者封殺）' + (chg ? '　好チャージ！' : ''), cls: 'out', d: d, bat: bat.id, pit: ps.p.id, side: bt.si, bk: 'SH', dir: 'P' });
      }
      return true;
    }

    /* ---- イニング ---- */
    function halfInning() {
      const bt = T[half], ft = T[1 - half];
      outs = 0; bases = [null, null, null]; innRunsAllowed = 0;
      line[bt.si][inn - 1] = line[bt.si][inn - 1] || 0;
      // 投手交代（イニング頭）
      considerPitching(ft, true);
      ft.ps.rattled = false;
      ft.ps.rancho = false;
      if (ft.ps.isStarter && inn >= 3 && has(ft.pit, 'rancho') && R() < 0.2) ft.ps.rancho = true;
      push({ t: 'inn', text: inn + '回' + (half === 0 ? '表' : '裏') + '　' + bt.team.name + 'の攻撃', d: [], side: bt.si });
      if (ft.ps.rancho) push({ t: 'info', text: sn(ft.pit) + '、突然コントロールが乱れ始めた…（乱調）', d: [], side: ft.si });
      let guard = 0;
      while (outs < 3 && guard++ < 60) {
        considerPitching(ft, false);
        considerPinch(bt);
        maybeSteal(bt, ft);
        if (outs >= 3) break;
        maybeWildPitch(bt, ft);
        if (checkWalkoff()) return;
        if (!maybeBunt(bt, ft)) plateAppearance(bt, ft);
        bt.idx = (bt.idx + 1) % bt.lineup.length;
        if (checkWalkoff()) return;
      }
    }
    function checkWalkoff() {
      if (half === 1 && inn >= 9 && score[1] > score[0]) { gameOver = true; return true; }
      return false;
    }

    let guardInn = 0;
    while (!gameOver && guardInn++ < 40) {
      half = 0;
      halfInning();
      if (inn >= 9 && score[1] > score[0]) { gameOver = true; break; }
      half = 1;
      halfInning();
      if (gameOver) break;
      if (inn >= 9 && score[0] !== score[1]) { gameOver = true; break; }
      if (inn >= maxInn) { gameOver = true; break; }
      inn++;
    }
    // 9回裏をやらずに終わった場合のライン
    if (line[1].length < line[0].length) line[1].push('X');

    /* ---- 勝敗・セーブ・ホールド ---- */
    const winner = score[0] > score[1] ? 0 : score[1] > score[0] ? 1 : -1;
    const dEnd = [];
    const dec = { W: null, L: null, S: null, H: [] };
    T.forEach(function (t) { t.ps.exitLead = leadOf(t.si); });
    if (winner >= 0) {
      const wt = T[winner], lt = T[1 - winner];
      let w = lastLead && lastLead.side === winner ? lastLead.win : wt.pstates[0].p;
      const wps = wt.pstates.find(function (x) { return x.p === w; });
      if (wps && wps.isStarter && wps.outs < 15) {
        const rel = wt.pstates.filter(function (x) { return !x.isStarter; }).sort(function (a, b) { return b.outs - a.outs; })[0];
        if (rel) w = rel.p;
      }
      const l = lastLead && lastLead.side === winner ? lastLead.lose : lt.pstates[0].p;
      dec.W = w; dec.L = l;
      add(dEnd, w.id, 'W', 1); add(dEnd, l.id, 'L', 1);
      const last = wt.pstates[wt.pstates.length - 1];
      if (last.p !== w && !last.isStarter && last.entryLead > 0 && (last.entryLead <= 3 || last.outs >= 9)) {
        dec.S = last.p; add(dEnd, last.p.id, 'SV', 1);
      }
    }
    T.forEach(function (t) {
      t.pstates.forEach(function (ps, i) {
        if (ps.isStarter || i === t.pstates.length - 1) return;
        if (dec.W === ps.p || dec.L === ps.p) return;
        if (ps.entryLead > 0 && ps.entryLead <= 3 && ps.exitLead > 0 && ps.outs >= 1) { dec.H.push(ps.p); add(dEnd, ps.p.id, 'HLD', 1); }
      });
      if (t.pstates.length === 1) {
        add(dEnd, t.pstates[0].p.id, 'CG', 1);
        if (t.pstates[0].runs === 0) add(dEnd, t.pstates[0].p.id, 'SHO', 1);
      }
    });
    // ケガ
    T.forEach(function (t) {
      const played = t.lineup.map(function (e) { return e.p; }).concat(t.pstates.map(function (x) { return x.p; }));
      played.forEach(function (p) {
        let ch = 0.0016;
        if (has(p, 'tetsujin')) ch *= 0.2; else ch *= [2.5, 1.9, 1.4, 1, 0.75, 0.55, 0.4][3 - DS.rankNum(p, 'injury')] || 1;
        if (R() < ch) injuries.push({ pid: p.id, days: DS.ri(3, 25) });
      });
    });
    const res = winner < 0 ? '引き分け' : T[winner].team.name + 'の勝利';
    let endText = '試合終了　' + T[0].team.short + ' ' + score[0] + ' - ' + score[1] + ' ' + T[1].team.short + '　' + res;
    if (dec.W) endText += '　勝:' + sn(dec.W) + ' 敗:' + sn(dec.L) + (dec.S ? ' S:' + sn(dec.S) : '');
    events.push({ t: 'end', inn: inn, half: half, outs: 3, b: 0, s: [score[0], score[1]], text: endText, d: dEnd, cls: 'end' });

    // 投手使用（疲労計算用）
    const used = [];
    T.forEach(function (t) { t.pstates.forEach(function (ps) { used.push({ pid: ps.p.id, pitches: Math.round(ps.pitches), starter: ps.isStarter, team: t.team.id }); }); });
    // 当日フラグを掃除
    T.forEach(function (t) {
      t.pstates.forEach(function (ps) { delete ps.p._usedToday; });
      sides[t.si].bullpen.forEach(function (p) { delete p._usedToday; });
      if (sides[t.si].closer) delete sides[t.si].closer._usedToday;
    });

    return {
      events: events, box: box, line: line, score: score, hits: hits, errs: errs, winner: winner,
      dec: { W: dec.W && dec.W.id, L: dec.L && dec.L.id, S: dec.S && dec.S.id, H: dec.H.map(function (p) { return p.id; }) },
      injuries: injuries, used: used, innings: inn
    };
  }

  G.DS_ENGINE = { simulateGame: simulateGame, condRoll: condRoll, budgetOf: budgetOf };
})(typeof window !== 'undefined' ? window : globalThis);
