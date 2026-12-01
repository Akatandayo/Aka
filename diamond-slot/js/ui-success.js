/* =========================================================
   UI：サクセス（パチスロ型スロット育成）
   練習＝BET → レバーON → 3つのSTOPで停止。結果は抽選済み（レバーON時）。
   予告・リーチ・覚醒ランプ・フリーズ・覚醒ラッシュの演出つき。
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, AB = G.DS_ABIL, ABIL = AB.ABIL, L = G.DS_LEAGUE, SC = G.DS_SUCCESS, App = G.App, A = App.actions, FX = G.FX;
  const esc = DS.esc, $ = App.$;
  const wait = FX.wait;

  const SS = App.sub.succ = {
    phase: 'idle', auto: false, speed: 'normal', autoStop: false, bet: null,
    gains: {}, fresh: [], banner: '', reels: null, pekaLit: false,
    setup: { type: 'B', pos: 'SS', hand: 'RR', name: '' }
  };
  function run() { return App.world && App.world.success; }
  const DELAY = { normal: 700, fast: 220, instant: 60 };
  const STAT_NAME = { meet: 'ミート', power: 'パワー', speed: '走力', arm: '肩力', field: '守備力', catch: '捕球', traj: '弾道', velo: '球速', ctrl: 'コントロール', stam: 'スタミナ', brk: '変化球' };
  const FACE_COLOR = { '監督': '#c22a32', '先輩': '#2d6fe0', 'スカウト': '#5a6470', 'マネージャー': '#e05a9a', '自分': '#2fae63', 'ライバル': '#7a2ad0', 'クラスメイト': '#ff8c42', '商店街の人': '#b67d12', '謎のコーチ': '#222', '恩師': '#6b8f71', 'チームメイト': '#3e7cb1', 'キャプテン': '#d4a017' };
  function sc() { return SS.speed; }
  function sp(ms) { return SS.speed === 'fast' ? ms * 0.45 : SS.speed === 'instant' ? 0 : ms; }

  /* =========================================================
     仮想リール（無限ストリップ・連続回転・停止位置の差し込み）
     ========================================================= */
  const BASE = ['str', 'tec', 'agi', 'spi', 'def', 'star', 'tec', 'str', 'seven', 'agi', 'skull', 'tec', 'def', 'str', 'star', 'agi', 'spi', 'tec', 'str', 'skull', 'def'];
  function baseFor(type) { return type === 'B' ? BASE : BASE.map(function (s) { return s === 'def' ? 'brk' : s; }); }
  function VReel(el, i, type, center) {
    const b = baseFor(type);
    this.el = el; this.i = i;
    this.seq = b.slice(i * 7).concat(b.slice(0, i * 7));
    this.n = this.seq.length;
    this.ov = {}; this.pos = 0; this.ov[0] = center;
    this.state = 'idle'; this.speed = 0; this.nodes = [];
    for (let j = 0; j < 5; j++) {
      const d = document.createElement('div');
      d.className = 'vs'; d.innerHTML = '<div class="sym-in"></div>';
      d._k = null; el.appendChild(d); this.nodes.push(d);
    }
    this.H = el.clientHeight / 3 || 66;
    this.render();
  }
  VReel.prototype.symAt = function (k) { return this.ov[k] || this.seq[((k % this.n) + this.n) % this.n]; };
  VReel.prototype.render = function () {
    const H = this.H, b = Math.floor(this.pos);
    for (let j = 0; j < 5; j++) {
      const k = b - 2 + j, nd = this.nodes[j];
      const top = H + (this.pos - k) * H;
      nd.style.transform = 'translateY(' + top.toFixed(1) + 'px)';
      if (nd._k !== k) {
        nd._k = k;
        const s = this.symAt(k);
        nd.className = 'vs ' + SC.SYM[s].cls;
        nd.firstChild.textContent = SC.SYM[s].ch;
      }
    }
  };
  VReel.prototype.centerNode = function () {
    const k = Math.round(this.pos);
    return this.nodes.find(function (n) { return n._k === k; });
  };
  VReel.prototype.start = function () { this.state = 'spin'; this.speed = 0; this.el.classList.add('spin'); };
  VReel.prototype.back = function () { this.state = 'back'; this.el.classList.remove('spin'); };
  VReel.prototype.stopAt = function (sym, cb, slow) {
    const ahead = slow ? 7 : 3;
    const T = Math.floor(this.pos) + ahead;
    this.ov[T] = sym;
    this.from = this.pos; this.to = T; this.t = 0;
    this.dur = slow ? 1.5 : (SS.speed === 'fast' ? 0.14 : 0.26);
    this.slow = !!slow;
    this.state = 'stopping'; this.cb = cb;
  };
  VReel.prototype.setNow = function (sym) {
    const T = Math.floor(this.pos) + 3;
    this.ov[T] = sym; this.pos = T; this.state = 'idle'; this.el.classList.remove('spin'); this.render();
  };
  VReel.prototype.step = function (dt) {
    if (this.state === 'spin') {
      const vmax = SS.speed === 'fast' ? 24 : 17;
      this.speed = Math.min(vmax, this.speed + 70 * dt);
      this.pos += this.speed * dt;
      this.render();
      return true;
    }
    if (this.state === 'back') { this.pos -= 1.6 * dt; this.render(); return true; }
    if (this.state === 'stopping') {
      this.t += dt;
      const x = Math.min(1, this.t / this.dur);
      let e;
      if (this.slow) e = 1 - Math.pow(1 - x, 3);
      else { const c1 = 1.9, c3 = c1 + 1; e = 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
      this.pos = this.from + (this.to - this.from) * e;
      this.render();
      if (x >= 1) {
        this.pos = this.to; this.render();
        this.state = 'idle'; this.el.classList.remove('spin');
        const cb = this.cb; this.cb = null;
        const self = this;
        Object.keys(this.ov).forEach(function (k) { if (Number(k) < self.pos - 12) delete self.ov[k]; });
        if (cb) cb();
        return false;
      }
      return true;
    }
    return false;
  };
  const RE = { reels: [], raf: 0, last: 0 };
  function loop(t) {
    const dt = Math.min(0.05, (t - RE.last) / 1000);
    RE.last = t;
    let active = false;
    RE.reels.forEach(function (r) { if (r.step(dt)) active = true; });
    if (active) RE.raf = requestAnimationFrame(loop); else RE.raf = 0;
  }
  function kick() { if (!RE.raf) { RE.last = performance.now(); RE.raf = requestAnimationFrame(loop); } }
  function mountReels() {
    const r = run(); if (!r) return;
    const cur = SS.reels || ['star', 'seven', 'star'];
    const els = document.querySelectorAll('#vreels .vreel');
    RE.reels = Array.prototype.map.call(els, function (el, i) { return new VReel(el, i, r.p.type, cur[i]); });
  }

  /* =========================================================
     開始前（入学）
     ========================================================= */
  const HANDS = { RR: ['R', 'R', '右投右打'], RL: ['R', 'L', '右投左打'], RS: ['R', 'S', '右投両打'], LL: ['L', 'L', '左投左打'], LR: ['L', 'R', '左投右打'] };
  function setupHtml() {
    const s = SS.setup;
    const o = function (key, val, label) { return '<button class="opt' + (s[key] === val ? ' on' : '') + '" data-act="sset" data-k="' + key + '" data-v="' + val + '">' + label + '</button>'; };
    const posList = s.type === 'B' ? ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] : ['SP', 'RP', 'CP'];
    const made = Object.keys(App.world.players).filter(function (id) { return App.world.players[id].origin === 'success'; }).length;
    const legend = ['str', 'agi', 'tec', 'def', 'brk', 'spi', 'star', 'seven', 'skull'].map(function (k) {
      const d = SC.SYM[k];
      return '<span style="display:inline-flex;align-items:center;gap:6px"><span class="vs ' + d.cls + '" style="position:static;height:auto;--h:34px"><span class="sym-in">' + d.ch + '</span></span>' + d.n + '</span>';
    }).join('');
    return '<div class="stack" style="max-width:680px;margin:0 auto">' +
      '<section class="hero"><div class="eyebrow">SUCCESS MODE</div><h1>サクセス</h1><p>練習を選んで（BET）レバーを叩き、3つのSTOPで止めよう。そろった絵柄で能力アップ、★で特殊能力、７７７で覚醒！ 覚醒ランプが光れば大当たり。</p>' +
      '<div class="mini"><span>これまでに育成：<b>' + made + '人</b></span></div></section>' +
      '<section class="panel stack"><h2>新入生の登録</h2>' +
      '<label class="fld">名前<div class="row" style="flex-wrap:nowrap"><input type="text" id="su-name" maxlength="12" value="' + esc(s.name) + '" placeholder="空欄ならランダム"><button class="btn small" data-act="randName">ランダム</button></div></label>' +
      '<div class="fld">タイプ<div class="opts">' + o('type', 'B', '野手') + o('type', 'P', '投手') + '</div></div>' +
      '<div class="fld">' + (s.type === 'B' ? '守備位置' : '役割') + '<div class="opts">' + posList.map(function (p) { return o('pos', p, DS.POS[p].n); }).join('') + '</div></div>' +
      '<div class="fld">投打<div class="opts">' + Object.keys(HANDS).map(function (k) { return o('hand', k, HANDS[k][2]); }).join('') + '</div></div>' +
      '<p class="small muted" style="margin:0">素質（S〜C）と成長タイプ（早熟・普通・晩成）は入学時のルーレットで決まります。</p>' +
      '<button class="btn primary" data-act="startSuccess">入学する</button></section>' +
      '<section class="panel"><h3>絵柄</h3><div class="mini" style="margin-top:8px;gap:12px">' + legend + '</div>' +
      '<p class="small muted" style="margin:8px 0 0">守は野手、変は投手だけ。BETした練習の絵柄が出やすく、精神は★も出やすい。体力が減るとドクロが増えます。<br>キーボード：スペースでレバー→STOP、1・2・3で各リールを停止。</p></section></div>';
  }
  A.sset = function (el) {
    const s = SS.setup; const k = el.dataset.k; const v = el.dataset.v;
    s.name = ($('#su-name') || {}).value || '';
    s[k] = v;
    if (k === 'type') s.pos = v === 'B' ? 'SS' : 'SP';
    FX.play('click');
    App.render();
  };
  A.randName = function () { SS.setup.name = DS.genName(); App.render(); };
  A.startSuccess = function () {
    const s = SS.setup;
    const name = (($('#su-name') || {}).value || '').trim() || DS.genName();
    const h = HANDS[s.hand];
    const r = SC.newRun({ name: name, type: s.type, pos: s.pos, throws: h[0], bats: h[1] });
    const cpu = App.world.teams.filter(function (t) { return !t.isUser; });
    r.killerTeam = DS.pick(cpu).id;
    r.log = [{ t: name + '、入学！ 素質' + r.p.talent + '・' + r.p.growth + 'タイプ', c: 'turn' }];
    App.world.success = r;
    SS.gains = {}; SS.fresh = []; SS.banner = ''; SS.reels = ['star', 'seven', 'star']; SS.pekaLit = false;
    SS.bet = SC.MENU[r.p.type][0].id;
    SS.setup.name = '';
    App.save();
    App.render();
    talentRoulette(r);
  };
  // 素質・成長タイプのルーレット
  function talentRoulette(r) {
    App.modal('<p class="small muted" style="margin:0 0 6px">' + esc(r.p.name) + 'の才能は…？</p><div class="roulette"><div class="rbox" id="rb-t"><div class="k">素質</div><div class="v">?</div></div><div class="rbox" id="rb-g"><div class="k">成長タイプ</div><div class="v small">?</div></div></div><p class="small" id="rb-msg" style="min-height:1.6em;margin:0 0 12px"></p><button class="btn primary" data-act="closeModal" id="rb-ok" hidden>練習開始！</button>', { title: '入学', noClose: true });
    const T = ['S', 'A', 'B', 'C'], GR = ['早熟', '普通', '晩成'];
    function spinBox(id, list, final, totalMs) {
      return new Promise(function (res) {
        const v = $('#' + id + ' .v');
        let t = 0, i = 0, step = 40;
        function tick() {
          const box = $('#' + id);
          if (!v || !box || !document.body.contains(v)) { res(); return; }
          if (t >= totalMs) { v.textContent = final; box.classList.add('fix'); FX.play('stop'); res(); return; }
          v.textContent = list[i++ % list.length]; FX.play('tick');
          t += step; step = Math.min(220, step * 1.09);
          setTimeout(tick, step);
        }
        tick();
      });
    }
    const fast = SS.speed !== 'normal';
    spinBox('rb-t', T, r.p.talent, fast ? 500 : 1700).then(function () {
      if (r.p.talent === 'S') { FX.flash('#ffe27a'); FX.play('fanfare'); FX.confetti(); }
      else if (r.p.talent === 'A') FX.play('win');
      return spinBox('rb-g', GR, r.p.growth, fast ? 400 : 1200);
    }).then(function () {
      const m = $('#rb-msg');
      if (m) m.textContent = ({ S: '天才肌！ 伸びが大きく★も出やすい', A: '才能あり。よく伸びる', B: '標準的な素質', C: 'こつこつ型。努力でカバーだ' })[r.p.talent] + '　/　' + ({ '早熟': '1年目からぐんぐん伸びる', '普通': '3年間安定して伸びる', '晩成': '3年生で大きく伸びる' })[r.p.growth];
      const b = $('#rb-ok'); if (b) b.hidden = false;
    });
  }

  /* =========================================================
     メイン画面
     ========================================================= */
  function hudHtml(r) {
    const st = SC.stage(r);
    const kind = SC.kindOf(r);
    const hpCls = r.hp < 25 ? 'low' : r.hp < 50 ? 'mid' : '';
    const next = { summer: '夏の大会', autumn: '秋季大会', spring: 'センバツ', draft: 'ドラフト会議' }[kind];
    return '<div class="hud">' +
      '<span class="lbl">日程</span><span><span class="cal">' + SC.stageLabel(st) + '</span>' + (st.camp && kind === 'practice' ? ' <span class="tag succ">夏合宿 伸び1.5倍</span>' : '') + (next ? ' <span class="tag succ">' + next + '</span>' : '') + '</span>' +
      '<span class="lbl">体力</span><div class="row" style="flex-wrap:nowrap"><div class="gauge ' + hpCls + '" style="flex:1"><i style="width:' + r.hp + '%"></i></div><span class="small num" style="width:2.6em;text-align:right">' + r.hp + '</span></div>' +
      '<span class="lbl">やる気</span><span><span class="mood m' + r.mood + '">' + SC.MOOD_NAME[r.mood] + '</span>' + (r.injured > 0 ? ' <span class="tag inj">ケガ</span>' : '') + '</span>' +
      '<span class="lbl">評価</span><span class="small">スカウト評価 <b class="num">' + r.eval + '</b>　チーム力 <b class="num">' + Math.round(SC.teamPower(r)) + '</b></span>' +
      '</div>';
  }
  function ledText(r) {
    if (r.rush > 0) return { t: '★ 覚醒ラッシュ中 ★ 残り' + r.rush + 'ゲーム　★も７も出まくり！ドクロは出ない！', cls: 'rainbow scroll' };
    if (SS.phase === 'spinning') return { t: 'STOP!! STOP!! STOP!!', cls: 'hot' };
    if (SS.banner && SS.phase !== 'spinning') return { t: SS.banner, cls: '' };
    const m = SC.MENU[r.p.type].find(function (x) { return x.id === SS.bet; });
    if (r.injured > 0) return { t: 'ケガの療養中…　レバーで1ターン休む', cls: '' };
    return { t: 'BET：' + (m ? m.n + '練習' : '練習を選ぶ') + '　▶ レバーを叩け！', cls: '' };
  }
  function dataHtml(r) {
    const d = r.data || { g: 0, big: 0, gold: 0, hamari: 0 };
    return '<div class="cab-data" id="cab-data"><div><span class="k">ゲーム数</span><span class="v">' + d.g + '</span></div><div><span class="k">覚醒</span><span class="v">' + d.big + '</span></div><div><span class="k">★★★</span><span class="v">' + d.gold + '</span></div><div><span class="k">ハマリ</span><span class="v' + (d.hamari >= 15 ? ' hot' : '') + '">' + d.hamari + 'G</span></div></div>';
  }
  function cabHtml(r) {
    const led = ledText(r);
    const lamps = new Array(14).fill('<i></i>').join('');
    const kind = SC.kindOf(r);
    const canLever = kind === 'practice' && SS.phase === 'idle' && !SS.auto;
    return '<div class="cab' + (r.rush > 0 ? ' rush' : '') + '" id="cab">' +
      '<div class="cab-top"><div class="cab-logo">DIAMOND SLOT</div><div class="cab-lamps">' + lamps + '</div>' +
      '<div class="cab-led ' + led.cls + '" id="cab-led"><span>' + esc(led.t) + '</span></div>' + dataHtml(r) + '</div>' +
      '<div class="cab-window"><div class="vreels" id="vreels"><div class="vreel"></div><div class="vreel"></div><div class="vreel last"></div></div><div class="vpay"></div>' +
      '<div class="peka' + (SS.pekaLit ? ' on' : '') + '" id="peka"><span>覚醒</span></div></div>' +
      '<div class="cab-panel"><button class="lever' + (canLever ? ' ready' : '') + '" id="lever" data-act="lever" aria-label="レバー"' + (canLever ? '' : ' disabled') + '><span class="stick"></span><span class="ball"></span><span class="base"></span></button>' +
      '<div class="stops">' + [0, 1, 2].map(function (i) { return '<button class="stopbtn" id="stop' + i + '" data-act="stopReel" data-i="' + i + '" disabled>STOP</button>'; }).join('') + '</div></div>' +
      '<div class="cab-sub"><span><span class="k">BET</span> <span class="bet-tag">' + esc((SC.MENU[r.p.type].find(function (x) { return x.id === SS.bet; }) || {}).n || '-') + '</span></span>' +
      (r.rush > 0 ? '<span class="rush">覚醒ラッシュ 残' + r.rush + 'G</span>' : '') +
      '<label class="row small" style="gap:6px"><input type="checkbox" id="autostop" data-change="autoStopChg"' + (SS.autoStop ? ' checked' : '') + '> オートストップ</label></div>' +
      '</div>';
  }
  function betHtml(r) {
    const kind = SC.kindOf(r);
    const dis = SS.phase !== 'idle' || SS.auto ? ' disabled' : '';
    if (kind === 'practice') {
      if (r.injured > 0) return '<p class="small muted" style="margin:0">ケガで練習できない…。レバーを叩くと1ターン療養します。</p>';
      return '<div class="practice">' + SC.MENU[r.p.type].map(function (m) {
        const ic = m.sym ? ({ tec: 's-tec', str: 's-str', agi: 's-agi', def: 's-def', brk: 's-brk', spi: 's-spi' })[m.sym] : 's-rest';
        const ch = m.sym ? SC.SYM[m.sym].ch : '休';
        let lvh = '';
        if (m.sym) {
          const lv = SC.plevel(r, m.id);
          lvh = '<span class="plv">Lv' + lv + '</span><span class="plv-bar" title="練習レベル">';
          for (let i = 1; i <= 5; i++) lvh += '<i class="' + (i <= lv ? 'on' : '') + '"></i>';
          lvh += '</span>';
        }
        return '<button class="pbtn' + (SS.bet === m.id ? ' sel' : '') + '" data-act="bet" data-id="' + m.id + '"' + dis + '><span class="pi ' + ic + '">' + ch + '</span><span class="pn">' + m.n + '</span><span class="pd">' + m.d + '</span>' + lvh + '</button>';
      }).join('') + '</div>';
    }
    if (kind === 'draft') return '<button class="btn primary" style="width:100%;min-height:52px;font-size:16px" data-act="draft"' + (SS.phase !== 'idle' ? ' disabled' : '') + '>ドラフト会議へ</button>';
    const label = { summer: '夏の大会に出場！', autumn: '秋季大会に出場！', spring: 'センバツに出場！' }[kind];
    return '<button class="btn primary" style="width:100%;min-height:52px;font-size:16px" data-act="tourney"' + dis + '>' + label + '</button>';
  }
  function sheetHtml(r) {
    const p = r.p;
    const logs = (r.log || []).slice(-60).reverse().map(function (x) { return '<div class="' + (x.c || '') + '">' + esc(x.t) + '</div>'; }).join('');
    return '<section class="panel stack" id="succ-sheet">' + App.sheetHead(p) + App.basicsHtml(p, SS.gains) +
      (p.type === 'B' ? '<div class="small muted">弾道ゲージ ' + Math.floor(r.trajG) + '%</div>' : '<div class="small muted">変化球ゲージ ' + Math.floor(r.brkG) + '%</div>') +
      '<div><h3 style="margin-bottom:6px">特殊能力</h3>' + App.abilityChips(p, { fresh: SS.fresh }) + '<div id="abdesc" class="small" style="margin-top:6px;min-height:1.4em"></div></div>' +
      '<div><h3 style="margin-bottom:6px">練習日誌</h3><div class="slog">' + logs + '</div></div></section>';
  }
  function mainHtml(r) {
    const spd = function (v, l) { return '<button class="' + (SS.speed === v ? 'on' : '') + '" data-act="sspeed" data-v="' + v + '">' + l + '</button>'; };
    return '<div class="succ-grid">' +
      '<div class="stack">' +
      '<section class="panel">' + hudHtml(r) + '</section>' +
      cabHtml(r) +
      '<section class="panel" id="actions">' + betHtml(r) + '</section>' +
      '<section class="panel row"><button class="btn ' + (SS.auto ? 'on' : '') + '" data-act="sauto">' + (SS.auto ? 'AUTO 停止' : 'AUTO（おまかせ）') + '</button><div class="seg">' + spd('normal', '演出フル') + spd('fast', '高速') + spd('instant', '瞬間') + '</div>' +
      '<button class="btn small sound-btn' + (FX.isMuted() ? '' : ' on') + '" data-act="toggleSound">' + (FX.isMuted() ? '音 OFF' : '音 ON') + '</button>' +
      '<button class="btn small" style="margin-left:auto" data-act="quitSuccess">やめる</button></section>' +
      '</div>' + sheetHtml(r) + '</div>';
  }
  function setLed() {
    const r = run(); const el = $('#cab-led'); if (!r || !el) return;
    const l = ledText(r);
    el.className = 'cab-led ' + l.cls; el.innerHTML = '<span>' + esc(l.t) + '</span>';
  }
  function setStops(on) {
    [0, 1, 2].forEach(function (i) {
      const b = $('#stop' + i); if (!b) return;
      const live = on && !SS.stopped[i];
      b.disabled = !live; b.classList.toggle('on', live);
    });
  }
  function lightPeka() {
    if (SS.pekaLit) return;
    SS.pekaLit = true;
    const p = $('#peka'); if (p) p.classList.add('on');
    FX.play('peka'); FX.vibrate(80);
    const c = FX.centerOf(p); FX.sparkle(c.x, c.y, 26, ['#fff', '#ffe27a', '#ff6fd8']);
  }

  /* =========================================================
     予告
     ========================================================= */
  function counts(reels) { const c = {}; (reels || []).forEach(function (s) { c[s] = (c[s] || 0) + 1; }); return c; }
  function tierOf(res) {
    const c = counts(res.reels);
    if (res.role === 'freeze' || c.seven === 3 || c.star === 3) return 4;
    if ((c.skull || 0) >= 2) return -1;
    const vals = Object.keys(c).map(function (k) { return c[k]; });
    if (c.star === 2 || c.seven === 2 || vals.indexOf(3) >= 0) return 3;
    if (vals.indexOf(2) >= 0 || c.star === 1) return 2;
    return 1;
  }
  const LINES = {
    blue: [['マネージャー', '集中していこう！'], ['キャプテン', '声出していくぞ！'], ['先輩', '基本が大事だぞ']],
    green: [['キャプテン', 'いい顔してるじゃないか'], ['先輩', '今日は調子よさそうだな'], ['マネージャー', 'なんだか期待しちゃう！']],
    red: [['監督', '今日のお前は何かが違う…！'], ['ライバル', '…フン、少しはやるようだな'], ['スカウト', 'ほう…これは'],],
    gold: [['謎のコーチ', '来るぞ…！！'], ['監督', 'ここで決めろ！！'], ['スカウト', '間違いない…逸材だ！']],
    rainbow: [['？？？', '――伝説の始まりだ']],
    dark: [['？？？', '…嫌な予感がする'], ['マネージャー', '無理しないでね…']]
  };
  function pickNotice(tier) {
    const nt = {};
    const pc = { 4: 0.75, 3: 0.42, 2: 0.17, 1: 0.07, '-1': 0.4 }[tier];
    if (Math.random() < pc) {
      let col;
      if (tier === -1) col = 'dark';
      else {
        const W = { 4: { blue: 4, green: 8, red: 30, gold: 36, rainbow: 22 }, 3: { blue: 25, green: 35, red: 32, gold: 8 }, 2: { blue: 50, green: 35, red: 15 }, 1: { blue: 70, green: 27, red: 3 } }[tier];
        col = DS.wpick(Object.keys(W), function (k) { return W[k]; });
      }
      const line = DS.pick(LINES[col]);
      nt.cutin = { color: col, who: line[0], text: line[1] };
    }
    if (tier === 4 && Math.random() < 0.35) nt.peka = true;
    if (tier >= 3 && Math.random() < (tier === 4 ? 0.3 : 0.08)) nt.delay = true;
    return nt;
  }

  /* =========================================================
     レバー → STOP → 結果
     ========================================================= */
  A.bet = function (el) {
    if (SS.phase !== 'idle' || SS.auto) return;
    SS.bet = el.dataset.id;
    FX.play('bet');
    document.querySelectorAll('.pbtn').forEach(function (b) { b.classList.toggle('sel', b.dataset.id === SS.bet); });
    const t = document.querySelector('.bet-tag'); const r = run();
    if (t && r) t.textContent = (SC.MENU[r.p.type].find(function (x) { return x.id === SS.bet; }) || {}).n || '-';
    SS.banner = '';
    setLed();
    if (SS.bet === 'rest') lever();
  };
  A.lever = function () { lever(); };
  A.stopReel = function (el) { pressStop(Number(el.dataset.i)); };
  A.autoStopChg = function (el) { SS.autoStop = el.checked; };
  A.toggleSound = function () { FX.setMuted(!FX.isMuted()); if (!FX.isMuted()) FX.play('coin'); App.render(); };

  async function lever() {
    const r = run();
    if (!r || SS.phase !== 'idle' || SC.kindOf(r) !== 'practice') return;
    const menu = SC.MENU[r.p.type];
    if (!SS.bet) SS.bet = menu[0].id;
    const bet = r.injured > 0 ? 'rest' : SS.bet;
    const lv = $('#lever');
    if (lv) { lv.classList.add('pull'); lv.classList.remove('ready'); setTimeout(function () { lv.classList.remove('pull'); }, 160); lv.disabled = true; }
    FX.play('lever');
    document.querySelectorAll('.pbtn').forEach(function (b) { b.disabled = true; });
    if (bet === 'rest') { await restTurn(r); return; }
    SS.phase = 'spinning';
    SS.stopped = [false, false, false]; SS.done = 0; SS.reach = false; SS.pekaLit = false;
    const pk = $('#peka'); if (pk) pk.classList.remove('on');
    const before = r.p.sp.slice();
    const label = SC.stageLabel(SC.stage(r));
    const res = SC.practice(r, bet);
    SS.res = res; SS.ctx = { before: before, label: label };
    const tier = tierOf(res);
    SS.tier = tier;
    const cab = $('#cab'); if (cab) cab.classList.add('spinning');
    setLed();
    // 瞬間モード：演出なしで即時
    if (SS.speed === 'instant' || !RE.reels.length) {
      RE.reels.forEach(function (rl, i) { rl.setNow(res.reels[i]); });
      SS.done = 3;
      await resolve();
      return;
    }
    if (res.role === 'freeze') { await freezeSeq(); return; }
    const nt = pickNotice(tier);
    if (nt.delay) { FX.play('thud'); FX.shake(1); await wait(sp(480)); }
    RE.reels.forEach(function (rl) { rl.start(); }); kick();
    if (nt.peka) setTimeout(lightPeka, sp(260));
    if (nt.cutin && SS.speed === 'normal') FX.cutin(nt.cutin.text, { theme: nt.cutin.color, who: nt.cutin.who, dur: 1250, sound: 'notice' });
    else if (nt.cutin) FX.play('notice');
    setStops(true);
    if (SS.auto || SS.autoStop) scheduleAutoStops(nt.cutin ? 900 : 0);
  }
  function scheduleAutoStops(extra) {
    const base = SS.speed === 'fast' ? [230, 360, 500] : [650 + extra, 1000 + extra, 1350 + extra];
    [0, 1].forEach(function (i) { setTimeout(function () { pressStop(i); }, base[i]); });
    SS.autoThird = setTimeout(function () { pressStop(2); }, base[2]);
  }
  function pressStop(i) {
    if (SS.phase !== 'spinning' || SS.stopped[i] || !RE.reels[i] || RE.reels[i].state !== 'spin') return;
    SS.stopped[i] = true;
    const n = SS.stopped.filter(Boolean).length;
    const slow = n === 3 && SS.reach && SS.speed === 'normal';
    FX.play('stop');
    setStops(true);
    RE.reels[i].stopAt(SS.res.reels[i], function () { afterStop(i); }, slow);
  }
  function afterStop() {
    SS.done++;
    if (SS.done === 2) {
      const idx = [0, 1, 2].filter(function (k) { return SS.stopped[k] && RE.reels[k].state === 'idle'; });
      const syms = idx.map(function (k) { return SS.res.reels[k]; });
      if (syms.length === 2 && syms[0] === syms[1] && (syms[0] === 'star' || syms[0] === 'seven' || syms[0] === 'skull')) {
        const last = [0, 1, 2].find(function (k) { return !SS.stopped[k]; });
        document.querySelectorAll('.vreel').forEach(function (v, k) { v.classList.toggle('last', k === last); });
        if (syms[0] === 'skull') {
          FX.cutin('危険…！', { theme: 'dark', dur: 900, pri: 2 });
        } else {
          SS.reach = true;
          const cab = $('#cab'); if (cab) cab.classList.add('reach');
          FX.play('reach');
          if (SS.speed === 'normal') FX.cutin('リーチ！！', { theme: syms[0] === 'seven' ? 'red' : 'gold', dur: 1000, pri: 2, sub: syms[0] === 'seven' ? '７がそろえば覚醒！' : '★がそろえば金特！' });
          if (SS.auto || SS.autoStop) {
            clearTimeout(SS.autoThird);
            SS.autoThird = setTimeout(function () { pressStop(last); }, SS.speed === 'fast' ? 600 : 1500);
          }
        }
      }
    }
    if (SS.done === 3) resolve();
  }

  async function freezeSeq() {
    const layer = document.getElementById('fx-layer') || document.body;
    const ov = document.createElement('div');
    ov.className = 'fx-freeze'; ov.textContent = '';
    layer.appendChild(ov);
    FX.vibrate([60, 200, 60]);
    RE.reels.forEach(function (rl) { rl.back(); }); kick();
    FX.play('heart'); await wait(900);
    ov.textContent = '……'; FX.play('heart'); await wait(900);
    ov.textContent = '球場が、静まり返った'; FX.play('heart'); await wait(1100);
    ov.remove();
    FX.flash('#ffffff', 700); FX.shake(2);
    lightPeka();
    FX.play('big');
    await FX.bigText('伝説の一振り', { theme: 'rainbow', dur: 1700, sub: 'FREEZE!!' });
    RE.reels.forEach(function (rl) { rl.start(); }); kick();
    setStops(false);
    await wait(500); pressStop(0);
    await wait(450); pressStop(1);
    await wait(450); pressStop(2);
  }

  function bannerFor(res) {
    if (res.role === 'rest') return '休養';
    if (res.role === 'injured') return '療養中…';
    if (res.role === 'freeze') return '伝説の一振り！！';
    const c = counts(res.reels);
    if (c.seven === 3) return '７７７　覚醒！！';
    if (c.star === 3) return '★★★　金特チャンス！';
    if (c.skull === 3) return '大ケガ…';
    if (c.skull === 2) return 'ケガ…';
    const tri = Object.keys(c).find(function (k) { return c[k] === 3; });
    if (tri) return SC.SYM[tri].n + 'トリプル　大成功！';
    if (c.star === 2) return '★★　特能チャンス';
    if (c.seven === 2) return 'リーチはずれ…惜しい！';
    const pair = Object.keys(c).find(function (k) { return c[k] === 2 && k !== 'skull'; });
    if (pair) return SC.SYM[pair].n + 'ペア　成功';
    return '練習完了';
  }
  function highlightHits(res) {
    const c = counts(res.reels);
    RE.reels.forEach(function (rl, i) {
      const s = res.reels[i];
      if (c[s] >= 2 && s !== 'skull') { const n = rl.centerNode(); if (n) n.classList.add('hit'); }
    });
  }
  async function resultFx(res) {
    const c = counts(res.reels);
    const cab = $('#cab');
    const ctr = FX.centerOf(cab ? cab.querySelector('.cab-window') : null);
    const normal = SS.speed === 'normal';
    const dur = function (ms) { return normal ? ms : Math.round(ms * 0.5); };
    if (cab) { cab.classList.remove('reach', 'spinning'); }
    if (res.role === 'freeze' || c.seven === 3) {
      FX.flash('#ffffff', 600); FX.shake(2); FX.play('big'); FX.vibrate([100, 60, 200]);
      FX.confetti(); FX.coins(ctr.x, ctr.y + 70, 28);
      await FX.bigText('覚醒!!', { theme: 'rainbow', dur: dur(1700), sub: '７７７　全能力が大きく伸びる' });
    } else if (c.star === 3) {
      FX.flash('#ffe27a', 500); FX.shake(1); FX.play('big');
      FX.sparkle(ctr.x, ctr.y, 80, ['#fff', '#ffe27a', '#f5c542']);
      await FX.bigText('金特チャンス!!', { theme: 'gold', dur: dur(1500), sub: '★★★' });
    } else if (c.skull === 3) {
      FX.flash('#ff1a1a', 600); FX.shake(2); FX.play('bad'); FX.vibrate([200]);
      await FX.bigText('大ケガ…', { theme: 'dark', dur: dur(1400) });
    } else if (c.skull === 2) {
      FX.flash('#ff1a1a', 400); FX.shake(1); FX.play('bad');
      await FX.cutin('ケガ…', { theme: 'dark', dur: dur(1000), sound: false });
    } else {
      const tri = Object.keys(c).find(function (k) { return c[k] === 3; });
      if (tri) {
        FX.play('win'); FX.coins(ctr.x, ctr.y, 30); FX.shake(1);
        await FX.cutin(SC.SYM[tri].n + 'トリプル!!', { theme: 'gold', dur: dur(1100), sub: '大成功！', sound: false });
      } else if (c.star === 2) {
        FX.play('win'); FX.sparkle(ctr.x, ctr.y, 40, ['#fff', '#9ec8ff', '#ffe27a']);
        await FX.cutin('特能チャンス!!', { theme: 'blue', dur: dur(1000), sound: false });
      } else if (c.seven === 2) {
        FX.play('groan');
        await FX.cutin('惜しい…！', { theme: 'dark', dur: dur(800), sound: false });
      } else if (Object.keys(c).some(function (k) { return c[k] === 2 && k !== 'skull'; })) {
        FX.play('coin'); FX.sparkle(ctr.x, ctr.y, 16);
      }
    }
  }
  function floatGains(gains, msgs) {
    const win = $('#cab .cab-window') || $('#cab');
    if (!win) return;
    const r = win.getBoundingClientRect();
    const items = [];
    Object.keys(gains).forEach(function (k) {
      const v = gains[k]; if (!v) return;
      items.push({ t: (STAT_NAME[k] || k) + (v > 0 ? ' +' + v : ' ' + v) + (k === 'velo' ? 'km' : ''), c: v > 0 ? '#9ff0bf' : '#ff8a8f' });
    });
    (msgs || []).forEach(function (m) {
      if (/→/.test(m.t) && m.c === 'blue') items.push({ t: m.t, c: '#9ec8ff' });
      if (/弾道が|新球種|変化量が/.test(m.t)) items.push({ t: m.t.replace(/！$/, ''), c: '#ffe27a' });
    });
    items.slice(0, 9).forEach(function (it, i) {
      const x = r.left + r.width * (0.18 + (i % 3) * 0.32);
      const y = r.top + r.height * 0.55 + Math.floor(i / 3) * 26;
      FX.floatText(x, y, it.t, it.c, i * 110);
    });
  }
  async function abilityCards(ids, quick) {
    const r = run(); const p = r ? r.p : null;
    for (let i = 0; i < ids.length; i++) {
      const a = ABIL[ids[i]]; if (!a) continue;
      const label = { g: '金特 習得！！', b: '青特 習得！', br: '青赤特 習得', gr: '緑特 習得', r: '赤特が付いてしまった…' }[a.k];
      await FX.abilityCard({ kind: a.k, label: label, name: p ? App.abName(p, a.id) : a.n, desc: a.d, dur: quick ? (a.k === 'g' ? 1400 : 800) : null });
    }
  }
  async function resolve() {
    const r = run(); const res = SS.res;
    if (!r || !res) return;
    SS.phase = 'resolving';
    setStops(false);
    const c = counts(res.reels);
    const big = res.role === 'freeze' || c.seven === 3 || c.star === 3;
    if (SS.speed !== 'instant') {
      if (big && !SS.pekaLit) { await wait(sp(250)); lightPeka(); await wait(sp(450)); }
      highlightHits(res);
      await resultFx(res);
    }
    finishTurn(r, res);
  }
  function finishTurn(r, res) {
    const before = SS.ctx ? SS.ctx.before : r.p.sp.slice();
    SS.gains = res.gains;
    SS.fresh = r.p.sp.filter(function (x) { return before.indexOf(x) < 0; });
    if (res.reels) SS.reels = res.reels;
    SS.banner = bannerFor(res);
    logMsgs(r, (SS.ctx ? SS.ctx.label : '') + '　' + res.menu.n + (res.role === 'injured' ? '（療養）' : ''), res.msgs);
    App.save();
    const fresh = SS.fresh.slice();
    const rushIn = res.msgs.some(function (m) { return /覚醒ラッシュ突入/.test(m.t); });
    const msgs = res.msgs;
    SS.phase = 'idle';
    if (App.view !== 'success') return;
    App.render();
    if (SS.speed !== 'instant') floatGains(res.gains, msgs);
    (async function () {
      const quick = SS.auto || SS.speed !== 'normal';
      if (SS.speed !== 'instant' || !SS.auto) await abilityCards(fresh, quick);
      if (rushIn && SS.speed !== 'instant') { FX.play('rush'); await FX.cutin('覚醒ラッシュ突入!!', { theme: 'rainbow', dur: quick ? 900 : 1500, sub: '★と７が出やすく、ドクロが出ない！', sound: false }); }
      if (res.uwa && SS.speed !== 'instant') { FX.play('rush'); FX.flash('#ffe27a', 350); const c = FX.centerOf($('#cab')); FX.coins(c.x, c.y, 18); await FX.bigText('上乗せ +' + res.uwa + 'G!!', { theme: 'rainbow', dur: quick ? 900 : 1500, sub: '覚醒ラッシュ 残り' + r.rush + 'G' }); }
      if (res.lvUp && SS.speed !== 'instant') {
        const b = document.querySelector('.pbtn[data-id="' + res.menu.id + '"]');
        const c = FX.centerOf(b); FX.play('bet'); FX.sparkle(c.x, c.y, 18, ['#9ff0bf', '#fff']);
        FX.floatText(c.x, c.y - 10, res.menu.n + '練習 Lv' + res.lvUp + '!', '#9ff0bf');
      }
      if (res.rushEnd && SS.speed !== 'instant') {
        const g = res.rushEnd.gains || {};
        const list = Object.keys(g).filter(function (k) { return g[k] > 0; }).map(function (k) { return '<span class="tag succ">' + (STAT_NAME[k] || k) + ' +' + g[k] + '</span>'; }).join(' ');
        FX.play('fanfare');
        await FX.overlay('<div class="hc-k">覚醒ラッシュ 終了</div><div class="hc-name">' + res.rushEnd.g + 'ゲーム継続</div><div class="hc-line">ラッシュ中の獲得</div><div class="chips" style="justify-content:center">' + (list || '<span class="muted small">なし</span>') + '</div>', { dur: quick ? 1800 : 4200 });
      }
      if (App.view !== 'success') return;
      if (r.pending && !SS.auto) showEvent(r);
      else if (SS.auto) setTimeout(autoStep, DELAY[SS.speed]);
    })();
  }
  async function restTurn(r) {
    SS.phase = 'resolving';
    const before = r.p.sp.slice();
    const label = SC.stageLabel(SC.stage(r));
    const res = SC.practice(r, 'rest');
    SS.ctx = { before: before, label: label };
    if (SS.speed !== 'instant') {
      if (res.role === 'injured') await FX.cutin('療養中…', { theme: 'dark', dur: sp(900), sub: '体力回復' });
      else { FX.play('coin'); await FX.cutin('休養', { theme: 'green', dur: sp(900), sub: res.msgs.map(function (m) { return m.t; }).join(' / '), sound: false }); }
    }
    res.reels = null;
    finishTurn(r, res);
  }
  function logMsgs(r, head, msgs) {
    if (!r.log) r.log = [];
    if (head) r.log.push({ t: head, c: 'turn' });
    msgs.forEach(function (m) { r.log.push(m); });
    if (r.log.length > 120) r.log.splice(0, r.log.length - 120);
  }

  A.sspeed = function (el) { SS.speed = el.dataset.v; if (SS.phase === 'idle') App.render(); };
  A.sauto = function () {
    SS.auto = !SS.auto;
    if (SS.phase === 'idle') App.render();
    if (SS.auto) setTimeout(autoStep, 200);
  };
  App.onLeave.success = function () { SS.auto = false; };
  A.quitSuccess = function () {
    App.confirm('このサクセスを中断します。育成中の選手は残りません。', '中断する', function () {
      SS.auto = false; App.world.success = null; App.save(); App.render();
    });
  };

  /* ---------- キーボード ---------- */
  document.addEventListener('keydown', function (e) {
    if (App.view !== 'success' || $('#modal') || !run() || e.target.closest('input,textarea,select')) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (SS.phase === 'idle') lever();
      else if (SS.phase === 'spinning') { const i = [0, 1, 2].find(function (k) { return !SS.stopped[k]; }); if (i != null) pressStop(i); }
    } else if (e.key === '1' || e.key === '2' || e.key === '3') pressStop(Number(e.key) - 1);
  });

  /* =========================================================
     イベント
     ========================================================= */
  function showEvent(r) {
    const e = SC.eventById(r.pending);
    if (!e) { r.pending = null; return; }
    FX.play('notice');
    const who = e.who || '';
    const face = '<div><div class="ev-face" style="background:' + (FACE_COLOR[who] || '#3e7cb1') + '">' + esc(who.charAt(0) || '？') + '</div><div class="ev-who">' + esc(who) + '</div></div>';
    const btns = e.choices ? e.choices.map(function (c, i) { return '<button class="btn' + (i === 0 ? ' primary' : '') + '" data-act="evChoice" data-i="' + i + '">' + esc(c.t) + '</button>'; }).join('') : '<button class="btn primary" data-act="evChoice" data-i="0">OK</button>';
    let text = e.text;
    if (e.id === 'rival' && r.rival) text = r.rival.school + 'のエース・' + r.rival.name + 'が「お前には負けない。勝負しろ！」と挑発してきた！';
    App.modal('<div class="ev-card">' + face + '<div class="ev-bubble">' + esc(text) + '</div></div><div class="row">' + btns + '</div>', { title: esc(e.title), noClose: true });
  }
  A.evChoice = function (el) {
    const r = run(); if (!r) return;
    const before = r.p.sp.slice();
    const res = SC.resolveEvent(r, Number(el.dataset.i));
    logMsgs(r, '【' + res.title + '】', res.msgs);
    SS.gains = res.gains;
    SS.fresh = r.p.sp.filter(function (x) { return before.indexOf(x) < 0; });
    App.save();
    const good = res.msgs.some(function (m) { return m.c === 'up' || m.c === 'gold' || m.c === 'blue'; });
    const bad = res.msgs.some(function (m) { return m.c === 'red'; });
    FX.play(bad ? 'bad' : good ? 'win' : 'click');
    const body = res.msgs.length ? res.msgs.map(function (m) { return '<div class="' + (m.c || '') + '">' + esc(m.t) + '</div>'; }).join('') : '<div>なにも起きなかった</div>';
    const fresh = SS.fresh.slice();
    App.modal('<div class="slog" style="max-height:none">' + body + '</div><div class="row" style="margin-top:12px"><button class="btn primary" data-act="closeModal">次へ</button></div>', { title: esc(res.title), onClose: function () { App.render(); abilityCards(fresh, false); } });
  };

  /* =========================================================
     大会
     ========================================================= */
  A.tourney = function () {
    const r = run(); if (!r || SS.phase !== 'idle') return;
    SS.phase = 'resolving';
    const before = r.p.sp.slice();
    const res = SC.tournament(r);
    const kind = SC.stage(r).kind;
    logMsgs(r, SC.stageLabel(SC.stage(r)) + '　' + res.name, []);
    res.rounds.forEach(function (x) { r.log.push({ t: x.stage + ' ' + x.round + ' ' + (x.win ? '○' : '●') + x.score + '（' + x.perf + '）', c: x.win ? 'up' : '' }); });
    if (res.result) r.log.push({ t: '結果：' + res.result, c: 'gold' });
    logMsgs(r, null, res.msgs);
    App.save();
    App.modal('<div class="trn" id="trn"></div><div id="trn-msg" class="slog" style="max-height:none;margin-top:10px"></div><div class="row" style="margin-top:12px"><button class="btn primary" id="trn-next" data-act="tourneyNext" hidden>次へ</button></div>', { title: esc(res.name), noClose: true });
    const fresh = r.p.sp.filter(function (x) { return before.indexOf(x) < 0; });
    const normal = SS.speed === 'normal';
    const instant = SS.speed === 'instant';
    (async function () {
      if (!instant) await FX.cutin(res.name, { theme: kind === 'summer' ? 'red' : kind === 'spring' ? 'green' : 'blue', sub: kind === 'summer' ? '負けたら終わりの夏が始まる' : '開幕！', dur: normal ? 1100 : 600 });
      const box = $('#trn');
      let lastStage = '';
      for (let i = 0; i < res.rounds.length; i++) {
        const x = res.rounds[i];
        if (!box) break;
        if (x.stage !== lastStage) {
          if (x.stage === '夏の甲子園' && !instant) { FX.confetti(); FX.play('fanfare'); await FX.cutin('甲子園出場決定!!', { theme: 'rainbow', dur: normal ? 1600 : 800, sound: false }); }
          box.insertAdjacentHTML('beforeend', '<div class="st">' + esc(x.stage) + '</div>');
          lastStage = x.stage;
        }
        const last = i === res.rounds.length - 1;
        const rival = r.rival && x.round === '決勝';
        const opp = rival ? r.rival.school + '（宿命のライバル）' : SC.school();
        const row = document.createElement('div');
        row.className = 'vsrow';
        row.innerHTML = '<span class="small muted">' + esc(x.round) + '</span><span class="opp">vs ' + esc(opp) + '</span><span class="sc">- -</span><span></span><span class="pf">' + esc(x.perf) + '</span>';
        box.appendChild(row);
        const scEl = row.querySelector('.sc');
        if (!instant) {
          const n = normal ? 10 : 4;
          for (let k = 0; k < n; k++) { scEl.textContent = DS.ri(0, 9) + '-' + DS.ri(0, 9); FX.play('tick'); await wait(normal ? 45 : 30); }
        }
        scEl.textContent = x.score;
        const rs = row.children[3];
        rs.className = 'res ' + (x.win ? 'w' : 'l'); rs.textContent = x.win ? 'WIN' : 'LOSE';
        if (!instant) {
          FX.play(x.win ? 'coin' : 'groan');
          if (x.good && x.win) { const c = FX.centerOf(row); FX.sparkle(c.x, c.y, 12); }
          await wait(normal ? (last ? 500 : 320) : 120);
        }
      }
      const m = $('#trn-msg');
      if (m) m.innerHTML = (res.result ? '<div class="gold">結果：' + esc(res.result) + '</div>' : '') + res.msgs.map(function (y) { return '<div class="' + (y.c || '') + '">' + esc(y.t) + '</div>'; }).join('');
      if (!instant) {
        if (/優勝/.test(res.result || '') && /甲子園|センバツ/.test(res.result || '')) { FX.fireworks(8); FX.play('fanfare'); await FX.bigText('全国制覇!!', { theme: 'gold', dur: normal ? 1800 : 900 }); }
        else if (/優勝/.test(res.result || '')) { FX.confetti(); FX.play('jingle'); await FX.cutin('優勝!!', { theme: 'gold', dur: normal ? 1200 : 600, sound: false }); }
        else if (res.rounds.length && !res.rounds[res.rounds.length - 1].win) { FX.play('lose'); }
      }
      SS.gains = res.gains;
      SS.fresh = fresh;
      await abilityCards(fresh, !normal || SS.auto);
      const nb = $('#trn-next'); if (nb) nb.hidden = false;
      if (SS.auto) setTimeout(function () { if ($('#trn-next')) A.tourneyNext(); }, normal ? 1200 : 400);
    })();
  };
  A.tourneyNext = function () {
    const r = run(); if (!r) return;
    SC.endTournament(r);
    SS.phase = 'idle';
    SS.banner = '大会終了';
    App.save();
    App.closeModal();
    App.render();
    if (r.pending && !SS.auto) showEvent(r);
    else if (SS.auto) setTimeout(autoStep, DELAY[SS.speed]);
  };

  /* =========================================================
     ドラフト
     ========================================================= */
  A.draft = function () {
    const r = run(); if (!r || r.done) return;
    SS.auto = false;
    const d = SC.draft(r);
    const p = r.p;
    DS.invalidate(p);
    App.world.players[p.id] = p;
    if (App.world.vault.indexOf(p.id) < 0) App.world.vault.push(p.id);
    App.world.successCount = (App.world.successCount || 0) + 1;
    if (App.dexRecord) App.dexRecord(p);
    r.log.push({ t: 'ドラフト会議：' + d.rank, c: 'gold' });
    App.save();
    const m = d.rank.match(/(\d+)位/);
    const ikusei = /育成/.test(d.rank);
    const round = ikusei ? '育成選手 選択' : '第' + (m ? m[1] : '1') + '巡 選択希望選手';
    const comp = d.rank.match(/(\d+)球団競合/);
    App.modal('<div class="draft-stage" id="dstage"><div class="spot"></div><div class="dr-line" id="dr-line">' + App.world.year + '年 プロ野球ドラフト会議</div><div class="dr-name" id="dr-name"></div><div class="dr-sub" id="dr-sub"></div><div class="dr-rank" id="dr-rank"></div></div><div id="dr-card" style="margin-top:14px"></div><div class="row" style="margin-top:12px;justify-content:center"><button class="btn primary" data-act="closeModal" id="dr-ok" hidden>結果を見る</button></div>', { title: 'ドラフト会議', noClose: true, onClose: function () { App.render(); } });
    const fast = SS.speed !== 'normal';
    (async function () {
      const line = $('#dr-line');
      await wait(fast ? 300 : 900);
      if (line) line.textContent = App.userTeam().name + '　' + round + '…';
      FX.play('drum');
      await wait(fast ? 900 : 2050);
      const nm = $('#dr-name'), sub = $('#dr-sub'), rk = $('#dr-rank'), st = $('#dstage');
      if (!nm) return;
      nm.textContent = p.name; nm.classList.add('slam'); if (st) st.classList.add('lit');
      FX.play('slam'); FX.flash('#fff6c7', 400); FX.shake(1);
      if (sub) sub.textContent = DS.POS[p.pos].n + '・' + DS.handStr(p) + '・総合' + DS.overall(p);
      await wait(fast ? 400 : 900);
      if (comp) {
        if (rk) rk.textContent = comp[1] + '球団が競合！';
        FX.play('whoosh');
        await wait(fast ? 500 : 1100);
        if (rk) rk.textContent = '抽選の結果…';
        FX.play('drum');
        await wait(fast ? 900 : 2100);
        FX.play('fanfare'); FX.confetti(); FX.fireworks(5);
        await FX.bigText('交渉権確定!!', { theme: 'gold', dur: fast ? 900 : 1600 });
        if (rk) rk.textContent = d.rank;
      } else {
        if (rk) { rk.textContent = d.rank; rk.classList.add('slam'); }
        if (/1位/.test(d.rank)) { FX.play('fanfare'); FX.confetti(); }
        else if (ikusei) FX.play('coin');
        else FX.play('win');
      }
      const holder = $('#dr-card');
      if (holder && App.tcard) { holder.innerHTML = App.tcard(p, { button: false, big: true }).replace('class="tcard', 'class="tcard flip'); FX.play('gold'); const c = FX.centerOf(holder); FX.sparkle(c.x, c.y, 40); }
      const ok = $('#dr-ok'); if (ok) ok.hidden = false;
    })();
  };
  function doneHtml(r) {
    const w = App.world;
    const p = w.players[r.p.id] || r.p;
    const inVault = w.vault.indexOf(p.id) >= 0;
    const team = L.teamOfPlayer(w, p.id);
    return '<div class="stack" style="max-width:760px;margin:0 auto">' +
      '<section class="hero"><div class="eyebrow">DRAFT RESULT</div><h1>' + esc(r.draft || '') + '</h1><p>' + esc(p.name) + 'の高校3年間が終わった。' + (r.records.length ? '　' + esc(r.records.join(' / ')) : '') + '</p>' +
      '<div class="row">' + (inVault ? '<button class="btn primary" data-act="vaultAdd" data-id="' + p.id + '">' + esc(App.userTeam().short) + 'に登録する</button>' : '<span class="tag succ">' + esc(team ? team.name : '') + 'に登録済み</span>') +
      '<button class="btn" data-act="photoEdit" data-id="' + p.id + '">' + (App.photo && App.photo.has(p.id) ? '写真を変える' : '写真でアイコンを作る') + '</button><button class="btn" data-act="cardImage" data-id="' + p.id + '">カード画像</button>' +
      '<button class="btn" data-act="newSuccess">もう一度サクセス</button><button class="btn" data-act="player" data-id="' + p.id + '">詳細</button></div></section>' +
      (App.tcard ? '<div>' + App.tcard(p, { big: true }) + '</div>' : '') +
      '<section class="panel stack">' + App.sheetHead(p) + App.basicsHtml(p) + '<div><h3 style="margin-bottom:6px">特殊能力</h3>' + App.abilityChips(p) + '<div id="abdesc" class="small" style="margin-top:6px;min-height:1.4em"></div></div></section>' +
      '</div>';
  }
  A.newSuccess = function () { App.world.success = null; SS.gains = {}; SS.fresh = []; SS.banner = ''; SS.pekaLit = false; App.save(); App.render(); };

  /* =========================================================
     オート
     ========================================================= */
  function autoStep() {
    if (!SS.auto || App.view !== 'success') return;
    const r = run();
    if (!r || r.done) { SS.auto = false; App.render(); return; }
    if (SS.phase !== 'idle' || $('#modal') || document.querySelector('.fx-acard')) { setTimeout(autoStep, 300); return; }
    if (r.pending) {
      const before = r.p.sp.slice();
      const res = SC.resolveEvent(r, 0);
      logMsgs(r, '【' + res.title + '】', res.msgs);
      SS.gains = res.gains; SS.fresh = r.p.sp.filter(function (x) { return before.indexOf(x) < 0; });
      App.save(); App.render();
      if (SS.speed !== 'instant' && res.msgs.length) FX.cutin(res.title, { theme: 'blue', dur: SS.speed === 'normal' ? 900 : 450, sub: res.msgs[0].t });
      setTimeout(autoStep, DELAY[SS.speed] + (SS.speed === 'normal' ? 600 : 0));
      return;
    }
    const k = SC.kindOf(r);
    if (k === 'practice') {
      SS.bet = r.injured > 0 ? SS.bet : SC.autoPick(r);
      document.querySelectorAll('.pbtn').forEach(function (b) { b.classList.toggle('sel', b.dataset.id === SS.bet); });
      lever();
    } else if (k === 'draft') { SS.auto = false; App.render(); A.draft(); }
    else A.tourney();
  }

  App.succBusy = function () { return SS.phase !== 'idle' || !!SS.auto; };
  App.views.success = function () {
    const r = run();
    if (!r) return setupHtml();
    if (r.done) return doneHtml(r);
    if (!SS.bet) SS.bet = SC.MENU[r.p.type][0].id;
    return mainHtml(r);
  };
  App.after = App.after || {};
  App.after.success = function () {
    const r = run();
    if (r && !r.done) mountReels();
    if (r && !r.done && r.pending && !SS.auto && SS.phase === 'idle' && !$('#modal')) showEvent(r);
  };
})(window);
