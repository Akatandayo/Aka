/* =========================================================
   場内アナウンス：打者の紹介・代打・投手交代を、端末の日本語の読み上げ音声で
   ・1球ずつ表示している打席で、「じっくり」は毎打席、「ふつう」は各選手の最初の1回と交代のときだけ
   ・日本語の声がない端末や、音OFFのときは何もしない
   ・読み上げているあいだは登場曲を小さくし、1球目を待つ
   ========================================================= */
(function (G) {
  'use strict';
  const App = G.App, DS = G.DS, FX = G.FX, A = App.actions;
  const PS = App.sub.pen;
  const SS = G.speechSynthesis || null, UT = G.SpeechSynthesisUtterance || null;
  const KEY = 'diamondSlot.voice';
  try { if (localStorage.getItem(KEY) === '0') PS.voice = false; } catch (e) { /* noop */ }
  const POS = { P: 'ピッチャー', C: 'キャッチャー', '1B': 'ファースト', '2B': 'セカンド', '3B': 'サード', SS: 'ショート', LF: 'レフト', CF: 'センター', RF: 'ライト', DH: '指名打者' };

  /* ---------- 声の選択 ---------- */
  let jv = null;
  function pick() {
    if (!SS || !UT) return null;
    let list = [];
    try { list = SS.getVoices() || []; } catch (e) { list = []; }
    const ja = list.filter(function (v) { return /^ja([-_]|$)/i.test(v.lang || ''); });
    if (!ja.length) return null;
    const fem = /Kyoko|O-ren|Haruka|Ayumi|Nanami|Mizuki|Sayaka|Google 日本語|female|女性/i;
    return ja.filter(function (v) { return fem.test(v.name) && v.localService; })[0] || ja.filter(function (v) { return fem.test(v.name); })[0] ||
      ja.filter(function (v) { return v.localService; })[0] || ja[0];
  }
  function refresh() { jv = pick(); }
  if (SS) {
    refresh();
    try { if (SS.addEventListener) SS.addEventListener('voiceschanged', refresh); else SS.onvoiceschanged = refresh; } catch (e) { /* noop */ }
  }
  // iPhone・iPad は最初の読み上げを画面のタップの中で行う必要があるので、最初のタップで無音を1回読ませておく
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (SS && UT && IOS) {
    const unlock = function () {
      document.removeEventListener('touchend', unlock, true); document.removeEventListener('click', unlock, true);
      try { const u = new UT(' '); u.volume = 0; SS.speak(u); } catch (e) { /* noop */ }
    };
    document.addEventListener('touchend', unlock, true); document.addEventListener('click', unlock, true);
  }

  /* ---------- 読み上げ ---------- */
  let talking = 0, busyUntil = 0;
  function duck(on) { if (App.music && App.music.duck) App.music.duck(on); }
  function say(text, rate) {
    if (!jv || !text) return 0;
    let u;
    try { u = new UT(text); } catch (e) { return 0; }
    u.voice = jv; u.lang = jv.lang || 'ja-JP'; u.rate = rate || 1; u.pitch = 1.12; u.volume = 1;
    const est = Math.round((700 + text.length * 135) / u.rate);
    busyUntil = Math.max(Date.now(), busyUntil) + est + 700;
    talking++;
    duck(true);
    let ended = false;
    const done = function () {
      if (ended) return; ended = true;
      talking = Math.max(0, talking - 1);
      if (!talking) duck(false);
    };
    u.onend = done; u.onerror = done;
    setTimeout(done, est + 4000); // 終わりの合図が来ない端末のための保険
    try { SS.speak(u); } catch (e) { done(); return 0; }
    return est;
  }
  function stop() {
    talking = 0; busyUntil = 0;
    try { if (SS && (SS.speaking || SS.pending)) SS.cancel(); } catch (e) { /* noop */ }
    duck(false);
  }
  function busy() { return talking > 0 && Date.now() < busyUntil; }
  function available() { return !!jv; }
  function on(pb) {
    return !!jv && PS.voice !== false && !(FX && FX.isMuted()) && (PS.speed === 'slow' || PS.speed === 'normal') &&
      App.view === ((pb && pb.view) || 'pennant');
  }

  /* ---------- 打順の追跡（代打・DHなしの投手も正しい打順で紹介する） ---------- */
  function PL(pb, id) { return pb && pb.ctx ? pb.ctx.players[id] : (App.world && App.world.players[id]); }
  function nm(p) { return p ? DS.surname(p.name) : ''; }
  function numText(p) { return p && p.num != null && p.num !== '' ? '背番号、' + p.num + '。' : ''; }
  function state(pb) {
    const res = pb.results[pb.fi];
    if (pb._vo && pb._vo.res === res) return pb._vo;
    const dh = pb.ctx ? pb.ctx.dh !== false : !(App.world && App.world.season && App.world.season.dh === false);
    const order = [], pit = [];
    [0, 1].forEach(function (si) {
      const sd = res.sides && res.sides[si];
      const o = [];
      if (sd && sd.lineup) {
        sd.lineup.forEach(function (e) { if (dh || e.pos !== 'DH') o.push({ id: e.p && e.p.id, pos: e.pos }); });
        if (!dh && sd.sp) o.push({ id: sd.sp.id, pos: 'P' });
      }
      order.push(o); pit.push(sd && sd.sp ? sd.sp.id : null);
    });
    pb._vo = { res: res, order: order, pit: pit, last: [-1, -1], seen: {}, ph: null };
    return pb._vo;
  }
  function slotOf(vo, si, pid) {
    const o = vo.order[si] || [];
    for (let i = 0; i < o.length; i++) if (o[i].id === pid) return i;
    return o.length ? (vo.last[si] + 1) % o.length : -1;
  }

  App.voice = {
    available: available, busy: busy, stop: stop, say: say,
    // 打席に向かうとき（1球ずつ表示の打席）
    batter: function (pb, ev) {
      if (!ev || !ev.bat) return 0;
      const vo = state(pb), si = ev.side, i = slotOf(vo, si, ev.bat);
      if (vo.ph === ev.bat) { vo.ph = null; return 0; } // 代打の紹介をしたばかり
      const first = !vo.seen[ev.bat];
      if (!on(pb) || (PS.speed !== 'slow' && !first)) return 0;
      vo.seen[ev.bat] = 1;
      const p = PL(pb, ev.bat); if (!p) return 0;
      const e = i >= 0 ? vo.order[si][i] : null;
      const pos = e && POS[e.pos] ? POS[e.pos] + '、' : '';
      try { if (SS && (SS.speaking || SS.pending) && !busy()) SS.cancel(); } catch (x) { /* noop */ }
      return say((i >= 0 ? (i + 1) + '番、' : '') + pos + nm(p) + '。' + (first ? numText(p) : ''), PS.speed === 'slow' ? 1 : 1.08);
    },
    // 打席が終わったら打順を進める（読み上げなしでも追跡はする）
    track: function (pb, ev) {
      if (!ev || !ev.bat || ev.side == null) return;
      const vo = state(pb), o = vo.order[ev.side] || [];
      const i = slotOf(vo, ev.side, ev.bat);
      if (i < 0) return;
      if (!o[i] || o[i].id !== ev.bat) o[i] = { id: ev.bat, pos: o[i] ? o[i].pos : '' };
      vo.last[ev.side] = i;
      // seen（紹介ずみ）は読み上げたときだけ付ける。見どころモードでも、初めて1球ずつになった打席で紹介する
    },
    // 代打・投手交代
    sub: function (pb, ev) {
      if (!ev || ev.t !== 'sub' || !ev.d || !ev.d.length || ev.side == null) return;
      const vo = state(pb), si = ev.side, o = vo.order[si] || [];
      const nid = ev.d[0][0], kind = ev.d[0][1], np = PL(pb, nid);
      if (kind === 'pG') {
        const oldId = vo.pit[si];
        vo.pit[si] = nid;
        for (let k = 0; k < o.length; k++) if (o[k].pos === 'P') o[k] = { id: nid, pos: 'P' }; // DHなしは投手の打順に入る
        if (!on(pb) || !np || !ev.text) return;
        vo.seen[nid] = 1;
        const old = oldId && oldId !== nid ? PL(pb, oldId) : null;
        say('ピッチャー、' + (old ? nm(old) + 'に代わりまして、' : '') + nm(np) + '。' + numText(np), PS.speed === 'slow' ? 1 : 1.08);
      } else if (kind === 'G') {
        const i = o.length ? (vo.last[si] + 1) % o.length : -1;
        const old = i >= 0 && o[i] ? PL(pb, o[i].id) : null;
        if (i >= 0) o[i] = { id: nid, pos: o[i] ? o[i].pos : '' };
        if (!on(pb) || !np) return;
        vo.ph = nid; vo.seen[nid] = 1;
        say('バッター、' + (old && old.id !== nid ? nm(old) + 'に代わりまして、' : '') + nm(np) + '。' + numText(np), PS.speed === 'slow' ? 1 : 1.08);
      }
    }
  };
  // 画面を移ったり試合を飛ばしたりして曲が止まるときは、読み上げも止める
  if (App.music && App.music.stop) {
    const ms = App.music.stop;
    App.music.stop = function () { stop(); return ms.apply(this, arguments); };
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); });

  /* ---------- 切り替え ---------- */
  App.voiceToggle = function () {
    if (!available()) return '';
    return '<button class="btn small ' + (PS.voice !== false ? 'on' : '') + '" data-act="voiceToggle" title="1球ずつ表示の打席で、打者の紹介や選手交代を読み上げます（じっくり・ふつう）">アナウンス ' + (PS.voice !== false ? 'ON' : 'OFF') + '</button>';
  };
  App.voiceSettingsHtml = function () {
    return '<div><h3>場内アナウンス</h3><p class="small muted" style="margin:4px 0 8px">' +
      (available() ? '「4番、ファースト、山田。背番号、25。」のように、打者の紹介や代打・投手交代を読み上げます。1球ずつ表示の打席で、「じっくり」は毎打席、「ふつう」は各選手の最初の1回と交代のときに流れます（読み終わるまで1球目を待ちます）。'
        : 'この端末には日本語の読み上げ音声が見つからないため、使えません（スマホや、日本語の音声を入れたパソコンで使えます）。') + '</p>' +
      (available() ? '<div class="row"><button class="btn small ' + (PS.voice !== false ? 'on' : '') + '" data-act="voiceToggle">アナウンス ' + (PS.voice !== false ? 'ON' : 'OFF') + '</button><button class="btn small" data-act="voiceTry">試しに聞く</button></div>' : '') + '</div>';
  };
  A.voiceToggle = function () {
    PS.voice = PS.voice === false;
    try { localStorage.setItem(KEY, PS.voice ? '1' : '0'); } catch (e) { /* noop */ }
    if (!PS.voice) stop();
    const c = document.getElementById('pctrl'); if (c && App.penControls) c.outerHTML = App.penControls();
    const v = document.getElementById('vctrl'); if (v && App.vsControls) v.outerHTML = App.vsControls();
    if (document.getElementById('cloud-box') && App.showSettings) App.showSettings();
  };
  A.voiceTry = function () {
    if (FX && FX.isMuted()) { App.toast('音がOFFになっています。上の「音OFF」を押してONにしてください'); return; }
    stop();
    say('4番、ファースト、山田。背番号、25。', 1.05);
  };
})(window);
