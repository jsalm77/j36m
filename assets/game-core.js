/* ==========================================================================
   game-core.js — pure helpers for «اسم نبات حيوان جماد بلاد» (no DOM).
   Works in the browser (window.MehooshGameCore) and in Node (module.exports).
   ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MehooshGameCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ROUND_MS = 60000;

  var CATEGORIES = [
    { key: 'name', label: 'اسم', placeholder: 'مثال: خالد' },
    { key: 'plant', label: 'نبات', placeholder: 'مثال: خيار' },
    { key: 'animal', label: 'حيوان', placeholder: 'مثال: خروف' },
    { key: 'object', label: 'جماد', placeholder: 'مثال: خاتم' },
    { key: 'country', label: 'بلاد', placeholder: 'مثال: خرسانة' }
  ];
  var KEYS = CATEGORIES.map(function (c) { return c.key; });

  /* The 28 Arabic letters, in the order children learn them. */
  var LETTERS = [
    'أ', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص',
    'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي'
  ];

  /* ------------------------------------------------------------ text utils */
  function normalizeArabic(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
      .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/[ىئ]/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function stripAl(normalized) {
    if (normalized.length > 2 && normalized.slice(0, 2) === 'ال') return normalized.slice(2);
    return normalized;
  }

  /* Normalised form used to test whether an answer starts with the letter. */
  function answerKey(value) {
    return stripAl(normalizeArabic(value));
  }

  /* Normalised form used to compare two answers for «same answer». */
  function comparable(value) {
    return answerKey(value);
  }

  function letterKey(letter) {
    var n = normalizeArabic(letter);
    /* «أ» normalises to «ا» — one letter either way. */
    return n.charAt(0);
  }

  function cleanDisplay(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function validateAnswer(letter, value) {
    var key = answerKey(value);
    if (!key) return false;
    return key.charAt(0) === letterKey(letter);
  }

  /* ------------------------------------------------------------ round data */
  function pickLetter(previous, rng) {
    var rand = typeof rng === 'function' ? rng : Math.random;
    var pool = LETTERS.filter(function (l) { return l !== previous; });
    if (!pool.length) pool = LETTERS.slice();
    var raw = Number(rand());
    if (!isFinite(raw) || raw < 0) raw = 0;
    if (raw >= 1) raw = 0.999999999;
    return pool[Math.floor(raw * pool.length)];
  }

  function blankAnswers() {
    var blank = {};
    KEYS.forEach(function (key) { blank[key] = ''; });
    return blank;
  }

  function playerList(players) {
    if (!Array.isArray(players)) return [];
    return players.slice(0, 2).map(function (p, index) {
      return {
        id: String(p && p.id != null ? p.id : 'p' + index),
        name: String(p && p.name != null ? p.name : 'لاعب ' + (index + 1))
      };
    });
  }

  function answerFor(answers, playerId) {
    if (!answers) return {};
    if (Array.isArray(answers)) {
      for (var i = 0; i < answers.length; i++) {
        if (answers[i] && String(answers[i].player_id) === String(playerId)) return answers[i];
      }
      return {};
    }
    return answers[playerId] || {};
  }

  /* scoreCategory — the whole scoring rule in one place.
     both valid + same => 5/5, both valid + different => 10/10,
     only one valid => 10/0, otherwise 0/0. */
  function scoreCategory(letter, aRaw, bRaw) {
    var aValid = validateAnswer(letter, aRaw);
    var bValid = validateAnswer(letter, bRaw);
    if (aValid && bValid) {
      if (comparable(aRaw) === comparable(bRaw)) return { a: 5, b: 5 };
      return { a: 10, b: 10 };
    }
    if (aValid) return { a: 10, b: 0 };
    if (bValid) return { a: 0, b: 10 };
    return { a: 0, b: 0 };
  }

  function scoreRound(input) {
    var data = input || {};
    var players = playerList(data.players);
    var answers = data.answers || [];
    var letter = String(data.letter == null ? '' : data.letter).charAt(0);
    var aAns = players[0] ? answerFor(answers, players[0].id) : {};
    var bAns = players[1] ? answerFor(answers, players[1].id) : {};
    var totals = [0, 0];
    var rows = CATEGORIES.map(function (cat, index) {
      var aRaw = cleanDisplay(aAns[cat.key]);
      var bRaw = cleanDisplay(bAns[cat.key]);
      var pts = scoreCategory(letter, aRaw, bRaw);
      totals[0] += pts.a;
      totals[1] += pts.b;
      return {
        key: cat.key,
        label: cat.label,
        cells: [
          { raw: aRaw, valid: validateAnswer(letter, aRaw), pts: pts.a },
          { raw: bRaw, valid: validateAnswer(letter, bRaw), pts: pts.b }
        ]
      };
    });

    var winner = null;
    if (players.length === 2) {
      if (totals[0] > totals[1]) winner = players[0].id;
      else if (totals[1] > totals[0]) winner = players[1].id;
    }
    return {
      letter: letter,
      roundId: data.roundId == null ? null : data.roundId,
      roundNo: data.roundNo == null ? null : data.roundNo,
      scoredAt: new Date().toISOString(),
      players: players,
      rows: rows,
      totals: players.map(function (p, i) { return { id: p.id, name: p.name, pts: totals[i] }; }),
      winner: winner
    };
  }

  /* Cumulative scoreboard from done rounds (uses the stored round.result). */
  function totalsFromRounds(rounds, players) {
    var list = playerList(players);
    var acc = {};
    list.forEach(function (p) { acc[p.id] = { id: p.id, name: p.name, pts: 0, wins: 0 }; });
    var roundsPlayed = 0;
    (Array.isArray(rounds) ? rounds : []).forEach(function (round) {
      if (!round || round.status !== 'done' || !round.result) return;
      var result = round.result;
      if (!Array.isArray(result.totals)) return;
      roundsPlayed += 1;
      result.totals.forEach(function (t) {
        if (!t || !acc[t.id]) return;
        acc[t.id].pts += Number(t.pts) || 0;
      });
      if (result.winner && acc[result.winner]) acc[result.winner].wins += 1;
    });
    return {
      roundsPlayed: roundsPlayed,
      players: list.map(function (p) { return acc[p.id]; })
    };
  }

  return {
    ROUND_MS: ROUND_MS,
    CATEGORIES: CATEGORIES,
    KEYS: KEYS,
    LETTERS: LETTERS,
    normalizeArabic: normalizeArabic,
    answerKey: answerKey,
    comparable: comparable,
    cleanDisplay: cleanDisplay,
    validateAnswer: validateAnswer,
    pickLetter: pickLetter,
    blankAnswers: blankAnswers,
    scoreCategory: scoreCategory,
    scoreRound: scoreRound,
    totalsFromRounds: totalsFromRounds
  };
});
