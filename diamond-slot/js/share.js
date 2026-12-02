/* =========================================================
   対戦リンクと、このゲームの置き場所の案内
   ・GitHub Pages などの公開アドレスで遊んでいるとき、チーム入りのリンクを作れる
     （https://…/#team=T1.〜。写真は入れない。受け取った側で確認してから保存チームへ）
   ・設定に「このゲームのアドレス」とバージョンを出す
   ========================================================= */
(function (G) {
  'use strict';
  const App = G.App, A = App.actions, DS = G.DS, FX = G.FX, T = App.teams;
  const esc = DS.esc;
  const LOC = G.location || {};
  function hosted() { return !G.claude && (LOC.protocol === 'https:' || LOC.protocol === 'http:'); }
  function pageUrl() { return LOC.origin + LOC.pathname; }

  /* ---------- リンクとコードの変換（base64 をアドレス向けの文字に） ---------- */
  function toLink(code) {
    const m = /^DST([01]):([A-Za-z0-9+/=]+)$/.exec(code || '');
    if (!m) return null;
    return pageUrl() + '#team=T' + m[1] + '.' + m[2].replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromHash(h) {
    const m = /[#&]team=T([01])\.([A-Za-z0-9_-]{20,})/.exec(h || '');
    if (!m) return null;
    let b = m[2].replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    return 'DST' + m[1] + ':' + b;
  }
  App.teamLink = { toLink: toLink, fromHash: fromHash };
  // 同じチームを何度開いても、保存チームが増えないように
  function fp(s) { return [s.name, s.label, s.year, (s.players || []).map(function (p) { return p.id + ':' + p.name; }).join(',')].join('|'); }

  /* ---------- 共有画面に足す部分（ui-versus.js の「共有」から呼ばれる） ---------- */
  App.vsLinkHtml = function (snap) {
    if (!hosted()) {
      if (LOC.protocol === 'file:') return '<p class="small muted" style="margin:0">ゲームを GitHub Pages などに置いて遊ぶと、アドレスを送るだけでチームを渡せる「対戦リンク」も作れます。</p>';
      return '';
    }
    return '<div class="sep"></div><div class="stack"><h3>対戦リンク</h3><p class="small muted" style="margin:0">リンクを開くだけで、相手の画面にこのチームが届きます（写真・ロゴは入りません）。LINE やメールで送ってください。</p>' +
      '<div class="row"><button class="btn primary" data-act="vsLink" data-id="' + esc(snap.id) + '">リンクを作ってコピー</button>' + (navigator.share ? '<button class="btn" data-act="vsLinkShare" data-id="' + esc(snap.id) + '">送る（共有メニュー）</button>' : '') + '</div>' +
      '<textarea id="link-area" readonly hidden aria-label="対戦リンク"></textarea><div class="small muted" id="link-len"></div></div>';
  };
  function makeLink(id) {
    const snap = T.get(id);
    if (!snap) return Promise.reject(new Error('none'));
    return T.toCode(snap, false).then(function (code) {
      const url = toLink(code);
      if (!url) throw new Error('code');
      const ta = document.getElementById('link-area'), len = document.getElementById('link-len');
      if (ta) { ta.hidden = false; ta.value = url; }
      if (len) len.textContent = url.length.toLocaleString() + '文字' + (url.length > 4000 ? '（長いリンクです。送れないアプリでは、チームコードかチームファイルで送ってください）' : '');
      return { url: url, snap: snap };
    });
  }
  A.vsLink = function (el) {
    makeLink(el.dataset.id).then(function (x) {
      const ta = document.getElementById('link-area');
      try {
        navigator.clipboard.writeText(x.url).then(function () { App.toast('対戦リンクをコピーしました'); }, function () { if (ta) { ta.focus(); ta.select(); } App.toast('選択しました。コピーしてください'); });
      } catch (e) { if (ta) { ta.focus(); ta.select(); } App.toast('選択しました。コピーしてください'); }
    }, function () { App.toast('リンクを作れませんでした'); });
  };
  A.vsLinkShare = function (el) {
    makeLink(el.dataset.id).then(function (x) {
      try {
        navigator.share({ title: 'ダイヤモンドスロット 対戦リンク', text: '「' + (x.snap.label || x.snap.name) + '」と対戦しよう！', url: x.url }).catch(function () { /* キャンセル */ });
      } catch (e) { App.toast('この端末では共有メニューを使えません。コピーして送ってください'); }
    }, function () { App.toast('リンクを作れませんでした'); });
  };

  /* ---------- リンクから開いたとき ---------- */
  let pending = null;
  function clearHash() {
    try { G.history.replaceState(null, '', LOC.pathname + LOC.search); } catch (e) { try { LOC.hash = ''; } catch (x) { /* noop */ } }
  }
  function checkHash() {
    const code = fromHash(LOC.hash);
    if (!code) return;
    clearHash();
    T.parse(code).then(showIncoming, function (e) {
      const m = e && e.message;
      App.toast(m === 'nocomp' ? 'このブラウザはリンクの形式に対応していません。チームファイルで受け取ってください' : m === 'few' ? '人数が足りないチームのため、読み込めませんでした' : '対戦リンクが途中で切れているようです。リンク全体をコピーしてもらってください');
    });
  }
  function showIncoming(snap) {
    pending = snap;
    const sm = T.summary(snap);
    const stars = sm.stars.map(function (p) { return '<span class="lk-star">' + esc(DS.POS[p.pos] ? DS.POS[p.pos].s : '') + ' <b>' + esc(DS.surname(p.name)) + '</b> ' + App.rk(DS.overall(p)) + '</span>'; }).join('');
    App.modal('<div class="stack">' +
      '<div class="lk-card" style="--tc:' + esc(snap.color) + '">' + T.mark(snap) + '<div><b>' + esc(snap.label || snap.name) + '</b><div class="small muted">' + esc(snap.name) + '・' + snap.year + '年・' + snap.players.length + '人</div></div>' +
      '<span class="sv-ov">' + App.rk(sm.ov) + '<b class="num">' + sm.ov + '</b></span></div>' +
      '<div class="small muted">野手 ' + App.rk(sm.bat) + ' ' + sm.bat + '　投手 ' + App.rk(sm.pit) + ' ' + sm.pit + '</div><div class="lk-stars">' + stars + '</div>' +
      '<p class="small" style="margin:0">' + (App.world ? 'このチームを保存チームに入れて、すぐに対戦できます。' : 'このチームを保存チームに入れておきます。自分のチームを結成すると「対戦」から戦えます。') + '</p>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn" data-act="closeModal">やめる</button><button class="btn primary" data-act="linkAccept">' + (App.world ? '保存して対戦する' : '保存チームに入れる') + '</button></div></div>',
    { title: '挑戦状が届きました' });
    if (FX) FX.play('drum');
  }
  A.linkAccept = function () {
    const snap = pending; if (!snap) return;
    pending = null;
    const go = function () {
      const dup = T.list.find(function (x) { return fp(x) === fp(snap); });
      const done = function (id) {
        App.closeModal();
        if (!App.world) { App.toast('保存チームに入れました。チームを結成すると対戦できます'); return; }
        App.go('versus');
        A.vsUse({ dataset: { s: 'b', id: id } });
        if (FX) { FX.play('coin'); FX.cutin('挑戦を受けた!!', { theme: 'gold', dur: 1300, sub: snap.label || snap.name, sound: false }); }
      };
      if (dup) { done(dup.id); return; }
      if (T.list.length >= T.MAX) { App.toast('保存チームがいっぱいです。いらないチームを削除してください'); return; }
      snap.origin = 'code';
      T.put(snap).then(function (r) {
        if (r !== 'ok') { App.toast(r === 'full' ? '保存チームがいっぱいです' : 'このブラウザに保存できませんでした'); return; }
        done(snap.id);
      });
    };
    if (T.loaded) go(); else T.load().then(go);
  };
  const start0 = App.start;
  App.start = function () {
    const r = start0.apply(this, arguments);
    try { checkHash(); } catch (e) { App.reportError(e, '対戦リンク'); }
    return r;
  };
  G.addEventListener('hashchange', function () { try { checkHash(); } catch (e) { App.reportError(e, '対戦リンク'); } });

  /* ---------- 設定：このゲームのアドレス ---------- */
  App.aboutHtml = function () {
    if (hosted()) {
      const m = /\/([^/]+\.html?)$/i.exec(LOC.pathname || '');
      const top = m && !/^index\.html?$/i.test(m[1]) ? LOC.origin + LOC.pathname.slice(0, -m[1].length) : '';
      return '<div><h3>このゲームのアドレス</h3><p class="small muted" style="margin:4px 0 8px">このアドレスを送ると、友だちも同じゲームで遊べます（データはそれぞれの端末に保存されます）。</p>' +
        '<div class="row"><input type="text" readonly id="page-url" value="' + esc(pageUrl()) + '" aria-label="このゲームのアドレス" style="flex:1 1 260px;min-width:0"><button class="btn small" data-act="copyPageUrl">コピー</button></div>' +
        (top ? '<p class="small" style="margin:8px 0 0">ヒント：ファイル名を <b>index.html</b> にすると、<b>' + esc(top) + '</b> だけで開けるようになります。GitHub Pages は、フォルダのアドレスを開くと index.html を表示するしくみです。</p>' : '') + '</div>';
    }
    if (LOC.protocol === 'file:') {
      return '<div><h3>このゲームのアドレス</h3><p class="small muted" style="margin:4px 0 0">いまは端末の中のファイルとして開いています。GitHub Pages などに置くと、アドレスを送るだけで友だちも遊べます。置くときはファイル名を <b>index.html</b> にしてください。</p></div>';
    }
    return '';
  };
  A.copyPageUrl = function () {
    const el = document.getElementById('page-url');
    const sel = function () { if (el) { el.focus(); el.select(); } App.toast('選択しました。コピーしてください'); };
    try { navigator.clipboard.writeText(pageUrl()).then(function () { App.toast('アドレスをコピーしました'); }, sel); } catch (e) { sel(); }
  };
})(window);
