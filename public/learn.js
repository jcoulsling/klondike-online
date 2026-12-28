/* Reading help for Pokémon Klondike Version online.
   Tap Translate: the page takes a snapshot of the running game, finds the line the game is showing,
   looks it up in the word list the player loaded (their own file, kept on this device) and shows the English.
   Words and lines can be saved, reviewed with spaced repetition, and exported as an Anki package.
   Nothing here makes up Hän: a line is shown only if it is in the player's word list, and a word has a meaning
   only if the word list or the player gave it one. */
(function () {
  'use strict';
  var CM = window.KL_CHARMAP, FDN = window.KL_FD, FCN = window.KL_FC, FCL = window.KL_FCLEN;
  var $ = function (id) { return document.getElementById(id); };
  var IW = 0x19000, EW = 0x21000, STATE_LEN = 0x61000;
  var LS_WORDS = 'klWordList1', LS_CARDS = 'klCards1', LS_GLOSS = 'klGloss1';

  /* ---------- reading the game's text ---------- */
  function decodeBytes(b, s, e) {
    var out = '', i = s;
    while (i < e) {
      var c = b[i];
      if (c === 0xFF) break;
      if (c === 0xFC) { var code = b[i + 1]; out += '{' + (FCN[code] || ('FC' + code)) + '}'; i += 2 + (FCL[code] || 0); continue; }
      if (c === 0xFD) { out += '{' + (FDN[b[i + 1]] || ('FD' + b[i + 1])) + '}'; i += 2; continue; }
      if (c === 0xFB) { out += '{PARA}'; i++; continue; }
      if (c === 0xFA) { out += '{SCROLL}'; i++; continue; }
      if (c === 0xFE) { out += '\n'; i++; continue; }
      var ch = CM[c];
      if (ch === undefined) return null;
      out += ch; i++;
    }
    return out;
  }
  function plausible(t) { return t !== null && t.length >= 3 && /[A-Za-z\u00C0-\u024F]{2}/.test(t.replace(/\{[A-Z0-9_]+\}/g, ' ')); }
  function keyOf(t) { return t.replace(/\{[A-Z0-9_]+\}/g, ' ').normalize('NFD').replace(/[\u2019\u02BC\u2018]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase(); }
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  var INV = null;
  function inverse() { if (INV) return INV; INV = {}; for (var k in CM) { var v = CM[k]; if (v.length === 1 && INV[v] === undefined && v !== '\n') INV[v] = +k; } return INV; }
  function encodeRow(t) { // text with tokens to game bytes, or null when it holds something that is filled in at run time
    var inv = inverse(), out = [], i = 0;
    t = t.normalize('NFC');
    while (i < t.length) {
      if (t[i] === '{') {
        var j = t.indexOf('}', i), name = t.slice(i + 1, j);
        if (name === 'PARA') out.push(0xFB); else if (name === 'SCROLL') out.push(0xFA); else return null;
        i = j + 1; continue;
      }
      if (t[i] === '\n') { out.push(0xFE); i++; continue; }
      var hit = false;
      for (var L = 4; L >= 1 && !hit; L--) { var seg = t.substr(i, L); if (inv[seg] !== undefined) { out.push(inv[seg]); i += L; hit = true; } }
      if (!hit) {
        var seg2 = t.substr(i, 4).normalize('NFD'), tried = false;
        for (var L2 = seg2.length; L2 >= 1; L2--) { var s2 = seg2.slice(0, L2); if (inv[s2] !== undefined) { out.push(inv[s2]); i += s2.normalize('NFC').length || 1; tried = true; break; } }
        if (!tried) return null;
      }
    }
    return out;
  }

  /* ---------- the word list (the player's own file) ---------- */
  var dict = { rows: [], words: [], byKey: {}, patterns: [], enc: [] };
  function loadDict(obj) {
    var rows = (obj && obj.rows) || [], words = [];
    ((obj && obj.rules) || []).forEach(function (r) { if (r && r.han && r.english && String(r.han).length < 40 && String(r.english).indexOf('\n') < 0 && String(r.english).split(' ').length <= 4) words.push({ han: r.han, english: r.english }); });
    ((obj && obj.words) || []).forEach(function (r) { if (r && r.han && r.english) words.push({ han: r.han, english: r.english }); });
    dict.rows = rows; dict.words = words; dict.byKey = {}; dict.patterns = []; dict.enc = [];
    rows.forEach(function (r, idx) {
      if (!r || typeof r.han !== 'string') return;
      [['han', r.han], ['english', r.english]].forEach(function (p) {
        if (typeof p[1] !== 'string' || p[1].length < 3) return;
        var k = keyOf(p[1]);
        if (k.length >= 3 && !dict.byKey[k]) dict.byKey[k] = { idx: idx, side: p[0] };
        if (/\{(PLAYER|RIVAL|STR_VAR_\d|B_[A-Z0-9_]+|KUN|PKMN)\}/.test(p[1])) {
          var norm = p[1].replace(/\{(PARA|SCROLL)\}/g, ' ').normalize('NFD').replace(/[\u2019\u02BC\u2018]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
          var parts = norm.split(/\{[A-Z0-9_]+\}/).map(esc);
          if (parts.join('').length >= 6) dict.patterns.push({ idx: idx, side: p[0], re: new RegExp('^' + parts.join('.{0,24}') + '$') });
        } else {
          var bytes = encodeRow(p[1]);
          if (bytes && bytes.length >= 4) dict.enc.push({ idx: idx, side: p[0], bytes: bytes });
        }
      });
    });
  }
  function lookup(text) {
    var k = keyOf(text), hit = dict.byKey[k];
    if (hit) return hit;
    var live = text.normalize('NFD').replace(/[\u2019\u02BC\u2018]/g, "'").replace(/\{(PARA|SCROLL)\}/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    for (var i = 0; i < dict.patterns.length; i++) if (dict.patterns[i].re.test(live)) return dict.patterns[i];
    return null;
  }
  try { var saved = localStorage.getItem(LS_WORDS); if (saved) loadDict(JSON.parse(saved)); } catch (e) {}

  /* ---------- snapshots of the running game ---------- */
  var hist = {}, lastSampleAt = 0, sampling = false, sampleTimer = null, lastState = null, lastNow = 0;
  function inflate(bytes) {
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function readState() {
    var M = window.Module; if (!M || !M.saveStateSlot) return Promise.reject(new Error('The game is not running yet.'));
    M.saveStateSlot(9);
    var dir = M.filePaths().saveStatePath, name = null;
    M.FS.readdir(dir).forEach(function (n) { if (/\.ss9$/.test(n)) name = n; });
    if (!name) return Promise.reject(new Error('Could not take a snapshot of the game.'));
    var d = M.FS.readFile(dir + '/' + name);
    if (d.length === STATE_LEN) return Promise.resolve(d);
    var p = 8, dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    while (p + 12 <= d.length) {
      var n = dv.getUint32(p), t = String.fromCharCode(d[p + 4], d[p + 5], d[p + 6], d[p + 7]);
      if (t === 'gbAs') {
        if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('This browser is too old to read the game text. Use a current Chrome, Edge, Firefox or Safari.'));
        return inflate(d.subarray(p + 8, p + 8 + n)).then(function (raw) { if (raw.length !== STATE_LEN) throw new Error('The snapshot has an unexpected size.'); return raw; });
      }
      p += 12 + n;
    }
    return Promise.reject(new Error('Could not read the snapshot of the game.'));
  }
  function nextFF(b, p, lim) { var e = p, stop = Math.min(b.length, p + lim); while (e < stop && b[e] !== 0xFF) e++; return e < stop ? e : -1; }
  function prevFF(b, p, lim) { var s = p, stop = Math.max(-1, p - lim); while (s > stop && b[s] !== 0xFF) s--; return s > stop ? s : -1; }

  function scan(state, rom, now) {
    var dv = new DataView(state.buffer, state.byteOffset, state.byteLength), cands = [], ramPtrs = [];
    var romLen = rom.length, seen = {};
    function addRom(addr, kind, s, e, w) {
      var text = decodeBytes(rom, s, e); if (!plausible(text)) return;
      var key = addr + ':' + kind, h = hist[key];
      if (!h) h = hist[key] = { val: w, t: lastNow ? now : 0 }; else if (h.val !== w) { h.val = w; h.t = now; }
      var hit = lookup(text);
      cands.push({ key: key, src: 'rom', text: text, row: hit, t: h.t, at: s, prio: kind === 'start' ? 1 : 0 });
    }
    for (var i = IW; i < STATE_LEN; i += 4) {
      var w = dv.getUint32(i, true);
      if (w >= 0x08000000 && w < 0x08000000 + romLen) {
        var p = w - 0x08000000; if (p < 2) continue;
        if (rom[p - 1] === 0xFF) {
          var s1 = prevFF(rom, p - 2, 900); if (s1 >= 0 || p - 2 < 900) addRom(i, 'done', s1 + 1, p - 1, w);
          var e2 = nextFF(rom, p, 900); if (e2 > p) addRom(i, 'start', p, e2, w);
        } else {
          var s3 = prevFF(rom, p - 1, 900), e3 = nextFF(rom, p, 900);
          if (e3 > 0 && s3 >= 0) addRom(i, 'mid', s3 + 1, e3, w);
        }
      } else if (w >= 0x02000000 && w < 0x02040000) { ramPtrs.push({ i: i, off: EW + (w - 0x02000000), w: w }); }
      else if (w >= 0x03000000 && w < 0x03008000) { ramPtrs.push({ i: i, off: IW + (w - 0x03000000), w: w }); }
    }
    // text the game has copied into its own memory (names and numbers filled in, or text that was built there)
    var hay = state.subarray(IW, STATE_LEN);
    dict.enc.forEach(function (r) {
      var at = hay.indexOf(r.bytes[0]);
      while (at >= 0 && at < hay.length) {
        var ok = true; for (var j = 1; j < r.bytes.length; j++) if (hay[at + j] !== r.bytes[j]) { ok = false; break; }
        if (ok && (at + r.bytes.length >= hay.length || hay[at + r.bytes.length] === 0xFF) && (at === 0 || hay[at - 1] === 0xFF || hay[at - 1] === 0x00 || true)) {
          var a = IW + at, b = a + r.bytes.length, tAny = 0;
          ramPtrs.forEach(function (rp) { if (rp.off >= a && rp.off <= b + 1) { var key = 'p' + rp.i, h = hist[key]; if (!h) h = hist[key] = { val: rp.w, t: lastNow ? now : 0 }; else if (h.val !== rp.w) { h.val = rp.w; h.t = now; } if (h.t > tAny) tAny = h.t; } });
          var text = decodeBytes(state, a, b);
          if (text) cands.push({ key: 'r' + a, src: 'ram', text: text, row: { idx: r.idx, side: r.side }, t: tAny, at: a });
        }
        at = hay.indexOf(r.bytes[0], at + 1);
      }
    });
    lastNow = now;
    return cands;
  }
  function sample() {
    if (sampling || !window.Module || !window.__rom) return Promise.resolve();
    sampling = true;
    return Promise.resolve().then(readState).then(function (st) { lastState = scan(st, window.__rom, Date.now()); lastSampleAt = Date.now(); }).catch(function (e) { lastState = null; sampleErr = e && e.message || String(e); }).then(function () { sampling = false; });
  }
  var sampleErr = '';

  function ranked() {
    var seen = {}, out = [];
    (lastState || []).forEach(function (c) {
      var id = c.text; if (seen[id]) { if (c.t > seen[id].t) seen[id].t = c.t; if (c.row && !seen[id].row) seen[id].row = c.row; return; }
      seen[id] = c; out.push(c);
    });
    out.sort(function (a, b) {
      var ta = Math.floor(a.t / 1500), tb = Math.floor(b.t / 1500);
      if (ta !== tb) return tb - ta;
      if ((a.prio || 0) !== (b.prio || 0)) return (a.prio || 0) - (b.prio || 0);
      if (!!a.row !== !!b.row) return a.row ? -1 : 1;
      return b.t - a.t;
    });
    return out.slice(0, 12);
  }

  /* ---------- saved cards and spaced review ---------- */
  var cards = [], gloss = {};
  try { cards = JSON.parse(localStorage.getItem(LS_CARDS) || '[]'); gloss = JSON.parse(localStorage.getItem(LS_GLOSS) || '{}'); } catch (e) { cards = []; gloss = {}; }
  function persist() { try { localStorage.setItem(LS_CARDS, JSON.stringify(cards)); localStorage.setItem(LS_GLOSS, JSON.stringify(gloss)); } catch (e) {} }
  function cardId(han, kind) { return kind + ':' + keyOf(han); }
  function findCard(id) { for (var i = 0; i < cards.length; i++) if (cards[i].id === id) return cards[i]; return null; }
  function addCard(han, english, kind, context) {
    var id = cardId(han, kind), c = findCard(id);
    if (c) { c.english = english; return c; }
    c = { id: id, kind: kind, han: han, english: english, context: context || '', added: Date.now(), due: Date.now(), ivl: 0, ease: 2.5, reps: 0, lapses: 0 };
    cards.push(c); persist(); return c;
  }
  function removeCard(id) { cards = cards.filter(function (c) { return c.id !== id; }); persist(); }
  function dueCards() { var n = Date.now(); return cards.filter(function (c) { return c.due <= n; }).sort(function (a, b) { return a.due - b.due; }); }
  function grade(c, q) { // q: 0 again, 1 hard, 2 good, 3 easy
    var day = 86400000, now = Date.now();
    if (q === 0) { c.lapses++; c.ivl = 0; c.ease = Math.max(1.3, c.ease - 0.2); c.due = now + 10 * 60000; }
    else {
      c.reps++;
      if (q === 1) { c.ease = Math.max(1.3, c.ease - 0.15); c.ivl = c.ivl < 1 ? 1 : Math.max(1, Math.round(c.ivl * 1.2)); }
      else if (q === 2) { c.ivl = c.ivl < 1 ? 1 : (c.ivl < 2 ? 3 : Math.round(c.ivl * c.ease)); }
      else { c.ease += 0.15; c.ivl = c.ivl < 1 ? 4 : Math.round(c.ivl * c.ease * 1.3); }
      c.due = now + c.ivl * day;
    }
    persist();
  }

  /* ---------- the panel ---------- */
  var cur = [], curIdx = 0, editing = null;
  var ICON_PATHS = { up: 'M13 8h-2v2h2V8Zm-2 2H9v2h2v-2Zm4 0h-2v2h2v-2Zm-6 2H7v2h2v-2Zm8 0h-2v2h2v-2ZM7 14H5v2h2v-2Zm12 0h-2v2h2v-2Z', down: 'M13 16h-2v-2h2v2Zm-2-2H9v-2h2v2Zm4 0h-2v-2h2v2Zm-6-2H7v-2h2v2Zm8 0h-2v-2h2v2ZM7 10H5V8h2v2Zm12 0h-2V8h2v2Z', close: 'M7 19H5V17H7V19ZM19 19H17V17H19V19ZM9 15V17H7V15H9ZM17 17H15V15H17V17ZM11 15H9V13H11V15ZM15 15H13V13H15V15ZM13 13H11V11H13V13ZM11 11H9V9H11V11ZM15 11H13V9H15V11ZM9 9H7V7H9V9ZM17 9H15V7H17V9ZM7 7H5V5H7V7ZM19 7H17V5H19V7Z' }; // pixelarticons (MIT)
  function iconBtn(cls, name, label) {
    var b = el('button', cls), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', '24'); s.setAttribute('height', '24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'lrn-svg');
    p.setAttribute('d', ICON_PATHS[name]); p.setAttribute('fill', 'currentColor'); s.appendChild(p); b.appendChild(s); b.setAttribute('aria-label', label); return b;
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function friendly(t) {
    return t.replace(/\{(PARA|SCROLL)\}/g, '\n').replace(/\{PLAYER\}/g, '(your name)').replace(/\{RIVAL\}/g, '(rival)').replace(/\{STR_VAR_\d\}/g, '(…)').replace(/\{KUN\}|\{PKMN\}/g, '').replace(/\{B_[A-Z0-9_]+\}/g, '(…)').replace(/\{[A-Z0-9_]+\}/g, '').replace(/[ \t]+\n/g, '\n').trim();
  }
  function tokensOf(t) {
    var clean = friendly(t).normalize('NFC'), out = [], re = /[\p{L}\p{M}][\p{L}\p{M}'\u2019\u02BC-]*/gu, m;
    while ((m = re.exec(clean))) { var w = m[0].replace(/[-'\u2019\u02BC]+$/, ''); if (w.length >= 2 && out.indexOf(w) < 0) out.push(w); }
    return out;
  }
  function glossFor(word) {
    var k = keyOf(word);
    if (gloss[k]) return gloss[k];
    for (var i = 0; i < dict.words.length; i++) if (keyOf(dict.words[i].han) === k) return dict.words[i].english;
    return '';
  }
  function setNote(msg) { $('lrnNote').textContent = msg || ''; }
  function render() {
    var box = $('lrnPanel'); box.textContent = '';
    box.className = 'lrn-panel on';
    if (!cur.length) { box.appendChild(el('p', 'lrn-none', sampleErr || 'No line yet. Open a text box in the game, then tap Translate.')); return; }
    var c = cur[curIdx], row = c.row ? dict.rows[c.row.idx] : null;
    var head = el('div', 'lrn-head');
    head.appendChild(el('span', 'lrn-tag', 'Dialogue'));
    var nav = el('span', 'lrn-nav');
    var up = iconBtn('ghost lrn-step lrn-up', 'up', 'Newer line'), dn = iconBtn('ghost lrn-step lrn-dn', 'down', 'Older line');
        up.disabled = curIdx <= 0; dn.disabled = curIdx >= cur.length - 1;
    up.onclick = function () { curIdx--; render(); }; dn.onclick = function () { curIdx++; render(); };
    nav.appendChild(up); nav.appendChild(el('span', 'lrn-pos', (curIdx + 1) + ' of ' + cur.length)); nav.appendChild(dn);
    var x = iconBtn('ghost lrn-x', 'close', 'Close'); x.onclick = function () { cur = []; box.className = 'lrn-panel'; box.textContent = ''; };
    nav.appendChild(x); head.appendChild(nav); box.appendChild(head);
    var shown = friendly(c.text);
    box.appendChild(el('div', 'lrn-han', shown));
    if (row) {
      var untranslated = row.han === row.english;
      if (untranslated) box.appendChild(el('div', 'lrn-en', 'No Hän for this line yet. The game shows the English.'));
      else box.appendChild(el('div', 'lrn-en', friendly(row.english)));
      box.appendChild(el('div', 'lrn-small', 'Not final. Made by Jane. Not checked by a speaker.'));
    } else {
      box.appendChild(el('div', 'lrn-en lrn-dim', dict.rows.length ? 'This line is not in your word list.' : 'Add your word list to see the English.'));
    }
    var chips = el('div', 'lrn-chips');
    tokensOf(c.text).forEach(function (w) {
      var g = glossFor(w), saved = !!findCard(cardId(w, 'word'));
      var b = el('button', 'lrn-chip' + (saved ? ' saved' : '') + (g ? '' : ' unk'), w);
      if (saved) b.insertBefore(el('span', 'lrn-ic'), b.firstChild);
      b.onclick = function () {
        if (saved) { removeCard(cardId(w, 'word')); render(); updateCount(); return; }
        if (g) { addCard(w, g, 'word', shown); render(); updateCount(); return; }
        editing = w; render(); setTimeout(function () { var i = $('lrnGloss'); if (i) i.focus(); }, 0);
      };
      chips.appendChild(b);
    });
    var lineSaved = !!findCard(cardId(c.text, 'line')) || (row && !!findCard(cardId(row.han, 'line')));
    var sv = el('button', 'lrn-chip lrn-line' + (lineSaved ? ' saved' : ''), lineSaved ? 'Line saved' : 'Save line');
    sv.insertBefore(el('span', 'lrn-ic' + (lineSaved ? '' : ' plus')), sv.firstChild);
    sv.onclick = function () {
      var han = row && row.han ? friendly(row.han) : shown, en = row ? friendly(row.english) : '';
      if (!row || row.han === row.english) { editing = '\u0000line'; render(); setTimeout(function () { var i = $('lrnGloss'); if (i) i.focus(); }, 0); return; }
      if (lineSaved) removeCard(cardId(han, 'line')); else addCard(han, en, 'line', ''); render(); updateCount();
    };
    chips.appendChild(sv); box.appendChild(chips);
    if (editing) {
      var form = el('form', 'lrn-edit');
      var lab = el('label', '', editing === '\u0000line' ? 'What does this line mean?' : 'What does “' + editing + '” mean?');
      var inp = el('input'); inp.id = 'lrnGloss'; inp.maxLength = 200; inp.autocomplete = 'off';
      var ok = el('button', 'lrn-ok', 'Save'), no = el('button', 'ghost', 'Cancel'); no.type = 'button';
      no.onclick = function () { editing = null; render(); };
      form.onsubmit = function (ev) {
        ev.preventDefault(); var v = inp.value.trim(); if (!v) return;
        if (editing === '\u0000line') addCard(shown, v, 'line', ''); else { gloss[keyOf(editing)] = v; addCard(editing, v, 'word', shown); }
        editing = null; persist(); render(); updateCount();
      };
      ['keydown', 'keyup', 'keypress'].forEach(function (ev) { inp.addEventListener(ev, function (e) { e.stopPropagation(); if (ev === 'keydown' && e.key === 'Enter') { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })); } }); });
      lab.appendChild(inp); form.appendChild(lab); form.appendChild(ok); form.appendChild(no); box.appendChild(form);
    }
  }
  function translateNow() {
    var b = $('lrnGo'); b.disabled = true; setNote('Reading the game…'); editing = null;
    sample().then(function () {
      var r = ranked(); cur = r; curIdx = 0; b.disabled = false; setNote('');
      if (!r.length && !sampleErr) sampleErr = '';
      render();
    });
  }

  /* ---------- review ---------- */
  var rv = { list: [], i: 0, shown: false };
  function updateCount() {
    var n = dueCards().length, r = $('lrnReview'), sb = $('lrnSaved');
    r.textContent = 'Review'; if (n) { r.appendChild(document.createTextNode(' ')); r.appendChild(el('span', 'lrn-badge', '(' + n + ' due)')); }
    sb.textContent = 'Saved '; sb.appendChild(el('span', 'lrn-badge lrn-badge-quiet', '(' + cards.length + ')'));
  }
  function openReview() {
    rv.list = dueCards(); rv.i = 0; rv.shown = false;
    var box = $('lrnPanel'); box.className = 'lrn-panel on'; cur = [];
    drawReview();
  }
  function drawReview() {
    var box = $('lrnPanel'); box.textContent = '';
    var head = el('div', 'lrn-head'); head.appendChild(el('span', 'lrn-tag', 'Review'));
    var x = iconBtn('ghost lrn-x', 'close', 'Close'); x.onclick = function () { box.className = 'lrn-panel'; box.textContent = ''; updateCount(); }; head.appendChild(x); box.appendChild(head);
    if (rv.i >= rv.list.length) { box.appendChild(el('p', 'lrn-none' + ((rv.list.length || cards.length) ? ' lrn-done' : ''), rv.list.length ? 'That is all for now.' : (cards.length ? 'Nothing due. Check back later.' : 'Open Translate and tap a word to keep it.'))); return; }
    var c = rv.list[rv.i];
    box.appendChild(el('div', 'lrn-count', (rv.i + 1) + ' of ' + rv.list.length));
    if (!rv.shown) {
      box.appendChild(el('div', 'lrn-card', c.han));
      var s = el('button', 'wide lrn-show', 'Show answer'); s.onclick = function () { rv.shown = true; drawReview(); }; box.appendChild(s);
    } else {
      box.appendChild(el('div', 'lrn-card', c.english));
      if (c.context) box.appendChild(el('div', 'lrn-small', c.context));
      var row = el('div', 'lrn-rate');
      [['Again', 0], ['Hard', 1], ['Good', 2], ['Easy', 3]].forEach(function (p) {
        var b = el('button', 'lrn-r lrn-r' + p[1], p[0]); b.onclick = function () { grade(c, p[1]); rv.i++; rv.shown = false; updateCount(); drawReview(); }; row.appendChild(b);
      });
      box.appendChild(row);
    }
  }
  function openSaved() {
    var box = $('lrnPanel'); box.className = 'lrn-panel on'; box.textContent = ''; cur = [];
    var head = el('div', 'lrn-head'); head.appendChild(el('span', 'lrn-tag', 'Saved'));
    var x = iconBtn('ghost lrn-x', 'close', 'Close'); x.onclick = function () { box.className = 'lrn-panel'; box.textContent = ''; }; head.appendChild(x); box.appendChild(head);
    if (!cards.length) { box.appendChild(el('p', 'lrn-none', 'Open Translate and tap a word to keep it.')); return; }
    var ul = el('ul', 'lrn-list');
    cards.slice().reverse().forEach(function (c) {
      var li = el('li'); li.appendChild(el('span', 'lrn-w', c.han)); li.appendChild(el('span', 'lrn-m', c.english));
      var d = el('button', 'ghost lrn-rm', 'Remove'); d.onclick = function () { removeCard(c.id); openSaved(); updateCount(); }; li.appendChild(d); ul.appendChild(li);
    });
    box.appendChild(ul);
  }

  /* ---------- Anki package ---------- */
  var T = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) { // store only
    var enc = new TextEncoder(), parts = [], cen = [], off = 0;
    function u16(n) { return [n & 255, (n >> 8) & 255]; } function u32(n) { return [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]; }
    files.forEach(function (f) {
      var nm = enc.encode(f.name), c = crc(f.data), sz = f.data.length;
      var lh = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c), u32(sz), u32(sz), u16(nm.length), u16(0));
      parts.push(new Uint8Array(lh), nm, f.data);
      cen.push({ nm: nm, c: c, sz: sz, off: off }); off += lh.length + nm.length + sz;
    });
    var cdStart = off, cdSize = 0;
    cen.forEach(function (e) {
      var h = [].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(e.c), u32(e.sz), u32(e.sz), u16(e.nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(e.off));
      parts.push(new Uint8Array(h), e.nm); cdSize += h.length + e.nm.length;
    });
    parts.push(new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(cdStart), u16(0))));
    return new Blob(parts, { type: 'application/octet-stream' });
  }
  function sha1int(s) { return crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)).then(function (h) { var a = new Uint8Array(h); return ((a[0] << 24) | (a[1] << 16) | (a[2] << 8) | a[3]) >>> 0; }); }
  function download(blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  function stamp() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  var CSS = '.card { font-family: system-ui, sans-serif; font-size: 1.3em; text-align: center; margin: 0 auto; padding: 8% 6%; line-height: 1.5; color: #1d1d1b; background: #f6f4ef; }\n' +
    '.han { font-size: 1.5em; margin: 0 auto; white-space: pre-line !important; }\n.en { font-size: 1.2em; margin: 0 auto; white-space: pre-line !important; }\n.ctx { font-size: .8em; opacity: .75; margin-top: .8em; white-space: pre-line !important; }\n' +
    '.small { font-size: .7em; opacity: .7; margin-top: 1.2em; }\nimg { max-width: 100% !important; height: auto !important; display: block; margin: 0 auto; }\n.nightMode .card { background: #17181a; color: #ecebe6; }\n';
  function exportApkg() {
    var list = cards.slice(); if (!list.length) { setNote('Nothing to export yet. Keep a word first.'); return; }
    if (typeof initSqlJs === 'undefined') { setNote('The Anki package maker did not load. Use the CSV file instead.'); return; }
    setNote('Making the Anki file…');
    var MID = 1735000000001, DID = 1735000000002, nowS = Math.floor(Date.now() / 1000), nowMs = Date.now();
    initSqlJs({ locateFile: function (f) { return f; } }).then(function (SQL) {
      var db = new SQL.Database();
      db.run('CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);' +
        'CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null);' +
        'CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);' +
        'CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);' +
        'CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);' +
        'CREATE INDEX ix_notes_usn on notes (usn); CREATE INDEX ix_cards_usn on cards (usn); CREATE INDEX ix_revlog_usn on revlog (usn); CREATE INDEX ix_cards_nid on cards (nid); CREATE INDEX ix_cards_sched on cards (did, queue, due); CREATE INDEX ix_revlog_cid on revlog (cid); CREATE INDEX ix_notes_csum on notes (csum);');
      var model = {}; model[String(MID)] = {
        id: MID, name: 'Klondike Hän', type: 0, mod: nowS, usn: -1, sortf: 0, did: DID,
        tmpls: [{ name: 'Hän to English', ord: 0, qfmt: '<div class="han">{{Han}}</div>', afmt: '<div class="en">{{English}}</div>{{#Context}}<div class="ctx">{{Context}}</div>{{/Context}}<div class="small">Not final. Made by Jane. Not checked by a speaker.</div>', did: null, bqfmt: '', bafmt: '', bfont: '', bsize: 0 }],
        flds: [['Han', 0], ['English', 1], ['Context', 2]].map(function (f) { return { name: f[0], ord: f[1], sticky: false, rtl: false, font: 'Arial', size: 20, media: [] }; }),
        css: CSS, latexPre: '', latexPost: '', latexsvg: false, req: [[0, 'any', [0]]], tags: [], vers: []
      };
      var decks = {
        '1': { id: 1, mod: nowS, name: 'Default', usn: 0, lrnToday: [0, 0], revToday: [0, 0], newToday: [0, 0], timeToday: [0, 0], collapsed: false, browserCollapsed: false, desc: '', dyn: 0, conf: 1, extendedRev: 50, extendedNew: 10 }
      };
      decks[String(DID)] = { id: DID, mod: nowS, name: 'Pokémon Klondike Version Hän', usn: -1, lrnToday: [0, 0], revToday: [0, 0], newToday: [0, 0], timeToday: [0, 0], collapsed: false, browserCollapsed: false, desc: 'Not final. Made by Jane. Not checked by a speaker.', dyn: 0, conf: 1, extendedRev: 50, extendedNew: 10 };
      var dconf = { '1': { id: 1, mod: 0, name: 'Default', usn: 0, maxTaken: 60, autoplay: true, timer: 0, replayq: true, new: { bury: true, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 0], order: 1, perDay: 20, separate: true }, rev: { bury: true, ease4: 1.3, fuzz: 0.05, ivlFct: 1, maxIvl: 36500, minSpace: 1, perDay: 100 }, lapse: { delays: [10], leechAction: 0, leechFails: 8, minInt: 1, mult: 0 } } };
      var conf = { nextPos: list.length + 1, estTimes: true, activeDecks: [DID], sortType: 'noteFld', timeLim: 0, sortBackwards: false, addToCur: true, curDeck: DID, newBury: true, newSpread: 0, dueCounts: true, curModel: String(MID), collapseTime: 1200 };
      db.run('INSERT INTO col VALUES (1,?,?,?,11,0,0,0,?,?,?,?,?)', [nowS - (nowS % 86400), nowMs, nowMs, JSON.stringify(conf), JSON.stringify(model), JSON.stringify(decks), JSON.stringify(dconf), '{}']);
      return Promise.all(list.map(function (c, n) {
        return sha1int(c.id).then(function (g) { return sha1int(c.han).then(function (cs) { return { c: c, n: n, g: g, cs: cs }; }); });
      })).then(function (items) {
        items.forEach(function (it) {
          var nid = MID + 100 + it.n, cid = MID + 100000 + it.n, c = it.c;
          db.run('INSERT INTO notes VALUES (?,?,?,?,-1,?,?,?,?,0,"")', [nid, 'kl' + it.g.toString(36) + it.cs.toString(36), MID, nowS, ' klondike-han not-final ' + c.kind + ' ', c.han + '\x1f' + c.english + '\x1f' + (c.context || ''), c.han, it.cs]);
          db.run('INSERT INTO cards VALUES (?,?,?,0,?,-1,0,0,?,0,0,0,0,0,0,0,0,"")', [cid, nid, DID, nowS, it.n + 1]);
        });
        var data = db.export(); db.close();
        var enc = new TextEncoder();
        download(zip([{ name: 'collection.anki2', data: data }, { name: 'media', data: enc.encode('{}') }]), 'haa_klondike-han-cards_coulson_' + stamp() + '.apkg');
        setNote('Saved the Anki file (' + list.length + ' cards). In Anki: File, Import.');
      });
    }).catch(function (e) { setNote('The Anki file could not be made: ' + (e && e.message || e) + '. Use the CSV file instead.'); });
  }
  function exportCsv() {
    if (!cards.length) { setNote('Nothing to export yet. Keep a word first.'); return; }
    function q(s) { return '"' + String(s || '').replace(/"/g, '""') + '"'; }
    var out = '\ufeff' + cards.map(function (c) { return [q(c.han), q(c.english), q(c.context), q('klondike-han not-final ' + c.kind)].join(','); }).join('\r\n') + '\r\n';
    download(new Blob([out], { type: 'text/csv;charset=utf-8' }), 'haa_klondike-han-cards_coulson_' + stamp() + '.csv');
    setNote('Saved the CSV file. In Anki: File, Import, then match the columns Han, English, Context, Tags.');
  }

  /* ---------- wiring ---------- */
  function init() {
    if (!$('lrnGo')) return;
    $('lrnGo').addEventListener('click', translateNow);
    if ($('lrnGoMenu')) $('lrnGoMenu').addEventListener('click', function () { document.body.classList.remove('menuopen'); translateNow(); });
    $('lrnReview').addEventListener('click', openReview);
    $('lrnSaved').addEventListener('click', openSaved);
    $('lrnApkg').addEventListener('click', exportApkg);
    $('lrnCsv').addEventListener('click', exportCsv);
    $('lrnWordsIn').addEventListener('change', function (e) {
      var f = e.target.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var obj = JSON.parse(r.result); if (!obj || !Array.isArray(obj.rows)) throw new Error('This is not a word list file.');
          loadDict(obj); localStorage.setItem(LS_WORDS, JSON.stringify({ rows: obj.rows, rules: obj.rules || [], words: obj.words || [] }));
          setNote('Word list loaded: ' + dict.rows.length + ' lines. It stays on this device.'); $('lrnWordsInfo').textContent = f.name + ' (' + dict.rows.length + ' lines)';
        } catch (err) { setNote(err.message || 'That file could not be read.'); }
      };
      r.readAsText(f); e.target.value = '';
    });
    if (dict.rows.length) $('lrnWordsInfo').textContent = 'Word list: ' + dict.rows.length + ' lines';
    updateCount();
    // A snapshot a moment after each button press, so the line that just changed can be told from old ones.
    var pend = null;
    function soon(ms) { if (pend) clearTimeout(pend); pend = setTimeout(function () { pend = null; if ($('game') && $('game').style.display !== 'none' && window.Module && window.__rom && !document.hidden) sample(); }, ms); }
    ['keydown', 'pointerdown'].forEach(function (ev) { window.addEventListener(ev, function () { soon(450); }, true); });
    setTimeout(function () { soon(1); }, 4000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.KL_LEARN = { decodeBytes: decodeBytes, lookup: lookup, loadDict: loadDict, sample: sample, ranked: ranked, cards: function () { return cards; }, dict: dict, scan: scan };
})();
