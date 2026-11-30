/* =========================================================
   UI：サクセス（スロット育成）
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, AB = G.DS_ABIL, L = G.DS_LEAGUE, SC = G.DS_SUCCESS, App = G.App, A = App.actions;
  const esc = DS.esc, $ = App.$;

  const SS = App.sub.succ = {
    spinning: false, auto: false, speed: 'normal', gains: {}, fresh: [], banner: '', reels: null,
    setup: { type: 'B', pos: 'SS', hand: 'RR', name: '' }
  };
  function run() { return App.world && App.world.success; }
  function rnd(type) { const l = SC.symList(type); return l[Math.floor(Math.random() * l.length)]; }
  function symHtml(s) { const d = SC.SYM[s]; return '<div class="sym ' + d.cls + '"><span>' + d.ch + '</span></div>'; }
  const SYM_ICON = { tec: 's-tec', str: 's-str', agi: 's-agi', def: 's-def', brk: 's-brk', spi: 's-spi' };
  const DELAY = { normal: 650, fast: 180, instant: 60 };

  /* ---------- 開始前 ---------- */
  const HANDS = { RR: ['R', 'R', '右投右打'], RL: ['R', 'L', '右投左打'], RS: ['R', 'S', '右投両打'], LL: ['L', 'L', '左投左打'], LR: ['L', 'R', '左投右打'] };
  function setupHtml() {
    const s = SS.setup;
    const o = function (key, val, label) { return '<button class="opt' + (s[key] === val ? ' on' : '') + '" data-act="sset" data-k="' + key + '" data-v="' + val + '">' + label + '</button>'; };
    const posList = s.type === 'B' ? ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF'] : ['SP', 'RP', 'CP'];
    const made = Object.keys(App.world.players).filter(function (id) { return App.world.players[id].origin === 'success'; }).length;
    return '<div class="stack" style="max-width:680px;margin:0 auto">' +
      '<section class="hero"><div class="eyebrow">SUCCESS MODE</div><h1>サクセス</h1><p>高校3年間、毎月スロットを回して練習。そろった絵柄で能力が伸び、★で特殊能力、７７７で覚醒。ドクロが3つそろうと大ケガ…。体力を見ながら休養も挟もう。</p>' +
      '<div class="mini"><span>これまでに育成：<b>' + made + '人</b></span></div></section>' +
      '<section class="panel stack"><h2>新入生の登録</h2>' +
      '<label class="fld">名前<div class="row" style="flex-wrap:nowrap"><input type="text" id="su-name" maxlength="12" value="' + esc(s.name) + '" placeholder="空欄ならランダム"><button class="btn small" data-act="randName">ランダム</button></div></label>' +
      '<div class="fld">タイプ<div class="opts">' + o('type', 'B', '野手') + o('type', 'P', '投手') + '</div></div>' +
      '<div class="fld">' + (s.type === 'B' ? '守備位置' : '役割') + '<div class="opts">' + posList.map(function (p) { return o('pos', p, DS.POS[p].n); }).join('') + '</div></div>' +
      '<div class="fld">投打<div class="opts">' + Object.keys(HANDS).map(function (k) { return o('hand', k, HANDS[k][2]); }).join('') + '</div></div>' +
      '<p class="small muted" style="margin:0">素質（S〜C）と成長タイプ（早熟・普通・晩成）は入学時にランダムで決まります。</p>' +
      '<button class="btn primary" data-act="startSuccess">入学する</button></section>' +
      '<section class="panel"><h3>スロットの見かた</h3><div class="mini" style="margin-top:6px;gap:12px">' +
      ['str', 'agi', 'tec', 'def', 'brk', 'spi', 'star', 'seven', 'skull'].map(function (k) { const d = SC.SYM[k]; return '<span style="display:inline-flex;align-items:center;gap:6px"><span class="pi ' + d.cls + '" style="width:24px;height:24px;border-radius:6px;display:inline-grid;place-items:center;font-weight:900;color:#fff;font-size:13px;background:' + ({ str: '#e5484d', agi: '#f2b80f', tec: '#2fae63', def: '#2d6fe0', brk: '#2d6fe0', spi: '#8c5cf6', star: '#f5c542', seven: '#1b0d0d', skull: '#2a2333' })[k] + '">' + d.ch + '</span>' + d.n + '</span>'; }).join('') +
      '</div><p class="small muted" style="margin:8px 0 0">守は野手、変は投手だけに出ます。選んだ練習の絵柄が出やすくなり、精神練習は★も出やすくなります。</p></section></div>';
  }
  A.sset = function (el) {
    const s = SS.setup; const k = el.dataset.k; const v = el.dataset.v;
    s.name = ($('#su-name') || {}).value || '';
    s[k] = v;
    if (k === 'type') s.pos = v === 'B' ? 'SS' : 'SP';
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
    SS.gains = {}; SS.fresh = []; SS.banner = '入学おめでとう！'; SS.reels = ['star', 'seven', 'star'];
    SS.setup.name = '';
    App.save();
    App.render();
    App.modal('<div class="draft-card"><div class="small muted">素質</div><div class="rank">' + r.p.talent + '</div><div class="small muted">成長タイプ</div><div class="rank" style="font-size:22px">' + esc(r.p.growth) + '</div><p class="small muted" style="margin:0">' + ({ S: '天才肌！ 伸びが大きく★も出やすい', A: '才能あり。よく伸びる', B: '標準的な素質', C: 'こつこつ型。努力でカバーだ' })[r.p.talent] + '　/　' + ({ '早熟': '1年目からぐんぐん伸びる', '普通': '3年間安定して伸びる', '晩成': '3年生で大きく伸びる' })[r.p.growth] + '</p><button class="btn primary" data-act="closeModal">練習開始！</button></div>', { title: esc(r.p.name) + ' 入学' });
  };

  /* ---------- メイン ---------- */
  function hudHtml(r) {
    const st = SC.stage(r);
    const kind = SC.kindOf(r);
    const hpCls = r.hp < 25 ? 'low' : r.hp < 50 ? 'mid' : '';
    const next = { summer: '夏の大会', autumn: '秋季大会', spring: 'センバツ', draft: 'ドラフト会議' }[kind];
    return '<div class="hud">' +
      '<span class="lbl">日程</span><span><span class="cal">' + SC.stageLabel(st) + '</span>' + (st.camp && kind === 'practice' ? ' <span class="tag succ">夏合宿 伸び1.5倍</span>' : '') + (next ? ' <span class="tag succ">' + next + '</span>' : '') + '</span>' +
      '<span class="lbl">体力</span><div class="row" style="flex-wrap:nowrap"><div class="gauge ' + hpCls + '" style="flex:1"><i style="width:' + r.hp + '%"></i></div><span class="small num" style="width:2.6em;text-align:right">' + r.hp + '</span></div>' +
      '<span class="lbl">やる気</span><span><span class="mood m' + r.mood + '">' + SC.MOOD_NAME[r.mood] + '</span>' + (r.rush > 0 ? ' <span class="rush">覚醒ラッシュ 残' + r.rush + '</span>' : '') + (r.injured > 0 ? ' <span class="tag inj">ケガ</span>' : '') + '</span>' +
      '<span class="lbl">評価</span><span class="small">スカウト評価 <b class="num">' + r.eval + '</b>　チーム力 <b class="num">' + Math.round(SC.teamPower(r)) + '</b></span>' +
      '</div>';
  }
  function machineHtml(r) {
    const cur = SS.reels || ['star', 'seven', 'star'];
    const t = r.p.type;
    return '<div class="machine" id="machine"><div class="machine-title">DIAMOND SLOT</div><div class="reels" id="reels">' +
      [0, 1, 2].map(function (i) { return '<div class="reel"><div class="strip" style="transform:translateY(calc(var(--h) * -1))">' + symHtml(rnd(t)) + symHtml(cur[i]) + symHtml(rnd(t)) + '</div></div>'; }).join('') +
      '<div class="payline"></div></div><div class="result-banner" id="banner" aria-live="polite">' + esc(SS.banner || '') + '</div></div>';
  }
  function actionHtml(r) {
    const kind = SC.kindOf(r);
    const dis = SS.spinning || SS.auto ? ' disabled' : '';
    if (kind === 'practice') {
      if (r.injured > 0) return '<button class="btn primary" style="width:100%" data-act="practice" data-id="rest"' + dis + '>ケガの治療（1ターン）</button>';
      return '<div class="practice">' + SC.MENU[r.p.type].map(function (m) {
        const ic = m.sym ? SYM_ICON[m.sym] : 's-rest';
        const ch = m.sym ? SC.SYM[m.sym].ch : '休';
        return '<button class="pbtn" data-act="practice" data-id="' + m.id + '"' + dis + '><span class="pi ' + ic + '">' + ch + '</span><span class="pn">' + m.n + '</span><span class="pd">' + m.d + '</span></button>';
      }).join('') + '</div>';
    }
    if (kind === 'draft') return '<button class="btn primary" style="width:100%" data-act="draft"' + (SS.spinning ? ' disabled' : '') + '>ドラフト会議へ</button>';
    const label = { summer: '夏の大会に出場', autumn: '秋季大会に出場', spring: 'センバツに出場' }[kind];
    return '<button class="btn primary" style="width:100%" data-act="tourney"' + dis + '>' + label + '</button>';
  }
  function sheetHtml(r) {
    const p = r.p;
    const logs = (r.log || []).slice(-60).reverse().map(function (x) { return '<div class="' + (x.c || '') + '">' + esc(x.t) + '</div>'; }).join('');
    return '<section class="panel stack">' + App.sheetHead(p) + App.basicsHtml(p, SS.gains) +
      (p.type === 'B' ? '<div class="small muted">弾道ゲージ ' + Math.floor(r.trajG) + '%</div>' : '<div class="small muted">変化球ゲージ ' + Math.floor(r.brkG) + '%</div>') +
      '<div><h3 style="margin-bottom:6px">特殊能力</h3>' + App.abilityChips(p, { fresh: SS.fresh }) + '<div id="abdesc" class="small" style="margin-top:6px;min-height:1.4em"></div></div>' +
      '<div><h3 style="margin-bottom:6px">練習日誌</h3><div class="slog">' + logs + '</div></div></section>';
  }
  function mainHtml(r) {
    const sp = function (v, l) { return '<button class="' + (SS.speed === v ? 'on' : '') + '" data-act="sspeed" data-v="' + v + '">' + l + '</button>'; };
    return '<div class="succ-grid">' +
      '<div class="stack">' +
      '<section class="panel">' + hudHtml(r) + '</section>' +
      machineHtml(r) +
      '<section class="panel" id="actions">' + actionHtml(r) + '</section>' +
      '<section class="panel row"><button class="btn ' + (SS.auto ? 'on' : '') + '" data-act="sauto">' + (SS.auto ? 'AUTO 停止' : 'AUTO（おまかせ練習）') + '</button><div class="seg">' + sp('normal', '普通') + sp('fast', '高速') + sp('instant', '瞬間') + '</div><button class="btn small" style="margin-left:auto" data-act="quitSuccess">やめる</button></section>' +
      '</div>' + sheetHtml(r) + '</div>';
  }

  /* ---------- 練習（スロット） ---------- */
  function bannerFor(res) {
    if (res.role === 'rest') return '休養';
    if (res.role === 'injured') return '療養中…';
    if (res.role === 'freeze') return '伝説の一振り！！';
    const c = {}; res.reels.forEach(function (s) { c[s] = (c[s] || 0) + 1; });
    if (c.seven === 3) return '７７７　覚醒！！';
    if (c.star === 3) return '★★★　金特チャンス！';
    if (c.skull === 3) return '大ケガ…';
    if (c.skull === 2) return 'ケガ…';
    const tri = Object.keys(c).find(function (k) { return c[k] === 3; });
    if (tri) return SC.SYM[tri].n + 'トリプル　大成功！';
    if (c.star === 2) return '★★　特能チャンス';
    if (c.seven === 2) return 'リーチ…！';
    const pair = Object.keys(c).find(function (k) { return c[k] === 2 && k !== 'skull'; });
    if (pair) return SC.SYM[pair].n + 'ペア　成功';
    return '練習完了';
  }
  function animate(res) {
    return new Promise(function (resolve) {
      const reels = Array.prototype.slice.call(document.querySelectorAll('#reels .reel'));
      const mach = $('#machine');
      const speed = SS.speed;
      if (!res.reels || !reels.length || speed === 'instant') { resolve(); return; }
      const t = run().p.type;
      const H = reels[0].getBoundingClientRect().height / 1.5;
      const fast = speed === 'fast';
      const durs = fast ? [260, 380, 500] : [700, 950, 1200];
      const special = res.reels[0] === res.reels[1] && (res.reels[0] === 'star' || res.reels[0] === 'seven');
      if (special) durs[2] += fast ? 600 : 1600;
      const prev = SS.reels || ['star', 'seven', 'star'];
      function spin() {
        reels.forEach(function (el, i) {
          const strip = el.querySelector('.strip');
          const N = (fast ? 8 : 14) + i * (fast ? 3 : 5) + (special && i === 2 ? (fast ? 6 : 16) : 0);
          let html = symHtml(rnd(t)) + symHtml(prev[i]);
          for (let k = 2; k < N; k++) html += symHtml(rnd(t));
          html += symHtml(res.reels[i]) + symHtml(rnd(t));
          strip.innerHTML = html;
          strip.style.transition = 'none';
          strip.style.transform = 'translateY(' + (-H) + 'px)';
          void strip.offsetHeight;
          strip.style.transition = 'transform ' + durs[i] + 'ms cubic-bezier(.12,.62,.2,1)';
          strip.style.transform = 'translateY(' + (-N * H) + 'px)';
        });
        if (special) setTimeout(function () { if (mach) mach.classList.add('reach'); const b = $('#banner'); if (b) b.textContent = 'リーチ！'; }, durs[1]);
        setTimeout(function () { if (mach) { mach.classList.remove('reach'); } resolve(); }, durs[2] + 40);
      }
      if (res.role === 'freeze' && !fast) {
        const ov = document.createElement('div');
        ov.className = 'freeze'; ov.textContent = '…………';
        mach.appendChild(ov);
        setTimeout(function () { ov.textContent = '球場が静まり返った'; }, 900);
        setTimeout(function () { ov.remove(); spin(); }, 2200);
      } else spin();
    });
  }
  function logMsgs(r, head, msgs) {
    if (!r.log) r.log = [];
    if (head) r.log.push({ t: head, c: 'turn' });
    msgs.forEach(function (m) { r.log.push(m); });
    if (r.log.length > 120) r.log.splice(0, r.log.length - 120);
  }
  function setButtonsDisabled(on) {
    document.querySelectorAll('#actions button').forEach(function (b) { b.disabled = on; });
  }
  function doPractice(id) {
    const r = run();
    if (!r || SS.spinning) return;
    SS.spinning = true;
    setButtonsDisabled(true);
    const before = r.p.sp.slice();
    const label = SC.stageLabel(SC.stage(r));
    const res = SC.practice(r, id);
    const b = $('#banner'); if (b) b.textContent = res.role === 'rest' ? '休養中…' : '';
    animate(res).then(function () {
      SS.gains = res.gains;
      SS.fresh = r.p.sp.filter(function (x) { return before.indexOf(x) < 0; });
      if (res.reels) SS.reels = res.reels;
      SS.banner = bannerFor(res);
      logMsgs(r, label + '　' + res.menu.n + (res.role === 'injured' ? '（療養）' : ''), res.msgs);
      SS.spinning = false;
      App.save();
      if (App.view !== 'success') return;
      App.render();
      const m = $('#machine');
      if (m && /覚醒|伝説|★★★|トリプル/.test(SS.banner)) { m.classList.add('win'); setTimeout(function () { m.classList.remove('win'); }, 1200); }
      if (r.pending && !SS.auto) showEvent(r);
      else if (SS.auto) setTimeout(autoStep, DELAY[SS.speed]);
    });
  }
  A.practice = function (el) { if (SS.auto) return; doPractice(el.dataset.id); };
  A.sspeed = function (el) { SS.speed = el.dataset.v; App.render(); };
  A.sauto = function () {
    SS.auto = !SS.auto;
    App.render();
    if (SS.auto) setTimeout(autoStep, 200);
  };
  App.onLeave.success = function () { SS.auto = false; };
  A.quitSuccess = function () {
    App.confirm('このサクセスを中断します。育成中の選手は残りません。', '中断する', function () {
      SS.auto = false; App.world.success = null; App.save(); App.render();
    });
  };

  /* ---------- イベント ---------- */
  function showEvent(r) {
    const e = SC.eventById(r.pending);
    if (!e) { r.pending = null; return; }
    const btns = e.choices ? e.choices.map(function (c, i) { return '<button class="btn' + (i === 0 ? ' primary' : '') + '" data-act="evChoice" data-i="' + i + '">' + esc(c.t) + '</button>'; }).join('') : '<button class="btn primary" data-act="evChoice" data-i="0">OK</button>';
    App.modal('<p style="margin:0 0 14px">' + esc(e.text) + '</p><div class="row">' + btns + '</div>', { title: esc(e.title), noClose: true });
  }
  A.evChoice = function (el) {
    const r = run(); if (!r) return;
    const before = r.p.sp.slice();
    const res = SC.resolveEvent(r, Number(el.dataset.i));
    logMsgs(r, '【' + res.title + '】', res.msgs);
    SS.gains = res.gains;
    SS.fresh = r.p.sp.filter(function (x) { return before.indexOf(x) < 0; });
    App.save();
    const body = res.msgs.length ? res.msgs.map(function (m) { return '<div class="' + (m.c || '') + '">' + esc(m.t) + '</div>'; }).join('') : '<div>なにも起きなかった</div>';
    App.modal('<div class="slog" style="max-height:none">' + body + '</div><div class="row" style="margin-top:12px"><button class="btn primary" data-act="closeModal">次へ</button></div>', { title: esc(res.title), onClose: function () { App.render(); } });
  };

  /* ---------- 大会 ---------- */
  A.tourney = function () {
    const r = run(); if (!r || SS.spinning) return;
    SS.spinning = true;
    const before = r.p.sp.slice();
    const res = SC.tournament(r);
    logMsgs(r, SC.stageLabel(SC.stage(r)) + '　' + res.name, []);
    res.rounds.forEach(function (x) { r.log.push({ t: x.stage + ' ' + x.round + ' ' + (x.win ? '○' : '●') + x.score + '（' + x.perf + '）', c: x.win ? 'up' : '' }); });
    if (res.result) r.log.push({ t: '結果：' + res.result, c: 'gold' });
    logMsgs(r, null, res.msgs);
    App.modal('<div class="trn" id="trn"></div><div id="trn-msg" class="slog" style="max-height:none;margin-top:10px"></div><div class="row" style="margin-top:12px"><button class="btn primary" id="trn-next" data-act="tourneyNext" hidden>次へ</button></div>', { title: esc(res.name), noClose: true });
    const box = $('#trn');
    let i = 0, lastStage = '';
    const step = SS.speed === 'normal' ? 420 : SS.speed === 'fast' ? 120 : 20;
    function addRow() {
      if (i < res.rounds.length) {
        const x = res.rounds[i++];
        let h = '';
        if (x.stage !== lastStage) { h += '<div class="st">' + esc(x.stage) + '</div>'; lastStage = x.stage; }
        h += '<div><span class="' + (x.win ? 'w' : 'l') + '">' + (x.win ? '○' : '●') + '</span><span>' + esc(x.round) + '　' + esc(x.score) + '</span><span class="small muted">' + esc(x.perf) + '</span></div>';
        box.insertAdjacentHTML('beforeend', h);
        setTimeout(addRow, step);
      } else {
        const m = $('#trn-msg');
        m.innerHTML = (res.result ? '<div class="gold">結果：' + esc(res.result) + '</div>' : '') + res.msgs.map(function (x) { return '<div class="' + (x.c || '') + '">' + esc(x.t) + '</div>'; }).join('');
        $('#trn-next').hidden = false;
        SS.gains = res.gains;
        SS.fresh = r.p.sp.filter(function (x) { return before.indexOf(x) < 0; });
        App.save();
        if (SS.auto) setTimeout(function () { if ($('#trn-next')) A.tourneyNext(); }, SS.speed === 'normal' ? 1400 : 500);
      }
    }
    if (!res.rounds.length) { i = 0; addRow(); } else addRow();
  };
  A.tourneyNext = function () {
    const r = run(); if (!r) return;
    SC.endTournament(r);
    SS.spinning = false;
    SS.banner = '大会終了';
    App.save();
    App.closeModal();
    App.render();
    if (r.pending && !SS.auto) showEvent(r);
    else if (SS.auto) setTimeout(autoStep, DELAY[SS.speed]);
  };

  /* ---------- ドラフト ---------- */
  A.draft = function () {
    const r = run(); if (!r || r.done) return;
    SS.auto = false;
    const d = SC.draft(r);
    const p = r.p;
    DS.invalidate(p);
    App.world.players[p.id] = p;
    if (App.world.vault.indexOf(p.id) < 0) App.world.vault.push(p.id);
    App.world.successCount = (App.world.successCount || 0) + 1;
    r.log.push({ t: 'ドラフト会議：' + d.rank, c: 'gold' });
    App.save();
    App.modal('<div class="draft-card"><div class="small muted">' + App.world.year + '年 ドラフト会議</div><div id="dr-rank" class="rank">…</div><div class="small" id="dr-team" hidden>' + esc(App.userTeam().name) + 'が交渉権を獲得！</div><button class="btn primary" data-act="closeModal" id="dr-ok" hidden>結果を見る</button></div>', { title: 'ドラフト会議', noClose: true, onClose: function () { App.render(); } });
    setTimeout(function () { const el = $('#dr-rank'); if (el) el.textContent = d.rank; }, 900);
    setTimeout(function () { const a = $('#dr-team'), b = $('#dr-ok'); if (a) a.hidden = false; if (b) b.hidden = false; }, 1500);
  };
  function doneHtml(r) {
    const w = App.world;
    const p = w.players[r.p.id] || r.p;
    const inVault = w.vault.indexOf(p.id) >= 0;
    const team = L.teamOfPlayer(w, p.id);
    return '<div class="stack" style="max-width:760px;margin:0 auto">' +
      '<section class="hero"><div class="eyebrow">DRAFT RESULT</div><h1>' + esc(r.draft || '') + '</h1><p>' + esc(p.name) + 'の高校3年間が終わった。' + (r.records.length ? '　' + esc(r.records.join(' / ')) : '') + '</p>' +
      '<div class="row">' + (inVault ? '<button class="btn primary" data-act="vaultAdd" data-id="' + p.id + '">' + esc(App.userTeam().short) + 'に登録する</button>' : '<span class="tag succ">' + esc(team ? team.name : '') + 'に登録済み</span>') +
      '<button class="btn" data-act="newSuccess">もう一度サクセス</button><button class="btn" data-act="player" data-id="' + p.id + '">詳細</button></div></section>' +
      '<section class="panel stack">' + App.sheetHead(p) + App.basicsHtml(p) + '<div><h3 style="margin-bottom:6px">特殊能力</h3>' + App.abilityChips(p) + '<div id="abdesc" class="small" style="margin-top:6px;min-height:1.4em"></div></div></section>' +
      '</div>';
  }
  A.newSuccess = function () { App.world.success = null; SS.gains = {}; SS.fresh = []; SS.banner = ''; App.save(); App.render(); };

  /* ---------- オート ---------- */
  function autoStep() {
    if (!SS.auto || App.view !== 'success') return;
    const r = run();
    if (!r || r.done) { SS.auto = false; App.render(); return; }
    if (SS.spinning || $('#modal')) { setTimeout(autoStep, 300); return; }
    if (r.pending) {
      const before = r.p.sp.slice();
      const res = SC.resolveEvent(r, 0);
      logMsgs(r, '【' + res.title + '】', res.msgs);
      SS.gains = res.gains; SS.fresh = r.p.sp.filter(function (x) { return before.indexOf(x) < 0; });
      App.save(); App.render();
      setTimeout(autoStep, DELAY[SS.speed]);
      return;
    }
    const k = SC.kindOf(r);
    if (k === 'practice') doPractice(r.injured > 0 ? 'rest' : SC.autoPick(r));
    else if (k === 'draft') { SS.auto = false; App.render(); A.draft(); }
    else A.tourney();
  }

  App.views.success = function () {
    const r = run();
    if (!r) return setupHtml();
    if (r.done) return doneHtml(r);
    return mainHtml(r);
  };
  App.after = App.after || {};
  App.after.success = function () {
    const r = run();
    if (r && !r.done && r.pending && !SS.auto && !SS.spinning && !$('#modal')) showEvent(r);
  };
})(window);
