/* =========================================================
   コア：乱数・名前・選手モデル・能力ランク・総合力・特能付与・保存
   ========================================================= */
(function (G) {
  'use strict';
  const AB = G.DS_ABIL;
  const ABIL = AB.ABIL;

  /* ---------- 乱数ユーティリティ ---------- */
  const R = Math.random;
  function ri(a, b) { return a + Math.floor(R() * (b - a + 1)); }
  function rf(a, b) { return a + R() * (b - a); }
  function pick(arr) { return arr[Math.floor(R() * arr.length)]; }
  function chance(p) { return R() < p; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function normal(mu, sd) {
    let u = 0, v = 0;
    while (u === 0) u = R();
    while (v === 0) v = R();
    return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function wpick(items, wf) {
    let tot = 0;
    const ws = items.map(function (x) { const w = Math.max(0, wf(x)); tot += w; return w; });
    if (tot <= 0) return items[0];
    let r = R() * tot;
    for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  let _uid = 0;
  function uid(prefix) { _uid++; return (prefix || 'p') + Date.now().toString(36) + Math.floor(R() * 1e6).toString(36) + _uid.toString(36); }

  /* ---------- 名前 ---------- */
  const SURNAMES = ('佐藤 鈴木 高橋 田中 伊藤 渡辺 山本 中村 小林 加藤 吉田 山田 佐々木 山口 松本 井上 木村 林 斎藤 清水 山崎 森 池田 橋本 阿部 石川 山下 中島 石井 小川 前田 岡田 長谷川 藤田 後藤 近藤 村上 遠藤 青木 坂本 斉藤 福田 太田 西村 藤井 金子 岡本 藤原 中野 三浦 原田 中川 松田 竹内 小野 田村 中山 和田 石田 森田 上田 原 柴田 酒井 工藤 横山 宮崎 宮本 内田 高木 安藤 谷口 大野 丸山 今井 河野 藤本 村田 武田 上野 杉山 増田 平野 大塚 千葉 久保 松井 小島 岩崎 桜井 野口 松尾 野村 木下 菊地 佐野 大西 杉本 新井 浜田 菅原 市川 水野 小松 島田 古川 小山 高野 西田 菊池 山内 西川 五十嵐 北村 安田 中田 川口 平田 川崎 飯田 吉川 本田 久保田 沢田 辻 関 吉村 渡部 岩田 中西 服部 樋口 福島 川上 永井 松岡 田口 山中 森本 土屋 矢野 広瀬 秋山 石原 松下 大橋 松浦 吉岡 小池 馬場 浅野 荒木 大久保 野田 小沢 田辺 川村 星野 黒田 堀 尾崎 望月 永田 熊谷 内藤 松村 西山 大谷 平井 大島 岩本 片山 本間 早川 横田 岡崎 荒井 大石 鎌田 成田 宮田 小田 石橋 篠原 須藤 河合 大川 高田 宮下 古田 黒木 藤川 堀内 大竹 新庄 若松 木場 霧島 剛田 猪狩 風間 嵐山 鷹野 獅子堂 雷門 不動 鬼塚 竜崎 天城 氷室').split(' ');
  const GIVEN = ('翔太 大輝 拓海 健太 大翔 蓮 悠真 陽翔 湊 樹 颯太 蒼 大和 隼人 翼 亮 誠 剛 学 勇気 雄大 直樹 達也 和也 智也 拓也 慎吾 健 豪 光 海斗 陸 空 輝 将 圭介 雄介 大介 康介 俊介 翔平 航平 修平 優斗 勇人 隆之 正人 浩二 一樹 二郎 三郎 太一 翔 新 匠 迅 凌 尊 響 奏 朔 嵐 稜 駿 颯 煌 晴 剣 虎太郎 龍之介 慎之介 虎 獅童 鉄平 勝利 球児 打男 投 塁 走 守').split(' ');
  function genName() { return pick(SURNAMES) + ' ' + pick(GIVEN); }
  function surname(name) { return (name || '').split(/[\s　]/)[0] || name; }

  /* ---------- 守備位置 ---------- */
  const POS = {
    C: { n: '捕手', s: '捕', f: 'キャッチャー' },
    '1B': { n: '一塁手', s: '一', f: 'ファースト' },
    '2B': { n: '二塁手', s: '二', f: 'セカンド' },
    '3B': { n: '三塁手', s: '三', f: 'サード' },
    SS: { n: '遊撃手', s: '遊', f: 'ショート' },
    LF: { n: '左翼手', s: '左', f: 'レフト' },
    CF: { n: '中堅手', s: '中', f: 'センター' },
    RF: { n: '右翼手', s: '右', f: 'ライト' },
    DH: { n: '指名打者', s: '指', f: 'DH' },
    P: { n: '投手', s: '投', f: 'ピッチャー' },
    SP: { n: '先発', s: '先', f: '先発' },
    RP: { n: '中継ぎ', s: '中継', f: '中継ぎ' },
    CP: { n: '抑え', s: '抑', f: '抑え' }
  };
  const FIELD_POS = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'];

  /* ---------- 変化球 ---------- */
  // dir: R=スライダー方向 DR=カーブ方向 D=落ちる DL=シンカー方向 L=シュート方向 S2=第二直球
  const PITCHES = {
    slider: { n: 'スライダー', dir: 'R' }, hslider: { n: 'Hスライダー', dir: 'R' }, cutter: { n: 'カットボール', dir: 'R' },
    curve: { n: 'カーブ', dir: 'DR', slow: 1 }, slowcurve: { n: 'スローカーブ', dir: 'DR', slow: 1 }, drop: { n: 'ドロップ', dir: 'DR', slow: 1 },
    kcurve: { n: 'ナックルカーブ', dir: 'DR' }, pcurve: { n: 'パワーカーブ', dir: 'DR' }, slurve: { n: 'スラーブ', dir: 'DR' },
    fork: { n: 'フォーク', dir: 'D' }, sff: { n: 'SFF', dir: 'D' }, change: { n: 'チェンジアップ', dir: 'D', slow: 1 },
    palm: { n: 'パーム', dir: 'D', slow: 1 }, knuckle: { n: 'ナックル', dir: 'D' }, vslider: { n: 'Vスライダー', dir: 'D' },
    sinker: { n: 'シンカー', dir: 'DL' }, hsinker: { n: 'Hシンカー', dir: 'DL' }, circle: { n: 'サークルチェンジ', dir: 'DL', slow: 1 }, screw: { n: 'スクリュー', dir: 'DL' },
    shoot: { n: 'シュート', dir: 'L' }, hshoot: { n: 'Hシュート', dir: 'L' },
    twoseam: { n: 'ツーシーム', dir: 'S2' }, moving: { n: 'ムービングファスト', dir: 'S2' }
  };
  const PITCH_DIRS = ['R', 'DR', 'D', 'DL', 'L', 'S2'];
  function pitchesOfDir(dir) { return Object.keys(PITCHES).filter(function (k) { return PITCHES[k].dir === dir; }); }
  function breakSum(p) { return (p.pitches || []).reduce(function (s, x) { return s + x.lv; }, 0); }

  /* ---------- ランク ---------- */
  function rankOf(v) {
    if (v >= 90) return 'S'; if (v >= 80) return 'A'; if (v >= 70) return 'B'; if (v >= 60) return 'C';
    if (v >= 50) return 'D'; if (v >= 40) return 'E'; if (v >= 20) return 'F'; return 'G';
  }
  function veloRank(kmh) { return rankOf(clamp((kmh - 110) * 2, 1, 100)); }

  /* ---------- 特能ヘルパ ---------- */
  function has(p, id) {
    if (!p._set || p._setSrc !== p.sp.length) { p._set = new Set(p.sp); p._setSrc = p.sp.length; }
    return p._set.has(id);
  }
  function invalidate(p) { p._set = null; }
  function rankOfAbil(p, key) { return (p.ranks && p.ranks[key]) || 'D'; }
  function rankNum(p, key) {
    const gold = AB.UPGRADE_RANK[key];
    if (gold && has(p, gold)) return 4; // 金特はランクA超え扱い
    return AB.rankVal(rankOfAbil(p, key));
  }
  function eligible(p, id) {
    const a = ABIL[id];
    if (!a || a.t !== p.type) return false;
    if (a.pos && p.type === 'B' && a.pos.indexOf(p.pos) < 0) return false;
    if (a.role && p.type === 'P' && a.role.indexOf(p.pos) < 0) return false;
    return true;
  }
  function excludeCheck(p, id) {
    // 戻り値: {block:bool, cure:[ids]}
    const out = { block: false, cure: [] };
    const isRed = ABIL[id].k === 'r';
    AB.EXCL.forEach(function (sides) {
      let mySide = -1;
      sides.forEach(function (s, i) { if (s.indexOf(id) >= 0) mySide = i; });
      if (mySide < 0) return;
      sides.forEach(function (s, i) {
        if (i === mySide) return;
        s.forEach(function (o) {
          if (!has(p, o)) return;
          if (isRed) out.block = true;
          else if (ABIL[o].k === 'r') out.cure.push(o);
          else out.block = true;
        });
      });
    });
    return out;
  }
  // 特能を付与。戻り値 {ok, msg, kind}
  function addAbility(p, id, opt) {
    opt = opt || {};
    const a = ABIL[id];
    if (!a) return { ok: false };
    if (!opt.force && !eligible(p, id)) return { ok: false };
    if (has(p, id)) return { ok: false };
    if (a.k !== 'g' && AB.UPGRADE[id] && has(p, AB.UPGRADE[id])) return { ok: false }; // 上位を所持
    if (a.k === 'g' && a.upRank) {
      // ランク赤なら金特は付かない…ではなく、金で上書き（赤が治る）
    }
    const ex = excludeCheck(p, id);
    if (ex.block) return { ok: false };
    let msg = '';
    ex.cure.forEach(function (o) { p.sp = p.sp.filter(function (x) { return x !== o; }); msg += ABIL[o].n + 'が治った！ '; });
    if (a.k === 'g' && a.up && has(p, a.up)) {
      p.sp = p.sp.filter(function (x) { return x !== a.up; });
      msg += ABIL[a.up].n + 'が' + a.n + 'に進化！';
    }
    if (a.k === 'g' && a.upRank) {
      if (!p.ranks) p.ranks = {};
      p.ranks[a.upRank] = 'A';
    }
    p.sp.push(id);
    invalidate(p);
    if (id === 'killer' && opt.killerTeam) p.killerTeam = opt.killerTeam;
    return { ok: true, msg: msg, kind: a.k };
  }
  function removeAbility(p, id) { p.sp = p.sp.filter(function (x) { return x !== id; }); invalidate(p); }
  // ランク制能力を delta 段階変える（+で良くなる）
  function changeRank(p, key, delta) {
    if (!p.ranks) p.ranks = {};
    const gold = AB.UPGRADE_RANK[key];
    if (gold && has(p, gold)) {
      if (delta > 0) return { ok: false };
      return { ok: false }; // 金特持ちは赤にならない
    }
    const cur = AB.rankVal(p.ranks[key] || 'D');
    const nv = clamp(cur + delta, -3, 3);
    if (nv === cur) return { ok: false };
    p.ranks[key] = AB.rankLetter(nv);
    if (p.ranks[key] === 'D') delete p.ranks[key];
    return { ok: true, from: AB.rankLetter(cur), to: AB.rankLetter(nv) };
  }
  function rankKeys(p) {
    const keys = p.type === 'B' ? AB.RANK_KEYS_B : AB.RANK_KEYS_P;
    return keys.filter(function (k) { const ra = AB.RANK_ABIL[k]; return !(ra.pos && ra.pos.indexOf(p.pos) < 0); });
  }

  /* ---------- 総合力 ---------- */
  function abilityValue(p) {
    let v = 0;
    p.sp.forEach(function (id) {
      const a = ABIL[id]; if (!a) return;
      if (a.k === 'g') v += 4; else if (a.k === 'b') v += 1.3; else if (a.k === 'br') v += 0.4; else if (a.k === 'r') v -= 1.8;
    });
    rankKeys(p).forEach(function (k) {
      const gold = AB.UPGRADE_RANK[k];
      if (gold && has(p, gold)) return;
      const w = (k === 'injury' || k === 'recover') ? 0.5 : 0.8;
      v += AB.rankVal(rankOfAbil(p, k)) * w;
    });
    return v;
  }
  function batBase(p) {
    return (p.meet * 1.3 + p.power * 1.3 + p.speed * 0.75 + p.arm * 0.5 + p.field * 0.75 + p.catch * 0.55) / 5.15 + (p.traj - 2) * 2.5;
  }
  function pitBase(p) {
    const vs = clamp((p.velo - 110) * 2, 0, 120);
    const bs = Math.min(100, breakSum(p) * 7.5);
    if (p.pos === 'SP') return (vs * 1.15 + p.ctrl * 1.1 + p.stam * 0.9 + bs * 1.05) / 4.2;
    return (vs * 1.3 + p.ctrl * 1.1 + p.stam * 0.35 + bs * 1.2) / 3.95;
  }
  function overall(p) {
    const base = p.type === 'B' ? batBase(p) : pitBase(p);
    return Math.round(clamp(base + abilityValue(p), 1, 150));
  }
  // 打撃だけの評価（オーダー決め用）
  function hitValue(p) {
    let v = p.meet * 1.15 + p.power * 1.2 + p.speed * 0.35 + (p.traj - 2) * 4;
    ['archist', 'anseiki', 'kokakuho', 'hipparu', 'geijutsu', 'shobushi'].forEach(function (id) { if (has(p, id)) v += 6; });
    ['powerHitter', 'average', 'kokaku', 'pull', 'nagashi', 'lineDrive'].forEach(function (id) { if (has(p, id)) v += 2.5; });
    if (has(p, 'senpuki')) v -= 6; if (has(p, 'sanshin')) v -= 3;
    return v;
  }
  // 守備評価（位置別）
  function defValue(p, pos) {
    if (pos === 'DH') return 0;
    let v;
    if (pos === 'C') v = p.catch * 0.4 + p.arm * 0.35 + p.field * 0.25;
    else if (pos === 'SS' || pos === '2B') v = p.field * 0.5 + p.catch * 0.2 + p.speed * 0.15 + p.arm * 0.15;
    else if (pos === '3B') v = p.field * 0.4 + p.catch * 0.25 + p.arm * 0.35;
    else if (pos === '1B') v = p.catch * 0.5 + p.field * 0.4 + p.arm * 0.1;
    else v = p.field * 0.4 + p.speed * 0.3 + p.arm * 0.3;
    if (p.type === 'P') return v - 25;
    if (p.pos !== pos && (p.sub || []).indexOf(pos) < 0) {
      if (pos === 'C') v -= 35;
      else if (pos === 'SS' || pos === '2B' || pos === 'CF') v -= 18;
      else v -= 10;
    }
    if (has(p, 'majutsu')) v += 10; else if (has(p, 'shubiShokunin')) v += 5;
    return v;
  }
  function canPlay(p, pos) {
    if (pos === 'DH') return p.type === 'B';
    return p.type === 'B' && (p.pos === pos || (p.sub || []).indexOf(pos) >= 0);
  }

  /* ---------- 選手生成 ---------- */
  function blankPlayer(type, pos) {
    return {
      id: uid(type === 'B' ? 'b' : 'q'), name: genName(), type: type, pos: pos, sub: [],
      throws: chance(0.28) ? 'L' : 'R', bats: 'R',
      traj: 2, meet: 40, power: 40, speed: 40, arm: 40, field: 40, catch: 40,
      velo: 135, ctrl: 40, stam: 40, pitches: [],
      sp: [], ranks: {}, killerTeam: null,
      growth: pick(['早熟', '普通', '普通', '晩成']), talent: 'B',
      origin: 'cpu', years: 1, num: 0, draft: '', career: [], titles: [], color: ri(0, 7)
    };
  }
  function setBats(p) {
    if (p.throws === 'L') p.bats = chance(0.85) ? 'L' : (chance(0.5) ? 'S' : 'R');
    else p.bats = chance(0.25) ? 'L' : (chance(0.06) ? 'S' : 'R');
  }
  const POS_ADJ = {
    C: { catch: 8, arm: 5, speed: -10 }, '1B': { power: 8, meet: 3, speed: -8, field: -8, arm: -8 },
    '2B': { field: 6, speed: 6, power: -8, arm: -3 }, '3B': { arm: 5, power: 4, speed: -3 },
    SS: { field: 8, arm: 6, speed: 6, power: -8 }, LF: { power: 5, meet: 2, field: -5, arm: -5 },
    CF: { speed: 10, field: 6, power: -4 }, RF: { arm: 8, power: 3 }
  };
  const STYLE_ADJ = [
    { meet: -6, power: 9 }, { meet: 8, power: -8, speed: 3 }, { speed: 12, power: -10, meet: 2 }, {}, {}, { field: 6, catch: 6, power: -4 }
  ];
  function genBatter(level, pos) {
    const p = blankPlayer('B', pos);
    const adj = Object.assign({}, POS_ADJ[pos] || {});
    const st = pick(STYLE_ADJ);
    Object.keys(st).forEach(function (k) { adj[k] = (adj[k] || 0) + st[k]; });
    ['meet', 'power', 'speed', 'arm', 'field', 'catch'].forEach(function (k) {
      p[k] = Math.round(clamp(normal(level + (adj[k] || 0), 8), 12, 99));
    });
    if (p.power >= 82) p.traj = chance(0.7) ? 4 : 3;
    else if (p.power >= 66) p.traj = chance(0.6) ? 3 : 2;
    else if (p.power >= 45) p.traj = chance(0.75) ? 2 : (chance(0.5) ? 1 : 3);
    else p.traj = chance(0.6) ? 1 : 2;
    if (pos === 'C' || pos === '2B' || pos === 'SS' || pos === '3B') p.throws = 'R';
    setBats(p);
    // サブポジ
    if (chance(0.45)) {
      const subMap = { C: ['1B'], '1B': ['3B', 'LF', 'RF'], '2B': ['SS', '3B'], '3B': ['1B', '2B'], SS: ['2B', '3B'], LF: ['RF', '1B'], CF: ['LF', 'RF'], RF: ['LF', 'CF'] };
      p.sub = [pick(subMap[pos])];
      if (chance(0.3)) { const s2 = pick(subMap[pos]); if (p.sub.indexOf(s2) < 0) p.sub.push(s2); }
    }
    randomAbilities(p, level);
    return p;
  }
  function genPitcher(level, role) {
    const p = blankPlayer('P', role);
    p.velo = Math.round(clamp(normal(139 + (level - 55) * 0.4 + (role === 'SP' ? 0 : 2.5), 4), 124, 163));
    p.ctrl = Math.round(clamp(normal(level, 9), 15, 99));
    p.stam = Math.round(clamp(normal(role === 'SP' ? level + 12 : level - 20, 8), 12, 99));
    const nP = role === 'SP' ? ri(3, 5) : ri(2, 4);
    let totalLv = Math.round(clamp(normal(4 + (level - 40) / 4.5 + (role === 'SP' ? 1 : 0), 2), nP, 22));
    const dirs = shuffle(PITCH_DIRS.slice(0, 5)).slice(0, nP);
    if (chance(0.25)) dirs.push('S2');
    p.pitches = dirs.map(function (d) { return { k: pick(pitchesOfDir(d)), lv: 1 }; });
    totalLv -= p.pitches.length;
    let guard = 0;
    while (totalLv > 0 && guard++ < 200) {
      const pt = pick(p.pitches);
      const max = pt.k === 'twoseam' || pt.k === 'moving' ? 3 : 7;
      if (pt.lv < max) { pt.lv++; totalLv--; }
    }
    p.bats = p.throws === 'L' ? 'L' : (chance(0.2) ? 'L' : 'R');
    // 投手の打撃（ノーDH用）
    p.meet = ri(8, 35); p.power = ri(8, 40); p.speed = ri(20, 55); p.arm = ri(50, 85); p.field = ri(30, 60); p.catch = ri(30, 60); p.traj = ri(1, 2);
    randomAbilities(p, level);
    return p;
  }
  function randomAbilities(p, level) {
    const t = p.type;
    const golds = AB.listBy(t, 'g').filter(function (id) { return eligible(p, id); });
    const blues = AB.listBy(t, 'b').filter(function (id) { return eligible(p, id) && id !== 'killer'; });
    const reds = AB.listBy(t, 'r').filter(function (id) { return eligible(p, id); });
    const brs = AB.listBy(t, 'br').filter(function (id) { return eligible(p, id); });
    const greens = AB.listBy(t, 'gr').filter(function (id) { return eligible(p, id); });
    const nBlue = Math.max(0, Math.round(normal(1.2 + (level - 50) / 12, 1.1)));
    for (let i = 0; i < nBlue; i++) addAbility(p, pick(blues));
    const pg = clamp((level - 58) / 70, 0, 0.35);
    if (chance(pg)) addAbility(p, pick(golds));
    if (chance(pg * 0.4)) addAbility(p, pick(golds));
    if (chance(0.35)) addAbility(p, pick(reds));
    if (chance(0.12)) addAbility(p, pick(reds));
    if (chance(0.18)) addAbility(p, pick(brs));
    if (chance(0.45)) addAbility(p, pick(greens));
    if (chance(0.15)) addAbility(p, pick(greens));
    rankKeys(p).forEach(function (k) {
      const r = R();
      if (r < 0.03 + (level - 50) / 400) changeRank(p, k, 3);
      else if (r < 0.08 + (level - 50) / 250) changeRank(p, k, 2);
      else if (r < 0.2) changeRank(p, k, 1);
      else if (r < 0.28) changeRank(p, k, -1);
      else if (r < 0.31) changeRank(p, k, -2);
      else if (r < 0.32) changeRank(p, k, -3);
    });
  }

  /* ---------- 表示ヘルパ ---------- */
  function handStr(p) {
    const t = p.throws === 'L' ? '左投' : '右投';
    const b = p.bats === 'L' ? '左打' : p.bats === 'S' ? '両打' : '右打';
    return t + b;
  }
  function fmtAvg(h, ab) {
    if (!ab) return '.---';
    const v = h / ab;
    if (v >= 1) return '1.000';
    return '.' + String(Math.round(v * 1000)).padStart(3, '0');
  }
  function fmtIP(outs) { const w = Math.floor(outs / 3), r = outs % 3; return r ? w + '.' + r : String(w); }
  function fmtIPja(outs) { const w = Math.floor(outs / 3), r = outs % 3; return w + (r ? ' ' + r + '/3' : ''); }
  function fmtERA(er, outs) { if (!outs) return er ? '∞' : '-.--'; return (er * 27 / outs).toFixed(2); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  /* ---------- 保存 ---------- */
  const SAVE_KEY = 'diamondSlot.save.v1';
  function cleanForSave(obj) {
    return JSON.stringify(obj, function (k, v) { if (k === '_set' || k === '_setSrc' || k.charAt(0) === '_') return undefined; return v; });
  }
  function saveLocal(state) {
    try { localStorage.setItem(SAVE_KEY, cleanForSave(state)); return true; } catch (e) { return false; }
  }
  function loadLocal() {
    try { const s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  function clearLocal() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* noop */ } }
  // 文字列 <-> base64(UTF-8)
  function toCode(obj) {
    const s = cleanForSave(obj);
    const bytes = new TextEncoder().encode(s);
    let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  function fromCode(code) {
    const bin = atob(String(code).replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  G.DS = {
    ri: ri, rf: rf, pick: pick, chance: chance, clamp: clamp, normal: normal, wpick: wpick, shuffle: shuffle, uid: uid,
    genName: genName, surname: surname, SURNAMES: SURNAMES,
    POS: POS, FIELD_POS: FIELD_POS, PITCHES: PITCHES, PITCH_DIRS: PITCH_DIRS, pitchesOfDir: pitchesOfDir, breakSum: breakSum,
    rankOf: rankOf, veloRank: veloRank,
    has: has, invalidate: invalidate, rankOfAbil: rankOfAbil, rankNum: rankNum, eligible: eligible,
    addAbility: addAbility, removeAbility: removeAbility, changeRank: changeRank, rankKeys: rankKeys,
    overall: overall, hitValue: hitValue, defValue: defValue, canPlay: canPlay, abilityValue: abilityValue,
    blankPlayer: blankPlayer, genBatter: genBatter, genPitcher: genPitcher, setBats: setBats, randomAbilities: randomAbilities,
    handStr: handStr, fmtAvg: fmtAvg, fmtIP: fmtIP, fmtIPja: fmtIPja, fmtERA: fmtERA, esc: esc,
    saveLocal: saveLocal, loadLocal: loadLocal, clearLocal: clearLocal, toCode: toCode, fromCode: fromCode
  };
})(typeof window !== 'undefined' ? window : globalThis);
