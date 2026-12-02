/* =========================================================
   UI コア：画面切替・モーダル・共通部品・ホーム・名鑑・設定
   ========================================================= */
(function (G) {
  'use strict';
  const DS = G.DS, AB = G.DS_ABIL, ABIL = AB.ABIL, L = G.DS_LEAGUE;
  const esc = DS.esc;

  const App = G.App = {
    VERSION: '2026.12.02',
    world: null, view: 'home', actions: {}, sub: { team: { tab: 'order' }, vault: { tab: 'list', filter: 'all', sort: 'new', view: 'card' }, pen: { tab: 'stand', lead: 'bat' } },
    views: {}, onLeave: {}
  };
  const $ = function (sel, root) { return (root || document).querySelector(sel); };
  App.$ = $;
  // エラーを見張り役（index.html）に知らせる。画面の下にお知らせが出る
  App.reportError = function (e, where) {
    if (G.DSGuard) G.DSGuard.report(e, where);
    else if (G.console) G.console.error(e);
  };

  /* ---------- 保存 ---------- */
  let saveWarnAt = 0;
  function saveFailed() {
    const now = Date.now();
    if (now - saveWarnAt < 60000) return;
    saveWarnAt = now;
    setTimeout(function () { App.toast('この端末に保存できませんでした（ブラウザの保存容量が足りないか、保存が許可されていません）。設定の「セーブファイルを保存」で控えを取ってください'); }, 0);
  }
  App.save = function () {
    if (!App.world) return;
    const pb = App.pb;
    let ok;
    // 再生途中の試合の成績は一時的に戻してから保存（途中で閉じても二重計上しない）
    if (pb && pb.applied && pb.applied.length) {
      const neg = pb.applied.map(function (x) { return [x[0], x[1], -x[2]]; });
      L.applyDeltas(App.world, neg);
      ok = DS.saveLocal(App.world);
      L.applyDeltas(App.world, pb.applied);
    } else ok = DS.saveLocal(App.world);
    if (ok === false) saveFailed();
  };

  /* ---------- バックアップ（セーブファイル・クラウドセーブ共通） ---------- */
  // 試合の途中なら、その試合の分を除いたワールドを JSON にする
  App.worldJSON = function () {
    const pb = App.pb;
    let neg = null;
    if (pb && pb.applied && pb.applied.length) { neg = pb.applied.map(function (x) { return [x[0], x[1], -x[2]]; }); L.applyDeltas(App.world, neg); }
    const s = JSON.stringify(App.world, function (k, v) { return k.charAt(0) === '_' ? undefined : v; });
    if (neg) L.applyDeltas(App.world, pb.applied);
    return s;
  };
  const EXTRA_KEYS = { vslog: 'diamondSlot.vslog.v1', intro: 'diamondSlot.intro', mute: 'diamondSlot.mute' };
  function extras() {
    const o = {};
    Object.keys(EXTRA_KEYS).forEach(function (k) { try { const v = localStorage.getItem(EXTRA_KEYS[k]); if (v != null) o[k] = v; } catch (e) { /* noop */ } });
    return o;
  }
  // 4つの部品（文字列）にまとめる。写真と保存チームは読み込みが終わってから
  App.backupParts = function () {
    const ready = [App.photoReady || Promise.resolve(), (App.songs && App.songs.ready) || Promise.resolve()];
    if (App.teams && !App.teams.loaded) ready.push(App.teams.load());
    return Promise.all(ready).then(function () {
      const pack = App.photo ? App.photo.pack() : {};
      const photos = {};
      Object.keys(pack).sort().forEach(function (k) { photos[k] = pack[k]; });
      const teams = (App.teams ? App.teams.list : []).slice().sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
      return { w: App.worldJSON(), p: JSON.stringify(photos), t: JSON.stringify(teams), x: JSON.stringify(extras()), a: JSON.stringify(App.songs ? App.songs.all() : {}) };
    });
  };
  App.backupSummary = function () {
    const w = App.world; if (!w) return null;
    const t = userTeam(), r = w.season.rec[t.id] || { W: 0, L: 0, T: 0 };
    return { team: t.name, short: t.short, color: t.color, year: w.season.year, rec: r.W + '勝' + r.L + '敗' + (r.T ? r.T + '分' : ''), players: Object.keys(w.players).filter(function (id) { const p = w.players[id]; return p.origin === 'success' || p.origin === 'import'; }).length };
  };
  // バックアップを読み込んで、この端末のデータを置き換える
  App.applyBackup = function (b) {
    const w = b && b.world;
    if (!w || typeof w !== 'object' || !Array.isArray(w.teams) || !w.teams.length || !w.players || !w.season || !w.teams.some(function (t) { return t && t.isUser; })) return Promise.reject(new Error('bad'));
    if (App.pbStop) App.pbStop();
    if (App.vsReset) App.vsReset();
    w.teams.forEach(function (t) { L.validateTeam(w, t); });
    App.world = w;
    DS.saveLocal(w);
    if (b.extras && typeof b.extras === 'object') {
      Object.keys(EXTRA_KEYS).forEach(function (k) { const v = b.extras[k]; if (typeof v === 'string' && v.length < 500000) { try { localStorage.setItem(EXTRA_KEYS[k], v); } catch (e) { /* noop */ } } });
      if (G.FX && typeof b.extras.mute === 'string') G.FX.setMuted(b.extras.mute === '1');
      App.sub.pen.intro = b.extras.intro !== '0';
    }
    const jobs = [];
    if (b.photos && typeof b.photos === 'object' && App.photo) jobs.push(App.photo.clear().then(function () { return App.photo.unpack(b.photos); }));
    if (Array.isArray(b.teams) && App.teams) jobs.push(App.teams.replaceAll(b.teams));
    if (b.audio && typeof b.audio === 'object' && App.songs) jobs.push(App.songs.replaceAll(b.audio));
    return Promise.all(jobs).then(function () {
      if (App.photo) App.photo.gc(w);
      App.go('home');
    });
  };
  function stamp() { const d = new Date(); const z = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()); }
  App.actions.saveFileExport = function () {
    App.toast('セーブファイルを作っています…');
    App.backupParts().then(function (x) {
      const text = '{"kind":"diamond-slot-save","v":1,"at":' + Date.now() + ',"world":' + x.w + ',"photos":' + x.p + ',"teams":' + x.t + ',"extras":' + x.x + ',"audio":' + x.a + '}';
      App.saveFile('diamondslot_' + stamp() + '.json', text);
    });
  };
  App.actions.saveFileImport = function (el) {
    const f = el.files && el.files[0]; if (!f) return;
    el.value = '';
    f.text().then(function (text) {
      let b;
      try { b = JSON.parse(text); } catch (e) { b = null; }
      if (!b || b.kind !== 'diamond-slot-save' || !b.world) { App.toast('セーブファイルではないようです（diamondslot_〜.json を選んでください）'); return; }
      const nPh = b.photos && typeof b.photos === 'object' ? Object.keys(b.photos).length : 0, nT = Array.isArray(b.teams) ? b.teams.length : 0;
      App.confirm('セーブファイル（' + esc(b.at ? new Date(b.at).toLocaleString('ja-JP') : '') + '）を読み込み、この端末のデータを置き換えます。写真 ' + nPh + '枚・保存チーム ' + nT + 'チームも入れ替わります。', '読み込む', function () {
        App.applyBackup({ world: b.world, photos: b.photos, teams: b.teams, extras: b.extras, audio: b.audio }).then(function () { App.toast('セーブファイルを読み込みました'); }, function () { App.toast('セーブファイルが壊れているため読み込めませんでした'); });
      });
    }, function () { App.toast('ファイルを読めませんでした'); });
  };

  /* ---------- 実行環境の機能（Claude のページで使えるもの。単体のブラウザでは null） ---------- */
  const capP = {};
  App.cap = function (name) {
    if (!capP[name]) {
      try { capP[name] = (G.claude && G.claude.use) ? Promise.resolve(G.claude.use(name)).catch(function () { return null; }) : Promise.resolve(null); }
      catch (e) { capP[name] = Promise.resolve(null); }
    }
    return capP[name];
  };
  // ファイルを保存（Claude のページでは保存の確認が出る。単体のブラウザでは通常のダウンロード）
  App.saveFile = function (filename, data) {
    return App.cap('downloads').then(function (dl) {
      if (dl) {
        return dl.save({ filename: filename, data: data }).then(function () { App.toast('保存しました'); return true; }, function (e) {
          const c = e && e.code;
          if (c !== 'declined') App.toast(c === 'rate_limited' ? '少し待ってからもう一度お試しください' : 'ここでは保存できませんでした。画像は長押し（右クリック）で保存できます');
          return false;
        });
      }
      if (G.claude) { App.toast('ここでは保存できませんでした。画像は長押し（右クリック）で保存できます'); return false; }
      try {
        const blob = data instanceof Blob ? data : new Blob([data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
        return true;
      } catch (e) { App.toast('保存できませんでした'); return false; }
    });
  };

  /* ---------- 画面 ---------- */
  App.go = function (v) {
    if (App.view !== v && App.onLeave[App.view]) App.onLeave[App.view]();
    App.view = v;
    try { localStorage.setItem('diamondSlot.view', v); } catch (e) { /* noop */ }
    App.render();
    window.scrollTo(0, 0);
  };
  App.render = function () {
    const root = $('#view');
    if (!App.world) { root.innerHTML = onboardingHtml(); renderTop(); renderTabs(); return; }
    const f = App.views[App.view] || App.views.home;
    try {
      root.innerHTML = f();
    } catch (e) {
      // 1つの画面が描けなくても、ほかの画面やデータの保存には行けるようにする
      App.reportError(e, '画面:' + App.view);
      root.innerHTML = renderErrorHtml();
    }
    try { renderTop(); } catch (e) { App.reportError(e, '上部バー'); }
    renderTabs();
    if (App.after && App.after[App.view]) { try { App.after[App.view](); } catch (e) { App.reportError(e, '画面:' + App.view); } }
  };
  function renderErrorHtml() {
    const home = App.view === 'home';
    return '<section class="panel stack" style="max-width:640px;margin:0 auto"><h2>この画面を表示できませんでした</h2>' +
      '<p class="small muted" style="margin:0">データの一部が想定と違うため、画面を作れませんでした。ほかの画面は使えることが多いので、' + (home ? 'チームや名鑑の画面を開くか、' : 'ホームに戻るか、') + '念のためセーブファイルで控えを取ってください。</p>' +
      '<div class="row">' + (home ? '<button class="btn primary" data-act="go" data-v="team">チームの画面へ</button>' : '<button class="btn primary" data-act="go" data-v="home">ホームに戻る</button>') +
      '<button class="btn" data-act="saveFileExport">セーブファイルを保存</button>' + (G.DSGuard ? '<button class="btn" data-act="errDetails">くわしい情報</button>' : '') + '</div></section>';
  }
  App.actions.errDetails = function () { if (G.DSGuard) G.DSGuard.details(); };
  function renderTop() {
    const el = $('#toprec');
    if (!App.world) { el.innerHTML = ''; return; }
    const w = App.world, t = userTeam();
    const sd = L.standings(w);
    const idx = sd.findIndex(function (x) { return x.t.id === t.id; });
    const r = w.season.rec[t.id];
    el.innerHTML = App.teamMark(t) + '<span class="tsn">' + esc(t.short) + '</span> <b>' + r.W + '-' + r.L + (r.T ? '-' + r.T : '') + '</b> <span>' + (idx + 1) + '位</span>' +
      '<button class="icon-btn sound-btn' + (G.FX && !G.FX.isMuted() ? ' on' : '') + '" data-act="toggleSoundTop" aria-label="効果音の切り替え">' + (G.FX && G.FX.isMuted() ? '音OFF' : '音ON') + '</button>' +
      '<button class="icon-btn" data-act="settings" aria-label="設定">設定</button>';
  }
  function renderTabs() {
    const tabs = [['home', '◆', 'ホーム'], ['success', '7', 'サクセス'], ['team', '9', 'チーム'], ['pennant', '▶', 'ペナント'], ['versus', 'VS', '対戦'], ['vault', '★', '名鑑']];
    $('#tabbar').innerHTML = tabs.map(function (t) {
      return '<button data-act="go" data-v="' + t[0] + '" class="' + (App.view === t[0] ? 'on' : '') + '"' + (App.world ? '' : ' disabled') + '><span class="ti">' + t[1] + '</span>' + t[2] + '</button>';
    }).join('');
  }
  App.renderTop = renderTop;

  /* ---------- モーダル・トースト ---------- */
  App.modal = function (html, opt) {
    opt = opt || {};
    App.closeModal();
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.id = 'modal';
    bg.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' + (opt.title ? '<div class="modal-h"><h2>' + opt.title + '</h2>' + (opt.noClose ? '' : '<button class="close-x" data-act="closeModal" aria-label="閉じる">×</button>') + '</div>' : '') + '<div id="modal-body">' + html + '</div></div>';
    if (!opt.noClose) bg.addEventListener('click', function (e) { if (e.target === bg) App.closeModal(); });
    document.body.appendChild(bg);
    App.modalOnClose = opt.onClose || null;
    return bg;
  };
  App.closeModal = function () {
    const m = $('#modal');
    if (m) { m.remove(); const f = App.modalOnClose; App.modalOnClose = null; if (f) f(); }
  };
  App.modalBody = function () { return $('#modal-body'); };
  let toastTimer = null;
  App.toast = function (msg) {
    let el = $('#toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2600);
  };
  App.confirm = function (text, okLabel, onOk) {
    App.modal('<p style="margin:0 0 14px">' + text + '</p><div class="row" style="justify-content:flex-end"><button class="btn" data-act="closeModal">やめる</button><button class="btn danger" id="cfm-ok">' + esc(okLabel) + '</button></div>', { title: '確認' });
    $('#cfm-ok').addEventListener('click', function () { App.closeModal(); onOk(); });
  };
  App.copyText = function (text) {
    function fallback() {
      const ta = $('#copy-area');
      if (ta) { ta.value = text; ta.focus(); ta.select(); App.toast('選択しました。コピーしてください'); }
    }
    try {
      navigator.clipboard.writeText(text).then(function () { App.toast('コピーしました'); }, fallback);
    } catch (e) { fallback(); }
  };

  /* ---------- 共通ヘルパ ---------- */
  function userTeam() { return App.world.teams.find(function (t) { return t.isUser; }); }
  App.userTeam = userTeam;
  App.rk = function (v) { const r = DS.rankOf(v); return '<span class="rk rk-' + r + '">' + r + '</span>'; };
  App.rkL = function (r) { return '<span class="rk rk-' + r + '">' + r + '</span>'; };
  const ARROW_R = { R: '→', DR: '↘', D: '↓', DL: '↙', L: '←', S2: '↑' };
  const ARROW_L = { R: '←', DR: '↙', D: '↓', DL: '↘', L: '→', S2: '↑' };
  App.pitchArrow = function (k, throws) { const dir = DS.PITCHES[k] ? DS.PITCHES[k].dir : 'R'; return (throws === 'L' ? ARROW_L : ARROW_R)[dir]; };
  App.posName = function (p) { return p.type === 'P' ? DS.POS[p.pos].n : DS.POS[p.pos].n; };
  App.condHtml = function (c) { c = c || 0; const s = { 2: '↑', 1: '↗', 0: '→', '-1': '↘', '-2': '↓' }[c]; return '<span class="cond c' + c + '" title="調子">' + s + '</span>'; };
  App.abName = function (p, id) {
    if (id === 'killer' && p.killerTeam && App.world) { const t = L.teamById(App.world, p.killerTeam); if (t) return t.short + 'キラー'; }
    return ABIL[id] ? ABIL[id].n : id;
  };
  const KIND_ORDER = { g: 0, b: 2, br: 3, gr: 4, r: 6 };
  App.abilityChips = function (p, opt) {
    opt = opt || {};
    const items = [];
    p.sp.forEach(function (id) { const a = ABIL[id]; if (!a) return; items.push({ o: KIND_ORDER[a.k], html: '<button class="ab ab-' + a.k + (opt.fresh && opt.fresh.indexOf(id) >= 0 ? ' new' : '') + '" data-act="abinfo" data-id="' + id + '">' + esc(App.abName(p, id)) + '</button>' }); });
    DS.rankKeys(p).forEach(function (k) {
      const gold = AB.UPGRADE_RANK[k];
      if (gold && DS.has(p, gold)) return;
      const r = DS.rankOfAbil(p, k);
      if (r === 'D') return;
      const v = AB.rankVal(r);
      items.push({ o: v > 0 ? 1 : 5, html: '<button class="ab ab-rank ab-' + (v > 0 ? 'b' : 'r') + '" data-act="rankinfo" data-k="' + k + '">' + AB.RANK_ABIL[k].n + '<b>' + r + '</b></button>' });
    });
    items.sort(function (a, b) { return a.o - b.o; });
    if (!items.length) return '<div class="muted small">特殊能力なし</div>';
    return '<div class="chips">' + items.map(function (x) { return x.html; }).join('') + '</div>';
  };
  App.trajHtml = function (t) {
    let s = '<span class="traj" title="弾道' + t + '">';
    for (let i = 1; i <= 4; i++) s += '<i class="' + (i <= t ? 'on' : '') + '" style="height:' + (4 + i * 3) + 'px"></i>';
    return s + '</span>';
  };
  function bstat(label, val, shown, gain) {
    const r = DS.rankOf(val);
    const g = gain ? (gain > 0 ? '<span class="up">+' + gain + '</span>' : '<span class="dn">' + gain + '</span>') : '';
    return '<div class="bstat rk-' + r + (gain > 0 ? ' gain-up' : '') + '"><span class="k">' + label + '</span><span class="v"><span class="rk rk-' + r + '">' + r + '</span> <span style="color:var(--chalk)">' + shown + '</span>' + g + '</span><span></span><div class="bar"><i style="width:' + Math.max(2, Math.min(100, val)) + '%"></i></div></div>';
  }
  App.basicsHtml = function (p, gains) {
    gains = gains || {};
    if (p.type === 'B') {
      return '<div class="basics">' +
        '<div class="bstat"><span class="k">弾道</span><span class="v">' + App.trajHtml(p.traj) + ' <span style="color:var(--chalk)">' + p.traj + '</span>' + (gains.traj ? '<span class="up">+' + gains.traj + '</span>' : '') + '</span><span></span><div class="bar" style="color:var(--led)"><i style="width:' + p.traj * 25 + '%"></i></div></div>' +
        bstat('ミート', p.meet, p.meet, gains.meet) + bstat('パワー', p.power, p.power, gains.power) + bstat('走力', p.speed, p.speed, gains.speed) +
        bstat('肩力', p.arm, p.arm, gains.arm) + bstat('守備力', p.field, p.field, gains.field) + bstat('捕球', p.catch, p.catch, gains.catch) + '</div>';
    }
    const vScore = DS.clamp((p.velo - 110) * 2, 1, 100);
    let html = '<div class="basics">' +
      '<div class="bstat rk-' + DS.rankOf(vScore) + '"><span class="k">球速</span><span class="v"><span style="color:var(--chalk)">' + p.velo + '</span><span class="muted small">km/h</span>' + (gains.velo ? '<span class="up">+' + gains.velo + '</span>' : '') + '</span><span></span><div class="bar"><i style="width:' + vScore + '%"></i></div></div>' +
      bstat('コントロール', p.ctrl, p.ctrl, gains.ctrl) + bstat('スタミナ', p.stam, p.stam, gains.stam) + '</div>';
    html += '<div class="pitchlist" style="margin-top:8px">' + (p.pitches.length ? p.pitches.map(function (x) {
      let lv = ''; for (let i = 1; i <= 7; i++) lv += '<i class="' + (i <= x.lv ? 'on' : '') + '"></i>';
      return '<div class="pitch"><span class="arr">' + App.pitchArrow(x.k, p.throws) + '</span><span>' + esc(DS.PITCHES[x.k].n) + '</span><span class="lv" title="変化量' + x.lv + '">' + lv + '</span></div>';
    }).join('') : '<div class="muted small">変化球なし（ストレートのみ）</div>') + (gains.brk ? '<div class="small" style="color:var(--lamp-b)">変化球 +' + gains.brk + '</div>' : '') + '</div>';
    return html;
  };
  App.uniColor = function (p) { const cols = ['#ffb52e', '#7bd389', '#5aa9e6', '#f49cbb', '#f6c90e', '#e4572e', '#c7b4ff', '#4ecdc4']; return cols[(p.color || 0) % cols.length]; };
  App.sheetHead = function (p, extra, opt2) {
    const ov = DS.overall(p);
    const sub = [App.posName(p), DS.handStr(p)];
    if (p.type === 'B' && p.sub && p.sub.length) sub.push('サブ:' + p.sub.map(function (s) { return DS.POS[s].s; }).join(''));
    return '<div class="sheet-head"><div class="uni ava-box" style="position:relative;overflow:visible"><div style="width:100%;height:100%;border-radius:10px;overflow:hidden">' + (App.avatar ? App.avatar(p) : '') + '</div>' + (p.num ? '<span class="num-badge">' + p.num + '</span>' : '') + (opt2 && opt2.noCam ? '' : '<button class="ph-cam" data-act="photoEdit" data-id="' + p.id + '" aria-label="写真を設定" title="写真を設定">' + (App.CAM_ICON || '写') + '</button>') + '</div>' +
      '<div style="min-width:0"><div class="sheet-name">' + esc(p.name) + '</div><div class="sheet-sub">' + sub.join('・') + (extra || '') + '</div>' +
      '<div class="sheet-sub">成長:' + esc(p.growth) + '　素質:' + esc(p.talent) + (p.draft ? '　' + esc(p.draft) : '') + '</div></div>' +
      '<div class="ovr"><div class="small muted">総合</div>' + App.rk(ov) + '<div class="n">' + ov + '</div></div></div>';
  };

  /* ---------- 選手詳細 ---------- */
  function batRow(label, s) {
    s = s || {};
    const b = L.batLine(s);
    return '<tr><td class="l">' + label + '</td><td>' + (s.G || 0) + '</td><td>' + (s.PA || 0) + '</td><td>' + DS.fmtAvg(s.H || 0, s.AB || 0) + '</td><td>' + (s.H || 0) + '</td><td>' + (s.HR || 0) + '</td><td>' + (s.RBI || 0) + '</td><td>' + (s.SB || 0) + '</td><td>' + (s.BB || 0) + '</td><td>' + (s.SO || 0) + '</td><td>' + (s.AB ? b.ops.toFixed(3) : '-') + '</td></tr>';
  }
  function pitRow(label, s) {
    s = s || {};
    return '<tr><td class="l">' + label + '</td><td>' + (s.pG || 0) + '</td><td>' + (s.W || 0) + '</td><td>' + (s.L || 0) + '</td><td>' + (s.SV || 0) + '</td><td>' + (s.HLD || 0) + '</td><td>' + DS.fmtIP(s.OUT || 0) + '</td><td>' + (s.pSO || 0) + '</td><td>' + DS.fmtERA(s.ER || 0, s.OUT || 0) + '</td><td>' + (s.OUT ? L.pitLine(s).whip.toFixed(2) : '-') + '</td></tr>';
  }
  App.statsBlock = function (p) {
    const w = App.world;
    const cur = w.season.stats[p.id];
    const rows = [];
    p.career.forEach(function (c) { rows.push({ label: c.y + ' ' + c.t, s: c.s }); });
    if (cur) { const t = L.teamOfPlayer(w, p.id); rows.push({ label: w.season.year + ' ' + (t ? t.short : '') + '（今季）', s: cur }); }
    if (!rows.length) return '<div class="muted small">まだ公式戦の成績はありません</div>';
    const tot = {};
    rows.forEach(function (r) { Object.keys(r.s).forEach(function (k) { tot[k] = (tot[k] || 0) + r.s[k]; }); });
    let html = '<div class="tbl-wrap"><table class="tbl">';
    if (p.type === 'B') {
      html += '<tr><th class="l">年度</th><th>試合</th><th>打席</th><th>打率</th><th>安打</th><th>本塁打</th><th>打点</th><th>盗塁</th><th>四球</th><th>三振</th><th>OPS</th></tr>';
      rows.forEach(function (r) { html += batRow(esc(r.label), r.s); });
      if (rows.length > 1) html += batRow('<b>通算</b>', tot);
    } else {
      html += '<tr><th class="l">年度</th><th>登板</th><th>勝</th><th>敗</th><th>S</th><th>H</th><th>投球回</th><th>奪三振</th><th>防御率</th><th>WHIP</th></tr>';
      rows.forEach(function (r) { html += pitRow(esc(r.label), r.s); });
      if (rows.length > 1) html += pitRow('<b>通算</b>', tot);
    }
    return html + '</table></div>';
  };
  App.showPlayer = function (pid) {
    const w = App.world;
    const p = w.players[pid];
    if (!p) return;
    const team = L.teamOfPlayer(w, pid);
    const inVault = w.vault.indexOf(pid) >= 0;
    const ut = userTeam();
    const st = w.season;
    let tags = '';
    if (team) tags += '　' + esc(team.short);
    if (st.inj[pid] > 0) tags += '　<span class="tag inj">故障 残り' + st.inj[pid] + '日</span>';
    if (App.songs && App.songs.has(pid)) tags += '　<span class="tag song">♪ ' + ['in', 'ch'].filter(function (k) { return App.songs.get(pid, k); }).map(function (k) { return k === 'in' ? '登場曲' : '応援歌'; }).join('・') + '</span>';
    let acts = '';
    if (inVault) acts += '<button class="btn primary" data-act="vaultAdd" data-id="' + pid + '">チームに登録</button>';
    acts += '<button class="btn" data-act="photoEdit" data-id="' + pid + '">' + (App.photo && App.photo.has(pid) ? '写真を変える' : '写真を設定') + '</button>';
    acts += '<button class="btn" data-act="cardImage" data-id="' + pid + '">カード画像</button>';
    if (inVault || (team && team.isUser)) acts += '<button class="btn" data-act="renamePlayer" data-id="' + pid + '">名前・背番号</button>';
    if (App.songEditor) acts += '<button class="btn" data-act="songEdit" data-id="' + pid + '">' + (App.songs && App.songs.has(pid) ? '♪ 登場曲・応援歌' : '登場曲・応援歌') + '</button>';
    if (team && team.isUser) acts += '<button class="btn" data-act="teamRemove" data-id="' + pid + '">' + (p.origin === 'success' || p.origin === 'import' ? '名鑑へ移す' : '自由契約にする') + '</button>';
    if (inVault || (team && team.isUser)) acts += '<button class="btn" data-act="exportPlayer" data-id="' + pid + '">選手コード</button>';
    if (inVault) acts += '<button class="btn danger" data-act="vaultDelete" data-id="' + pid + '">削除</button>';
    const titles = p.titles && p.titles.length ? '<div class="sep"></div><h3>タイトル・表彰</h3><div class="chips" style="margin-top:6px">' + p.titles.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' : '';
    App.modal(
      App.sheetHead(p, tags) +
      '<div class="sep"></div>' + App.basicsHtml(p) +
      '<div class="sep"></div><h3 style="margin-bottom:6px">特殊能力</h3>' + App.abilityChips(p) +
      '<div class="small muted" style="margin-top:6px">能力をタップすると効果を表示</div><div id="abdesc" class="small" style="margin-top:6px;min-height:1.4em"></div>' +
      '<div class="sep"></div><h3 style="margin-bottom:6px">成績</h3>' + App.statsBlock(p) + titles +
      (acts ? '<div class="sep"></div><div class="row">' + acts + '</div><textarea id="copy-area" hidden readonly></textarea>' : ''),
      { title: '選手データ' }
    );
  };

  /* ---------- アクション ---------- */
  const A = App.actions;
  A.go = function (el) { App.go(el.dataset.v); };
  A.closeModal = function () { App.closeModal(); };
  A.player = function (el) { App.showPlayer(el.dataset.id); };
  A.abinfo = function (el) {
    const a = ABIL[el.dataset.id]; if (!a) return;
    const txt = AB.KIND_NAME[a.k] + '「' + a.n + '」：' + a.d + (a.up ? '（下位：' + ABIL[a.up].n + '）' : a.upRank ? '（下位：' + AB.RANK_ABIL[a.upRank].n + '）' : '');
    const box = $('#abdesc'); if (box) box.textContent = txt; else App.toast(txt);
  };
  A.rankinfo = function (el) {
    const k = el.dataset.k; const ra = AB.RANK_ABIL[k];
    const txt = ra.n + '（A〜G）：' + ra.d + '。A〜Cは青、Dは無し、E〜Gは赤。';
    const box = $('#abdesc'); if (box) box.textContent = txt; else App.toast(txt);
  };
  A.vaultAdd = function (el) {
    const msg = L.addToTeam(App.world, userTeam(), el.dataset.id);
    if (msg) { App.toast(msg); return; }
    L.autoArrange(App.world, userTeam());
    App.save(); App.closeModal(); App.render();
    const np = App.world.players[el.dataset.id];
    if (G.FX) { G.FX.play('fanfare'); G.FX.confetti({ n: 90 }); G.FX.cutin('入団!!', { theme: 'gold', dur: 1500, sub: (np ? np.name : '') + '　オーダーにおまかせで反映しました', sound: false }); }
    else App.toast('チームに登録し、おまかせでオーダーに反映しました');
  };
  A.teamRemove = function (el) {
    const pid = el.dataset.id; const p = App.world.players[pid];
    const toVault = p.origin === 'success' || p.origin === 'import';
    const run = function () {
      const msg = L.removeFromTeam(App.world, userTeam(), pid, toVault);
      if (msg) { App.toast(msg); return; }
      App.save(); App.closeModal(); App.toast(toVault ? '名鑑へ移しました' : '自由契約にしました'); App.render();
    };
    const why = L.canRemove(App.world, userTeam(), pid);
    if (why) { App.toast(why); return; }
    if (toVault) run(); else App.confirm(esc(p.name) + 'を自由契約にします。この選手はいなくなります。', '自由契約', run);
  };
  A.vaultDelete = function (el) {
    const pid = el.dataset.id; const p = App.world.players[pid];
    App.confirm(esc(p.name) + 'を名鑑から削除します。元に戻せません。', '削除する', function () {
      App.world.vault = App.world.vault.filter(function (x) { return x !== pid; });
      delete App.world.players[pid];
      if (App.photo) App.photo.remove(pid);
      if (App.songs) { App.songs.remove(pid, 'in'); App.songs.remove(pid, 'ch'); }
      App.save(); App.toast('削除しました'); App.render();
    });
  };
  A.renamePlayer = function (el) {
    const p = App.world.players[el.dataset.id]; if (!p) return;
    App.modal('<div class="stack"><label class="fld">名前（12文字まで）<input type="text" id="rn-name" maxlength="12" value="' + esc(p.name) + '"></label>' +
      '<label class="fld">背番号（0〜99）<input type="number" id="rn-num" min="0" max="99" inputmode="numeric" value="' + (p.num || 0) + '"></label>' +
      '<p class="small muted" style="margin:0">名前は全角・半角どちらでもOK。苗字と名前のあいだにスペースを入れると、実況では苗字で呼ばれます。</p>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn" data-act="player" data-id="' + p.id + '">やめる</button><button class="btn primary" data-act="renameGo" data-id="' + p.id + '">変更する</button></div></div>', { title: '名前・背番号を変える' });
  };
  A.renameGo = function (el) {
    const w = App.world, p = w.players[el.dataset.id]; if (!p) return;
    const name = (($('#rn-name') || {}).value || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12);
    const num = Math.round(Number(($('#rn-num') || {}).value));
    if (!name) { App.toast('名前を入力してください'); return; }
    if (!(num >= 0 && num <= 99)) { App.toast('背番号は0〜99で入力してください'); return; }
    const team = L.teamOfPlayer(w, p.id);
    if (team && num) {
      const dup = team.roster.map(function (id) { return w.players[id]; }).find(function (q) { return q && q.id !== p.id && q.num === num; });
      if (dup) { dup.num = p.num || 0; App.toast('背番号' + num + 'は' + dup.name + 'と入れ替えました'); }
    }
    p.name = name; p.num = num;
    App.save();
    App.showPlayer(p.id);
    if (G.FX) G.FX.play('coin');
  };
  A.exportPlayer = function (el) {
    const p = App.world.players[el.dataset.id];
    const copy = JSON.parse(JSON.stringify(p, function (k, v) { return k.charAt(0) === '_' ? undefined : v; }));
    copy.career = []; copy.titles = [];
    if (App.photo && App.photo.has(p.id)) copy.photo = App.photo.data(p.id);
    const code = 'DSP1:' + DS.toCode(copy);
    const ta = $('#copy-area'); if (ta) { ta.hidden = false; ta.value = code; }
    App.copyText(code);
  };
  A.settings = function () { App.showSettings(); };
  A.toggleSoundTop = function () { G.FX.setMuted(!G.FX.isMuted()); if (!G.FX.isMuted()) G.FX.play('coin'); renderTop(); };

  /* ---------- 立ち上げ（新規） ---------- */
  const COLORS = ['#ffb52e', '#e4572e', '#5aa9e6', '#7bd389', '#f49cbb', '#c7b4ff', '#f6c90e', '#4ecdc4'];
  const NEW = { name: 'ダイヤモンズ', short: 'ダイヤ', color: COLORS[0], level: 'normal', games: 60, dh: true };
  function onboardingHtml() {
    const opt = function (key, val, label) { return '<button class="opt' + (NEW[key] === val ? ' on' : '') + '" data-act="newOpt" data-k="' + key + '" data-v="' + val + '">' + label + '</button>'; };
    return '<div class="stack" style="max-width:640px;margin:0 auto">' +
      '<section class="hero"><div class="eyebrow">BASEBALL SLOT × PENNANT</div><h1>ダイヤモンドスロット</h1>' +
      '<p>スロットを回して高校3年間を駆け抜け、オリジナル選手を育成。育てた選手でチームを作り、ペナントレースをオートで戦わせよう。</p></section>' +
      '<section class="panel stack"><h3>続きから遊ぶ</h3><p class="small muted" style="margin:0">別の端末で遊んでいたデータがあれば、ここから読み込めます。はじめての人は下の「チームを結成する」へ。</p>' +
      '<div class="row"><button class="btn primary" data-act="cloudResume">クラウドセーブから続ける</button><span class="small muted">' + (G.claude ? '別の端末でクラウドに保存したデータを読み込みます' : 'GitHub に保存したデータを、トークンを貼り付けて読み込みます') + '</span></div>' +
      '<div class="row"><label class="btn file-btn">セーブファイルを読み込む<input type="file" accept=".json,application/json" data-change="saveFileImport"></label></div>' +
      '<details class="code-box"><summary>セーブコードを貼り付ける</summary><textarea id="nt-code" aria-label="セーブコード" style="margin-top:8px"></textarea><div class="row" style="margin-top:8px"><button class="btn" data-act="importSave" data-src="nt-code">読み込む</button></div></details></section>' +
      '<section class="panel stack"><h2>チームを結成する</h2>' +
      '<label class="fld">チーム名<input type="text" id="nt-name" maxlength="16" value="' + esc(NEW.name) + '"></label>' +
      '<label class="fld">略称（スコアボード表示・2〜3文字）<input type="text" id="nt-short" maxlength="3" value="' + esc(NEW.short) + '"></label>' +
      '<div class="fld">チームカラー<div class="opts">' + COLORS.map(function (c) { return '<button class="opt' + (NEW.color === c ? ' on' : '') + '" data-act="newOpt" data-k="color" data-v="' + c + '" aria-label="カラー ' + c + '"><span class="tm-dot" style="background:' + c + ';margin:0"></span></button>'; }).join('') + '</div></div>' +
      '<div class="fld">ライバル球団の強さ<div class="opts">' + Object.keys(L.LEVEL_NAMES).map(function (k) { return opt('level', k, L.LEVEL_NAMES[k]); }).join('') + '</div></div>' +
      '<div class="fld">1シーズンの試合数<div class="opts">' + [30, 60, 90, 143].map(function (n) { return opt('games', n, n + '試合'); }).join('') + '</div></div>' +
      '<div class="fld">DH制<div class="opts">' + opt('dh', true, 'あり') + opt('dh', false, 'なし（投手も打席に立つ）') + '</div></div>' +
      '<p class="small muted" style="margin:0">リーグは6球団。最初は控えレベルの選手でスタートします。サクセスで選手を育てて入れ替えていきましょう。</p>' +
      '<button class="btn primary" data-act="newWorld">チーム結成！</button></section>' +

      '</div>';
  }
  A.newOpt = function (el) {
    const k = el.dataset.k; let v = el.dataset.v;
    if (k === 'games') v = Number(v); if (k === 'dh') v = v === 'true';
    NEW.name = ($('#nt-name') || {}).value || NEW.name; NEW.short = ($('#nt-short') || {}).value || NEW.short;
    NEW[k] = v; App.render();
  };
  A.newWorld = function () {
    const name = ($('#nt-name').value || '').trim() || 'ダイヤモンズ';
    const short = ($('#nt-short').value || '').trim() || name.slice(0, 2);
    App.world = L.createWorld({ teamName: name, teamShort: short, color: NEW.color, level: NEW.level, games: NEW.games, dh: NEW.dh });
    App.save();
    App.go('home');
    App.toast('「' + name + '」結成！ まずはサクセスで選手を育てよう');
  };
  A.importSave = function (el) {
    const ta = $('#' + el.dataset.src);
    const code = (ta && ta.value || '').trim();
    if (!code) { App.toast('コードを貼り付けてください'); return; }
    // エラー画面で書き出したセーブ（文字）もここで戻せる
    if (code.charAt(0) === '{') {
      let b = null;
      try { b = JSON.parse(code); } catch (e) { b = null; }
      if (!b || b.kind !== 'diamond-slot-save' || !b.world) { App.toast('セーブデータの文字を読み込めませんでした。全体をコピーできているか確認してください'); return; }
      App.closeModal();
      App.applyBackup({ world: b.world, photos: b.photos, teams: b.teams, extras: b.extras, audio: b.audio }).then(function () { App.toast('セーブデータを読み込みました'); }, function () { App.toast('セーブデータが壊れているため読み込めませんでした'); });
      return;
    }
    try {
      const raw = code.indexOf('DSS1:') === 0 ? code.slice(5) : code;
      const w = DS.fromCode(raw);
      if (!w || !w.teams || !w.players || !w.season) throw new Error('bad');
      if (App.pbStop) App.pbStop();
      const pack = w.photoPack; delete w.photoPack;
      App.world = w; App.save(); App.closeModal();
      const done = function (n) { if (App.photo) App.photo.gc(w); App.go('home'); App.toast('セーブデータを読み込みました' + (n ? '（写真 ' + n + '枚）' : '')); };
      if (pack && App.photo) App.photo.unpack(pack).then(done); else done(0);
    } catch (e) { App.toast('コードを読み込めませんでした。全体をコピーできているか確認してください'); }
  };

  /* ---------- 設定 ---------- */
  App.showSettings = function () {
    if (!App.world) return;
    const w = App.world;
    const opt = function (key, val, label) { return '<button class="opt' + (w.settings[key] === val ? ' on' : '') + '" data-act="setOpt" data-k="' + key + '" data-v="' + val + '">' + label + '</button>'; };
    App.modal(
      '<div class="stack">' +
      (App.cloudSettingsHtml ? '<div id="cloud-box">' + App.cloudSettingsHtml() + '</div><div class="sep"></div>' : '') +
      '<div><h3>次のシーズンの設定</h3><p class="small muted" style="margin:4px 0 8px">今のシーズンには影響しません。ライバルの強さ：' + L.LEVEL_NAMES[w.settings.level] + '</p>' +
      '<div class="fld">試合数<div class="opts">' + [30, 60, 90, 143].map(function (n) { return opt('games', n, n + '試合'); }).join('') + '</div></div>' +
      '<div class="fld" style="margin-top:8px">DH制<div class="opts">' + opt('dh', true, 'あり') + opt('dh', false, 'なし') + '</div></div></div>' +
      '<div class="sep"></div><div><h3>自軍の名前とカラー</h3><div class="stack" style="margin-top:6px">' +
      '<div class="grid2 tight"><label class="fld">チーム名<input type="text" id="te-name" maxlength="16" value="' + esc(userTeam().name) + '"></label><label class="fld">略称（2〜3文字）<input type="text" id="te-short" maxlength="3" value="' + esc(userTeam().short) + '"></label></div>' +
      '<div class="fld">チームカラー<div class="opts" id="te-colors">' + COLORS.map(function (c) { return '<button class="opt' + (userTeam().color === c ? ' on' : '') + '" data-act="teColor" data-v="' + c + '" aria-label="カラー ' + c + '"><span class="tm-dot" style="background:' + c + ';margin:0"></span></button>'; }).join('') + '</div></div>' +
      '<div class="row"><button class="btn" data-act="teSave">変更する</button><span class="small muted">保存チームや過去の記録の名前はそのままです</span></div></div></div>' +
      '<div class="sep"></div><div><h3>球団ロゴ</h3><p class="small muted" style="margin:4px 0 8px">好きな画像を球団のロゴにできます。スコアボードや順位表、VSカードに表示されます。</p><div class="logo-list">' +
      w.teams.map(function (t) { return '<button class="logo-item" data-act="teamLogo" data-id="' + t.id + '">' + (App.photo && App.photo.has('team:' + t.id) ? '<img src="' + App.photo.url('team:' + t.id) + '" alt="">' : '<span class="logo-ph" style="background:' + esc(t.color) + '">' + esc(t.short.charAt(0)) + '</span>') + '<span>' + esc(t.short) + (t.isUser ? ' <span class="tag succ">自軍</span>' : '') + '</span></button>'; }).join('') + '</div></div>' +
      (App.songEditor ? '<div class="sep"></div><div><h3>登場曲・応援歌</h3><p class="small muted" style="margin:4px 0 8px">選手データの「登場曲・応援歌」から、選手ごとに曲を設定できます（いま ' + (App.songs ? App.songs.count() : 0) + '曲）。試合中は「じっくり」「ふつう」「はやい」のときに流れます。</p><div class="row"><button class="btn small ' + (App.sub.pen.music !== false ? 'on' : '') + '" data-act="musicToggle">試合で流す ' + (App.sub.pen.music !== false ? 'ON' : 'OFF') + '</button></div></div>' : '') +
      (App.voiceSettingsHtml ? '<div class="sep"></div>' + App.voiceSettingsHtml() : '') +
      '<div class="sep"></div><div><h3>セーブファイル</h3><p class="small muted" style="margin:4px 0 8px">データはこのブラウザに自動保存されます。セーブファイルには写真・ロゴ・保存チームまで丸ごと入るので、別の端末への引っ越しや控えに使えます。</p>' +
      '<div class="row"><button class="btn primary" data-act="saveFileExport">セーブファイルを保存</button><label class="btn file-btn">セーブファイルを読み込む<input type="file" accept=".json,application/json" data-change="saveFileImport"></label></div></div>' +
      '<div class="sep"></div><details class="code-box"><summary>セーブコード（文字で持ち運ぶ）</summary><p class="small muted" style="margin:8px 0">コピーした文字を貼り付けて読み込めます。写真を含めると長くなります（写真1枚あたり約3〜4万文字）。</p>' +
      '<div class="row"><button class="btn" data-act="exportSave">セーブコードをコピー</button>' + (App.photo && Object.keys(App.photo.pack()).length ? '<button class="btn" data-act="exportSave" data-photo="1">写真・ロゴ込みでコピー</button>' : '') + '</div>' +
      '<textarea id="copy-area" hidden readonly style="margin-top:8px"></textarea>' +
      '<label class="fld" style="margin-top:10px">セーブコードを読み込む<textarea id="st-code"></textarea></label><div class="row" style="margin-top:6px"><button class="btn" data-act="importSave" data-src="st-code">読み込む</button></div></details>' +
      (App.aboutHtml ? '<div class="sep"></div>' + App.aboutHtml() : '') +
      '<div class="sep"></div><div><h3>最初からやり直す</h3><p class="small muted" style="margin:4px 0 8px">チーム・選手・成績をすべて消します。</p><button class="btn danger" data-act="resetAll">データを消して最初から</button></div>' +
      '<p class="small muted" style="margin:0;text-align:right">ダイヤモンドスロット　バージョン ' + App.VERSION + '</p>' +
      '</div>', { title: '設定' });
  };
  let teColor = null;
  A.teColor = function (el) { teColor = el.dataset.v; document.querySelectorAll('#te-colors .opt').forEach(function (b) { b.classList.toggle('on', b === el); }); };
  A.teSave = function () {
    const t = userTeam();
    const name = (($('#te-name') || {}).value || '').trim().slice(0, 16), short = (($('#te-short') || {}).value || '').trim().slice(0, 3);
    if (!name || !short) { App.toast('チーム名と略称を入力してください'); return; }
    t.name = name; t.short = short; if (teColor) t.color = teColor;
    teColor = null;
    App.save(); App.render(); App.showSettings();
    App.toast('チーム名とカラーを変更しました');
  };
  A.setOpt = function (el) {
    const k = el.dataset.k; let v = el.dataset.v;
    if (k === 'games') v = Number(v); if (k === 'dh') v = v === 'true';
    App.world.settings[k] = v; App.save(); App.showSettings();
  };
  A.exportSave = function (el) {
    const pb = App.pb;
    let neg = null;
    if (pb && pb.applied && pb.applied.length) { neg = pb.applied.map(function (x) { return [x[0], x[1], -x[2]]; }); L.applyDeltas(App.world, neg); }
    const withPhoto = el && el.dataset.photo && App.photo;
    const code = 'DSS1:' + DS.toCode(withPhoto ? Object.assign({}, App.world, { photoPack: App.photo.pack() }) : App.world);
    if (neg) L.applyDeltas(App.world, pb.applied);
    const ta = $('#copy-area'); if (ta) { ta.hidden = false; ta.value = code; }
    App.copyText(code);
  };
  A.resetAll = function () {
    App.confirm('本当にすべてのデータを消しますか？', '消して最初から', function () {
      if (App.pbStop) App.pbStop();
      DS.clearLocal(); if (App.photo) App.photo.clear(); App.world = null; App.pb = null; App.render();
    });
  };

  /* ---------- ホーム ---------- */
  App.views.home = function () {
    const w = App.world, t = userTeam(), st = w.season;
    const sd = L.standings(w);
    const idx = sd.findIndex(function (x) { return x.t.id === t.id; });
    const r = st.rec[t.id];
    const lineupOv = Math.round(t.lineup.reduce(function (s, e) { return s + DS.overall(w.players[e.pid]); }, 0) / Math.max(1, t.lineup.length));
    const rotOv = Math.round(t.rotation.reduce(function (s, id) { return s + DS.overall(w.players[id]); }, 0) / Math.max(1, t.rotation.length));
    let phase;
    if (st.phase === 'regular') {
      const g = L.todaysGames(w).find(function (x) { return x[0] === t.id || x[1] === t.id; });
      const opp = g ? L.teamById(w, g[0] === t.id ? g[1] : g[0]) : null;
      phase = '公式戦 第' + (st.day + 1) + '戦（全' + st.games + '試合）' + (opp ? '　次は ' + L.dateOf(w, st.day) + ' vs ' + esc(opp.name) : '');
    } else if (st.phase === 'series') phase = '優勝決定シリーズ ' + esc(L.teamById(w, st.series.a).short) + ' ' + st.series.wa + '-' + st.series.wb + ' ' + esc(L.teamById(w, st.series.b).short);
    else phase = 'シーズン終了';
    const mine = st.results.filter(function (x) { return x.home === t.id || x.away === t.id; }).slice(-6).reverse();
    const news = mine.map(function (x) {
      const home = x.home === t.id; const my = home ? x.hs : x.as, op = home ? x.as : x.hs;
      const opp = L.teamById(w, home ? x.away : x.home);
      const res = my > op ? '<b style="color:var(--lamp-b)">○</b>' : my < op ? '<b style="color:var(--red)">●</b>' : '△';
      return '<div>' + res + ' ' + my + '-' + op + ' vs ' + esc(opp.short) + (x.phase === 'series' ? '（決定シリーズ）' : '') + '</div>';
    }).join('');
    const created = Object.keys(w.players).map(function (id) { return w.players[id]; }).filter(function (p) { return p.origin === 'success'; });
    const recent = created.slice(-4).reverse();
    const hit = L.leaders(w, 'avg', 30).filter(function (x) { return x.t.id === t.id; })[0];
    const hr = L.leaders(w, 'HR', 30).filter(function (x) { return x.t.id === t.id; })[0];
    const win = L.leaders(w, 'W', 30).filter(function (x) { return x.t.id === t.id; })[0];
    return '<div class="stack">' + (App.cloudBanner ? App.cloudBanner() : '') +
      '<section class="hero' + (App.photo && App.photo.has('team:' + t.id) ? ' has-logo' : '') + '">' + (App.photo && App.photo.has('team:' + t.id) ? '<img class="hero-logo" src="' + App.photo.url('team:' + t.id) + '" alt="">' : '') + '<div class="eyebrow">' + st.year + ' SEASON</div><h1>' + esc(t.name) + (App.magicChip ? App.magicChip() : '') + '</h1><p>' + phase + '</p>' +
      '<div class="row"><button class="btn primary" data-act="go" data-v="success">' + (w.success ? 'サクセスの続きへ' : 'サクセスで選手を育成') + '</button><button class="btn" data-act="go" data-v="pennant">ペナントを観る</button><button class="btn" data-act="go" data-v="team">オーダーを組む</button><button class="btn" data-act="go" data-v="versus">対戦する</button></div></section>' +
      '<div class="kpis">' +
      '<div class="kpi"><div class="k">順位</div><div class="v">' + (idx + 1) + '位</div></div>' +
      '<div class="kpi"><div class="k">成績</div><div class="v">' + r.W + '勝' + r.L + '敗' + (r.T ? r.T + '分' : '') + '</div></div>' +
      '<div class="kpi"><div class="k">野手の平均総合</div><div class="v">' + App.rk(lineupOv) + ' ' + lineupOv + '</div></div>' +
      '<div class="kpi"><div class="k">先発陣の平均総合</div><div class="v">' + App.rk(rotOv) + ' ' + rotOv + '</div></div>' +
      '<div class="kpi"><div class="k">育成した選手</div><div class="v">' + created.length + '人</div></div>' +
      '<div class="kpi"><div class="k">残り試合</div><div class="v">' + (st.phase === 'regular' ? (st.games - st.day) : 0) + '</div></div>' +
      '</div>' +
      '<div class="grid2">' +
      '<section class="panel"><div class="panel-h"><h3>最近の試合</h3></div>' + (news ? '<div class="news">' + news + '</div>' : '<div class="empty">まだ試合をしていません。ペナントから開幕しよう</div>') +
      '<div class="sep"></div><div class="mini">' + (hit ? '<span>打率トップ <b>' + esc(DS.surname(hit.p.name)) + ' ' + DS.fmtAvg(Math.round(hit.v * 1000), 1000) + '</b></span>' : '') + (hr ? '<span>本塁打 <b>' + esc(DS.surname(hr.p.name)) + ' ' + hr.v + '本</b></span>' : '') + (win ? '<span>勝利 <b>' + esc(DS.surname(win.p.name)) + ' ' + win.v + '勝</b></span>' : '') + '</div></section>' +
      '<section class="panel"><div class="panel-h"><h3>最近育成した選手</h3><button class="btn small" data-act="go" data-v="vault">名鑑へ</button></div>' +
      (recent.length ? '<div class="tcards">' + recent.map(function (p) { return App.tcard(p); }).join('') + '</div>' : '<div class="empty">まだ育成した選手はいません</div>') + '</section>' +
      '</div>' +
      homeNextHtml() +
      standingsPanel() +
      '<div class="grid2"><section class="panel"><div class="panel-h"><h3>貯金の推移</h3></div>' + App.trendChart() + '</section>' +
      '<section class="panel"><div class="panel-h"><h3>リーグニュース</h3></div>' + App.newsHtml(8) + '</section></div>' +
      '</div>';
  };
  function homeNextHtml() {
    const w = App.world, t = userTeam(), st = w.season;
    const g = L.todaysGames(w).find(function (x) { return x[0] === t.id || x[1] === t.id; });
    if (!g) return '';
    return '<section class="panel"><div class="panel-h"><h3>' + (st.phase === 'series' ? '優勝決定シリーズ 第' + (st.series.games.length + 1) + '戦' : '次の試合　' + L.dateOf(w, st.day)) + '</h3><button class="btn small primary" data-act="go" data-v="pennant">観戦する</button></div>' + App.vsCard(g[1], g[0]) + '</section>';
  }
  App.newsHtml = function (n) {
    const w = App.world, st = w.season, ut = userTeam();
    const list = (st.news || []).slice(0, n || 10);
    if (!list.length) return '<div class="empty">猛打賞・完封・節目の記録などがここに流れます</div>';
    return '<div class="newsfeed">' + list.map(function (x) {
      return '<div class="' + (x.big ? 'big ' : '') + (x.tid === ut.id ? 'mine' : '') + '"><span class="d">' + (x.ph === 'series' ? '決定S' : L.dateOf(w, Math.max(0, x.d))) + '</span>' + esc(x.t) + '</div>';
    }).join('') + '</div>';
  };
  function standingsPanel() {
    const w = App.world;
    const sd = L.standings(w);
    return '<section class="panel"><div class="panel-h"><h3>順位表</h3></div><div class="tbl-wrap"><table class="tbl"><tr><th class="l">順</th><th class="l">球団</th><th>勝</th><th>敗</th><th>分</th><th>勝率</th><th>差</th><th>得点</th><th>失点</th><th class="l">直近</th></tr>' +
      sd.map(function (x, i) {
        return '<tr class="' + (x.t.isUser ? 'me' : '') + '"><td class="l">' + (i + 1) + '</td><td class="l">' + App.teamMark(x.t) + esc(x.t.name) + '</td><td>' + x.W + '</td><td>' + x.L + '</td><td>' + x.T + '</td><td>' + x.pct.toFixed(3).replace(/^0/, '') + '</td><td>' + (i === 0 ? '-' : x.gb.toFixed(1)) + '</td><td>' + x.RS + '</td><td>' + x.RA + '</td><td class="l"><span class="form">' + x.hist.map(function (h) { return '<i class="' + h + '"></i>'; }).join('') + '</span></td></tr>';
      }).join('') + '</table></div></section>';
  }
  App.standingsPanel = standingsPanel;

  /* ---------- 選手カード ---------- */
  App.pcard = function (p) {
    const ov = DS.overall(p);
    const w = App.world;
    const team = L.teamOfPlayer(w, p.id);
    const golds = p.sp.filter(function (id) { return ABIL[id] && ABIL[id].k === 'g'; });
    let mini;
    if (p.type === 'B') mini = '<span>弾<b>' + p.traj + '</b></span><span>ミ' + App.rk(p.meet) + '</span><span>パ' + App.rk(p.power) + '</span><span>走' + App.rk(p.speed) + '</span><span>肩' + App.rk(p.arm) + '</span><span>守' + App.rk(p.field) + '</span><span>捕' + App.rk(p.catch) + '</span>';
    else mini = '<span><b>' + p.velo + '</b>km</span><span>コ' + App.rk(p.ctrl) + '</span><span>ス' + App.rk(p.stam) + '</span><span>変<b>' + DS.breakSum(p) + '</b></span>';
    return '<button class="pcard" data-act="player" data-id="' + p.id + '"><div class="top"><span class="tag">' + DS.POS[p.pos].s + '</span><span class="nm">' + esc(p.name) + '</span><span class="ov">' + App.rk(ov) + '<span class="n">' + ov + '</span></span></div>' +
      '<div class="mini">' + mini + '</div>' +
      '<div class="mini">' + (team ? '<span class="tag succ">' + esc(team.short) + '所属</span>' : '<span class="tag">名鑑</span>') + (golds.length ? '<span style="color:var(--gold)">金特' + golds.length + '</span>' : '') + '<span>特能' + p.sp.length + '</span>' + (p.draft ? '<span>' + esc(p.draft) + '</span>' : '') + '</div></button>';
  };

  /* ---------- 名鑑 ---------- */
  App.views.vault = function () {
    const w = App.world, sv = App.sub.vault;
    const tabs = '<div class="tabs">' + [['list', '育成選手'], ['dex', '特殊能力図鑑'], ['rec', '記録室'], ['hist', '歴代優勝'], ['import', '選手コード読込']].map(function (t) { return '<button class="' + (sv.tab === t[0] ? 'on' : '') + '" data-act="vtab" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
    let body = '';
    if (sv.tab === 'list') {
      let list = Object.keys(w.players).map(function (id) { return w.players[id]; }).filter(function (p) { return p.origin === 'success' || p.origin === 'import'; });
      if (sv.filter !== 'all') list = list.filter(function (p) { return p.type === sv.filter; });
      if (sv.sort === 'ov') list.sort(function (a, b) { return DS.overall(b) - DS.overall(a); }); else list.reverse();
      const seg = function (key, val, label) { return '<button class="' + (sv[key] === val ? 'on' : '') + '" data-act="vset" data-k="' + key + '" data-v="' + val + '">' + label + '</button>'; };
      body = '<div class="row" style="margin-bottom:10px"><div class="seg">' + seg('filter', 'all', 'すべて') + seg('filter', 'B', '野手') + seg('filter', 'P', '投手') + '</div><div class="seg">' + seg('sort', 'new', '新しい順') + seg('sort', 'ov', '総合順') + '</div><div class="seg">' + seg('view', 'card', 'カード') + seg('view', 'list', 'リスト') + '</div><span class="small muted">名鑑 ' + w.vault.length + '人 / 所属 ' + (list.length - list.filter(function (p) { return w.vault.indexOf(p.id) >= 0; }).length) + '人</span></div>' +
        (list.length ? (sv.view === 'list' ? '<div class="pcards">' + list.map(App.pcard).join('') + '</div>' : '<div class="tcards">' + list.map(function (p) { return App.tcard(p); }).join('') + '</div>') : '<div class="empty">育成した選手はまだいません。<br><button class="btn primary" style="margin-top:10px" data-act="go" data-v="success">サクセスへ</button></div>');
    } else if (sv.tab === 'dex') {
      body = dexHtml();
    } else if (sv.tab === 'rec') {
      body = App.recordsHtml ? App.recordsHtml() : '';
    } else if (sv.tab === 'hist') {
      body = w.history.length ? w.history.slice().reverse().map(function (h) {
        const champ = h.champ ? L.teamById(w, h.champ) : null, reg = L.teamById(w, h.regular);
        return '<section class="panel" style="margin-bottom:10px"><div class="panel-h"><h3>' + h.year + '年</h3><span class="small">優勝 <b style="color:var(--led)">' + esc(champ ? champ.name : '-') + '</b>　リーグ1位 ' + esc(reg ? reg.name : '-') + '</span></div>' +
          '<div class="mini">' + h.standings.map(function (s, i) { return '<span>' + (i + 1) + '.' + esc(s.name) + ' ' + s.W + '-' + s.L + '</span>'; }).join('') + '</div><div class="sep"></div><div class="mini">' + h.awards.map(function (a) { return '<span>' + esc(a.title) + '：<b>' + esc(a.name) + '</b>（' + esc(a.team) + '）' + esc(a.val) + '</span>'; }).join('') + '</div></section>';
      }).join('') : '<div class="empty">シーズンを終えると、ここに優勝チームとタイトルが記録されます</div>';
    } else {
      body = '<section class="panel stack"><p class="small muted" style="margin:0">「選手コード」は選手詳細から出力できます。友だちの選手コードを貼り付けると名鑑に追加されます。写真を設定した選手は写真もいっしょに移せます。</p><textarea id="imp-code" aria-label="選手コード"></textarea><div class="row"><button class="btn primary" data-act="importPlayer">名鑑に追加</button></div></section>';
    }
    return '<div class="stack"><div class="panel-h" style="margin:0"><h2>選手名鑑</h2></div>' + tabs + body + '</div>';
  };
  /* ---------- 特殊能力図鑑 ---------- */
  App.dexSet = function () {
    const w = App.world;
    const set = new Set(w.dex || []);
    Object.keys(w.players).forEach(function (id) {
      const p = w.players[id];
      if (p.origin !== 'success' && p.origin !== 'import') return;
      p.sp.forEach(function (a) { set.add(a); });
      Object.keys(p.ranks || {}).forEach(function (k) { const v = AB.rankVal(p.ranks[k]); if (v > 0) set.add('rank:' + k + ':b'); if (v < 0) set.add('rank:' + k + ':r'); });
    });
    return set;
  };
  App.dexRecord = function (p) {
    const w = App.world; if (!w.dex) w.dex = [];
    const set = new Set(w.dex);
    p.sp.forEach(function (a) { set.add(a); });
    Object.keys(p.ranks || {}).forEach(function (k) { const v = AB.rankVal(p.ranks[k]); if (v > 0) set.add('rank:' + k + ':b'); if (v < 0) set.add('rank:' + k + ':r'); });
    w.dex = Array.from(set);
  };
  function dexHtml() {
    const got = App.dexSet();
    const sv = App.sub.vault;
    const t = sv.dexT || 'B';
    const kinds = [['g', '金特'], ['b', '青特'], ['br', '青赤特'], ['r', '赤特'], ['gr', '緑特']];
    const prog = [];
    let all = 0, have = 0;
    kinds.forEach(function (k) {
      ['B', 'P'].forEach(function (tt) {
        const ids = AB.listBy(tt, k[0]);
        const n = ids.filter(function (id) { return got.has(id); }).length;
        all += ids.length; have += n;
      });
    });
    const rkeys = Object.keys(AB.RANK_ABIL);
    rkeys.forEach(function (k) { all += 2; if (got.has('rank:' + k + ':b')) have++; if (got.has('rank:' + k + ':r')) have++; });
    kinds.forEach(function (k) {
      const ids = AB.listBy(t, k[0]);
      const n = ids.filter(function (id) { return got.has(id); }).length;
      prog.push('<div class="dex-k"><div class="small muted">' + (t === 'B' ? '野手' : '投手') + 'の' + k[1] + '</div><div class="n">' + n + ' / ' + ids.length + '</div><div class="bar"><i style="width:' + (ids.length ? n / ids.length * 100 : 0) + '%"></i></div></div>');
    });
    let h = '<section class="panel stack"><div class="panel-h" style="margin:0"><h3>収集率 ' + have + ' / ' + all + '（' + Math.round(have / all * 100) + '%）</h3><div class="seg"><button class="' + (t === 'B' ? 'on' : '') + '" data-act="dexT" data-v="B">野手</button><button class="' + (t === 'P' ? 'on' : '') + '" data-act="dexT" data-v="P">投手</button></div></div>' +
      '<p class="small muted" style="margin:0">サクセスで一度でも習得した特殊能力が色付きになります。能力をタップすると効果を表示します。</p><div class="dex-prog">' + prog.join('') + '</div><div id="abdesc" class="small" style="min-height:1.4em"></div>';
    kinds.forEach(function (k) {
      const ids = AB.listBy(t, k[0]);
      h += '<div><h3 style="margin:6px 0">' + k[1] + '</h3><div class="chips">' + ids.map(function (id) { return '<button class="ab ab-' + ABIL[id].k + (got.has(id) ? '' : ' locked') + '" data-act="abinfo" data-id="' + id + '">' + esc(ABIL[id].n) + '</button>'; }).join('') + '</div></div>';
    });
    const rk = rkeys.filter(function (k) { const ra = AB.RANK_ABIL[k]; return ra.t === t || ra.t === 'X'; });
    h += '<div><h3 style="margin:6px 0">ランク制（A〜C 青 / E〜G 赤）</h3><div class="chips">' + rk.map(function (k) {
      return '<button class="ab ab-b' + (got.has('rank:' + k + ':b') ? '' : ' locked') + '" data-act="rankinfo" data-k="' + k + '">' + AB.RANK_ABIL[k].n + ' A〜C</button><button class="ab ab-r' + (got.has('rank:' + k + ':r') ? '' : ' locked') + '" data-act="rankinfo" data-k="' + k + '">' + AB.RANK_ABIL[k].n + ' E〜G</button>';
    }).join('') + '</div></div></section>';
    return h;
  }
  A.dexT = function (el) { App.sub.vault.dexT = el.dataset.v; App.render(); };
  A.vtab = function (el) { App.sub.vault.tab = el.dataset.v; App.render(); };
  A.vset = function (el) { App.sub.vault[el.dataset.k] = el.dataset.v; App.render(); };
  A.importPlayer = function () {
    const code = ($('#imp-code').value || '').trim();
    try {
      if (code.indexOf('DSP1:') !== 0) throw new Error('prefix');
      const p = DS.fromCode(code.slice(5));
      if (!p || !p.type || !p.name || !Array.isArray(p.sp)) throw new Error('bad');
      p.sp = p.sp.filter(function (id) { return !!ABIL[id]; });
      p.id = DS.uid(p.type === 'B' ? 'b' : 'q');
      p.origin = 'import'; p.num = 0; p.career = []; p.titles = []; p.killerTeam = null;
      const photo = p.photo; delete p.photo;
      if (photo && App.photo) App.photo.set(p.id, String(photo)).then(function () { App.render(); });
      App.world.players[p.id] = p; App.world.vault.push(p.id);
      App.save(); App.toast(p.name + 'を名鑑に追加しました'); App.sub.vault.tab = 'list'; App.render();
    } catch (e) { App.toast('選手コードを読み込めませんでした（DSP1: から始まるコードを貼り付けてください）'); }
  };

  /* ---------- クリックの委譲 ---------- */
  document.addEventListener('click', function (e) {
    const el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const f = A[el.dataset.act];
    if (f) { e.preventDefault(); f(el, e); }
  });
  document.addEventListener('change', function (e) {
    const el = e.target.closest('[data-change]');
    if (!el) return;
    const f = A[el.dataset.change];
    if (f) f(el, e);
  });

  /* ---------- 起動 ---------- */
  function start() {
    // エラー画面の「表示を戻して読み込む」から来たときは、ホームから静かに始める
    App.safeMode = !!(G.DSGuard && G.DSGuard.safe());
    let raw = null;
    try { raw = localStorage.getItem('diamondSlot.save.v1'); } catch (e) { /* 保存できない環境でも遊べる */ }
    App.world = DS.loadLocal();
    // 壊れたセーブを黙って新しいチームで上書きしないよう、エラー画面（データの書き出し）に回す
    if (raw && !App.world) throw new Error('セーブデータを読み込めませんでした（データが壊れている可能性があります）');
    if (App.world && !(Array.isArray(App.world.teams) && App.world.players && App.world.season)) throw new Error('セーブデータの形が正しくありません');
    if (App.world) {
      // 古いデータの補修
      App.world.teams.forEach(function (t) { L.validateTeam(App.world, t); });
      if (!App.safeMode) { try { const v = localStorage.getItem('diamondSlot.view'); if (v && App.views[v]) App.view = v; } catch (e) { /* noop */ } }
    }
    App.render();
    if (App.safeMode) App.toast('表示を戻して読み込みました');
    if (G.claude && G.claude.hot && G.claude.hot.snapshot) {
      try { G.claude.hot.snapshot(function () { return { view: App.view }; }); } catch (e) { /* noop */ }
    }
  }
  App.start = start;
})(window);
