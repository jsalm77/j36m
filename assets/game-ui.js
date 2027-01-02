/* ==========================================================================
   game-ui.js — the live two-player «اسم نبات حيوان جماد بلاد» game panel.
   Works against the backend's game API (Supabase mode only).
   ========================================================================== */
(function (root) {
  'use strict';

  function mount(opts) {
    var backend = opts.backend;
    var UI = opts.ui || {};
    var Core = opts.core;
    var $ = function (sel) { return document.querySelector(sel); };

    var el = {
      notice: $('#gameNotice'),
      score: $('#gameScore'),
      idle: $('#gameIdle'),
      play: $('#gamePlay'),
      results: $('#gameResults'),
      startBtn: $('#gameStartBtn'),
      nextBtn: $('#gameNextBtn'),
      idleHint: $('#gameIdleHint'),
      playLetter: $('#playLetter'),
      playRound: $('#playRound'),
      timer: $('#playTimer'),
      timerNum: $('#playTimerNum'),
      timerFill: $('#timerFill'),
      playSave: $('#playSave'),
      chips: $('#playChips'),
      playNote: $('#playNote'),
      board: $('#playBoard'),
      boardRows: $('#boardRows'),
      doneBtn: $('#gameDoneBtn'),
      doneLabel: $('#gameDoneLabel'),
      resultsEyebrow: $('#resultsEyebrow'),
      resultsTitle: $('#resultsTitle'),
      resultsLetter: $('#resultsLetter'),
      resultsVerdict: $('#resultsVerdict'),
      resultsTotals: $('#resultsTotals'),
      resultsTableWrap: $('#resultsTableWrap')
    };
    if (!el.board || !el.boardRows || !Core) return { setSession: function () {}, setPlayers: function () {} };

    var FALLBACK_PLAYERS = [{ id: 'jihad', name: 'جهاد' }, { id: 'maha', name: 'مها' }];
    var inputs = {};
    var state = {
      session: null,
      rounds: [],
      answers: [],
      loaded: false,
      syncedOnce: false,
      offset: null,
      local: null,
      view: 'idle',
      viewRoundId: null,
      resultRenderKey: '',
      pollBusy: false,
      pollTimer: 0,
      tickTimer: 0,
      finalizing: {},
      expiryBusy: null,
      expiryRetryAt: 0,
      starting: false,
      lastActiveSeen: null,
      seenDone: {},
      lastErrorToast: 0,
      lastNote: ''
    };

    function esc(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function delay(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

    function toast(message) {
      if (UI.showToast) UI.showToast(message);
    }

    function errorToast(message) {
      var now = Date.now();
      if (now - state.lastErrorToast < 4000) return;
      state.lastErrorToast = now;
      toast(message);
    }

    function playerList() {
      var list = typeof opts.getPlayers === 'function' ? opts.getPlayers() : null;
      if (!Array.isArray(list) || !list.length) return FALLBACK_PLAYERS.slice();
      return list.slice(0, 2).map(function (p) {
        return { id: String(p.id), name: String(p.name || p.id) };
      });
    }

    function playerName(id) {
      var list = playerList();
      for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i].name;
      return '';
    }

    function newestFirst(a, b) { return Number(b.id) - Number(a.id); }

    function activeRound() {
      for (var i = 0; i < state.rounds.length; i++) if (state.rounds[i].status === 'playing') return state.rounds[i];
      return null;
    }

    function latestRound() { return state.rounds.length ? state.rounds[0] : null; }

    function answersFor(roundId) {
      return state.answers.filter(function (a) { return String(a.round_id) === String(roundId); });
    }

    function answerOf(roundId, playerId) {
      var rows = answersFor(roundId);
      for (var i = 0; i < rows.length; i++) if (String(rows[i].player_id) === String(playerId)) return rows[i];
      return null;
    }

    function nowServer() { return Date.now() + (state.offset || 0); }

    function isLocalMode() { return backend.mode !== 'supabase' || !backend.gameAvailable; }

    function allDone(roundId, rows) {
      var list = playerList();
      if (list.length < 2) return false;
      var source = rows || answersFor(roundId);
      return list.every(function (p) {
        return source.some(function (a) { return String(a.player_id) === String(p.id) && a.done === true; });
      });
    }

    function setNote(text) {
      if (!el.playNote || state.lastNote === text) return;
      state.lastNote = text;
      el.playNote.textContent = text;
    }

    /* ------------------------------------------------------------- board */
    var orderedKeys = [];
    Core.CATEGORIES.forEach(function (cat) {
      orderedKeys.push(cat.key);
      var input = document.createElement('input');
      input.type = 'text';
      input.className = 'board-input';
      input.id = 'answer-' + cat.key;
      input.setAttribute('data-key', cat.key);
      input.setAttribute('maxlength', '40');
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('autocorrect', 'off');
      input.setAttribute('spellcheck', 'false');
      input.setAttribute('enterkeyhint', 'next');
      input.setAttribute('dir', 'auto');
      input.placeholder = cat.placeholder || '';
      input.setAttribute('aria-label', cat.label);
      input.addEventListener('input', function () { onBoardInput(cat.key, input); });
      input.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        var idx = orderedKeys.indexOf(cat.key);
        if (idx >= 0 && idx < orderedKeys.length - 1) {
          var next = inputs[orderedKeys[idx + 1]];
          if (next && !next.disabled) { next.focus(); try { next.select(); } catch (err) { /* noop */ } }
        } else {
          input.blur();
        }
      });

      var row = document.createElement('label');
      row.className = 'board-row';
      row.setAttribute('for', input.id);
      var label = document.createElement('span');
      label.className = 'board-label';
      label.textContent = cat.label;
      row.appendChild(label);
      row.appendChild(input);
      el.boardRows.appendChild(row);
      inputs[cat.key] = input;
    });

    function readDraftFromInputs() {
      var draft = {};
      orderedKeys.forEach(function (key) { draft[key] = inputs[key] ? inputs[key].value : ''; });
      return draft;
    }

    function setBoardDisabled(disabled) {
      orderedKeys.forEach(function (key) { if (inputs[key]) inputs[key].disabled = Boolean(disabled); });
    }

    function updateSaveIndicator(loc) {
      if (!el.playSave) return;
      var text = '';
      var cls = '';
      if (loc && !loc.doneLocal && !loc.expired) {
        if (loc.saveState === 'saving') { text = 'يحفظ…'; cls = 'is-saving'; }
        else if (loc.saveState === 'saved') { text = 'محفوظ ✓'; cls = 'is-saved'; }
        else if (loc.saveState === 'error') { text = 'تعذّر الحفظ — نحاول'; cls = 'is-error'; }
      }
      el.playSave.textContent = text;
      el.playSave.className = 'play-save' + (cls ? ' ' + cls : '');
    }

    /* ------------------------------------------------------------ autosave */
    function onBoardInput(key, input) {
      var loc = state.local;
      if (!loc || loc.doneLocal || loc.expired || loc.submitting) return;
      var active = activeRound();
      if (!active || String(active.id) !== loc.roundId) return;
      loc.draft[key] = input.value;
      loc.rev += 1;
      loc.saveState = 'saving';
      updateSaveIndicator(loc);
      clearTimeout(loc.saveTimer);
      loc.saveTimer = setTimeout(function () {
        loc.saveTimer = 0;
        queueSaveNow(loc);
      }, 450);
    }

    function queueSaveNow(loc) {
      if (state.local !== loc || loc.doneLocal || loc.expired || loc.submitting || !state.session) return;
      clearTimeout(loc.retryTimer);
      loc.retryTimer = 0;
      var payload = Object.assign({}, loc.draft);
      var rev = loc.rev;
      var roundId = loc.roundId;
      var playerId = state.session.id;
      loc.saveState = 'saving';
      updateSaveIndicator(loc);
      var run = async function () {
        try {
          await backend.saveAnswer({ roundId: roundId, playerId: playerId, fields: payload });
          if (state.local === loc && loc.rev === rev) {
            loc.saveState = 'saved';
          }
        } catch (err) {
          if (state.local === loc) {
            loc.saveState = 'error';
            updateSaveIndicator(loc);
            if (!loc.retryTimer) {
              loc.retryTimer = setTimeout(function () {
                loc.retryTimer = 0;
                if (state.local === loc && !loc.doneLocal && !loc.expired && !loc.submitting) queueSaveNow(loc);
              }, 1600);
            }
          }
        }
      };
      loc.saveChain = loc.saveChain.then(run, run);
      loc.saveChain.then(function () {
        if (state.local === loc) updateSaveIndicator(loc);
      }, function () { /* run catches its own errors */ });
    }

    async function flushSaveNow(roundId) {
      var loc = state.local;
      if (!loc || loc.roundId !== String(roundId)) return;
      clearTimeout(loc.saveTimer);
      loc.saveTimer = 0;
      clearTimeout(loc.retryTimer);
      loc.retryTimer = 0;
      try { await loc.saveChain; } catch (err) { /* ignore */ }
      if (state.local !== loc || loc.doneLocal || loc.submitting || !state.session) return;
      var payload = Object.assign({}, loc.draft);
      var rev = loc.rev;
      var playerId = state.session.id;
      loc.saveState = 'saving';
      updateSaveIndicator(loc);
      var run = async function () {
        try {
          await backend.saveAnswer({ roundId: loc.roundId, playerId: playerId, fields: payload });
          if (loc.rev === rev) loc.saveState = 'saved';
        } catch (err) {
          loc.saveState = 'error';
        }
      };
      loc.saveChain = loc.saveChain.then(run, run);
      try { await loc.saveChain; } catch (err) { /* ignore */ }
      if (state.local === loc) updateSaveIndicator(loc);
    }

    /* -------------------------------------------------------------- panels */
    function setView(view) {
      state.view = view;
      if (el.idle) el.idle.hidden = view !== 'idle';
      if (el.play) el.play.hidden = view !== 'playing';
      if (el.results) el.results.hidden = view !== 'results';
    }

    function updateStartButtons() {
      var locked = isLocalMode() || !state.session || state.starting;
      if (el.startBtn) el.startBtn.disabled = locked;
      if (el.nextBtn) el.nextBtn.disabled = locked;
    }

    function renderModeNotice() {
      var local = isLocalMode();
      if (el.notice) el.notice.hidden = !local;
      if (local) {
        if (el.idleHint) el.idleHint.textContent = 'اللعبة تتفتح بعد ربط Supabase — تقدروا تقروا الرسائل عادي دلوقتي.';
      } else if (el.idleHint) {
        el.idleHint.textContent = 'الجولة محتاجة الاتنين يكونوا فاتحين الصفحة.';
      }
      updateStartButtons();
    }

    function renderScoreboard() {
      if (!el.score) return;
      var totals = Core.totalsFromRounds(state.rounds, playerList());
      var meId = state.session ? String(state.session.id) : null;
      var html = '<div class="score-head"><span class="score-kicker">لوحة النقاط</span><span class="score-rounds">' +
        (totals.roundsPlayed ? 'جولات محسوبة: ' + totals.roundsPlayed : 'لسه ما بدأنا') + '</span></div><div class="score-cards">';
      totals.players.forEach(function (p) {
        var isMe = meId && String(p.id) === meId;
        html += '<div class="score-card' + (isMe ? ' is-me' : '') + '" data-player="' + esc(p.id) + '">' +
          '<span class="score-avatar" aria-hidden="true">' + esc(String(p.name).trim().charAt(0) || '•') + '</span>' +
          '<span class="score-info"><span class="score-name">' + esc(p.name) + (isMe ? ' <em>حسابك</em>' : '') + '</span>' +
          '<span class="score-wins">' + p.wins + ' فوز</span></span>' +
          '<span class="score-total"><b>' + p.pts + '</b><small>نقطة</small></span>' +
          '</div>';
      });
      html += '</div>';
      el.score.innerHTML = html;
    }

    /* ----------------------------------------------------------- play view */
    function enterActiveRound(active) {
      var own = answerOf(active.id, state.session.id) || {};
      var draft = {};
      orderedKeys.forEach(function (key) {
        draft[key] = own[key] == null ? '' : String(own[key]);
      });
      var loc = {
        roundId: String(active.id),
        draft: draft,
        doneLocal: Boolean(own.done),
        submitting: false,
        expired: false,
        saveTimer: 0,
        retryTimer: 0,
        saveChain: Promise.resolve(),
        rev: 0,
        savedRev: 0,
        saveState: ''
      };
      state.local = loc;
      state.lastNote = '';
      orderedKeys.forEach(function (key) {
        if (!inputs[key]) return;
        inputs[key].value = draft[key];
        inputs[key].disabled = loc.doneLocal;
      });
      if (el.playLetter) el.playLetter.textContent = active.letter || '؟';
      if (el.playRound) el.playRound.textContent = 'الجولة ' + active.round_no;
      el.timer.classList.remove('is-urgent', 'is-critical');
      if (el.timerFill) el.timerFill.style.transform = 'scaleX(1)';
      if (el.timerNum) el.timerNum.textContent = '60';
      if (own.done) loc.saveState = '';
      else if (own.updated_at && orderedKeys.some(function (k) { return draft[k]; })) loc.saveState = 'saved';
      updatePlayUi(active);
    }

    function syncLocalFromServer(active) {
      var loc = state.local;
      if (!loc || loc.roundId !== String(active.id)) return;
      var own = answerOf(active.id, state.session.id);
      if (own && own.done && !loc.doneLocal && !loc.submitting) {
        loc.doneLocal = true;
        loc.saveState = '';
        orderedKeys.forEach(function (key) { if (inputs[key]) inputs[key].disabled = true; });
        updateSaveIndicator(loc);
      }
    }

    function updatePlayUi(active) {
      var loc = state.local;
      if (!loc || loc.roundId !== String(active.id)) return;
      var locked = loc.doneLocal || loc.submitting || loc.expired;
      setBoardDisabled(locked);
      if (el.doneBtn) {
        el.doneBtn.classList.toggle('is-done', loc.doneLocal);
        if (loc.doneLocal) {
          el.doneBtn.disabled = true;
          if (el.doneLabel) el.doneLabel.textContent = 'خلصت ✓';
        } else if (loc.submitting) {
          el.doneBtn.disabled = true;
          if (el.doneLabel) el.doneLabel.textContent = 'جاري الإرسال…';
        } else if (loc.expired) {
          el.doneBtn.disabled = true;
          if (el.doneLabel) el.doneLabel.textContent = 'انتهى الوقت';
        } else {
          el.doneBtn.disabled = false;
          if (el.doneLabel) el.doneLabel.textContent = 'خلصت';
        }
      }

      var rows = answersFor(active.id);
      var list = playerList();
      var meId = String(state.session.id);
      var chipHtml = '';
      var othersDone = [];
      var everyoneDone = list.length >= 2;
      list.forEach(function (p) {
        var row = null;
        for (var i = 0; i < rows.length; i++) if (String(rows[i].player_id) === String(p.id)) { row = rows[i]; break; }
        var isMe = String(p.id) === meId;
        var done = Boolean(row && row.done);
        if (isMe && loc.doneLocal) done = true;
        if (!isMe && done) othersDone.push(p.name);
        if (!done) everyoneDone = false;
        chipHtml += '<span class="play-chip' + (done ? ' is-done' : '') + (isMe ? ' is-me' : '') + '">' +
          '<i class="play-chip-dot" aria-hidden="true"></i>' +
          '<span class="play-chip-name">' + esc(p.name) + (isMe ? ' <em>أنتِ</em>' : '') + '</span>' +
          '<span class="play-chip-state">' + (done ? 'خلصت ✓' : 'تكتب…') + '</span></span>';
      });
      if (el.chips && el.chips.getAttribute('data-html') !== chipHtml) {
        el.chips.setAttribute('data-html', chipHtml);
        el.chips.innerHTML = chipHtml;
      }

      if (loc.expired && !loc.doneLocal) setNote('انتهى الوقت… نحسب النتيجة');
      else if (loc.doneLocal) {
        if (everyoneDone) setNote('خلصنا! نحسب النتيجة…');
        else setNote('خلصت — نستنى الطرف الثاني…');
      } else if (othersDone.length) {
        setNote(othersDone.join(' و') + ' خلصت! الوقت الباقي نقص للنص… كمّلي بسرعة ⏳');
      } else {
        setNote('اكتبي كلمة لكل خانة تبدأ بالحرف… وبعدها اضغطي «خلصت».');
      }
    }

    function maybeAnnounceRound(active, isNew) {
      var key = String(active.id);
      if (isNew) {
        var mine = String(active.started_by) === String(state.session.id);
        if (state.syncedOnce && state.lastActiveSeen !== key && !mine) {
          toast('بدأت جولة جديدة! الحرف «' + active.letter + '» 🎲');
        }
        state.lastActiveSeen = key;
      }
    }

    function maybeAnnounceOtherDone(active) {
      var meId = String(state.session.id);
      var rows = answersFor(active.id);
      var everyone = allDone(active.id, rows);
      rows.forEach(function (row) {
        if (!row.done || String(row.player_id) === meId) return;
        var key = String(active.id) + '|' + String(row.player_id);
        if (state.seenDone[key]) return;
        state.seenDone[key] = true;
        if (!everyone) {
          var name = playerName(row.player_id) || 'الطرف الثاني';
          toast(name + ' خلصت! الوقت الباقي نقص للنص ⏳');
        }
      });
    }

    /* ------------------------------------------------------------ finalize */
    function upsertRound(round) {
      if (!round || round.id == null) return;
      var found = false;
      state.rounds = state.rounds.map(function (r) {
        if (String(r.id) === String(round.id)) { found = true; return round; }
        return r;
      });
      if (!found) state.rounds.push(round);
      state.rounds.sort(newestFirst);
    }

    function replaceRoundAnswers(roundId, rows) {
      if (!Array.isArray(rows)) return;
      var rest = state.answers.filter(function (a) { return String(a.round_id) !== String(roundId); });
      state.answers = rest.concat(rows);
    }

    function finalizeRound(round, rows) {
      if (!round) return Promise.resolve(null);
      var key = String(round.id);
      if (state.finalizing[key]) return state.finalizing[key];
      var task = (async function () {
        try {
          var playersForScore = playerList().map(function (p) { return { id: p.id, name: p.name }; });
          var result = Core.scoreRound({
            letter: round.letter,
            roundId: round.id,
            roundNo: round.round_no,
            players: playersForScore,
            answers: rows || answersFor(round.id)
          });
          var updated = await backend.finishRound(round.id, result);
          if (updated && updated.id != null) {
            upsertRound(updated);
            state.expiryBusy = null;
            state.expiryRetryAt = 0;
            reconcile();
            return updated;
          }
          return null;
        } catch (err) {
          errorToast('تعذّر حفظ نتيجة الجولة… نحاول مرة ثانية');
          return null;
        } finally {
          delete state.finalizing[key];
        }
      })();
      state.finalizing[key] = task;
      return task;
    }

    function maybeFinalizeBothDone(active) {
      var rows = answersFor(active.id);
      if (!allDone(active.id, rows)) return;
      var key = String(active.id);
      if (state.finalizing[key]) return;
      finalizeRound(active, rows);
    }

    /* -------------------------------------------------------------- expiry */
    function handleExpiry(round) {
      var key = String(round.id);
      if (state.expiryBusy === key) return;
      if (state.finalizing[key]) return;
      if (state.expiryRetryAt && Date.now() < state.expiryRetryAt) return;
      state.expiryBusy = key;
      (async function () {
        var ok = false;
        try {
          await flushSaveNow(key);
          await delay(UI.reduceMotion ? 300 : 1050);
          var data = await backend.fetchGame(30);
          applyFetched(data);
          reconcile();
          var fresh = null;
          for (var i = 0; i < state.rounds.length; i++) if (String(state.rounds[i].id) === key) { fresh = state.rounds[i]; break; }
          if (fresh && fresh.status === 'playing') {
            var rows = answersFor(fresh.id).map(function (a) { return Object.assign({}, a); });
            var loc = state.local && state.local.roundId === key ? state.local : null;
            if (loc && !loc.doneLocal && state.session) {
              var ownId = String(state.session.id);
              var idx = -1;
              for (var j = 0; j < rows.length; j++) if (String(rows[j].player_id) === ownId) { idx = j; break; }
              if (idx >= 0) rows[idx] = Object.assign({}, rows[idx], loc.draft);
              else rows.push(Object.assign({ player_id: ownId, done: false }, loc.draft));
            }
            var updated = await finalizeRound(fresh, rows);
            ok = Boolean(updated);
          } else {
            ok = true;
          }
        } catch (err) {
          ok = false;
        } finally {
          if (state.expiryBusy === key) state.expiryBusy = null;
          if (!ok) state.expiryRetryAt = Date.now() + 1500;
        }
      })();
    }

    /* --------------------------------------------------------------- timer */
    function tick() {
      if (state.view !== 'playing') return;
      var loc = state.local;
      if (!loc || !state.session) return;
      var active = activeRound();
      if (!active || String(active.id) !== loc.roundId) return;
      var ends = Date.parse(active.ends_at);
      var remaining = isNaN(ends) ? 0 : Math.max(0, ends - nowServer());
      /* HTTP Date headers only have 1-second resolution, so the first tick can
         read a few hundred ms over 60s — never show more than a full round. */
      var seconds = Math.max(0, Math.ceil(Math.min(remaining, Core.ROUND_MS) / 1000));
      if (el.timerNum) el.timerNum.textContent = String(seconds);
      var frac = Math.max(0, Math.min(1, remaining / Core.ROUND_MS));
      if (el.timerFill) el.timerFill.style.transform = 'scaleX(' + frac.toFixed(4) + ')';
      if (el.timer) {
        el.timer.classList.toggle('is-urgent', remaining <= 10000 && remaining > 0);
        el.timer.classList.toggle('is-critical', remaining <= 5000 && remaining > 0);
      }
      if (remaining <= 0) {
        if (!loc.expired) {
          loc.expired = true;
          clearTimeout(loc.saveTimer);
          loc.saveTimer = 0;
          setBoardDisabled(true);
          updatePlayUi(active);
        }
        handleExpiry(active);
      }
    }

    /* -------------------------------------------------------------- results */
    function cellHtml(cell) {
      var pts = Number(cell.pts) || 0;
      var raw = cell.raw == null ? '' : String(cell.raw);
      var cls = pts >= 10 ? 'pts-10' : pts >= 5 ? 'pts-5' : 'pts-0';
      var answer = raw
        ? '<span class="cell-answer" dir="auto">' + esc(raw) + '</span>'
        : '<span class="cell-empty">—</span>';
      var note = raw && !cell.valid ? '<span class="cell-note">مش على الحرف</span>' : '';
      return '<td class="cell ' + cls + (raw && !cell.valid ? ' is-invalid' : '') + '">' +
        '<span class="cell-main">' + answer + note + '</span>' +
        '<span class="cell-pts">+' + pts + '</span></td>';
    }

    function renderResults(round) {
      var res = round.result;
      if (!res || !Array.isArray(res.rows)) return;
      var players = Array.isArray(res.players) ? res.players : playerList();
      var totals = Array.isArray(res.totals) ? res.totals : [];
      var winnerName = '';
      for (var i = 0; i < totals.length; i++) if (String(totals[i].id) === String(res.winner)) winnerName = totals[i].name;
      var meId = state.session ? String(state.session.id) : null;

      if (el.resultsEyebrow) {
        el.resultsEyebrow.textContent = 'نتيجة الجولة ' + (round.round_no != null ? round.round_no : '') + ' · حرف «' + (res.letter || round.letter) + '»';
      }
      if (el.resultsLetter) el.resultsLetter.textContent = res.letter || round.letter || '';
      if (el.resultsTitle) el.resultsTitle.textContent = res.winner ? 'الجولة لـ ' + winnerName + ' 🎉' : 'تعادل في الجولة 🤝';
      if (el.resultsVerdict) {
        if (res.winner && totals.length === 2) {
          var a = Number(totals[0].pts) || 0, b = Number(totals[1].pts) || 0;
          el.resultsVerdict.textContent = 'بفارق ' + Math.abs(a - b) + ' نقطة… الجولة الجاية أحلى.';
        } else {
          el.resultsVerdict.textContent = 'نفس المجموع بالضبط… الجولة الجاية تحسمها.';
        }
      }

      if (el.resultsTotals) {
        el.resultsTotals.innerHTML = totals.map(function (t) {
          var isWinner = String(t.id) === String(res.winner);
          var isMe = meId && String(t.id) === meId;
          return '<div class="results-total' + (isWinner ? ' is-winner' : '') + (isMe ? ' is-me' : '') + '">' +
            '<span class="results-total-name">' + (isWinner ? '<i aria-hidden="true">♛</i> ' : '') + esc(t.name) + (isMe ? ' <em>حسابك</em>' : '') + '</span>' +
            '<span class="results-total-score"><b>' + (Number(t.pts) || 0) + '</b><small>نقطة</small></span>' +
            '</div>';
        }).join('');
      }

      if (el.resultsTableWrap) {
        var head = '<tr><th scope="col">القسم</th>' + players.map(function (p) {
          return '<th scope="col"' + (meId && String(p.id) === meId ? ' class="is-me"' : '') + '>' + esc(p.name) + '</th>';
        }).join('') + '</tr>';
        var body = res.rows.map(function (row) {
          return '<tr><th scope="row">' + esc(row.label) + '</th>' + row.cells.map(function (cell) { return cellHtml(cell); }).join('') + '</tr>';
        }).join('');
        var foot = '<tr><th scope="row">مجموع الجولة</th>' + totals.map(function (t) {
          return '<td class="results-foot-pts">' + (Number(t.pts) || 0) + '</td>';
        }).join('') + '</tr>';
        el.resultsTableWrap.innerHTML = '<table class="results-table" aria-label="مقارنة إجابات الجولة"><thead>' + head + '</thead><tbody>' + body + '</tbody><tfoot>' + foot + '</tfoot></table>';
      }
    }

    /* ----------------------------------------------------------- reconcile */
    function reconcile() {
      if (!state.session) return;
      var active = activeRound();
      if (active) {
        var isNew = !state.local || state.local.roundId !== String(active.id);
        if (isNew) enterActiveRound(active);
        else syncLocalFromServer(active);
        if (state.view !== 'playing' || state.viewRoundId !== String(active.id)) {
          state.viewRoundId = String(active.id);
          setView('playing');
        }
        updatePlayUi(active);
        maybeAnnounceRound(active, isNew);
        maybeAnnounceOtherDone(active);
        maybeFinalizeBothDone(active);
        renderScoreboard();
        return;
      }

      if (state.local) {
        clearTimeout(state.local.saveTimer);
        clearTimeout(state.local.retryTimer);
        state.local = null;
        updateSaveIndicator(null);
      }
      state.lastNote = '';

      var latest = latestRound();
      if (latest && latest.status === 'done' && latest.result) {
        var key = String(latest.id);
        if (state.view !== 'results' || state.viewRoundId !== key) {
          state.viewRoundId = key;
          renderResults(latest);
          setView('results');
        }
        renderScoreboard();
        return;
      }

      if (state.view !== 'idle') {
        state.view = 'idle';
        state.viewRoundId = null;
        setView('idle');
      }
      renderScoreboard();
    }

    /* ---------------------------------------------------------- networking */
    function updateOffset(serverNow) {
      if (!isFinite(serverNow)) return;
      var raw = serverNow - Date.now();
      if (state.offset == null) state.offset = raw;
      else if (Math.abs(raw - state.offset) > 2500) state.offset = raw;
    }

    function mergeFetched(fetched) {
      var roundMap = {};
      state.rounds.forEach(function (r) { roundMap[String(r.id)] = r; });
      var fetchedRoundIds = {};
      var list = Array.isArray(fetched.rounds) ? fetched.rounds : [];
      list.forEach(function (r) {
        var k = String(r.id);
        fetchedRoundIds[k] = true;
        var prev = roundMap[k];
        if (prev && prev.status === 'done' && r.status !== 'done') return; // never downgrade a finished round
        if (prev && prev.status === 'done' && prev.result && r.status === 'done' && !r.result) return;
        roundMap[k] = r;
      });
      var rounds = Object.keys(roundMap).map(function (k) { return roundMap[k]; }).sort(newestFirst).slice(0, 40);
      var keep = {};
      rounds.forEach(function (r) { keep[String(r.id)] = true; });

      var fetchedAnswers = Array.isArray(fetched.answers) ? fetched.answers : [];
      var ansMap = {};
      var fetchedAnsKeys = {};
      fetchedAnswers.forEach(function (a) {
        var k = String(a.round_id) + '|' + String(a.player_id);
        fetchedAnsKeys[k] = true;
        if (keep[String(a.round_id)]) ansMap[k] = a;
      });
      state.answers.forEach(function (a) {
        if (!keep[String(a.round_id)]) return;
        var k = String(a.round_id) + '|' + String(a.player_id);
        var prev = ansMap[k];
        if (!prev) {
          ansMap[k] = a;
          return;
        }
        if (a.done && !prev.done) ansMap[k] = a;
      });
      state.rounds = rounds;
      state.answers = Object.keys(ansMap).map(function (k) { return ansMap[k]; });
    }

    function applyFetched(fetched) {
      updateOffset(fetched.serverNow);
      mergeFetched(fetched);
      state.loaded = true;
    }

    async function pollGame() {
      if (state.pollBusy || !state.session || isLocalMode()) return;
      state.pollBusy = true;
      try {
        var fetched = await backend.fetchGame(30);
        applyFetched(fetched);
        reconcile();
        state.syncedOnce = true;
      } catch (err) {
        errorToast('تعذّر الاتصال بالسيرفر… نتأكد من النت ونحاول مرة ثانية');
      } finally {
        state.pollBusy = false;
      }
    }

    function startTimers() {
      stopTimers();
      if (!state.session || isLocalMode()) return;
      state.pollTimer = setInterval(pollGame, 900);
      state.tickTimer = setInterval(tick, 100);
      pollGame();
      tick();
    }

    function stopTimers() {
      clearInterval(state.pollTimer);
      clearInterval(state.tickTimer);
      state.pollTimer = 0;
      state.tickTimer = 0;
    }

    /* ----------------------------------------------------------- new round */
    async function startNewRound() {
      if (state.starting || !state.session || isLocalMode()) return;
      state.starting = true;
      updateStartButtons();
      var prev = latestRound();
      var prevLetter = prev && prev.status === 'done' ? prev.letter : (prev ? prev.letter : null);
      var letter = Core.pickLetter(prevLetter);
      try {
        var res = await backend.startRound(letter, state.session.id);
        var round = res && res.round;
        if (!round || round.id == null) throw new Error('bad_round');
        upsertRound(round);
        if (res.already) {
          reconcile();
          toast('في جولة شغالة توّها — يلا نكمّلوها');
        } else {
          reconcile();
          toast('يلا! الحرف «' + round.letter + '» — عندكم 60 ثانية');
          pollGame();
        }
      } catch (err) {
        errorToast('تعذّر بدء الجولة… جرّب مرة ثانية');
      } finally {
        state.starting = false;
        updateStartButtons();
      }
    }

    /* -------------------------------------------------------------- press done */
    async function pressDone() {
      var loc = state.local;
      if (!loc || loc.submitting || loc.doneLocal || loc.expired || !state.session) return;
      if (isLocalMode()) return;
      var active = activeRound();
      if (!active || String(active.id) !== loc.roundId) return;
      var ends = Date.parse(active.ends_at);
      if (!isNaN(ends) && ends - nowServer() <= 0) {
        updatePlayUi(active);
        handleExpiry(active);
        return;
      }
      loc.draft = readDraftFromInputs();
      loc.rev += 1;
      loc.submitting = true;
      clearTimeout(loc.saveTimer);
      loc.saveTimer = 0;
      clearTimeout(loc.retryTimer);
      loc.retryTimer = 0;
      setBoardDisabled(true);
      updatePlayUi(active);
      try { await loc.saveChain; } catch (err) { /* ignore */ }
      try {
        var res = await backend.submitDone({
          roundId: active.id,
          playerId: state.session.id,
          fields: Object.assign({}, loc.draft)
        });
        if (!res || !res.round) throw new Error('bad_done_response');
        loc.submitting = false;
        loc.doneLocal = true;
        loc.saveState = '';
        if (res.round.status === 'done') {
          upsertRound(res.round);
          replaceRoundAnswers(active.id, res.answers);
          updateSaveIndicator(loc);
          reconcile();
          return;
        }
        var updatedRound = res.round;
        upsertRound(updatedRound);
        replaceRoundAnswers(active.id, res.answers);
        if (res.halved) toast('خلصت! الوقت الباقي نقص للنص ⏳');
        updateSaveIndicator(loc);
        reconcile();
        var both = res.both_done === true || allDone(updatedRound.id, res.answers || answersFor(updatedRound.id));
        if (both) {
          await finalizeRound(updatedRound, res.answers || answersFor(updatedRound.id));
        } else {
          pollGame();
        }
      } catch (err) {
        loc.submitting = false;
        var current = activeRound();
        if (current && String(current.id) === loc.roundId) {
          loc.doneLocal = false;
          setBoardDisabled(loc.expired);
          updatePlayUi(current);
          updateSaveIndicator(loc);
          errorToast('تعذّر إرسال إجابتك… جرّب مرة ثانية');
        }
      }
    }

    /* -------------------------------------------------------------- events */
    if (el.board) {
      el.board.addEventListener('submit', function (event) {
        event.preventDefault();
        pressDone();
      });
    }
    if (el.startBtn) el.startBtn.addEventListener('click', startNewRound);
    if (el.nextBtn) el.nextBtn.addEventListener('click', startNewRound);

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.session && !isLocalMode()) {
        pollGame();
        tick();
      }
    });

    /* -------------------------------------------------------------- public */
    function resetStateForSession() {
      stopTimers();
      if (state.local) {
        clearTimeout(state.local.saveTimer);
        clearTimeout(state.local.retryTimer);
      }
      state.rounds = [];
      state.answers = [];
      state.loaded = false;
      state.syncedOnce = false;
      state.offset = null;
      state.local = null;
      state.view = 'idle';
      state.viewRoundId = null;
      state.resultRenderKey = '';
      state.finalizing = {};
      state.expiryBusy = null;
      state.expiryRetryAt = 0;
      state.starting = false;
      state.lastActiveSeen = null;
      state.seenDone = {};
      state.lastNote = '';
      state.pollBusy = false;
      orderedKeys.forEach(function (key) {
        if (!inputs[key]) return;
        inputs[key].value = '';
        inputs[key].disabled = false;
      });
      if (el.timer) el.timer.classList.remove('is-urgent', 'is-critical');
      if (el.timerFill) el.timerFill.style.transform = 'scaleX(1)';
      if (el.timerNum) el.timerNum.textContent = '60';
      if (el.doneBtn) { el.doneBtn.disabled = false; el.doneBtn.classList.remove('is-done'); }
      if (el.doneLabel) el.doneLabel.textContent = 'خلصت';
      updateSaveIndicator(null);
      setView('idle');
      if (el.chips) { el.chips.innerHTML = ''; el.chips.removeAttribute('data-html'); }
      if (el.resultsTableWrap) el.resultsTableWrap.innerHTML = '';
    }

    function setSession(session) {
      state.session = session || null;
      resetStateForSession();
      renderModeNotice();
      renderScoreboard();
      if (state.session && !isLocalMode()) startTimers();
    }

    function setPlayers() {
      renderScoreboard();
      if (state.session) reconcile();
    }

    setView('idle');
    renderModeNotice();
    renderScoreboard();

    return {
      setSession: setSession,
      setPlayers: setPlayers,
      refresh: function () { if (state.session) pollGame(); }
    };
  }

  root.MehooshGameUI = { mount: mount };
})(typeof window !== 'undefined' ? window : globalThis);
