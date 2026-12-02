/* =========================================================
   UI：対戦（保存チーム・友だちのチーム・オンラインのチームと対戦）
   ・観戦はペナントと同じ部品（スコアボード・球場・実況・演出）を使う
   ・対戦の成績はペナントの成績には入らない
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, L = G.DS_LEAGUE, EN = G.DS_ENGINE, App = G.App, A = App.actions, FX = G.FX;
  const esc = DS.esc, $ = App.$;
  const K = App.gameKit, T = App.teams, LB = T.lobby, PS = K.PS;
  const VS = App.sub.vs = { tab: 'play', a: 'cur', b: null, n: 1, dh: true, auto: false };
  const FORMATS = [[1, '1試合'], [3, '3番勝負'], [5, '5番勝負'], [7, '7番勝負']];
  const LOG_KEY = 'diamondSlot.vslog.v1';
  const mem = {};     // オンラインから読み込んだチーム（保存はしない）
  let SER = null;     // 進行中の対戦
  let persistOk = null;

  /* ---------------- チームの参照 ---------------- */
  // 'cur' いまの自軍 / 'cpu:<tid>' ライバル球団 / 'sv:<id>' 保存チーム / 'lb:<uid>/<key>' オンライン
  function snapOf(ref) {
    const w = App.world;
    if (!ref || !w) return null;
    if (ref === 'cur') return T.liveSnap(App.userTeam());
    if (ref.indexOf('cpu:') === 0) { const t = L.teamById(w, ref.slice(4)); return t && !t.isUser ? T.liveSnap(t) : null; }
    if (ref.indexOf('sv:') === 0) return T.get(ref.slice(3));
    if (ref.indexOf('lb:') === 0) return mem[ref] || null;
    return null;
  }
  function recText(r) { return r ? r.W + '勝' + r.L + '敗' + (r.T ? r.T + '分' : '') : ''; }
  function originText(ref, s) {
    if (ref === 'cur') return 'いまの自軍・' + s.year + '年 ' + recText(s.rec);
    if (ref && ref.indexOf('cpu:') === 0) return '今季のライバル球団（練習相手）';
    if (s.origin === 'lobby' || (ref && ref.indexOf('lb:') === 0)) return 'オンラインのチーム';
    if (s.origin === 'code') return '友だちのチーム';
    return '保存チーム・' + s.year + '年 ' + recText(s.rec);
  }
  function emblem(s, cls) {
    const u = T.logoUrl(s);
    return u ? '<img class="emb' + (cls ? ' ' + cls : '') + '" src="' + u + '" alt="">' : '<span class="emb' + (cls ? ' ' + cls : '') + '" style="--tc:' + esc(s.color) + '">' + esc(s.short.charAt(0)) + '</span>';
  }
  function faceOf(s, p) { return App.avatar(p, { photo: T.photoUrl(s, p.id), color: s.color, mark: s.short.charAt(0) }); }
  function faces(s, sm, n) { return '<span class="vs-faces">' + sm.stars.slice(0, n || 5).map(function (p) { return '<span class="mini-ava" title="' + esc(p.name) + '">' + faceOf(s, p) + '</span>'; }).join('') + '</span>'; }

  /* ---------------- 対戦の記録（このブラウザ） ---------------- */
  function readLog() { try { const a = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function writeLog(a) { try { localStorage.setItem(LOG_KEY, JSON.stringify(a.slice(0, 30))); } catch (e) { /* noop */ } }
  function recordOfSaved(id) {
    const r = { W: 0, L: 0, T: 0 };
    readLog().forEach(function (x) {
      const asA = x.ra === 'sv:' + id, asB = x.rb === 'sv:' + id;
      if (!asA && !asB) return;
      if (x.win === 't') r.T++; else if ((x.win === 'a') === asA) r.W++; else r.L++;
    });
    return r;
  }

  /* =========================================================
     メニュー画面
     ========================================================= */
  App.views.versus = function () {
    if (!T.loaded) {
      if (!T._p) T._p = T.load().then(function () { if (App.view === 'versus') App.render(); });
      return '<div class="stack"><section class="panel"><div class="empty">保存チームを読み込んでいます…</div></section></div>';
    }
    if (persistOk === null && App.kv) { persistOk = 'checking'; App.kv.persistent().then(function (ok) { persistOk = ok; }); }
    if (App.vpb && SER) return matchHtml();
    const tabs = [['play', '対戦する'], ['saved', '保存チーム（' + T.list.length + '）'], ['online', 'オンライン']];
    const body = VS.tab === 'saved' ? savedHtml() : VS.tab === 'online' ? onlineHtml() : playHtml();
    return '<div class="stack">' +
      '<section class="hero vs-hero"><div class="eyebrow">VERSUS</div><h1>対戦</h1><p>保存したチームや、友だちから受け取ったチームと対戦。相手の選手の写真や球団ロゴもそのまま表示されます。対戦の成績はペナントには影響しません。</p></section>' +
      '<div class="tabs">' + tabs.map(function (t) { return '<button class="' + (VS.tab === t[0] ? 'on' : '') + '" data-act="vsTab" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      body + '</div>';
  };

  /* ---------- 対戦する ---------- */
  function slotHtml(s) {
    const ref = VS[s], snap = snapOf(ref);
    const lab = s === 'a' ? 'あなたのチーム' : '相手チーム';
    if (!snap) return '<button class="vs-slot empty" data-act="vsPick" data-s="' + s + '"><span class="vs-slot-k">' + lab + '</span><span class="vs-slot-add">＋</span><span class="small muted">チームを選ぶ</span></button>';
    const sm = T.summary(snap);
    return '<button class="vs-slot" data-act="vsPick" data-s="' + s + '" style="--tc:' + esc(snap.color) + '"><span class="vs-slot-k">' + lab + '</span>' +
      emblem(snap, 'big') + '<b class="vs-slot-name">' + esc(snap.name) + '</b><span class="small muted vs-slot-sub">' + esc(ref === 'cur' ? originText(ref, snap) : (snap.label || snap.name) + '・' + originText(ref, snap)) + '</span>' +
      '<span class="vs-slot-ov">総合 ' + App.rk(sm.ov) + ' <b class="num">' + sm.ov + '</b></span>' + faces(snap, sm, 5) + '<span class="vs-slot-ch">変更</span></button>';
  }
  function bar(label, a, b, ca, cb) {
    const tot = Math.max(1, a + b);
    return '<div class="vs-row"><span class="vs-v num">' + Math.round(a) + '</span><div class="vs-bar"><i style="width:' + (a / tot * 100).toFixed(1) + '%;background:' + esc(ca) + '"></i><i style="width:' + (b / tot * 100).toFixed(1) + '%;background:' + esc(cb) + '"></i></div><span class="vs-v num">' + Math.round(b) + '</span><span class="vs-k">' + label + '</span></div>';
  }
  function compareHtml(sa, sb) {
    const x = T.summary(sa), y = T.summary(sb);
    const spA = sa.players.find(function (p) { return p.id === sa.rotation[0]; }), spB = sb.players.find(function (p) { return p.id === sb.rotation[0]; });
    const sp = function (s, p, right) {
      if (!p) return '<div></div>';
      return '<div class="vs-sp' + (right ? ' r' : '') + '"><div class="vs-ava">' + faceOf(s, p) + '</div><div><div class="small muted">第1戦の先発</div><b>' + esc(p.name) + '</b><div class="small muted">' + p.velo + 'km<br><span class="nw">コントロール' + DS.rankOf(p.ctrl) + '</span>・<span class="nw">スタミナ' + DS.rankOf(p.stam) + '</span>' + '</div></div></div>';
    };
    const ca = sa.color, cb = sb.color === sa.color ? '#9fb3a8' : sb.color;
    return '<section class="panel"><div class="panel-h"><h3>戦力比較</h3><span class="small muted">数字は各チームの平均的な強さ</span></div><div class="vscard">' +
      '<div class="vs-head">' + sp(sa, spA, false) + '<div class="vs-mid led">VS</div>' + sp(sb, spB, true) + '</div>' +
      '<div class="vs-bars">' + bar('打撃', x.pw.bat, y.pw.bat, ca, cb) + bar('投手', x.pw.pit, y.pw.pit, ca, cb) + bar('守備', x.pw.def, y.pw.def, ca, cb) + bar('走力', x.pw.spd, y.pw.spd, ca, cb) + '</div></div></section>';
  }
  function logHtml(n) {
    const log = readLog().slice(0, n || 8);
    if (!log.length) return '<div class="empty">対戦するとここに結果が残ります</div>';
    return '<div class="news">' + log.map(function (x) {
      const d = new Date(x.at || 0);
      const mark = x.win === 'a' ? '<b style="color:var(--lamp-b)">○</b>' : x.win === 'b' ? '<b style="color:var(--red)">●</b>' : '△';
      const fmt = x.n > 1 ? '（' + x.n + '番勝負 ' + x.wa + '勝' + x.wb + '敗' + (x.t ? x.t + '分' : '') + '）' : '（' + (x.sc && x.sc[0] || '') + '）';
      return '<div>' + mark + ' <span class="small muted">' + (d.getMonth() + 1) + '/' + d.getDate() + '</span> ' + esc(x.an || '') + ' vs ' + esc(x.bn || '') + ' <span class="small muted">' + esc(fmt) + (x.mvp ? '　MVP ' + esc(x.mvp) : '') + '</span></div>';
    }).join('') + '</div>';
  }
  function playHtml() {
    const sa = snapOf(VS.a), sb = snapOf(VS.b);
    const opt = function (key, val, label) { return '<button class="opt' + (VS[key] === val ? ' on' : '') + '" data-act="vsOpt" data-k="' + key + '" data-v="' + val + '">' + label + '</button>'; };
    return '<section class="panel stack">' +
      '<div class="vs-pick">' + slotHtml('a') + '<div class="vs-x"><span class="led">VS</span><button class="btn small" data-act="vsSwap" aria-label="チームを入れ替える">⇄</button></div>' + slotHtml('b') + '</div>' +
      '<div class="vs-opts"><div class="fld">形式<div class="opts">' + FORMATS.map(function (f) { return opt('n', f[0], f[1]); }).join('') + '</div></div>' +
      '<div class="fld">DH制<div class="opts">' + opt('dh', true, 'あり') + opt('dh', false, 'なし') + '</div></div></div>' +
      '<div class="row"><button class="btn primary vs-go" data-act="vsGo"' + (sa && sb ? '' : ' disabled') + '>プレイボール！</button>' +
      '<span class="small muted">' + (sa && sb ? (VS.n > 1 ? Math.floor(VS.n / 2) + 1 + '勝した方の勝ち。' : '') + '1戦目は相手の本拠地、そのあと交互に入れ替わります。' : '相手チームを選んでください。友だちのチームは「保存チーム」から読み込めます。') + '</span></div>' +
      '</section>' +
      (sa && sb ? compareHtml(sa, sb) : '') +
      '<section class="panel"><div class="panel-h"><h3>最近の対戦</h3></div>' + logHtml(8) + '</section>';
  }

  /* ---------- 保存チーム ---------- */
  function savedCard(s) {
    const sm = T.summary(s);
    const rec = recordOfSaved(s.id);
    const badge = s.origin === 'mine' ? '<span class="tag succ">自分のチーム</span>' : s.origin === 'lobby' ? '<span class="tag">オンライン</span>' : '<span class="tag">友だちのチーム</span>';
    const canPost = LB.state === 'ready' && LB.uid && LB.canWrite !== false && s.origin === 'mine';
    return '<article class="sv-card" style="--tc:' + esc(s.color) + '">' +
      '<div class="sv-top">' + emblem(s, 'mid') + '<div class="sv-t"><b>' + esc(s.label || s.name) + '</b><span class="small muted">' + esc(s.name) + '・' + s.year + '年 ' + recText(s.rec) + (s.rec && s.rec.rank ? '（' + s.rec.rank + '位）' : '') + '</span></div>' +
      '<span class="sv-ov">' + App.rk(sm.ov) + '<b class="num">' + sm.ov + '</b></span></div>' +
      '<div class="sv-mid">' + faces(s, sm, 6) + '<div class="small muted">野手 ' + App.rk(sm.bat) + ' ' + sm.bat + '　投手 ' + App.rk(sm.pit) + ' ' + sm.pit + '　写真 ' + sm.photos + '枚</div></div>' +
      '<div class="sv-foot">' + badge + (rec.W + rec.L + rec.T ? '<span class="small">対戦 ' + recText(rec) + '</span>' : '') + '<span class="small muted" style="margin-left:auto">' + (s.savedAt ? new Date(s.savedAt).toLocaleDateString('ja-JP') : '') + '</span></div>' +
      '<div class="sv-acts"><button class="btn small primary" data-act="vsUse" data-s="' + (s.origin === 'mine' ? 'a' : 'b') + '" data-id="' + esc(s.id) + '">' + (s.origin === 'mine' ? 'このチームで対戦' : 'このチームと対戦') + '</button>' +
      '<button class="btn small" data-act="vsUse" data-s="' + (s.origin === 'mine' ? 'b' : 'a') + '" data-id="' + esc(s.id) + '">' + (s.origin === 'mine' ? '相手にする' : '自分側で使う') + '</button>' +
      '<button class="btn small" data-act="vsMembers" data-id="' + esc(s.id) + '">メンバー</button><button class="btn small" data-act="vsShare" data-id="' + esc(s.id) + '">共有</button>' +
      (canPost ? '<button class="btn small" data-act="lbPost" data-id="' + esc(s.id) + '">オンラインに登録</button>' : '') +
      '<button class="btn small danger" data-act="vsDel" data-id="' + esc(s.id) + '">削除</button></div></article>';
  }
  function savedHtml() {
    const mine = T.list.filter(function (s) { return s.origin === 'mine'; }), other = T.list.filter(function (s) { return s.origin !== 'mine'; });
    return '<section class="panel stack"><div class="row"><button class="btn primary" data-act="saveTeamNow">いまのチームを保存</button><button class="btn" data-act="vsImport">コード・ファイルから追加</button><span class="small muted">' + T.list.length + ' / ' + T.MAX + '</span></div>' +
      '<p class="small muted" style="margin:0">選手の能力・オーダー・投手陣・写真・ロゴを保存した時点のまま残します。「共有」からチームコードやチームファイルにして友だちに渡すと、相手も写真つきで対戦できます。</p>' +
      (persistOk === false ? '<p class="small" style="margin:0;color:var(--red)">この環境では保存チームを残せないため、ページを閉じると消えます。</p>' : '') + '</section>' +
      '<div class="panel-h" style="margin:4px 0 0"><h3>自分のチーム（' + mine.length + '）</h3></div>' +
      (mine.length ? '<div class="sv-grid">' + mine.map(savedCard).join('') + '</div>' : '<section class="panel"><div class="empty">まだ保存していません。「いまのチームを保存」で、ペナントのチームを保存できます。</div></section>') +
      '<div class="panel-h" style="margin:4px 0 0"><h3>友だち・オンラインのチーム（' + other.length + '）</h3></div>' +
      (other.length ? '<div class="sv-grid">' + other.map(savedCard).join('') + '</div>' : '<section class="panel"><div class="empty">友だちからもらったチームコードやファイルを「コード・ファイルから追加」で読み込むと、ここに並びます。</div></section>');
  }

  /* ---------- オンライン ---------- */
  function lobbyCard(t, mine) {
    const rec = LB.recordOf(t.uid, t.key);
    const who = mine ? 'あなた' : (LB.names[t.uid] || 'だれか');
    const logo = t.logo ? '<img class="emb mid" src="' + t.logo + '" alt="">' : '<span class="emb mid" style="--tc:' + esc(t.color) + '">' + esc(t.short.charAt(0)) + '</span>';
    return '<article class="sv-card lb-card" style="--tc:' + esc(t.color) + '"><div class="sv-top">' + logo + '<div class="sv-t"><b>' + esc(t.name) + '</b><span class="small muted">' + esc(t.label || '') + '</span></div><span class="sv-ov">' + App.rk(t.ov) + '<b class="num">' + t.ov + '</b></span></div>' +
      '<div class="small muted">登録 ' + esc(who) + '　打撃 ' + t.bat + '・投手 ' + t.pit + '　写真 ' + t.ph + '枚</div>' +
      '<div class="sv-foot"><span class="small">オンライン戦績 <b>' + recText(rec) + '</b></span></div>' +
      '<div class="sv-acts">' + (mine ? '' : '<button class="btn small primary" data-act="lbFight" data-uid="' + esc(t.uid) + '" data-key="' + esc(t.key) + '">挑戦する</button><button class="btn small" data-act="lbKeep" data-uid="' + esc(t.uid) + '" data-key="' + esc(t.key) + '">保存チームに追加</button>') +
      (mine || LB.isOwner ? '<button class="btn small danger" data-act="lbRemove" data-uid="' + esc(t.uid) + '" data-key="' + esc(t.key) + '">' + (mine ? '取り下げる' : '削除（管理者）') + '</button>' : '') + '</div></article>';
  }
  function onlineHtml() {
    LB.onChange = function () { if (App.view === 'versus' && VS.tab === 'online' && !App.vpb && !$('#modal')) App.render(); };
    if (LB.state === 'idle') LB.init();
    if (LB.state === 'off') {
      return '<section class="panel stack"><h3>オンライン対戦ロビー</h3><p class="small muted" style="margin:0">ロビーは、Claude で共有したこのゲームのページを開いたときに使えます。登録したチームに、ページを開いた人がだれでも挑戦できます。</p>' +
        '<p class="small muted" style="margin:0">いまの環境では使えないので、「保存チーム → 共有」からチームコードかチームファイルを友だちに送って対戦してください。</p><div class="row"><button class="btn" data-act="vsTab" data-v="saved">保存チームへ</button></div></section>';
    }
    if (LB.state === 'error') return '<section class="panel"><div class="empty">ロビーにつながりませんでした（' + esc(LB.err) + '）。少し待ってからページを開き直してください。</div></section>';
    if (LB.state !== 'ready') return '<section class="panel"><div class="empty">ロビーに接続しています…' + (LB.slow ? '<br><span class="small">まだつながりません。電波の状態を確認してください。</span>' : '') + '</div></section>';
    const all = LB.allTeams();
    const mine = all.filter(function (t) { return t.uid === LB.uid; }), others = all.filter(function (t) { return t.uid !== LB.uid; });
    const mineSaved = T.list.filter(function (s) { return s.origin === 'mine'; });
    let h = '<section class="panel stack"><div class="panel-h" style="margin:0"><h3>あなたの登録チーム（' + mine.length + ' / 3）</h3></div>';
    if (!LB.uid || LB.canWrite === false) h += '<p class="small muted" style="margin:0">このページでは見る・挑戦するだけができます。チームを登録するには、ページの持ち主に「編集者」として招待してもらうか、チームコードを渡してください。</p>';
    else h += '<p class="small muted" style="margin:0">保存チームをロビーに出すと、このページを開いた人がそのチームに挑戦できます（写真・ロゴもいっしょに公開されます）。</p>' +
      (mineSaved.length ? '<div class="row">' + (mine.length < 3 ? '<button class="btn primary" data-act="lbPostPick">保存チームから登録する</button>' : '<span class="small muted">登録は3チームまで。入れ替えるときは先に取り下げてください。</span>') + '</div>' : '<div class="row"><button class="btn" data-act="saveTeamNow">まずはいまのチームを保存</button></div>');
    h += (mine.length ? '<div class="sv-grid">' + mine.map(function (t) { return lobbyCard(t, true); }).join('') + '</div>' : '') + '</section>';
    h += '<section class="panel stack"><div class="panel-h" style="margin:0"><h3>ロビーのチーム（' + others.length + '）</h3><span class="small muted">挑戦すると写真つきで観戦できます</span></div>' +
      (others.length ? '<div class="sv-grid">' + others.map(function (t) { return lobbyCard(t, false); }).join('') + '</div>' : '<div class="empty">まだ誰もチームを登録していません。ページを共有した友だちが登録すると、ここに並びます。</div>') + '</section>';
    const res = LB.results().slice(0, 12);
    h += '<section class="panel"><div class="panel-h"><h3>最近の挑戦</h3></div>' + (res.length ? '<div class="news">' + res.map(function (r) {
      const tgt = all.find(function (t) { return t.uid + '/' + t.key === r.vs; });
      return '<div>' + (r.r === 'W' ? '<b style="color:var(--lamp-b)">○</b>' : r.r === 'L' ? '<b style="color:var(--red)">●</b>' : '△') + ' ' + esc(r.mine || 'チーム') + ' vs ' + esc(tgt ? tgt.name : '取り下げられたチーム') + ' <span class="small muted">' + esc(r.s) + '・' + esc(r.by === LB.uid ? 'あなた' : (LB.names[r.by] || 'だれか')) + 'の挑戦</span></div>';
    }).join('') + '</div>' : '<div class="empty">まだ挑戦の記録はありません</div>') + '</section>';
    return h;
  }

  /* =========================================================
     観戦画面
     ========================================================= */
  function seriesTitle() { if (SER.title) return SER.title; return SER.n === 1 ? '対戦　' + SER.sa.name + ' vs ' + SER.sb.name : SER.n + '番勝負　' + SER.sa.name + ' vs ' + SER.sb.name; }
  function stripHtml() {
    const cells = [];
    const max = SER.n === 1 ? 1 : Math.max(SER.n, SER.games.length + (SER.done ? 0 : 1));
    for (let i = 0; i < max; i++) {
      const g = SER.games[i];
      const cur = !g && i === SER.g && !SER.done;
      cells.push('<div class="ser-g' + (g ? ' r-' + g.r : '') + (cur ? ' cur' : '') + '"><span class="small muted">第' + (i + 1) + '戦</span><b class="num">' + (g ? g.sa + '-' + g.sb : cur ? '試合中' : '—') + '</b><span class="small">' + (g ? (g.r === 'a' ? '勝ち' : g.r === 'b' ? '負け' : '引分') : '') + '</span></div>');
    }
    return '<div class="ser-strip">' + cells.join('') + '</div>';
  }
  function liveBox(pb) {
    const res = pb.results[pb.fi];
    const col = function (si) {
      const sd = res.sides[si];
      const t = SER.ctx.teams[sd.team.id];
      const rows = [];
      const seen = {};
      sd.lineup.forEach(function (e) { if (SER.dh || e.pos !== 'DH') { rows.push({ p: e.p, pos: DS.POS[e.pos].s }); seen[e.p.id] = 1; } });
      if (!SER.dh && sd.sp) { rows.push({ p: sd.sp, pos: '投' }); seen[sd.sp.id] = 1; }
      Object.keys(pb.box).forEach(function (pid) { const b = pb.box[pid]; if (!seen[pid] && SER.ctx.teamOf[pid] === sd.team.id && b.PA) { rows.push({ p: SER.ctx.players[pid], pos: '途' }); seen[pid] = 1; } });
      const pit = Object.keys(pb.box).filter(function (pid) { return SER.ctx.teamOf[pid] === sd.team.id && pb.box[pid].pG; });
      return '<div class="lv-col"><div class="lv-team">' + App.teamMark(t) + '<b>' + esc(t.short) + '</b><span class="num">' + (pb.cur ? pb.cur.s[si] : 0) + '点</span></div>' +
        '<table class="tbl lv-tbl"><tr><th class="l">打者</th><th>打</th><th>安</th><th>本</th><th>点</th></tr>' + rows.map(function (r) {
          const b = pb.box[r.p.id] || {};
          return '<tr' + (pb.lastBat === r.p.id && !pb.finished ? ' class="now"' : '') + '><td class="l"><span class="lv-pos">' + r.pos + '</span><span class="mini-ava">' + App.avatar(r.p) + '</span>' + esc(DS.surname(r.p.name)) + '</td><td>' + (b.AB || 0) + '</td><td>' + (b.H || 0) + '</td><td>' + (b.HR || 0) + '</td><td>' + (b.RBI || 0) + '</td></tr>';
        }).join('') + '</table>' +
        '<table class="tbl lv-tbl"><tr><th class="l">投手</th><th>回</th><th>球</th><th>失</th><th>振</th></tr>' + pit.map(function (pid) {
          const b = pb.box[pid] || {}, p = SER.ctx.players[pid];
          return '<tr><td class="l"><span class="mini-ava">' + App.avatar(p) + '</span>' + esc(DS.surname(p.name)) + '</td><td>' + DS.fmtIPja(b.OUT || 0) + '</td><td>' + (b.NP || 0) + '</td><td>' + (b.pR || 0) + '</td><td>' + (b.pSO || 0) + '</td></tr>';
        }).join('') + '</table></div>';
    };
    return '<div class="panel-h"><h3>きょうの成績</h3><span class="small muted">リアルタイム</span></div><div class="lv-grid">' + col(0) + col(1) + '</div>';
  }
  function onLive(pb) { const s = $('#vs-side'); if (s && App.vpb === pb) s.innerHTML = liveBox(pb); }
  function resultHtml() {
    const winA = SER.win === 'a', winB = SER.win === 'b';
    const verdict = SER.special ? (winA ? SER.sa.name + 'の勝ち！' : winB ? SER.sb.name + 'の勝ち！' : '引き分け') : winA ? 'あなたの勝ち！' : winB ? '相手の勝ち…' : '引き分け';
    const m = SER.mvp;
    return '<section class="panel vs-result ' + (winA ? 'win' : winB ? 'lose' : 'draw') + '">' +
      '<div class="vr-head">' + emblem(SER.sa, 'mid') + '<b class="vr-name">' + esc(SER.sa.name) + '</b><span class="vr-score num">' + (SER.n > 1 ? SER.wa + ' - ' + SER.wb : SER.games[0].sa + ' - ' + SER.games[0].sb) + '</span><b class="vr-name">' + esc(SER.sb.name) + '</b>' + emblem(SER.sb, 'mid') + '</div>' +
      '<div class="vr-verdict">' + verdict + (SER.n > 1 ? '<span class="small muted">　' + SER.n + '番勝負 ' + SER.wa + '勝' + SER.wb + '敗' + (SER.ties ? SER.ties + '分' : '') + '</span>' : '') + '</div>' +
      (m ? '<div class="vr-mvp"><span class="vr-mvp-ava">' + App.avatar(m.p) + '</span><div><span class="vr-mvp-k">MVP</span><b>' + esc(m.p.name) + '</b><span class="small muted">' + esc(m.p._team ? m.p._team.name : '') + '　' + esc(m.line) + '</span></div></div>' : '') +
      '</section>';
  }
  function matchHtml() {
    const pb = App.vpb;
    const head = '<div class="panel-h" style="margin:0"><h2>' + esc(seriesTitle()) + '</h2><span class="small muted">' + (SER.n > 1 ? esc(SER.sa.short) + ' ' + SER.wa + ' - ' + SER.wb + ' ' + esc(SER.sb.short) + '　' : '') + 'DH' + (SER.dh ? 'あり' : 'なし') + '　ペナントの成績には入りません</span></div>';
    return '<div class="stack">' + head + (SER.done && pb.finished ? resultHtml() : '') + (SER.n > 1 ? stripHtml() : '') +
      '<div class="game-grid"><div id="sb-box">' + K.scoreboardHtml(pb) + '</div>' + K.fieldHtml() + '</div>' + App.vsControls() +
      '<div class="grid2 wide-l"><section class="panel"><div class="panel-h"><h3>実況</h3>' + (pb.finished ? '<button class="btn small" data-act="vsBox">スコア詳細</button>' : '') + '</div><div class="pbp" id="pbp">' + pb.log.join('') + '</div></section>' +
      '<section class="panel" id="vs-side">' + liveBox(pb) + '</section></div></div>';
  }
  App.vsControls = function () {
    const pb = App.vpb; if (!pb || !SER) return '';
    const sp = function (v) { return '<button class="' + (PS.speed === v ? 'on' : '') + '" data-act="vsSpeed" data-v="' + v + '">' + K.SPEED_NAME[v] + '</button>'; };
    let h = '<section class="panel row" id="vctrl">';
    if (!pb.finished) h += '<button class="btn primary" data-act="vsToggle">' + (pb.playing ? '一時停止' : '再生') + '</button><button class="btn" data-act="vsSkip">試合終了まで</button>';
    else if (!SER.done) h += '<button class="btn primary" data-act="vsNext">第' + (SER.g + 1) + '戦へ</button>';
    else if (SER.special) h += '<button class="btn primary" data-act="vsBackPen">ペナントに戻る</button>';
    else h += '<button class="btn primary" data-act="vsAgain">もう一度対戦</button><button class="btn" data-act="vsExit">対戦メニューへ</button>';
    if (!SER.done && !SER.special) h += '<button class="btn small" data-act="vsQuit">対戦をやめる</button>';
    h += '<div class="seg" style="margin-left:auto">' + sp('slow') + sp('normal') + sp('fast') + sp('turbo') + '</div>';
    h += '<button class="btn small ' + (PS.intro !== false ? 'on' : '') + '" data-act="penIntro">スタメン発表 ' + (PS.intro !== false ? 'ON' : 'OFF') + '</button>' + (App.pitchToggle ? App.pitchToggle() : '');
    if (SER.n > 1 && !SER.done) h += '<button class="btn small ' + (VS.auto ? 'on' : '') + '" data-act="vsAuto" title="試合が終わったら自動で次の試合へ">連続観戦 ' + (VS.auto ? 'ON' : 'OFF') + '</button>';
    return h + '</section>';
  };
  function refreshControls() { const c = $('#vctrl'); if (c) c.outerHTML = App.vsControls(); }

  /* ---------------- 進行 ---------------- */
  function buildSeries(o) {
    o = o || {};
    const sa = o.sa || snapOf(VS.a), sb = o.sb || snapOf(VS.b);
    if (!sa || !sb) return null;
    const n = o.n || VS.n, dh = o.dh != null ? o.dh : VS.dh;
    const mA = T.matchTeam(sa, 'a'), mB = T.matchTeam(sb, 'b');
    const ctx = { players: {}, teams: {}, teamOf: {}, stats: {}, series: n > 1, dh: dh };
    Object.assign(ctx.players, mA.players, mB.players);
    Object.assign(ctx.teamOf, mA.teamOf, mB.teamOf);
    ctx.teams[mA.team.id] = mA.team; ctx.teams[mB.team.id] = mB.team;
    ctx.stat = function (p) { const s = ctx.stats[p.id]; return s && s.AB ? DS.fmtAvg(s.H || 0, s.AB) + ' ' + (s.HR || 0) + '本' : '総合' + DS.rankOf(DS.overall(p)); };
    ctx.pstat = function (p) { return p.velo + 'km コ' + DS.rankOf(p.ctrl) + ' ス' + DS.rankOf(p.stam); };
    return { sa: sa, sb: sb, refA: VS.a, refB: VS.b, A: mA, B: mB, ctx: ctx, n: n, need: Math.floor(n / 2) + 1, dh: dh, g: 0, wa: 0, wb: 0, ties: 0, games: [], done: false,
      special: o.special || null, title: o.title || '', maxInn: o.maxInn || 0 };
  }
  function playGame() {
    const g = SER.g;
    const aHome = g % 2 === 1; // 1戦目は相手の本拠地
    const sA = T.side(SER.A, g), sB = T.side(SER.B, g);
    const away = aHome ? sB : sA, home = aHome ? sA : sB;
    const res = EN.simulateGame({ away: away, home: home, dh: SER.dh, maxInn: SER.maxInn || (SER.n > 1 ? 15 : 12) });
    res.away = away.team.id; res.home = home.team.id; res.sides = [away, home];
    res.att = Math.round((21000 + Math.random() * 24000) / 10) * 10;
    if (App.vpb) { App.vpb.dead = true; K.stopTimers(App.vpb); }
    const pb = {
      view: 'versus', ctx: SER.ctx, results: [res], fi: 0, ev: 0, applied: [], box: {}, line: [[], []], hits: [0, 0], errs: [0, 0], log: [],
      playing: true, finished: false, cur: null, phase: 'versus', tag: SER.n > 1 ? '第' + (g + 1) + '戦' : '',
      title: SER.title || (SER.n > 1 ? SER.n + '番勝負　第' + (g + 1) + '戦' : '対戦　' + SER.sa.name + ' vs ' + SER.sb.name),
      timer: null, tick: 0, userSide: aHome ? 1 : 0, colors: [away.team.color, home.team.color], onEnd: gameEnd, onLive: onLive
    };
    App.vpb = pb;
    App.render();
    window.scrollTo(0, 0);
    K.introThen(pb, function () { K.schedule(400, pb); });
  }
  function gameEnd(pb) {
    if (pb.finished || pb.dead || !SER) return;
    K.stopTimers(pb);
    const res = pb.results[0];
    while (pb.ev < res.events.length) K.applyEvent(pb, res.events[pb.ev++]);
    pb.line = [res.line[0].slice(), res.line[1].slice()]; pb.hits = res.hits.slice(); pb.errs = res.errs.slice();
    pb.finished = true; pb.playing = false;
    const us = pb.userSide;
    const r = res.winner < 0 ? 't' : res.winner === us ? 'a' : 'b';
    if (r === 'a') SER.wa++; else if (r === 'b') SER.wb++; else SER.ties++;
    Object.keys(pb.box).forEach(function (pid) {
      const s = SER.ctx.stats[pid] || (SER.ctx.stats[pid] = {}); const b = pb.box[pid];
      Object.keys(b).forEach(function (k) { s[k] = (s[k] || 0) + b[k]; });
    });
    SER.games.push({ g: SER.g + 1, sa: res.score[us], sb: res.score[1 - us], r: r, pb: pb });
    SER.g++;
    const maxG = SER.n === 1 ? 1 : SER.n + 2;
    if (SER.n === 1 || SER.wa >= SER.need || SER.wb >= SER.need || SER.g >= maxG) finishSeries();
    if (App.view === 'versus') App.render();
    const wait = PS.speed === 'turbo' ? 500 : Math.max(2000, (pb.endFx || 0) + 1800);
    if (SER.done) { if (App.view === 'versus' && SER.n > 1) setTimeout(seriesFx, wait); }
    else if (VS.auto && App.view === 'versus') pb.nextTimer = setTimeout(function () { if (App.vpb === pb && App.view === 'versus' && SER && !SER.done) playGame(); }, wait + 1200);
  }
  function mvpOf() {
    const side = SER.win === 'b' ? 'b' : 'a';
    const tid = side + ':T';
    let best = null, bv = -1e9;
    Object.keys(SER.ctx.stats).forEach(function (pid) {
      if (SER.ctx.teamOf[pid] !== tid) return;
      const b = SER.ctx.stats[pid];
      let v = 0;
      if (b.PA) v += (b.H || 0) * 1.2 + (b.HR || 0) * 3 + (b.RBI || 0) * 1.6 + (b.SB || 0) * 0.6 + (b.BB || 0) * 0.3;
      if (b.pG) v += (b.OUT || 0) / 3 * 0.55 + (b.pSO || 0) * 0.2 - (b.pR || 0) * 0.9 + (b.W || 0) * 2.5 + (b.SV || 0) * 1.5;
      if (v > bv) { bv = v; best = pid; }
    });
    if (!best) return null;
    const p = SER.ctx.players[best], b = SER.ctx.stats[best];
    const pitcher = b.pG && (b.OUT || 0) >= 6 && !((b.AB || 0) >= 3);
    const line = pitcher ? DS.fmtIPja(b.OUT || 0) + '回 ' + (b.pR || 0) + '失点 ' + (b.pSO || 0) + '奪三振' + (b.W ? ' ' + b.W + '勝' : '') + (b.SV ? ' ' + b.SV + 'S' : '')
      : (b.AB || 0) + '打数' + (b.H || 0) + '安打' + (b.HR ? ' ' + b.HR + '本塁打' : '') + (b.RBI ? ' ' + b.RBI + '打点' : '');
    return { p: p, line: line, side: side };
  }
  function finishSeries() {
    SER.done = true;
    SER.win = SER.wa > SER.wb ? 'a' : SER.wb > SER.wa ? 'b' : 't';
    SER.mvp = mvpOf();
    if (SER.special) { try { if (SER.special.onDone) SER.special.onDone(SER); } catch (e) { /* noop */ } return; }
    const log = readLog();
    log.unshift({
      at: Date.now(), n: SER.n, an: SER.sa.name, bn: SER.sb.name, ra: SER.refA, rb: SER.refB, wa: SER.wa, wb: SER.wb, t: SER.ties, win: SER.win,
      sc: SER.games.map(function (g) { return g.sa + '-' + g.sb; }), mvp: SER.mvp ? SER.mvp.p.name : ''
    });
    writeLog(log);
    if (SER.sb.lobby && LB.state === 'ready') {
      LB.report({ vs: SER.sb.lobby.uid + '/' + SER.sb.lobby.key, r: SER.win === 'a' ? 'W' : SER.win === 'b' ? 'L' : 'T', s: SER.n > 1 ? SER.wa + '-' + SER.wb : SER.games[0].sa + '-' + SER.games[0].sb, mine: SER.sa.name, at: Date.now() })
        .then(function (ok) { if (ok) App.toast('ロビーに対戦結果を記録しました'); });
    }
  }
  function seriesFx() {
    if (!SER || !SER.done || !FX) return;
    const face = SER.mvp ? App.avatar(SER.mvp.p) : '';
    if (SER.win === 'a') { FX.play('fanfare'); FX.fireworks(8); FX.confetti(); FX.bigText(SER.n + '番勝負 制覇!!', { theme: 'rainbow', dur: 2600, sub: SER.sa.name + '　' + SER.wa + '勝' + SER.wb + '敗', face: face }); }
    else if (SER.win === 'b') { FX.play('lose'); FX.bigText('敗退…', { theme: 'dark', dur: 2200, sub: SER.sb.name + 'の勝ち　' + SER.wb + '勝' + SER.wa + '敗', face: face }); }
    else FX.cutin('引き分け', { theme: 'blue', dur: 1600, sub: SER.wa + '勝' + SER.wb + '敗' + SER.ties + '分' });
  }
  function endMatch() {
    if (App.vpb) { App.vpb.dead = true; K.stopTimers(App.vpb); }
    App.vpb = null; SER = null;
  }
  App.vsReset = function () { endMatch(); };
  // オールスターなど、ペナントから呼ぶ特別な試合
  App.vsPlaySpecial = function (o) {
    endMatch();
    SER = buildSeries(o);
    if (!SER) return;
    App.go('versus');
    playGame();
  };
  A.vsBackPen = function () { endMatch(); App.go('pennant'); };
  App.onLeave.versus = function () { const pb = App.vpb; if (pb && !pb.finished) { K.stopTimers(pb); pb.playing = false; } };
  App.after = App.after || {};
  App.after.versus = function () {
    if (App.vpb && SER) K.fieldSync(App.vpb);
  };

  /* =========================================================
     アクション
     ========================================================= */
  A.vsTab = function (el) { VS.tab = el.dataset.v; App.render(); };
  A.vsOpt = function (el) {
    const k = el.dataset.k; let v = el.dataset.v;
    if (k === 'n') v = Number(v); if (k === 'dh') v = v === 'true';
    VS[k] = v; App.render();
  };
  A.vsSwap = function () { const t = VS.a; VS.a = VS.b; VS.b = t; App.render(); };
  A.vsPick = function (el) {
    const s = el.dataset.s, w = App.world;
    const item = function (ref, snap, sub) {
      const sm = T.summary(snap);
      return '<button class="pick-item' + (VS[s] === ref ? ' on' : '') + '" data-act="vsChoose" data-s="' + s + '" data-ref="' + esc(ref) + '">' + emblem(snap, 'mid') +
        '<span class="pick-t"><b>' + esc(snap.label || snap.name) + '</b><span class="small muted">' + esc(sub) + '</span></span><span class="pick-ov">' + App.rk(sm.ov) + '<b class="num">' + sm.ov + '</b></span></button>';
    };
    const group = function (title, items) { return items.length ? '<h3 class="pick-h">' + title + '</h3><div class="pick-list">' + items.join('') + '</div>' : ''; };
    const cur = T.liveSnap(App.userTeam());
    const saved = T.list.map(function (sn) { return item('sv:' + sn.id, sn, originText('sv:' + sn.id, sn)); });
    const online = Object.keys(mem).map(function (ref) { return item(ref, mem[ref], 'オンラインのチーム'); });
    const cpus = w.teams.filter(function (t) { return !t.isUser; }).map(function (t) { return item('cpu:' + t.id, T.liveSnap(t), '今季のライバル球団・' + recText(w.season.rec[t.id])); });
    App.modal(
      group('いまの自軍', [item('cur', cur, originText('cur', cur))]) +
      group('保存チーム', saved) + group('オンラインで読み込んだチーム', online) + group('今季のライバル球団（練習相手）', cpus) +
      '<p class="small muted" style="margin:10px 0 0">友だちのチームは「保存チーム → コード・ファイルから追加」で読み込めます。</p>',
      { title: s === 'a' ? 'あなたのチームを選ぶ' : '相手チームを選ぶ' });
  };
  A.vsChoose = function (el) { VS[el.dataset.s] = el.dataset.ref; App.closeModal(); VS.tab = 'play'; App.render(); };
  A.vsUse = function (el) { VS[el.dataset.s] = 'sv:' + el.dataset.id; if (el.dataset.s === 'b' && !VS.a) VS.a = 'cur'; VS.tab = 'play'; App.render(); window.scrollTo(0, 0); };
  A.vsGo = function () {
    if (!snapOf(VS.a) || !snapOf(VS.b)) { App.toast('両方のチームを選んでください'); return; }
    if (App.pb && App.pb.playing && !App.pb.finished) { K.stopTimers(App.pb); App.pb.playing = false; }
    SER = buildSeries();
    if (!SER) return;
    if (FX) FX.play('whoosh');
    playGame();
  };
  A.vsToggle = function () {
    const pb = App.vpb; if (!pb || pb.finished) return;
    pb.playing = !pb.playing;
    if (pb.playing) K.schedule(100, pb); else K.stopTimers(pb);
    refreshControls();
  };
  A.vsSkip = function () { const pb = App.vpb; if (pb && !pb.finished) gameEnd(pb); };
  A.vsNext = function () { if (SER && !SER.done) playGame(); };
  A.vsAgain = function () {
    if (!SER) return;
    VS.a = SER.refA; VS.b = SER.refB; VS.n = SER.n; VS.dh = SER.dh;
    SER = buildSeries();
    if (SER) playGame(); else { endMatch(); App.render(); }
  };
  A.vsExit = function () { endMatch(); App.render(); window.scrollTo(0, 0); };
  A.vsQuit = function () { App.confirm('この対戦をやめて、対戦メニューに戻りますか？', 'やめる', function () { endMatch(); App.render(); }); };
  A.vsSpeed = function (el) { PS.speed = el.dataset.v; refreshControls(); };
  A.vsAuto = function () { VS.auto = !VS.auto; refreshControls(); };
  A.vsBox = function () { K.boxModal(App.vpb); };

  /* ---------- チームの保存 ---------- */
  A.saveTeamNow = function () {
    const t = App.userTeam(), w = App.world;
    App.modal('<div class="stack"><label class="fld">保存する名前<input type="text" id="sv-label" maxlength="24" value="' + esc(t.name + ' ' + w.season.year) + '"></label>' +
      '<p class="small muted" style="margin:0">選手の能力・オーダー・投手陣・写真・ロゴを、いまの状態のまま保存します。あとで選手が育ったり入れ替わったりしても、保存したチームはそのまま残ります。</p>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn" data-act="closeModal">やめる</button><button class="btn primary" data-act="saveTeamGo">保存する</button></div></div>', { title: 'チームを保存' });
  };
  A.saveTeamGo = function () {
    const label = ($('#sv-label') || {}).value || '';
    App.closeModal();
    const go = function () {
      if (T.list.length >= T.MAX) { App.toast('保存チームは' + T.MAX + 'チームまでです。いらないチームを削除してください'); return; }
      App.toast('保存しています…');
      T.fromWorld(App.userTeam(), label).then(function (snap) {
        return T.put(snap).then(function (r) {
          if (r === 'full') { App.toast('保存チームがいっぱいです'); return; }
          if (r === 'fail') App.toast('このブラウザに保存できませんでした（容量が足りない可能性があります）');
          else if (FX) { FX.play('coin'); FX.cutin('チームを保存!!', { theme: 'gold', dur: 1300, sub: snap.label, sound: false }); }
          if (App.view === 'versus') App.render();
        });
      });
    };
    if (T.loaded) go(); else T.load().then(go);
  };

  /* ---------- メンバー・共有・読み込み・削除 ---------- */
  A.vsMembers = function (el) {
    const snap = T.get(el.dataset.id); if (!snap) return;
    const mt = T.matchTeam(snap, 'v');
    const P = function (id) { return mt.players['v:' + id]; };
    const inLine = {};
    const bats = snap.lineup.map(function (e) { inLine[e.pid] = 1; return P(e.pid); });
    const bench = snap.players.filter(function (p) { return p.type === 'B' && !inLine[p.id]; }).map(function (p) { return P(p.id); });
    const pits = snap.rotation.concat(snap.closer ? [snap.closer] : [], snap.bullpen).map(P).filter(Boolean);
    const cards = function (list) { return '<div class="tcards">' + list.filter(Boolean).map(function (p) { return App.tcard(p, { button: false }); }).join('') + '</div>'; };
    App.modal('<div class="stack"><h3>スタメン</h3>' + cards(bats) + (bench.length ? '<h3>控え野手</h3>' + cards(bench) : '') + '<h3>投手（先発→抑え→中継ぎ）</h3>' + cards(pits) + '</div>', { title: esc(snap.label || snap.name) });
  };
  let shareSnap = null;
  function makeCode(withPhoto) {
    const ta = $('#copy-area'), len = $('#code-len');
    if (ta) ta.value = '作成中…';
    T.toCode(shareSnap, withPhoto).then(function (code) {
      if (ta && ta.isConnected) ta.value = code;
      if (len && len.isConnected) len.textContent = code.length.toLocaleString() + '文字' + (code.length > 10000 ? '（長いので、チャットに貼れないときはファイルで送ってください）' : '');
    });
  }
  A.vsShare = function (el) {
    shareSnap = T.get(el.dataset.id); if (!shareSnap) return;
    const nph = Object.keys(shareSnap.photos || {}).length + (shareSnap.logo ? 1 : 0);
    App.modal('<div class="stack">' +
      '<div class="fld">チームコード<div class="opts" id="code-mode"><button class="opt on" data-act="vsCodeMode" data-v="1">写真・ロゴつき（' + nph + '枚）</button><button class="opt" data-act="vsCodeMode" data-v="0">写真なし（短い）</button></div></div>' +
      '<textarea id="copy-area" readonly aria-label="チームコード"></textarea><div class="small muted" id="code-len"></div>' +
      '<div class="row"><button class="btn primary" data-act="vsCopyCode">コードをコピー</button><button class="btn" data-act="vsSaveFile">チームファイルを保存（.json）</button></div>' +
      '<p class="small muted" style="margin:0">受け取った人は「対戦 → 保存チーム → コード・ファイルから追加」で読み込めます。写真とロゴもそのまま相手の画面に出ます。</p>' +
      (App.vsLinkHtml ? App.vsLinkHtml(shareSnap) : '') + '</div>',
    { title: esc(shareSnap.label || shareSnap.name) + 'を共有' });
    makeCode(true);
  };
  A.vsCodeMode = function (el) {
    document.querySelectorAll('#code-mode .opt').forEach(function (b) { b.classList.toggle('on', b === el); });
    makeCode(el.dataset.v === '1');
  };
  A.vsCopyCode = function () { const ta = $('#copy-area'); if (ta && ta.value && ta.value.indexOf('DST') === 0) App.copyText(ta.value); };
  A.vsSaveFile = function () {
    if (!shareSnap) return;
    const fname = ((shareSnap.label || shareSnap.name).replace(/[\s\\/:*?"<>|]+/g, '') || 'team') + '_team.json';
    App.saveFile(fname, T.toFileText(shareSnap));
  };
  A.vsImport = function () {
    App.modal('<div class="stack"><label class="fld">チームコード<textarea id="tm-code" placeholder="DST1: から始まるコードを貼り付け"></textarea></label>' +
      '<div class="row"><button class="btn primary" data-act="vsImportGo">コードから追加</button><label class="btn file-btn">チームファイルを選ぶ<input type="file" id="tm-file" accept=".json,.txt,application/json,text/plain" data-change="vsFile"></label></div>' +
      '<p class="small muted" style="margin:0">チームコードかチームファイル（.json）を読み込むと、保存チームに追加されます。写真や球団ロゴも一緒に取り込まれます。</p></div>', { title: 'チームを追加' });
  };
  function importText(text) {
    if (!String(text || '').trim()) { App.toast('コードを貼り付けてください'); return; }
    if (T.list.length >= T.MAX) { App.toast('保存チームがいっぱいです。いらないチームを削除してください'); return; }
    T.parse(text).then(function (snap) {
      snap.origin = 'code';
      return T.put(snap).then(function (r) {
        if (r !== 'ok') { App.toast(r === 'full' ? '保存チームがいっぱいです' : 'このブラウザに保存できませんでした'); return; }
        App.closeModal(); VS.tab = 'saved'; App.render();
        if (FX) { FX.play('coin'); FX.cutin('チームを追加!!', { theme: 'green', dur: 1200, sub: snap.label + '（写真 ' + Object.keys(snap.photos).length + '枚）', sound: false }); }
      });
    }).catch(function (e) {
      const m = e && e.message;
      App.toast(m === 'few' ? '人数が足りないチームは読み込めません（野手9人・投手5人以上）' : m === 'nocomp' ? 'このブラウザは圧縮されたコードに対応していません。チームファイルで受け取ってください' : 'チームを読み込めませんでした。コード全体をコピーできているか確認してください');
    });
  }
  A.vsImportGo = function () { importText(($('#tm-code') || {}).value); };
  A.vsFile = function (el) {
    const f = el.files && el.files[0]; if (!f) return;
    if (f.size > 8 * 1024 * 1024) { App.toast('ファイルが大きすぎます'); return; }
    f.text().then(importText, function () { App.toast('ファイルを読めませんでした'); });
  };
  A.vsDel = function (el) {
    const snap = T.get(el.dataset.id); if (!snap) return;
    App.confirm('「' + esc(snap.label || snap.name) + '」を削除します。元に戻せません。', '削除する', function () {
      T.remove(snap.id).then(function () {
        if (VS.a === 'sv:' + snap.id) VS.a = 'cur';
        if (VS.b === 'sv:' + snap.id) VS.b = null;
        App.toast('削除しました'); App.render();
      });
    });
  };

  /* ---------- オンライン ---------- */
  A.lbPostPick = function () {
    const list = T.list.filter(function (s) { return s.origin === 'mine'; });
    App.modal('<div class="pick-list">' + list.map(function (s) {
      const sm = T.summary(s);
      return '<button class="pick-item" data-act="lbPost" data-id="' + esc(s.id) + '">' + emblem(s, 'mid') + '<span class="pick-t"><b>' + esc(s.label || s.name) + '</b><span class="small muted">' + esc(originText('sv:' + s.id, s)) + '</span></span><span class="pick-ov">' + App.rk(sm.ov) + '<b class="num">' + sm.ov + '</b></span></button>';
    }).join('') + '</div><p class="small muted" style="margin:10px 0 0">登録したチーム（写真・ロゴを含む）は、このページを開いた人がだれでも見られます。</p>', { title: 'ロビーに登録するチーム' });
  };
  A.lbPost = function (el) {
    const snap = T.get(el.dataset.id); if (!snap) return;
    if (LB.state !== 'ready') { VS.tab = 'online'; App.closeModal(); App.render(); return; }
    App.closeModal();
    App.toast('ロビーに登録しています…');
    LB.post(snap).then(function () {
      if (FX) { FX.play('fanfare'); FX.cutin('ロビーに登録!!', { theme: 'blue', dur: 1300, sub: snap.label || snap.name, sound: false }); }
      VS.tab = 'online'; App.render();
    }, function (e) {
      const c = e && e.code;
      App.toast(c === 'full' ? '登録は3チームまでです' : c === 'quota_exceeded' ? 'ロビーの容量がいっぱいです' : c === 'invalid_argument' || c === 'no_id' ? 'このページではチームを登録できません（見る・挑戦するだけ）' : '登録できませんでした。少し待ってからもう一度お試しください');
      if (c === 'invalid_argument') { LB.canWrite = false; App.render(); }
    });
  };
  A.lbRemove = function (el) {
    const uid = el.dataset.uid, key = el.dataset.key;
    App.confirm(uid === LB.uid ? 'このチームをロビーから取り下げます。' : '管理者として、このチームをロビーから削除します。', uid === LB.uid ? '取り下げる' : '削除する', function () {
      LB.unpost(uid, key).then(function () { App.toast('ロビーから外しました'); }, function () { App.toast('外せませんでした。少し待ってからもう一度お試しください'); });
    });
  };
  function fetchLobby(el) {
    const uid = el.dataset.uid, key = el.dataset.key;
    const ref = 'lb:' + uid + '/' + key;
    if (mem[ref]) return Promise.resolve({ ref: ref, snap: mem[ref] });
    App.toast('チームを読み込んでいます…');
    return LB.fetch(uid, key).then(function (snap) { mem[ref] = snap; return { ref: ref, snap: snap }; });
  }
  A.lbFight = function (el) {
    fetchLobby(el).then(function (x) {
      VS.b = x.ref; if (!VS.a) VS.a = 'cur'; VS.tab = 'play';
      App.render(); window.scrollTo(0, 0);
      App.toast('「' + x.snap.name + '」への挑戦を準備しました');
    }, function () { App.toast('このチームは取り下げられたか、読み込めませんでした'); });
  };
  A.lbKeep = function (el) {
    fetchLobby(el).then(function (x) {
      const copy = JSON.parse(JSON.stringify(x.snap));
      copy.id = 'sv' + Date.now().toString(36) + Math.floor(Math.random() * 1e5).toString(36); copy.savedAt = Date.now(); copy.origin = 'lobby';
      return T.put(copy).then(function (r) { App.toast(r === 'ok' ? '保存チームに追加しました' : r === 'full' ? '保存チームがいっぱいです' : '保存できませんでした'); });
    }, function () { App.toast('このチームは取り下げられたか、読み込めませんでした'); });
  };
})(window);
