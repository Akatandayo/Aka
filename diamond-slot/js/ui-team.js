/* =========================================================
   UI：チーム編成（オーダー・投手陣・登録選手）
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, L = G.DS_LEAGUE, App = G.App, A = App.actions;
  const esc = DS.esc;
  const ST = App.sub.team;

  function P(id) { return App.world.players[id]; }
  function injTag(id) { const d = App.world.season.inj[id]; return d > 0 ? ' <span class="tag inj">故障' + d + '日</span>' : ''; }
  function fatTag(id) {
    const f = App.world.season.fat[id] || 0;
    if (f >= 45) return ' <span class="tag" title="疲労">疲労大</span>';
    if (f > 18) return ' <span class="tag" title="疲労">疲労</span>';
    return '';
  }
  function batCells(p) {
    const s = App.world.season.stats[p.id] || {};
    return '<td>' + p.traj + '</td><td>' + App.rk(p.meet) + '</td><td>' + App.rk(p.power) + '</td><td>' + App.rk(p.speed) + '</td><td>' + App.rk(p.arm) + '</td><td>' + App.rk(p.field) + '</td><td>' + App.rk(p.catch) + '</td>' +
      '<td>' + App.rk(DS.overall(p)) + '<span class="small muted"> ' + DS.overall(p) + '</span></td><td>' + DS.fmtAvg(s.H || 0, s.AB || 0) + '</td><td>' + (s.HR || 0) + '</td><td>' + (s.RBI || 0) + '</td>';
  }
  const BAT_HEAD = '<th>弾</th><th>ミ</th><th>パ</th><th>走</th><th>肩</th><th>守</th><th>捕</th><th>総合</th><th>打率</th><th>本</th><th>点</th>';
  function nameCell(p, extra) {
    return '<td class="l"><button class="ab" style="background:none;padding:0;color:var(--chalk);font-weight:700" data-act="player" data-id="' + p.id + '"><span class="mini-ava">' + App.avatar(p) + '</span>' + esc(p.name) + '</button> <span class="small muted">' + p.num + ' ' + DS.handStr(p) + '</span>' + (p.origin === 'success' || p.origin === 'import' ? ' <span class="tag succ">育成</span>' : '') + injTag(p.id) + (extra || '') + '</td>';
  }

  function orderTab() {
    const w = App.world, t = App.userTeam();
    L.validateTeam(w, t);
    const sel = ST.sel;
    const inLine = new Set(t.lineup.map(function (e) { return e.pid; }));
    const bench = t.roster.map(P).filter(function (p) { return p.type === 'B' && !inLine.has(p.id); });
    const posOpts = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];
    let html = '<p class="small muted" style="margin:0 0 8px">行をタップして選択 → 別の打順をタップで打順を入れ替え。控えをタップすると、選んだ打順の選手と交代します。' + (w.season.dh ? '' : '<br>今季はDHなし：DHの選手は出場せず、投手が9番に入ります。') + '</p>';
    html += '<div class="tbl-wrap"><table class="tbl"><tr><th class="l">順</th><th class="l">守備</th><th class="l">選手</th><th>調</th>' + BAT_HEAD + '</tr>';
    t.lineup.forEach(function (e, i) {
      const p = P(e.pid);
      const isSel = sel && sel.k === 'L' && sel.i === i;
      const fit = DS.canPlay(p, e.pos) || e.pos === 'DH' ? '' : ' <span class="tag" title="本職でない守備位置">適性外</span>';
      html += '<tr class="click' + (isSel ? ' sel' : '') + '" data-act="lineSel" data-i="' + i + '"><td class="l">' + (i + 1) + '</td><td class="l"><select data-change="posChange" data-i="' + i + '" aria-label="' + (i + 1) + '番の守備位置" onclick="event.stopPropagation()">' +
        posOpts.map(function (ps) { return '<option value="' + ps + '"' + (ps === e.pos ? ' selected' : '') + '>' + DS.POS[ps].s + '</option>'; }).join('') + '</select></td>' + nameCell(p, fit) + '<td>' + App.condHtml(p.cond) + '</td>' + batCells(p) + '</tr>';
    });
    html += '</table></div>';
    html += '<h3 style="margin:14px 0 6px">控え野手（' + bench.length + '）</h3><div class="tbl-wrap"><table class="tbl"><tr><th class="l">本職</th><th class="l">選手</th><th>調</th>' + BAT_HEAD + '</tr>';
    bench.forEach(function (p) {
      const isSel = sel && sel.k === 'B' && sel.id === p.id;
      html += '<tr class="click' + (isSel ? ' sel' : '') + '" data-act="benchSel" data-id="' + p.id + '"><td class="l">' + DS.POS[p.pos].s + (p.sub.length ? '<span class="small muted">/' + p.sub.map(function (s) { return DS.POS[s].s; }).join('') + '</span>' : '') + '</td>' + nameCell(p) + '<td>' + App.condHtml(p.cond) + '</td>' + batCells(p) + '</tr>';
    });
    if (!bench.length) html += '<tr><td class="l" colspan="14"><span class="muted">控えはいません</span></td></tr>';
    return html + '</table></div>';
  }

  function pitchTab() {
    const w = App.world, t = App.userTeam();
    L.validateTeam(w, t);
    const sel = ST.sel;
    function row(label, id, slot) {
      const isSel = sel && sel.k === 'P' && sel.slot === slot;
      if (!id) return '<tr class="click' + (isSel ? ' sel' : '') + '" data-act="pitSel" data-slot="' + slot + '"><td class="l">' + label + '</td><td class="l muted" colspan="9">（空き）</td></tr>';
      const p = P(id); const s = w.season.stats[id] || {};
      return '<tr class="click' + (isSel ? ' sel' : '') + '" data-act="pitSel" data-slot="' + slot + '"><td class="l">' + label + '</td>' + nameCell(p, fatTag(id)) + '<td>' + App.condHtml(p.cond) + '</td><td>' + p.velo + '</td><td>' + App.rk(p.ctrl) + '</td><td>' + App.rk(p.stam) + '</td><td>' + DS.breakSum(p) + '</td><td>' + App.rk(DS.overall(p)) + '<span class="small muted"> ' + DS.overall(p) + '</span></td>' +
        '<td>' + (s.W || 0) + '-' + (s.L || 0) + (s.SV ? ' ' + s.SV + 'S' : '') + (s.HLD ? ' ' + s.HLD + 'H' : '') + '</td><td>' + DS.fmtERA(s.ER || 0, s.OUT || 0) + '</td></tr>';
    }
    const head = '<tr><th class="l">役割</th><th class="l">選手</th><th>調</th><th>球速</th><th>コ</th><th>ス</th><th>変</th><th>総合</th><th>成績</th><th>防御率</th></tr>';
    let html = '<p class="small muted" style="margin:0 0 8px">行をタップして選択 → 別の行をタップで役割を入れ替え。先発は5〜6人、疲労が抜けた順に登板します。</p>';
    html += '<div class="tbl-wrap"><table class="tbl">' + head;
    for (let i = 0; i < 6; i++) html += row('先発' + (i + 1), t.rotation[i], 'r' + i);
    html += row('抑え', t.closer, 'c');
    t.bullpen.forEach(function (id, i) { html += row('中継ぎ', id, 'b' + i); });
    html += row('中継ぎ', null, 'b' + t.bullpen.length);
    return html + '</table></div>';
  }

  function rosterTab() {
    const w = App.world, t = App.userTeam();
    const c = L.rosterCounts(w, t);
    const list = t.roster.map(P).sort(function (a, b) { return a.type === b.type ? DS.overall(b) - DS.overall(a) : a.type === 'P' ? 1 : -1; });
    let html = '<div class="mini" style="margin-bottom:8px"><span>野手 <b>' + c.b + '</b></span><span>投手 <b>' + c.p + '</b></span><span>合計 <b>' + c.n + '</b> / ' + L.ROSTER_MAX + '</span></div>';
    html += '<div class="tbl-wrap"><table class="tbl"><tr><th class="l">位置</th><th class="l">選手</th><th>総合</th><th class="l">特能</th><th></th></tr>';
    list.forEach(function (p) {
      const golds = p.sp.filter(function (id) { return G.DS_ABIL.ABIL[id].k === 'g'; }).length;
      html += '<tr><td class="l">' + DS.POS[p.pos].s + '</td>' + nameCell(p) + '<td>' + App.rk(DS.overall(p)) + '<span class="small muted"> ' + DS.overall(p) + '</span></td><td class="l small">' + (golds ? '<span style="color:var(--gold)">金' + golds + '</span> ' : '') + p.sp.length + '個</td><td><button class="btn small" data-act="teamRemove" data-id="' + p.id + '">' + (p.origin === 'success' || p.origin === 'import' ? '名鑑へ' : '自由契約') + '</button></td></tr>';
    });
    html += '</table></div>';
    const vault = w.vault.map(P).filter(Boolean).sort(function (a, b) { return DS.overall(b) - DS.overall(a); });
    html += '<h3 style="margin:16px 0 6px">名鑑の選手（登録できます）</h3>';
    if (!vault.length) html += '<div class="empty">名鑑に選手がいません。サクセスで育成しよう<br><button class="btn primary" style="margin-top:10px" data-act="go" data-v="success">サクセスへ</button></div>';
    else {
      html += '<div class="tbl-wrap"><table class="tbl"><tr><th class="l">位置</th><th class="l">選手</th><th>総合</th><th class="l">特能</th><th></th></tr>';
      vault.forEach(function (p) {
        html += '<tr><td class="l">' + DS.POS[p.pos].s + '</td>' + nameCell(p) + '<td>' + App.rk(DS.overall(p)) + '<span class="small muted"> ' + DS.overall(p) + '</span></td><td class="l small">' + p.sp.length + '個</td><td><button class="btn small primary" data-act="vaultAdd" data-id="' + p.id + '">登録</button></td></tr>';
      });
      html += '</table></div>';
    }
    html += '<p class="small muted">枠が足りないときは、控えの選手を自由契約にするか名鑑へ移してから登録してください。野手は10人以上、投手は9人以上が必要です。</p>';
    return html;
  }

  App.views.team = function () {
    const t = App.userTeam();
    const tabs = [['order', 'オーダー'], ['pitch', '投手陣'], ['roster', '登録選手']];
    const body = ST.tab === 'pitch' ? pitchTab() : ST.tab === 'roster' ? rosterTab() : orderTab();
    return '<div class="stack"><div class="panel-h" style="margin:0"><h2>' + App.teamMark(t) + esc(t.name) + '</h2>' +
      '<div class="row" style="gap:6px">' + (ST.tab !== 'roster' ? '<button class="btn small" data-act="autoArr">おまかせ編成</button>' : '') + '<button class="btn small" data-act="saveTeamNow" title="対戦で使えるように、いまのチームを保存">チームを保存</button></div></div>' +
      '<div class="tabs">' + tabs.map(function (x) { return '<button class="' + (ST.tab === x[0] ? 'on' : '') + '" data-act="ttab" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<section class="panel">' + body + '</section></div>';
  };
  A.ttab = function (el) { ST.tab = el.dataset.v; ST.sel = null; App.render(); };
  A.autoArr = function () {
    L.autoArrange(App.world, App.userTeam());
    ST.sel = null; App.save(); App.render(); App.toast('おまかせで編成しました');
  };
  A.lineSel = function (el) {
    const t = App.userTeam(); const i = Number(el.dataset.i);
    const sel = ST.sel;
    if (!sel) { ST.sel = { k: 'L', i: i }; }
    else if (sel.k === 'L') {
      if (sel.i !== i) { const tmp = t.lineup[sel.i]; t.lineup[sel.i] = t.lineup[i]; t.lineup[i] = tmp; App.save(); }
      ST.sel = null;
    } else if (sel.k === 'B') {
      t.lineup[i].pid = sel.id; ST.sel = null; App.save();
    }
    App.render();
  };
  A.benchSel = function (el) {
    const t = App.userTeam(); const id = el.dataset.id;
    const sel = ST.sel;
    if (sel && sel.k === 'L') { t.lineup[sel.i].pid = id; ST.sel = null; App.save(); }
    else ST.sel = (sel && sel.k === 'B' && sel.id === id) ? null : { k: 'B', id: id };
    App.render();
  };
  A.posChange = function (el) {
    const t = App.userTeam(); const i = Number(el.dataset.i); const np = el.value;
    const old = t.lineup[i].pos;
    const j = t.lineup.findIndex(function (e, k) { return k !== i && e.pos === np; });
    if (j >= 0) t.lineup[j].pos = old;
    t.lineup[i].pos = np;
    App.save(); App.render();
  };
  function slotGet(t, slot) {
    if (slot === 'c') return t.closer;
    const n = Number(slot.slice(1));
    return slot.charAt(0) === 'r' ? t.rotation[n] : t.bullpen[n];
  }
  function slotSet(t, slot, id) {
    if (slot === 'c') { t.closer = id || null; return; }
    const n = Number(slot.slice(1));
    const arr = slot.charAt(0) === 'r' ? t.rotation : t.bullpen;
    if (id) { if (n >= arr.length) arr.push(id); else arr[n] = id; }
    else arr[n] = null;
  }
  A.pitSel = function (el) {
    const t = App.userTeam(); const slot = el.dataset.slot;
    const sel = ST.sel;
    if (!sel || sel.k !== 'P') {
      if (!slotGet(t, slot)) return;
      ST.sel = { k: 'P', slot: slot };
    } else {
      if (sel.slot !== slot) {
        const backup = { rot: t.rotation.slice(), bull: t.bullpen.slice(), closer: t.closer };
        const a = slotGet(t, sel.slot), b = slotGet(t, slot);
        slotSet(t, sel.slot, b); slotSet(t, slot, a);
        t.rotation = t.rotation.filter(Boolean); t.bullpen = t.bullpen.filter(Boolean);
        if (t.rotation.length < 4) {
          t.rotation = backup.rot; t.bullpen = backup.bull; t.closer = backup.closer;
          App.toast('先発は4人以上必要です');
        }
        App.save();
      }
      ST.sel = null;
    }
    App.render();
  };
  App.onLeave.team = function () { ST.sel = null; };
})(window);
