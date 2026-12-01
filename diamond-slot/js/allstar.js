/* =========================================================
   オールスター戦：シーズンの折り返しに、6球団の選手が紅組・白組に分かれて対戦
   ・自軍は紅組。ほかの球団は順位で交互に振り分ける
   ・観戦は対戦モードの観戦画面を使う。結果だけにもできる
   ・ペナントの成績には入らない。MVPは選手のタイトルとニュースに残る
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, L = G.DS_LEAGUE, EN = G.DS_ENGINE, App = G.App, A = App.actions, FX = G.FX;
  const esc = DS.esc;
  const T = App.teams;
  const AS = App.allStar = {};
  const RED = { id: 'as-red', name: 'オールスター紅組', short: '紅', color: '#e4572e' };
  const WHITE = { id: 'as-white', name: 'オールスター白組', short: '白', color: '#9aa9b4' };

  AS.pending = function (w) {
    w = w || App.world;
    const st = w && w.season;
    return !!(st && st.phase === 'regular' && st.games >= 30 && st.day >= Math.floor(st.games / 2) && !st.allStar);
  };
  function byOv(a, b) { return DS.overall(b) - DS.overall(a); }
  function split(w) {
    const ut = App.userTeam();
    const others = L.standings(w).map(function (x) { return x.t; }).filter(function (t) { return !t.isUser; });
    return [[ut, others[1], others[3]].filter(Boolean), [others[0], others[2], others[4]].filter(Boolean)];
  }
  // 人気投票のかわりに、守備位置ごとのいちばん良い選手＋総合力の高い選手を選ぶ
  function pick(w, teams) {
    const ps = [];
    teams.forEach(function (t) { t.roster.forEach(function (id) { const p = w.players[id]; if (p && !(w.season.inj[id] > 0)) ps.push(p); }); });
    const bats = ps.filter(function (p) { return p.type === 'B'; }).sort(byOv);
    const chosen = {}, out = [];
    ['C', 'SS', '2B', 'CF', '3B', 'RF', 'LF', '1B'].forEach(function (pos) {
      const p = bats.find(function (q) { return !chosen[q.id] && DS.canPlay(q, pos); });
      if (p) { chosen[p.id] = 1; out.push(p); }
    });
    bats.forEach(function (p) { if (out.length < 15 && !chosen[p.id]) { chosen[p.id] = 1; out.push(p); } });
    const pits = ps.filter(function (p) { return p.type === 'P'; });
    const sps = pits.filter(function (p) { return p.pos === 'SP'; }).sort(byOv).slice(0, 4);
    const rps = pits.filter(function (p) { return p.pos !== 'SP'; }).sort(byOv).slice(0, 6);
    return out.concat(sps, rps);
  }
  AS.squads = function (w) {
    w = w || App.world;
    const sp = split(w);
    return [T.customSnap(RED.id, RED.name, RED.short, RED.color, pick(w, sp[0])), T.customSnap(WHITE.id, WHITE.name, WHITE.short, WHITE.color, pick(w, sp[1]))];
  };
  function value(b) {
    let v = 0;
    if (b.PA) v += (b.H || 0) * 1.2 + (b.HR || 0) * 3 + (b.RBI || 0) * 1.6 + (b.SB || 0) * 0.6 + (b.BB || 0) * 0.3;
    if (b.pG) v += (b.OUT || 0) / 3 * 0.55 + (b.pSO || 0) * 0.2 - (b.pR || 0) * 0.9 + (b.W || 0) * 2.5 + (b.SV || 0) * 1.5;
    return v;
  }
  // 結果を記録（rs = [紅組, 白組]）
  function record(w, rs, mvpId, line) {
    const st = w.season;
    const p = mvpId && w.players[mvpId];
    const t = p ? L.teamOfPlayer(w, p.id) : null;
    st.allStar = { day: st.day, rs: rs, mvp: p ? p.id : null };
    if (p) { p.titles = p.titles || []; p.titles.push(st.year + ' オールスターMVP'); }
    const head = rs[0] === rs[1] ? '引き分け' : (rs[0] > rs[1] ? '紅組' : '白組') + 'の勝ち';
    const txt = 'オールスター戦は' + head + '（紅 ' + rs[0] + '-' + rs[1] + ' 白）' + (p ? '。MVPは' + p.name + '（' + (t ? t.short : '') + '）' + (line ? ' ' + line : '') : '');
    st.news = st.news || [];
    st.news.unshift({ d: st.day, ph: 'regular', t: txt, big: true, tid: t ? t.id : null, pid: p ? p.id : null });
    if (st.news.length > 120) st.news.length = 120;
    App.save();
    return { text: txt, mvp: p, team: t };
  }
  // 見ずに結果だけ
  AS.quick = function () {
    const w = App.world;
    if (!AS.pending(w)) return null;
    const sq = AS.squads(w);
    const ma = T.matchTeam(sq[0], 'a'), mb = T.matchTeam(sq[1], 'b');
    const away = T.side(mb, 0), home = T.side(ma, 0); // 紅組が後攻
    const res = EN.simulateGame({ away: away, home: home, dh: true, maxInn: 9 });
    const teamOf = Object.assign({}, ma.teamOf, mb.teamOf);
    const winTid = res.winner === 0 ? mb.team.id : ma.team.id;
    let best = null, bv = -1e9;
    Object.keys(res.box).forEach(function (pid) { if (teamOf[pid] !== winTid) return; const v = value(res.box[pid]); if (v > bv) { bv = v; best = pid; } });
    const clone = best && (ma.players[best] || mb.players[best]);
    return record(w, [res.score[1], res.score[0]], clone ? clone._orig : null, '');
  };
  function announce(r) {
    if (!r) return;
    App.toast(r.text);
    if (FX && App.view === 'pennant') FX.cutin('オールスター戦', { theme: 'rainbow', dur: 1700, sub: r.text.replace(/^オールスター戦は/, ''), face: r.mvp ? App.avatar(r.mvp) : '', sound: 'cheer' });
  }
  AS.quickAnnounce = function () { const r = AS.quick(); announce(r); return r; };

  /* ---------------- ペナント画面のお知らせ ---------------- */
  AS.panelHtml = function () {
    const w = App.world;
    if (!AS.pending(w)) return '';
    const sp = split(w), sq = AS.squads(w);
    const side = function (s, teams, cls) {
      const top = s.players.slice().sort(byOv).slice(0, 6);
      return '<div class="as-t ' + cls + '"><b>' + esc(s.name.replace('オールスター', '')) + '</b><span class="small muted">' + esc(teams.map(function (t) { return t.short; }).join('・')) + '</span>' +
        '<span class="vs-faces">' + top.map(function (p) { return '<span class="mini-ava" title="' + esc(p.name) + '">' + App.avatar(p) + '</span>'; }).join('') + '</span></div>';
    };
    return '<section class="panel as-panel"><div class="as-head"><span class="eyebrow">ALL-STAR GAME</span><h3>' + w.season.year + ' オールスター戦</h3>' +
      '<p class="small muted" style="margin:0">シーズン折り返し！ 6球団の選手が紅組と白組に分かれて夢の対決。ペナントの成績には入りませんが、MVPは選手のタイトルに残ります。</p></div>' +
      '<div class="as-teams">' + side(sq[0], sp[0], 'red') + '<div class="vs-x"><span class="led">VS</span></div>' + side(sq[1], sp[1], 'white') + '</div>' +
      '<div class="row"><button class="btn primary" data-act="asWatch">観戦する</button><button class="btn" data-act="asQuick">結果だけ見る</button><span class="small muted">見ないで次の試合へ進むと、結果だけ記録されます</span></div></section>';
  };
  A.asWatch = function () {
    const w = App.world;
    if (!AS.pending(w)) return;
    const sq = AS.squads(w);
    if (FX) FX.play('fanfare');
    App.vsPlaySpecial({
      sa: sq[0], sb: sq[1], n: 1, dh: true, maxInn: 9, title: w.season.year + ' オールスター戦',
      special: {
        onDone: function (S) {
          const g = S.games[0];
          const mvp = S.mvp && S.mvp.p;
          const r = record(App.world, [g.sa, g.sb], mvp ? mvp._orig : null, S.mvp ? S.mvp.line : '');
          App.toast(r.text);
        }
      }
    });
  };
  A.asQuick = function () { const r = AS.quick(); if (r) { App.render(); announce(r); } };
})(window);
