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
  const SPEED = { slow: 1500, normal: 750, fast: 260, turbo: 45 };
  const SPEED_NAME = { slow: 'じっくり', normal: 'ふつう', fast: 'はやい', turbo: '爆速' };

  function W() { return App.world; }
  function team(id) { return L.teamById(W(), id); }
  function sn(p) { return DS.surname(p.name); }

  /* ---------- 進行 ---------- */
  function stopTimers() {
    const pb = App.pb;
    if (!pb) return;
    clearTimeout(pb.timer); clearTimeout(pb.nextTimer);
    pb.timer = null; pb.nextTimer = null;
  }
  App.pbStop = function () { stopTimers(); App.pb = null; };
  function startDay(play) {
    const w = W();
    stopTimers();
    if (w.season.phase === 'done') { App.pb = null; renderView(); return; }
    const results = L.simulateDay(w);
    if (!results.length) { L.endDay(w); App.save(); renderView(); return; }
    const ut = App.userTeam();
    let fi = results.findIndex(function (r) { return r.home === ut.id || r.away === ut.id; });
    if (fi < 0) fi = 0;
    App.pb = {
      results: results, fi: fi, ev: 0, applied: [], box: {}, line: [[], []], hits: [0, 0], errs: [0, 0], log: [],
      playing: !!play, finished: false, cur: null, day: w.season.day, phase: w.season.phase, date: L.dateOf(w, w.season.day), timer: null, tick: 0
    };
    renderView();
    if (play) schedule(400);
  }
  function schedule(ms) {
    const pb = App.pb; if (!pb) return;
    clearTimeout(pb.timer);
    pb.timer = setTimeout(tick, ms);
  }
  function applyEvent(pb, ev) {
    const w = W();
    L.applyDeltas(w, ev.d);
    for (let i = 0; i < ev.d.length; i++) {
      const x = ev.d[i];
      pb.applied.push(x);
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
  function lineHtml(ev) {
    let cls = ev.t === 'inn' ? 'inn' : ev.t === 'sub' ? 'sub' : ev.t === 'end' ? 'end' : ev.t === 'info' ? 'info' : (ev.cls || '');
    if (ev.runs && cls !== 'hr') cls += ' scored';
    if (ev.runs && cls.indexOf('hit') < 0 && cls.indexOf('hr') < 0) cls += ' run';
    return '<div class="' + cls + '">' + esc(ev.text) + '</div>';
  }
  function tick() {
    const pb = App.pb;
    if (!pb || pb.finished) return;
    const res = pb.results[pb.fi];
    const ev = res.events[pb.ev++];
    applyEvent(pb, ev);
    pb.tick++;
    if (pb.ev >= res.events.length) { finishDay(); return; }
    if (App.view === 'pennant') updateLive(ev);
    if (pb.playing) {
      let ms = SPEED[PS.speed];
      if (ev.t === 'inn') ms *= 0.6;
      if (ev.cls === 'hr' && PS.speed !== 'turbo') ms *= 1.8;
      schedule(ms);
    }
  }
  function completeFeatured(pb) {
    const res = pb.results[pb.fi];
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
    pb.results.forEach(function (r, i) { L.finalizeGame(w, r, i === pb.fi); });
    pb.applied = [];
    pb.finished = true; pb.playing = false;
    L.endDay(w);
    App.save();
    if (App.view === 'pennant') renderView();
    if (!noAuto && PS.autoNext && w.season.phase !== 'done' && App.view === 'pennant') {
      pb.nextTimer = setTimeout(function () { if (App.view === 'pennant') startDay(true); }, PS.speed === 'turbo' ? 700 : 2200);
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
    return '<div class="panel-h" style="margin:0"><h2>' + st.year + '年 ペナントレース</h2><span class="small muted">' + sub + '　' + (st.dh ? 'DHあり' : 'DHなし') + '</span></div>';
  }
  function scoreboardHtml(pb) {
    const res = pb.results[pb.fi];
    const aw = team(res.away), hm = team(res.home);
    const cur = pb.cur || { inn: 1, half: 0, outs: 0, b: 0, s: [0, 0], bn: ['', '', ''] };
    const n = Math.max(9, pb.line[0].length, pb.line[1].length);
    let h = '<div class="sb"><div class="sb-wrap"><table><tr><th></th>';
    for (let i = 1; i <= n; i++) h += '<th>' + i + '</th>';
    h += '<th class="rhe">R</th><th>H</th><th>E</th></tr>';
    [0, 1].forEach(function (si) {
      const t = si === 0 ? aw : hm;
      const runs = pb.finished ? res.score[si] : cur.s[si];
      h += '<tr><td class="tm"><span class="tm-dot" style="background:' + esc(t.color) + '"></span>' + esc(t.short) + '</td>';
      for (let i = 0; i < n; i++) {
        const v = pb.line[si][i];
        const isCur = !pb.finished && cur.inn === i + 1 && cur.half === si;
        h += '<td class="' + (isCur ? 'cur' : '') + '">' + (v == null ? '' : v) + '</td>';
      }
      h += '<td class="tot rhe">' + runs + '</td><td class="tot">' + pb.hits[si] + '</td><td class="tot">' + pb.errs[si] + '</td></tr>';
    });
    h += '</table></div>';
    // 状況
    const outs = pb.finished ? 3 : cur.outs;
    const b = pb.finished ? 0 : cur.b;
    let status = pb.finished ? '試合終了' : (cur.inn + '回' + (cur.half === 0 ? '表' : '裏'));
    if (pb.phase === 'series') status = '決定シリーズ ' + status;
    h += '<div class="sb-status"><span class="inn-led">' + status + '</span>' +
      '<div class="lamps">O' + [0, 1].map(function (i) { return '<i class="lamp o' + (outs > i ? ' on' : '') + '"></i>'; }).join('') + '</div>' +
      '<div class="diamond" aria-label="走者"><i class="b2' + (b & 2 ? ' on' : '') + '"></i><i class="b3' + (b & 4 ? ' on' : '') + '"></i><i class="b1' + (b & 1 ? ' on' : '') + '"></i><i class="hm"></i></div>' +
      matchupHtml(pb) + '</div>';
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
    const bp = pb.lastBat && w.players[pb.lastBat], pp = pb.lastPit && w.players[pb.lastPit];
    let h = '<div class="matchup">';
    if (bp) {
      const s = w.season.stats[bp.id] || {};
      h += '<div><span class="muted small">打者</span> <b>' + esc(bp.name) + '</b> <span class="small">' + todayBat(pb, bp.id) + '</span><br><span class="small muted">今季 打率' + DS.fmtAvg(s.H || 0, s.AB || 0) + ' ' + (s.HR || 0) + '本 ' + (s.RBI || 0) + '打点</span></div>';
    }
    if (pp) {
      const s = w.season.stats[pp.id] || {};
      h += '<div><span class="muted small">投手</span> <b>' + esc(pp.name) + '</b> <span class="small">' + todayPit(pb, pp.id) + '</span><br><span class="small muted">今季 ' + (s.W || 0) + '勝' + (s.L || 0) + '敗' + (s.SV ? s.SV + 'S' : '') + ' 防御率' + DS.fmtERA(s.ER || 0, s.OUT || 0) + '</span></div>';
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
    return h + '</section>';
  }
  function previewHtml() {
    const w = W(), st = w.season;
    const g = L.todaysGames(w);
    const ut = App.userTeam();
    const mine = g.find(function (x) { return x[0] === ut.id || x[1] === ut.id; }) || g[0];
    if (!mine) return '<section class="panel"><div class="empty">今日の試合はありません</div></section>';
    const hm = team(mine[0]), aw = team(mine[1]);
    const ra = st.rec[aw.id], rh = st.rec[hm.id];
    return '<section class="panel"><div class="eyebrow">' + (st.phase === 'series' ? '優勝決定シリーズ 第' + (st.series.games.length + 1) + '戦' : '次の試合　' + L.dateOf(w, st.day)) + '</div>' +
      '<div class="row" style="margin-top:8px;font-size:18px;font-weight:900"><span><span class="tm-dot" style="background:' + esc(aw.color) + '"></span>' + esc(aw.name) + '</span><span class="muted small">' + ra.W + '-' + ra.L + '</span><span class="led">VS</span><span><span class="tm-dot" style="background:' + esc(hm.color) + '"></span>' + esc(hm.name) + '</span><span class="muted small">' + rh.W + '-' + rh.L + '</span></div>' +
      '<p class="small muted" style="margin:8px 0 0">先攻 ' + esc(aw.short) + ' / 後攻 ' + esc(hm.short) + '（本拠地）。他球場の試合も同時に進み、終わると順位表に反映されます。</p></section>';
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
        return '<li class="' + (x.t.id === ut.id ? 'mine' : '') + '"><span class="muted small">' + (i + 1) + '</span><button class="nm" style="background:none;border:0;padding:0;text-align:left;color:inherit" data-act="player" data-id="' + x.p.id + '">' + esc(sn(x.p)) + ' <span class="small muted">' + esc(x.t.short) + '</span></button><span class="v">' + (fmt ? fmt(x.v) : x.v) + '</span></li>';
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
    bats.forEach(function (p) { const s = w.season.stats[p.id]; h += '<tr class="click" data-act="player" data-id="' + p.id + '"><td class="l">' + esc(p.name) + '</td><td>' + (s.G || 0) + '</td><td>' + s.PA + '</td><td>' + DS.fmtAvg(s.H || 0, s.AB || 0) + '</td><td>' + (s.HR || 0) + '</td><td>' + (s.RBI || 0) + '</td><td>' + (s.SB || 0) + '</td><td>' + (s.AB ? L.batLine(s).ops.toFixed(3) : '-') + '</td></tr>'; });
    if (!bats.length) h += '<tr><td class="l muted" colspan="8">まだ出場記録がありません</td></tr>';
    h += '</table></div><div class="tbl-wrap" style="margin-top:10px"><table class="tbl"><tr><th class="l">投手</th><th>登板</th><th>勝</th><th>敗</th><th>S</th><th>H</th><th>回</th><th>防御率</th><th>奪三振</th></tr>';
    pits.forEach(function (p) { const s = w.season.stats[p.id]; h += '<tr class="click" data-act="player" data-id="' + p.id + '"><td class="l">' + esc(p.name) + '</td><td>' + (s.pG || 0) + '</td><td>' + (s.W || 0) + '</td><td>' + (s.L || 0) + '</td><td>' + (s.SV || 0) + '</td><td>' + (s.HLD || 0) + '</td><td>' + DS.fmtIP(s.OUT || 0) + '</td><td>' + DS.fmtERA(s.ER || 0, s.OUT || 0) + '</td><td>' + (s.pSO || 0) + '</td></tr>'; });
    if (!pits.length) h += '<tr><td class="l muted" colspan="9">まだ登板記録がありません</td></tr>';
    return h + '</table></div>';
  }
  function sideHtml() {
    const tabs = [['stand', '順位'], ['lead', '個人成績'], ['mine', '自軍成績'], ['other', '他球場']];
    let body;
    if (PS.tab === 'lead') body = leadersHtml();
    else if (PS.tab === 'mine') body = myStatsHtml();
    else if (PS.tab === 'other') body = otherGamesHtml();
    else body = standTable();
    return '<div class="tabs">' + tabs.map(function (t) { return '<button class="' + (PS.tab === t[0] ? 'on' : '') + '" data-act="penTab" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' + body;
  }
  function standTable() {
    const sd = L.standings(W());
    return '<div class="tbl-wrap"><table class="tbl"><tr><th class="l">順</th><th class="l">球団</th><th>勝</th><th>敗</th><th>分</th><th>勝率</th><th>差</th><th class="l">直近</th></tr>' + sd.map(function (x, i) {
      return '<tr class="' + (x.t.isUser ? 'me' : '') + '"><td class="l">' + (i + 1) + '</td><td class="l"><span class="tm-dot" style="background:' + esc(x.t.color) + '"></span>' + esc(x.t.short) + '</td><td>' + x.W + '</td><td>' + x.L + '</td><td>' + x.T + '</td><td>' + x.pct.toFixed(3).replace(/^0/, '') + '</td><td>' + (i === 0 ? '-' : x.gb.toFixed(1)) + '</td><td class="l"><span class="form">' + x.hist.map(function (h) { return '<i class="' + h + '"></i>'; }).join('') + '</span></td></tr>';
    }).join('') + '</table></div>';
  }
  function seasonDoneHtml() {
    const w = W(), st = w.season;
    const s = st.series;
    const champ = s && s.champ ? team(s.champ) : null;
    const aw = st.awards || { list: [], best9: [] };
    const P = function (id) { return w.players[id] || { name: '-' }; };
    return '<section class="hero"><div class="eyebrow">' + st.year + ' CHAMPION</div><h1>' + esc(champ ? champ.name : '-') + '</h1><p>優勝決定シリーズ ' + (s ? esc(team(s.a).short) + ' ' + s.wa + ' - ' + s.wb + ' ' + esc(team(s.b).short) : '') + '　リーグ1位：' + esc(team(st.regularChamp).name) + '</p></section>' +
      '<div class="grid2"><section class="panel"><h3 style="margin-bottom:8px">タイトル</h3><div class="tbl-wrap"><table class="tbl">' + aw.list.map(function (a) { return '<tr class="click' + (team(a.tid).isUser ? ' me' : '') + '" data-act="player" data-id="' + a.pid + '"><td class="l">' + esc(a.title) + '</td><td class="l">' + esc(P(a.pid).name) + ' <span class="small muted">' + esc(team(a.tid).short) + '</span></td><td>' + esc(a.val) + '</td></tr>'; }).join('') + '</table></div></section>' +
      '<section class="panel"><h3 style="margin-bottom:8px">ベストナイン</h3><div class="tbl-wrap"><table class="tbl">' + aw.best9.map(function (a) { return '<tr class="click' + (team(a.tid).isUser ? ' me' : '') + '" data-act="player" data-id="' + a.pid + '"><td class="l">' + DS.POS[a.pos].n + '</td><td class="l">' + esc(P(a.pid).name) + ' <span class="small muted">' + esc(team(a.tid).short) + '</span></td></tr>'; }).join('') + '</table></div></section></div>';
  }

  App.views.pennant = function () {
    const w = W(), pb = App.pb;
    let main = '';
    if (w.season.phase === 'done') main = seasonDoneHtml();
    else if (pb) main = '<div id="sb-box">' + scoreboardHtml(pb) + '</div>';
    else main = previewHtml();
    const pbp = pb ? '<div class="pbp" id="pbp">' + pb.log.join('') + '</div>' : '<div class="empty">試合が始まると、ここに実況が流れます</div>';
    return '<div class="stack">' + headerHtml() + '<div id="pen-main" class="stack">' + main + '</div>' + controlsHtml() +
      '<div class="grid2 wide-l"><section class="panel"><div class="panel-h"><h3>実況</h3>' + finalBoxBtn(pb) + '</div>' + pbp + '</section>' +
      '<section class="panel" id="pen-side">' + sideHtml() + '</section></div></div>';
  };
  function updateLive(ev) {
    const pb = App.pb;
    const sb = $('#sb-box'); if (sb) sb.innerHTML = scoreboardHtml(pb);
    const log = $('#pbp');
    if (log && ev.text) log.insertAdjacentHTML('afterbegin', lineHtml(ev));
    if (log && log.children.length > 220) log.lastElementChild.remove();
    const every = PS.speed === 'turbo' ? 6 : 1;
    if (pb.tick % every === 0 && (PS.tab === 'lead' || PS.tab === 'mine')) { const side = $('#pen-side'); if (side) side.innerHTML = sideHtml(); }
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
  A.penBox = function () {
    const pb = App.pb; if (!pb) return;
    const w = W(), res = pb.results[pb.fi];
    const order = [];
    res.events.forEach(function (ev) { if (ev.bat && order.indexOf(ev.bat) < 0) order.push(ev.bat); });
    let h = '';
    [0, 1].forEach(function (si) {
      const tid = si === 0 ? res.away : res.home;
      const tm = team(tid);
      h += '<h3 style="margin:10px 0 6px"><span class="tm-dot" style="background:' + esc(tm.color) + '"></span>' + esc(tm.name) + '　' + res.score[si] + '点</h3><div class="tbl-wrap"><table class="tbl"><tr><th class="l">打者</th><th>打数</th><th>安打</th><th>本</th><th>打点</th><th>四死</th><th>三振</th></tr>';
      order.forEach(function (pid) {
        const t = L.teamOfPlayer(w, pid); if (!t || t.id !== tid) return;
        const b = pb.box[pid] || {};
        h += '<tr><td class="l">' + esc(w.players[pid].name) + '</td><td>' + (b.AB || 0) + '</td><td>' + (b.H || 0) + '</td><td>' + (b.HR || 0) + '</td><td>' + (b.RBI || 0) + '</td><td>' + ((b.BB || 0) + (b.HBP || 0)) + '</td><td>' + (b.SO || 0) + '</td></tr>';
      });
      h += '</table></div><div class="tbl-wrap"><table class="tbl"><tr><th class="l">投手</th><th>回</th><th>球数</th><th>安打</th><th>三振</th><th>四死</th><th>失点</th><th>自責</th></tr>';
      res.used.filter(function (u) { return u.team === tid; }).forEach(function (u) {
        const b = pb.box[u.pid] || {};
        const mark = res.dec.W === u.pid ? '（勝）' : res.dec.L === u.pid ? '（敗）' : res.dec.S === u.pid ? '（S）' : res.dec.H.indexOf(u.pid) >= 0 ? '（H）' : '';
        h += '<tr><td class="l">' + esc(w.players[u.pid].name) + mark + '</td><td>' + DS.fmtIPja(b.OUT || 0) + '</td><td>' + (b.NP || 0) + '</td><td>' + (b.pH || 0) + '</td><td>' + (b.pSO || 0) + '</td><td>' + (b.pBB || 0) + '</td><td>' + (b.pR || 0) + '</td><td>' + (b.ER || 0) + '</td></tr>';
      });
      h += '</table></div>';
    });
    App.modal(h, { title: esc(team(res.away).short) + ' ' + res.score[0] + ' - ' + res.score[1] + ' ' + esc(team(res.home).short) });
  };
})(window);
