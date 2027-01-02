/* ==========================================================================
   app.js — accounts, gate, letters list/reader/composer and the bridge to the
   game panel (assets/game-ui.js).
   ========================================================================== */
(function () {
  'use strict';

  var SESSION_KEY = 'mehoosh.session.v1';
  var LEGACY_GATE_KEY = 'mehoosh.gate.v1';
  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };
  var docEl = document.documentElement;
  var UI = window.MehooshUI || {};
  var Backend = window.MehooshBackend;
  var backend = Backend.create(window.MEHOOSH_CONFIG || {});
  var reduceMotion = Boolean(UI.reduceMotion);
  var finePointer = Boolean(UI.finePointer);

  var app = {
    session: null,
    letters: [],
    lettersLoaded: false,
    lettersError: false,
    selectedId: null,
    currentLetter: null,
    composer: { open: false, editingId: null, format: 'text', saving: false },
    gamePlayers: Backend.DEFAULT_PLAYERS.map(function (p) { return Object.assign({}, p); }),
    gameUI: null,
    deleting: false,
    copyResetTimer: 0
  };

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  /* ---------------------------------------------------------- date helpers */
  function dateParts(iso) {
    var d = new Date(iso || Date.now());
    if (isNaN(d.getTime())) d = new Date();
    try {
      var fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Tripoli',
        year: 'numeric', month: 'numeric', day: 'numeric',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      });
      var map = {};
      fmt.formatToParts(d).forEach(function (part) {
        if (part.type !== 'literal') map[part.type] = part.value;
      });
      var day = String(Number(map.day));
      var month = String(Number(map.month));
      var year = String(map.year);
      var hour = pad2(Number(map.hour) % 24);
      var minute = pad2(Number(map.minute));
      return {
        date: day + ' / ' + month + ' / ' + year,
        dateCompact: day + '/' + month + '/' + year,
        time: hour + ':' + minute
      };
    } catch (err) {
      return {
        date: d.getDate() + ' / ' + (d.getMonth() + 1) + ' / ' + d.getFullYear(),
        dateCompact: d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear(),
        time: pad2(d.getHours()) + ':' + pad2(d.getMinutes())
      };
    }
  }

  /* ------------------------------------------------------------- session */
  function readSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.id || !data.name || !data.code) return null;
      return {
        id: String(data.id),
        name: String(data.name),
        role: data.role === 'admin' ? 'admin' : 'player',
        code: String(data.code)
      };
    } catch (err) {
      return null;
    }
  }

  function writeSession(session) {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (err) { /* private mode */ }
  }

  function migrateLegacyGate() {
    var legacy = null;
    try { legacy = localStorage.getItem(LEGACY_GATE_KEY); } catch (err) { legacy = null; }
    if (legacy !== 'open') return null;
    var session = { id: 'maha', name: 'مها', role: 'player', code: '1005' };
    writeSession(session);
    try { localStorage.removeItem(LEGACY_GATE_KEY); } catch (err) { /* ignore */ }
    return session;
  }

  /* --------------------------------------------------------- header chip */
  function renderUserChip() {
    var chip = $('#userChip');
    if (!chip) return;
    if (!app.session) { chip.hidden = true; return; }
    chip.hidden = false;
    var nameEl = $('#userName');
    var initEl = $('#userInitial');
    var roleEl = $('#userRole');
    if (nameEl) nameEl.textContent = app.session.name;
    if (initEl) initEl.textContent = app.session.name.trim().charAt(0) || 'م';
    if (roleEl) {
      roleEl.hidden = app.session.role !== 'admin';
      roleEl.textContent = app.session.role === 'admin' ? 'المدير' : '';
    }
  }

  /* ================================================================ GATE */
  var gateInited = false;
  var gateBusy = false;
  var gateUnlocked = false;
  var gateAutoTimer = 0;

  function gateSetError(message) {
    var error = $('#gateError');
    if (!error) return;
    error.textContent = message || '';
    error.classList.toggle('is-visible', Boolean(message));
  }

  function gateShake() {
    var pin = $('#gatePin');
    if (!pin) return;
    pin.classList.remove('is-wrong');
    void pin.offsetWidth;
    pin.classList.add('is-wrong');
  }

  function gateLabel(text) {
    var label = $('.gate-submit-label');
    if (label) label.textContent = text;
  }

  function gateBehind(inert) {
    $$('.skip-link, .site-header, #top, .site-footer').forEach(function (el) { el.inert = Boolean(inert); });
  }

  function normalizeGateCode(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
      .replace(/[^a-zA-Z0-9]/g, '')
      .toLowerCase()
      .slice(0, 4);
  }

  function gateReject(message, keepValue) {
    if (!gateInited) return;
    gateBusy = true;
    gateLabel('دخول');
    var submit = $('#gateSubmit');
    if (submit) submit.disabled = true;
    var input = $('#gateCode');
    gateSetError(message || 'الرمز غلط… جرّبي مرة ثانية 🤍');
    gateShake();
    if (input) input.readOnly = true;
    var wait = reduceMotion ? 30 : 460;
    setTimeout(function () {
      if (gateUnlocked) return;
      if (input) {
        if (!keepValue) input.value = '';
        input.readOnly = false;
      }
      var pin = $('#gatePin');
      if (pin) pin.classList.remove('is-wrong');
      gateBusy = false;
      if (submit) submit.disabled = false;
      if (input) {
        if (finePointer) {
          input.focus();
          try { input.select(); } catch (err) { /* noop */ }
        } else {
          input.blur();
        }
      }
    }, wait);
  }

  function gateAttempt(value) {
    if (gateBusy || gateUnlocked) return;
    clearTimeout(gateAutoTimer);
    var code = normalizeGateCode(value);
    if (code.length < 4) {
      gateSetError('اكتبي الرمز كامل 🤍');
      gateShake();
      return;
    }
    gateBusy = true;
    gateSetError('');
    var submit = $('#gateSubmit');
    var input = $('#gateCode');
    if (submit) submit.disabled = true;
    if (input) input.readOnly = true;
    gateLabel('جاري التحقق…');

    backend.login(code).then(function (player) {
      if (!player) {
        gateReject('الرمز غلط… جرّبي مرة ثانية 🤍');
        return;
      }
      var session = {
        id: String(player.id),
        name: String(player.name || player.id),
        role: player.role === 'admin' ? 'admin' : 'player',
        code: code
      };
      gateUnlocked = true;
      clearTimeout(gateAutoTimer);
      gateSetError('');
      var pin = $('#gatePin');
      if (pin) pin.classList.add('is-ok');
      if (input) { input.value = code; input.readOnly = true; input.blur(); }
      if (submit) { submit.disabled = true; submit.classList.add('is-ok'); }
      gateLabel('أهلاً بيك 🤍');
      writeSession(session);
      try { localStorage.removeItem(LEGACY_GATE_KEY); } catch (err) { /* noop */ }

      var gate = $('#gate');
      var card = $('.gate-card', gate);
      if (card && UI.spawnFx) {
        var rect = card.getBoundingClientRect();
        var cx = rect.left + rect.width / 2;
        var cy = rect.top + rect.height * 0.42;
        UI.spawnFx(cx, cy, { count: 34, radius: 200, spread: Math.PI * 2, direction: 0, rise: 0.8, emojiChance: 0.3, duration: 1.25 });
        UI.spawnFx(cx, cy - 12, { count: 12, radius: 112, spread: 2.6, direction: -Math.PI / 2, rise: 1.2, emojiChance: 0.35, duration: 1.35 });
      }

      startSession(session, { fromGate: true });

      var tLeave = reduceMotion ? 40 : 420;
      var tDone = reduceMotion ? 60 : 500;
      setTimeout(function () { if (gate) gate.classList.add('is-leaving'); }, tLeave);
      setTimeout(function () {
        gateBehind(false);
        if (gate) {
          gate.hidden = true;
          gate.setAttribute('aria-hidden', 'true');
        }
        docEl.classList.add('gate-passed');
        if (UI.updateScrollUI) UI.updateScrollUI();
        window.dispatchEvent(new Event('resize'));
      }, tLeave + tDone);
    }).catch(function (err) {
      if (err && (err.status === 0 || err.message === 'network_error')) {
        gateReject('تعذّر الاتصال… جرّبي مرة ثانية 🤍', true);
      } else {
        gateReject('الرمز غلط… جرّبي مرة ثانية 🤍');
      }
    });
  }

  function initGate() {
    var gate = $('#gate');
    if (!gate) return;
    gateInited = true;
    gate.hidden = false;
    gate.removeAttribute('aria-hidden');
    gateBehind(true);

    var form = $('#gateForm');
    var input = $('#gateCode');
    var pin = $('#gatePin');
    if (!form || !input) return;

    input.addEventListener('input', function () {
      if (gateUnlocked || gateBusy) return;
      clearTimeout(gateAutoTimer);
      gateSetError('');
      var clean = normalizeGateCode(input.value);
      if (input.value !== clean) input.value = clean;
      if (pin && !pin.classList.contains('is-wrong')) pin.classList.remove('is-wrong');
      if (clean.length === 4) {
        gateAutoTimer = setTimeout(function () { gateAttempt(input.value); }, 170);
      }
    });

    input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!gateBusy && !gateUnlocked) gateAttempt(input.value);
      }
    });

    input.addEventListener('paste', function (event) {
      if (gateUnlocked || gateBusy) return;
      event.preventDefault();
      var text = '';
      try { text = (event.clipboardData || window.clipboardData).getData('text') || ''; } catch (err) { text = ''; }
      input.value = normalizeGateCode(text);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (gateBusy || gateUnlocked) return;
      gateAttempt(input.value);
    });

    if (pin) {
      pin.addEventListener('animationend', function () {
        if (!gateBusy) pin.classList.remove('is-wrong');
      });
    }

    if (finePointer) {
      setTimeout(function () {
        if (!gateUnlocked && !gateBusy) {
          input.focus();
          try { input.select(); } catch (err) { /* noop */ }
        }
      }, reduceMotion ? 80 : 420);
    }
  }

  /* ============================================================= LETTERS */
  function bodyHtmlFor(letter) {
    if (!letter) return '';
    if (letter.format === 'html') return letter.body || '';
    var text = String(letter.body || '').replace(/\r\n?/g, '\n');
    return text.split(/\n+/).map(function (line) { return line.trim(); }).filter(Boolean)
      .map(function (line) { return '<p class="p">' + esc(line) + '</p>'; }).join('\n');
  }

  function excerptFor(letter) {
    var text;
    if (letter.format === 'html') {
      var tmp = document.createElement('div');
      tmp.innerHTML = letter.body || '';
      text = tmp.textContent || '';
    } else {
      text = String(letter.body || '');
    }
    text = text.replace(/\s+/g, ' ').trim();
    if (text.length > 96) text = text.slice(0, 96).replace(/\s+\S*$/, '') + '…';
    return text;
  }

  function setLettersStatus(message, isError) {
    var status = $('#lettersStatus');
    if (!status) return;
    status.hidden = !message;
    status.textContent = message || '';
    status.classList.toggle('is-error', Boolean(isError));
    status.innerHTML = '';
    if (!message) return;
    if (isError) {
      status.appendChild(document.createTextNode(message + ' '));
      var retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'letters-retry';
      retry.id = 'lettersRetry';
      retry.textContent = 'إعادة المحاولة';
      retry.addEventListener('click', function () { reloadLetters(); });
      status.appendChild(retry);
    } else {
      status.textContent = message;
    }
  }

  function updateAdminTools() {
    var isAdmin = Boolean(app.session && app.session.role === 'admin');
    var newBtn = $('#newLetterBtn');
    if (newBtn) newBtn.hidden = !(isAdmin && app.lettersLoaded && !app.lettersError);
    $$('.reader-admin').forEach(function (el) { el.hidden = !isAdmin; });
  }

  function renderLetterList() {
    var listEl = $('#letterList');
    var emptyEl = $('#lettersEmpty');
    var countEl = $('#lettersCount');
    if (!listEl) return;
    var letters = app.letters || [];
    if (countEl) countEl.textContent = app.lettersLoaded ? ('الرسائل: ' + letters.length) : '';
    if (!letters.length) {
      listEl.innerHTML = '';
      if (emptyEl) {
        emptyEl.hidden = false;
        var isAdmin = app.session && app.session.role === 'admin';
        var text = $('#lettersEmptyText');
        if (text) text.textContent = isAdmin ? 'ما فيش رسائل بعد… اكتبي أول رسالة.' : 'ما فيش رسائل بعد… استنى المدير يكتب أول رسالة.';
      }
      return;
    }
    if (emptyEl) emptyEl.hidden = true;
    listEl.innerHTML = letters.map(function (letter, index) {
      var parts = dateParts(letter.created_at);
      var active = String(letter.id) === String(app.selectedId);
      var subtitle = letter.subtitle ? '<span class="letter-card-sub">' + esc(letter.subtitle) + '</span>' : '';
      return '<button type="button" class="letter-card' + (active ? ' is-active' : '') + '" role="listitem" data-id="' + esc(letter.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span class="letter-card-top"><span class="letter-card-num">' + pad2(index + 1) + '</span><span class="letter-card-date" dir="ltr">' + esc(parts.date) + '</span></span>' +
        '<span class="letter-card-title">' + esc(letter.title || 'رسالة') + '</span>' +
        subtitle +
        '<span class="letter-card-excerpt">' + esc(excerptFor(letter)) + '</span>' +
        '<span class="letter-card-foot"><span class="letter-card-author">من ' + esc(letter.author_id === 'jihad' ? 'جهاد' : (letter.author_id || 'القلب')) + '</span><span class="letter-card-open">اقريها ' + (active ? '♥' : '♡') + '</span></span>' +
        '</button>';
    }).join('');
  }

  function buildTocHtml(letter) {
    var spec = [
      ['beginning', 'البداية'],
      ['new-year', 'سنة جديدة'],
      ['wishes', 'أمنياتنا'],
      ['promise', 'الوعد'],
      ['every-year', 'كل عام'],
      ['final-wish', 'الختام']
    ];
    var body = $('#readerBody');
    if (!body) return '';
    var found = spec.filter(function (pair) { return body.querySelector('[id="' + pair[0] + '"]'); });
    if (found.length < 2) return '';
    return found.map(function (pair, index) {
      return '<a href="#' + pair[0] + '"' + (index === 0 ? ' class="is-active"' : '') + '><span>' + pad2(index + 1) + '</span> ' + pair[1] + '</a>';
    }).join('') + '<i class="toc-progress" id="tocProgress" aria-hidden="true"></i>';
  }

  function renderReader(letter) {
    var placeholder = $('#readerPlaceholder');
    var grid = $('#readerGrid');
    var body = $('#readerBody');
    var aside = $('#readerAside');
    var toc = $('#toc');
    if (!placeholder || !grid || !body) return;

    if (!letter) {
      placeholder.hidden = false;
      grid.hidden = true;
      if (aside) aside.hidden = true;
      app.currentLetter = null;
      return;
    }

    placeholder.hidden = true;
    grid.hidden = false;
    var parts = dateParts(letter.created_at);
    var titleEl = $('#readerTitle');
    var subEl = $('#readerSubtitle');
    var dateEl = $('#readerDate');
    var timeEl = $('#readerTime');
    var signDate = $('#readerSignDate');
    var indexEl = $('#readerIndex');
    var labelEl = $('#readerLabel');
    var listIndex = 0;
    for (var i = 0; i < app.letters.length; i++) if (String(app.letters[i].id) === String(letter.id)) { listIndex = i; break; }

    if (indexEl) indexEl.textContent = pad2(listIndex + 1);
    if (labelEl) labelEl.textContent = 'الرسالة';
    if (titleEl) titleEl.textContent = letter.title || 'رسالة';
    if (subEl) {
      subEl.hidden = !letter.subtitle;
      subEl.textContent = letter.subtitle || '';
    }
    if (dateEl) dateEl.textContent = parts.date;
    if (timeEl) timeEl.textContent = parts.time;
    if (signDate) signDate.textContent = parts.date;

    if (letter.format === 'html') {
      body.innerHTML = letter.body || '';
    } else {
      body.innerHTML = bodyHtmlFor(letter);
    }

    var tocHtml = buildTocHtml(letter);
    grid.classList.toggle('no-aside', !tocHtml);
    if (aside && toc) {
      if (tocHtml) {
        toc.innerHTML = tocHtml;
        aside.hidden = false;
        $$('a', toc).forEach(function (link) {
          link.addEventListener('click', function () {
            setTimeout(function () { if (UI.updateScrollUI) UI.updateScrollUI(); }, 380);
          });
        });
      } else {
        toc.innerHTML = '';
        aside.hidden = true;
      }
    }

    var copyBtn = $('#readerCopyBtn');
    if (copyBtn) {
      copyBtn.classList.remove('is-copied');
      var cl = $('.btn-label', copyBtn);
      if (cl) cl.textContent = 'انسخي الرسالة';
    }
    var editBtn = $('#readerEditBtn');
    var delBtn = $('#readerDeleteBtn');
    var isAdmin = Boolean(app.session && app.session.role === 'admin');
    if (editBtn) editBtn.hidden = !isAdmin;
    if (delBtn) { delBtn.hidden = !isAdmin; delBtn.disabled = false; }
    app.currentLetter = letter;

    if (UI.refreshReveal) UI.refreshReveal($('#readerArticle'));
    if (UI.updateScrollUI) {
      requestAnimationFrame(function () { UI.updateScrollUI(); });
    }
  }

  function openLetter(id, options) {
    var opts = options || {};
    var letter = null;
    for (var i = 0; i < app.letters.length; i++) if (String(app.letters[i].id) === String(id)) { letter = app.letters[i]; break; }
    if (!letter) return;
    app.selectedId = String(letter.id);
    renderLetterList();
    renderReader(letter);
    if (opts.scroll) {
      var pane = $('#readerPane');
      if (pane && window.matchMedia('(max-width: 900px)').matches) {
        try { pane.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); } catch (err) { pane.scrollIntoView(); }
      }
    }
  }

  async function reloadLetters(options) {
    var opts = options || {};
    try {
      var letters = await backend.listLetters();
      app.letters = Array.isArray(letters) ? letters : [];
      app.lettersLoaded = true;
      app.lettersError = false;
      setLettersStatus('', false);
    } catch (err) {
      app.lettersError = true;
      setLettersStatus('تعذّر تحميل الرسائل… تأكدي من الاتصال بقاعدة البيانات.', true);
      renderLetterList();
      updateAdminTools();
      return;
    }

    var wanted = opts.selectId ? String(opts.selectId) : null;
    if (wanted) {
      var target = app.letters.filter(function (l) { return String(l.id) === wanted; })[0];
      if (target) {
        renderLetterList();
        openLetter(target.id);
        updateAdminTools();
        return;
      }
    }
    if (app.selectedId) {
      var still = app.letters.filter(function (l) { return String(l.id) === String(app.selectedId); })[0];
      if (still) {
        renderLetterList();
        renderReader(still);
        updateAdminTools();
        return;
      }
      app.selectedId = null;
      app.currentLetter = null;
    }
    renderLetterList();
    if (app.letters.length) openLetter(app.letters[0].id);
    else renderReader(null);
    updateAdminTools();
  }

  /* ------------------------------------------------------------- copying */
  function messageForLetter(letter) {
    if (!letter) return '';
    var parts = dateParts(letter.created_at);
    var grid = $('#readerGrid');
    var bodyEl = $('#readerBody');
    if (app.currentLetter && String(app.currentLetter.id) === String(letter.id) && grid && !grid.hidden && bodyEl) {
      return UI.buildMessage(bodyEl, parts.dateCompact, parts.time);
    }
    var tmp = document.createElement('div');
    tmp.innerHTML = bodyHtmlFor(letter);
    return UI.buildMessage(tmp, parts.dateCompact, parts.time);
  }

  async function copyLetterWithFeedback(button, letter, opts) {
    var options = opts || {};
    if (!letter) {
      if (UI.showToast) UI.showToast('ما فيش رسالة للنسخ بعد 🤍');
      return;
    }
    var text = messageForLetter(letter);
    if (!text) return;
    var ok = await UI.copyText(text);
    var label = button ? $('.btn-label', button) : null;
    if (ok) {
      if (button) button.classList.add('is-copied');
      if (label) label.textContent = 'تم النسخ ✓';
      if (UI.showToast) UI.showToast(options.toast || 'تم نسخ الرسالة كاملة 🤍');
      if (button && UI.spawnFx && !reduceMotion) {
        var rect = button.getBoundingClientRect();
        UI.spawnFx(rect.left + rect.width / 2, rect.top + rect.height / 2, { count: 12, radius: 105, spread: 2.4, direction: -Math.PI / 2, emojiChance: 0.3, duration: 1 });
      }
      clearTimeout(app.copyResetTimer);
      app.copyResetTimer = setTimeout(function () {
        if (button) button.classList.remove('is-copied');
        if (label) label.textContent = options.label || 'انسخي الرسالة';
      }, 2600);
    } else {
      if (UI.showToast) UI.showToast('تعذّر النسخ التلقائي… حدّدي النص وانسخيه يدوياً 🤍');
    }
  }

  /* ------------------------------------------------------------ composer */
  function setComposerError(message) {
    var el = $('#composerError');
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('is-visible', Boolean(message));
  }

  function setComposerBusy(busy) {
    app.composer.saving = busy;
    var save = $('#composerSave');
    if (save) {
      save.disabled = busy;
      var label = $('.btn-label', save);
      if (label) label.textContent = busy ? 'جاري الحفظ…' : 'حفظ الرسالة';
    }
  }

  function openComposer(letter) {
    if (!app.session || app.session.role !== 'admin') return;
    var composer = $('#letterComposer');
    if (!composer) return;
    app.composer.open = true;
    app.composer.editingId = letter ? String(letter.id) : null;
    app.composer.format = letter ? (letter.format === 'html' ? 'html' : 'text') : 'text';
    var mode = $('#composerMode');
    var title = $('#composerTitle');
    var titleInput = $('#letterTitleInput');
    var subInput = $('#letterSubTitleInput');
    var bodyInput = $('#letterBodyInput');
    var hint = $('#letterBodyHint');
    var htmlEdit = Boolean(letter && letter.format === 'html');
    if (mode) mode.textContent = letter ? 'تعديل رسالة' : 'رسالة جديدة';
    if (title) title.textContent = letter ? 'عدّلي الرسالة' : 'اكتبي رسالة جديدة';
    if (titleInput) titleInput.value = letter ? (letter.title || '') : '';
    if (subInput) subInput.value = letter ? (letter.subtitle || '') : '';
    if (bodyInput) {
      bodyInput.disabled = htmlEdit;
      bodyInput.value = htmlEdit ? '' : (letter ? (letter.body || '') : '');
      bodyInput.placeholder = htmlEdit ? 'نص الرسالة الأصلية محفوظ بنسق HTML كما هو' : 'اكتبي من قلبك…';
    }
    if (hint) {
      hint.textContent = htmlEdit
        ? 'هذه الرسالة الأصلية محفوظة بنسخها المنسّق (HTML) — تقدرين تعدّلين العنوان والسطر التحتي، أما نصها فمحفوظ زي ما هو.'
        : 'كل سطر ينفصل تلقائياً كفقرة… سيبي سطر فاضي بين الفقرات لو حبيتي.';
    }
    setComposerError('');
    setComposerBusy(false);
    composer.hidden = false;
    try { composer.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); } catch (err) { composer.scrollIntoView(); }
    if (titleInput && window.matchMedia('(min-width: 721px)').matches) {
      setTimeout(function () { try { titleInput.focus(); } catch (err) { /* noop */ } }, 120);
    }
  }

  function closeComposer() {
    var composer = $('#letterComposer');
    if (composer) composer.hidden = true;
    app.composer.open = false;
    app.composer.editingId = null;
    app.composer.format = 'text';
    setComposerError('');
    setComposerBusy(false);
  }

  function composerErrorMessage(err) {
    var msg = err && err.message ? String(err.message) : '';
    if (err && err.status === 0) return 'تعذّر الاتصال بقاعدة البيانات… جرّبي مرة ثانية.';
    if (msg.indexOf('not_allowed') >= 0) return 'هذه العملية للمدير فقط 🤍';
    if (msg.indexOf('title_required') >= 0) return 'اكتبي عنوان للرسالة 🤍';
    if (msg.indexOf('body_required') >= 0) return 'اكتبي نص الرسالة 🤍';
    if (msg.indexOf('not_found') >= 0) return 'هذه الرسالة ما عادتش موجودة… حدّثي الصفحة.';
    if (msg === 'storage_full') return 'ذاكرة المتصفح امتلت… ما قدرناش نحفظ الرسالة.';
    return 'تعذّر حفظ الرسالة… جرّبي مرة ثانية 🤍';
  }

  async function submitComposer() {
    if (!app.session || app.session.role !== 'admin' || app.composer.saving) return;
    var titleInput = $('#letterTitleInput');
    var subInput = $('#letterSubTitleInput');
    var bodyInput = $('#letterBodyInput');
    var title = titleInput ? titleInput.value.trim() : '';
    var subtitle = subInput ? subInput.value.trim() : '';
    var editingId = app.composer.editingId;
    var htmlEdit = app.composer.format === 'html';
    var body;
    if (!title) { setComposerError('اكتبي عنوان للرسالة 🤍'); if (titleInput) titleInput.focus(); return; }
    if (htmlEdit) {
      body = null;
    } else {
      body = bodyInput ? bodyInput.value : '';
      if (!String(body).trim()) { setComposerError('اكتبي نص الرسالة 🤍'); if (bodyInput) bodyInput.focus(); return; }
    }
    setComposerError('');
    setComposerBusy(true);
    try {
      var saved = await backend.saveLetter({
        code: app.session.code,
        id: editingId,
        title: title,
        subtitle: subtitle,
        body: body,
        format: htmlEdit ? 'html' : 'text'
      });
      setComposerBusy(false);
      closeComposer();
      if (UI.showToast) UI.showToast(editingId ? 'تم تحديث الرسالة 🤍' : 'تم حفظ الرسالة الجديدة 🤍');
      await reloadLetters({ selectId: saved && saved.id ? saved.id : editingId });
    } catch (err) {
      setComposerBusy(false);
      setComposerError(composerErrorMessage(err));
    }
  }

  async function deleteCurrentLetter() {
    if (!app.session || app.session.role !== 'admin' || app.deleting || !app.currentLetter) return;
    var letter = app.currentLetter;
    var ok = false;
    try { ok = window.confirm('تحذفين الرسالة «' + (letter.title || 'رسالة') + '»؟ ما نقدرش نرجعها.'); } catch (err) { ok = false; }
    if (!ok) return;
    app.deleting = true;
    var delBtn = $('#readerDeleteBtn');
    if (delBtn) delBtn.disabled = true;
    try {
      await backend.deleteLetter({ code: app.session.code, id: letter.id });
      app.deleting = false;
      app.selectedId = null;
      app.currentLetter = null;
      if (UI.showToast) UI.showToast('تم حذف الرسالة');
      closeComposer();
      await reloadLetters();
    } catch (err) {
      app.deleting = false;
      if (delBtn) delBtn.disabled = false;
      if (UI.showToast) UI.showToast(composerErrorMessage(err));
    }
  }

  /* ------------------------------------------------------- session start */
  async function loadPlayers() {
    try {
      var players = await backend.publicPlayers();
      if (Array.isArray(players) && players.length) {
        app.gamePlayers = players;
        if (app.gameUI && app.gameUI.setPlayers) app.gameUI.setPlayers(players);
      }
    } catch (err) { /* keep defaults */ }
  }

  function startSession(session, options) {
    var opts = options || {};
    app.session = session;
    renderUserChip();
    if (app.gameUI && app.gameUI.setSession) app.gameUI.setSession(session);
    updateAdminTools();
    loadPlayers();
    reloadLetters();
    if (opts.fromGate && UI.updateScrollUI) UI.updateScrollUI();
  }

  function bindStaticEvents() {
    var logout = $('#logoutBtn');
    if (logout) {
      logout.addEventListener('click', function () {
        try {
          localStorage.removeItem(SESSION_KEY);
          localStorage.removeItem(LEGACY_GATE_KEY);
        } catch (err) { /* noop */ }
        window.location.reload();
      });
    }

    var listEl = $('#letterList');
    if (listEl) {
      listEl.addEventListener('click', function (event) {
        var target = event.target instanceof Element ? event.target.closest('.letter-card') : null;
        if (!target) return;
        openLetter(target.getAttribute('data-id'), { scroll: true });
      });
    }

    var back = $('#readerBackBtn');
    if (back) {
      back.addEventListener('click', function () {
        app.selectedId = null;
        app.currentLetter = null;
        renderLetterList();
        renderReader(null);
        var listPane = $('.letters-pane');
        if (listPane && window.matchMedia('(max-width: 900px)').matches) {
          try { listPane.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); } catch (err) { listPane.scrollIntoView(); }
        }
      });
    }

    var readerCopy = $('#readerCopyBtn');
    if (readerCopy) {
      readerCopy.addEventListener('click', function () {
        copyLetterWithFeedback(readerCopy, app.currentLetter, { label: 'انسخي الرسالة', toast: 'تم نسخ الرسالة كاملة 🤍' });
      });
    }

    var finaleCopy = $('#copyBtn');
    if (finaleCopy) {
      finaleCopy.addEventListener('click', function () {
        var target = app.currentLetter || app.letters[0] || null;
        copyLetterWithFeedback(finaleCopy, target, { label: 'انسخي الرسالة', toast: 'تم نسخ الرسالة كاملة 🤍' });
      });
    }

    var newBtn = $('#newLetterBtn');
    if (newBtn) newBtn.addEventListener('click', function () { openComposer(null); });

    var editBtn = $('#readerEditBtn');
    if (editBtn) editBtn.addEventListener('click', function () { if (app.currentLetter) openComposer(app.currentLetter); });
    var deleteBtn = $('#readerDeleteBtn');
    if (deleteBtn) deleteBtn.addEventListener('click', deleteCurrentLetter);

    var closeBtn = $('#composerClose');
    if (closeBtn) closeBtn.addEventListener('click', closeComposer);
    var cancelBtn = $('#composerCancel');
    if (cancelBtn) cancelBtn.addEventListener('click', closeComposer);
    var form = $('#letterForm');
    if (form) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        submitComposer();
      });
    }
  }

  /* ================================================================= BOOT */
  function boot() {
    bindStaticEvents();
    if (window.MehooshGameUI && typeof window.MehooshGameUI.mount === 'function') {
      app.gameUI = window.MehooshGameUI.mount({
        backend: backend,
        ui: UI,
        core: window.MehooshGameCore,
        getPlayers: function () { return app.gamePlayers; }
      });
    }

    var session = readSession();
    if (!session) session = migrateLegacyGate();
    if (session) {
      var gate = $('#gate');
      if (gate) {
        gate.hidden = true;
        gate.setAttribute('aria-hidden', 'true');
      }
      docEl.classList.add('gate-passed');
      gateBehind(false);
      startSession(session, { fromGate: false });
    } else {
      if (app.gameUI && app.gameUI.setSession) app.gameUI.setSession(null);
      initGate();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
