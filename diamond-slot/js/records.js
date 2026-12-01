/* =========================================================
   記録室：歴代シーズン記録・通算記録・球団別の優勝回数
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, L = G.DS_LEAGUE, App = G.App, A = App.actions;
  const esc = DS.esc;
  const CAREER = {
    B: [['HR', '本塁打'], ['H', '安打'], ['RBI', '打点'], ['SB', '盗塁']],
    P: [['W', '勝利'], ['pSO', '奪三振'], ['SV', 'セーブ'], ['HLD', 'ホールド']]
  };

  function fmt(k, v) {
    if (k === 'avg') return DS.fmtAvg(Math.round(v * 1000), 1000);
    if (k === 'era') return Number(v).toFixed(2);
    return v;
  }
  function face(pid) {
    const p = pid && App.world.players[pid];
    return p ? '<span class="rec-ava">' + App.avatar(p) + '</span>' : '<span class="rec-ava none">OB</span>';
  }
  function row(i, e, k, sub) {
    const ut = App.userTeam();
    const exists = e.pid && App.world.players[e.pid];
    const nm = exists ? '<button class="rec-nm" data-act="player" data-id="' + e.pid + '">' + esc(e.name) + '</button>' : '<span class="rec-nm">' + esc(e.name) + '</span>';
    return '<li class="' + (e.tid === ut.id ? 'mine' : '') + (e.live ? ' live' : '') + '"><span class="rec-i">' + (i + 1) + '</span>' + face(e.pid) +
      '<span class="rec-who">' + nm + '<span class="small muted">' + sub + '</span></span><b class="rec-v num">' + fmt(k, e.v) + '</b></li>';
  }
  function box(title, list, k, subOf) {
    return '<div class="lead-box rec-box"><h4>' + title + '</h4><ol class="rec-list">' +
      (list.length ? list.map(function (e, i) { return row(i, e, k, subOf(e)); }).join('') : '<li class="muted small">まだ記録がありません</li>') + '</ol></div>';
  }

  App.recordsHtml = function () {
    const w = App.world, sv = App.sub.vault;
    const t = sv.recT || 'B';
    const R = (w.records && w.records.season) || {};
    const live = L.seasonEntries(w);
    Object.keys(live).forEach(function (k) { live[k].forEach(function (e) { e.live = true; }); });
    let h = '<div class="row" style="justify-content:space-between"><div class="seg"><button class="' + (t === 'B' ? 'on' : '') + '" data-act="recT" data-v="B">打者</button><button class="' + (t === 'P' ? 'on' : '') + '" data-act="recT" data-v="P">投手</button></div>' +
      '<span class="small muted">自軍の選手は色付き、今季の成績は「今季」で表示</span></div>';

    // 歴代シーズン記録
    h += '<section class="panel"><div class="panel-h"><h3>シーズン記録　歴代トップ5</h3><span class="small muted">打率・防御率は規定到達者のみ</span></div><div class="rec-grid">' +
      L.REC_CATS[t].map(function (c) {
        const list = L.mergeTop(R[c[0]], live[c[0]], c[0], 5);
        return box(c[1], list, c[0], function (e) { return esc(e.team) + '・' + e.y + '年' + (e.live ? ' <span class="tag succ">今季</span>' : ''); });
      }).join('') + '</div></section>';

    // 通算記録
    const pool = [];
    Object.keys(w.players).forEach(function (id) {
      const p = w.players[id]; if (p.type !== t) return;
      const tot = L.careerSum(p);
      const cur = w.season.stats[id];
      if (cur) Object.keys(cur).forEach(function (k) { tot[k] = (tot[k] || 0) + cur[k]; });
      const tm = L.teamOfPlayer(w, id);
      pool.push({ pid: id, name: p.name, tid: tm ? tm.id : null, team: tm ? tm.short : '名鑑', s: tot, yrs: (p.career || []).length + (cur ? 1 : 0) });
    });
    ((w.records && w.records.retired) || []).forEach(function (r) { if (r.type === t) pool.push({ pid: null, name: r.name, tid: r.tid, team: r.team, s: r.s, ret: r.y }); });
    h += '<section class="panel"><div class="panel-h"><h3>通算記録　トップ5</h3><span class="small muted">現役と引退選手（今季の途中成績も含む）</span></div><div class="rec-grid">' +
      CAREER[t].map(function (c) {
        const k = c[0];
        const list = pool.filter(function (e) { return (e.s[k] || 0) > 0; }).sort(function (a, b) { return b.s[k] - a.s[k]; }).slice(0, 5).map(function (e) { return Object.assign({}, e, { v: e.s[k] }); });
        return box(c[1], list, k, function (e) { return esc(e.team) + (e.ret ? '・' + e.ret + '年引退' : '・現役'); });
      }).join('') + '</div></section>';

    // 球団別 優勝回数
    const cnt = {};
    w.teams.forEach(function (tm) { cnt[tm.id] = { c: 0, r: 0 }; });
    w.history.forEach(function (x) { if (x.champ && cnt[x.champ]) cnt[x.champ].c++; if (x.regular && cnt[x.regular]) cnt[x.regular].r++; });
    const teams = w.teams.slice().sort(function (a, b) { return (cnt[b.id].c - cnt[a.id].c) || (cnt[b.id].r - cnt[a.id].r); });
    h += '<section class="panel"><div class="panel-h"><h3>球団別　優勝回数</h3><span class="small muted">' + (w.history.length ? w.history.length + 'シーズン' : 'シーズンを終えると記録されます') + '</span></div>' +
      '<div class="tbl-wrap"><table class="tbl"><tr><th class="l">球団</th><th>日本一</th><th>リーグ1位</th><th class="l">直近の優勝</th></tr>' +
      teams.map(function (tm) {
        const last = w.history.slice().reverse().find(function (x) { return x.champ === tm.id; });
        return '<tr class="' + (tm.isUser ? 'me' : '') + '"><td class="l">' + App.teamMark(tm) + esc(tm.name) + '</td><td>' + cnt[tm.id].c + '</td><td>' + cnt[tm.id].r + '</td><td class="l">' + (last ? last.year + '年' : '-') + '</td></tr>';
      }).join('') + '</table></div></section>';
    return '<div class="stack">' + h + '</div>';
  };
  A.recT = function (el) { App.sub.vault.recT = el.dataset.v; App.render(); };
})(window);
