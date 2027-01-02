/* ==========================================================================
   backend.js — one small API for the app.
   • supabase mode: talks to Supabase PostgREST directly (fetch + anon key).
   • local mode: letters live in localStorage on this device; the live game
     needs Supabase and stays locked.
   ========================================================================== */
(function (root) {
  'use strict';

  var STORE_KEY = 'mehoosh.letters.v2';
  var DEFAULT_PLAYERS = [
    { id: 'jihad', name: 'جهاد', role: 'admin' },
    { id: 'maha', name: 'مها', role: 'player' }
  ];
  var LOCAL_CODES = { 'm1o1': 'jihad', '1005': 'maha' };
  var ANIMALS = ['name', 'plant', 'animal', 'object', 'country'];

  function BackendError(status, message, payload) {
    this.name = 'BackendError';
    this.status = status || 0;
    this.message = message || 'error';
    this.payload = payload || null;
  }
  BackendError.prototype = Object.create(Error.prototype);
  BackendError.prototype.constructor = BackendError;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function normalizeCode(code) {
    return String(code == null ? '' : code).replace(/\s+/g, '').toLowerCase();
  }

  function newId() {
    try {
      if (root.crypto && typeof root.crypto.randomUUID === 'function') return root.crypto.randomUUID();
    } catch (err) { /* ignore */ }
    var hex = '';
    for (var i = 0; i < 32; i++) hex += Math.floor(Math.random() * 16).toString(16);
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-4' + hex.slice(13, 16) + '-a' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
  }

  function nowIso() {
    return new Date().toISOString();
  }

  /* ------------------------------------------------------------- local mode */
  function seedLetter() {
    var seed = root.MEHOOSH_SEED_LETTER;
    if (!seed) {
      return {
        id: '00000000-0000-4000-8000-202701011200',
        title: 'إلى مهوش',
        subtitle: '',
        body: 'كل عام وأنتِ حبيبتي.',
        format: 'text',
        author_id: 'jihad',
        created_at: '2027-01-01T10:00:00.000Z',
        updated_at: '2027-01-01T10:00:00.000Z'
      };
    }
    return {
      id: seed.id,
      title: seed.title || 'إلى مهوش',
      subtitle: seed.subtitle || '',
      body: seed.body || '',
      format: seed.format || 'html',
      author_id: seed.author_id || 'jihad',
      created_at: seed.created_at || '2027-01-01T10:00:00.000Z',
      updated_at: seed.updated_at || seed.created_at || '2027-01-01T10:00:00.000Z'
    };
  }

  function readLocalLetters() {
    var raw = null;
    try { raw = root.localStorage.getItem(STORE_KEY); } catch (err) { raw = null; }
    if (raw !== null) {
      try {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      } catch (err) { /* corrupt → fall through to seed */ }
    }
    return [seedLetter()];
  }

  function writeLocalLetters(list) {
    try {
      root.localStorage.setItem(STORE_KEY, JSON.stringify(list));
    } catch (err) {
      throw new BackendError(507, 'storage_full');
    }
  }

  function sortLetters(list) {
    return list.slice().sort(function (a, b) {
      var ta = Date.parse(a.created_at) || 0;
      var tb = Date.parse(b.created_at) || 0;
      if (tb !== ta) return tb - ta;
      return String(b.id).localeCompare(String(a.id));
    });
  }

  function makeLocal() {
    function requireAdmin(code) {
      if (normalizeCode(code) !== 'm1o1') throw new BackendError(403, 'not_allowed');
    }
    function gameLocked() {
      throw new BackendError(403, 'game_requires_supabase');
    }
    return {
      mode: 'local',
      available: true,
      gameAvailable: false,
      login: function (code) {
        var key = normalizeCode(code);
        var id = LOCAL_CODES[key];
        if (!id) return Promise.resolve(null);
        var base = DEFAULT_PLAYERS.filter(function (p) { return p.id === id; })[0];
        return Promise.resolve({ id: base.id, name: base.name, role: base.role });
      },
      publicPlayers: function () {
        return Promise.resolve(clone(DEFAULT_PLAYERS));
      },
      listLetters: function () {
        var list = sortLetters(readLocalLetters());
        if (!root.localStorage.getItem || root.localStorage.getItem(STORE_KEY) === null) {
          try { writeLocalLetters(list); } catch (err) { /* private mode: still show seed */ }
        }
        return Promise.resolve(clone(list));
      },
      saveLetter: function (input) {
        var data = input || {};
        requireAdmin(data.code);
        var title = String(data.title == null ? '' : data.title).trim();
        if (!title) return Promise.reject(new BackendError(422, 'title_required'));
        var subtitle = String(data.subtitle == null ? '' : data.subtitle).trim();
        var list = readLocalLetters();
        var stamp = nowIso();
        if (data.id) {
          var index = -1;
          for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(data.id)) { index = i; break; }
          if (index < 0) return Promise.reject(new BackendError(404, 'not_found'));
          var current = list[index];
          var body = (current.format === 'html' || data.body == null) ? current.body : String(data.body);
          if (current.format === 'text' && !String(body).trim()) {
            return Promise.reject(new BackendError(422, 'body_required'));
          }
          list[index] = Object.assign({}, current, { title: title, subtitle: subtitle, body: body, updated_at: stamp });
          writeLocalLetters(sortLetters(list));
          return Promise.resolve(clone(list[index]));
        }
        var text = String(data.body == null ? '' : data.body).trim();
        if (!text) return Promise.reject(new BackendError(422, 'body_required'));
        var letter = {
          id: newId(),
          title: title,
          subtitle: subtitle,
          body: String(data.body),
          format: 'text',
          author_id: 'jihad',
          created_at: stamp,
          updated_at: stamp
        };
        list.push(letter);
        writeLocalLetters(sortLetters(list));
        return Promise.resolve(clone(letter));
      },
      deleteLetter: function (input) {
        var data = input || {};
        requireAdmin(data.code);
        var list = readLocalLetters();
        var next = list.filter(function (l) { return String(l.id) !== String(data.id); });
        if (next.length === list.length) return Promise.reject(new BackendError(404, 'not_found'));
        writeLocalLetters(next);
        return Promise.resolve(true);
      },
      fetchGame: gameLocked,
      startRound: gameLocked,
      saveAnswer: gameLocked,
      submitDone: gameLocked,
      finishRound: gameLocked
    };
  }

  /* ---------------------------------------------------------- supabase mode */
  function makeSupabase(baseUrl, anonKey) {
    var rootUrl = baseUrl.replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
    var baseHeaders = {
      apikey: anonKey,
      Authorization: 'Bearer ' + anonKey
    };
    var clockOffset = null;
    var clockSyncAt = 0;
    var clockTask = null;

    /* Clock sync fallback: some proxies don't expose the Date header to
       cross-origin fetch, so ask the database for now() instead. */
    function syncClock() {
      if (clockOffset !== null && Date.now() - clockSyncAt < 20000) return Promise.resolve(clockOffset);
      if (clockTask) return clockTask;
      clockTask = (async function () {
        try {
          var t0 = Date.now();
          var res = await root.fetch(rootUrl + '/rest/v1/rpc/server_now', {
            method: 'POST',
            headers: Object.assign({ 'Content-Type': 'application/json' }, baseHeaders),
            body: '{}'
          });
          var t1 = Date.now();
          if (res.ok) {
            var iso = await res.json();
            var ms = typeof iso === 'string' ? Date.parse(iso) : NaN;
            if (isFinite(ms)) {
              clockOffset = ms - Math.round((t0 + t1) / 2);
              clockSyncAt = Date.now();
            }
          }
        } catch (err) { /* keep client clock */ }
        clockTask = null;
        return clockOffset;
      })();
      return clockTask;
    }

    async function request(path, options) {
      var opts = options || {};
      var headers = Object.assign({}, baseHeaders, opts.headers || {});
      var init = { method: opts.method || 'GET', headers: headers };
      if (opts.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(opts.body);
      }
      var res;
      try {
        res = await root.fetch(rootUrl + path, init);
      } catch (err) {
        throw new BackendError(0, 'network_error');
      }
      var dateHeader = res.headers.get('date');
      var parsedDate = dateHeader ? Date.parse(dateHeader) : NaN;
      var serverNow = isFinite(parsedDate) ? parsedDate : null;
      var text = '';
      try { text = await res.text(); } catch (err) { text = ''; }
      var data = null;
      if (text) {
        try { data = JSON.parse(text); } catch (err) { data = text; }
      }
      if (!res.ok) {
        var msg = data && typeof data === 'object' && data.message ? data.message : 'http_' + res.status;
        throw new BackendError(res.status, msg, data);
      }
      return { data: data, serverNow: serverNow };
    }

    function rpc(name, args) {
      return request('/rest/v1/rpc/' + name, { method: 'POST', body: args || {} });
    }

    function answerArgs(roundId, playerId, fields) {
      var f = fields || {};
      return {
        p_round_id: roundId,
        p_player_id: playerId,
        p_name: String(f.name == null ? '' : f.name),
        p_plant: String(f.plant == null ? '' : f.plant),
        p_animal: String(f.animal == null ? '' : f.animal),
        p_object: String(f.object == null ? '' : f.object),
        p_country: String(f.country == null ? '' : f.country)
      };
    }

    return {
      mode: 'supabase',
      available: true,
      gameAvailable: true,
      login: function (code) {
        return rpc('login_player', { p_code: String(code == null ? '' : code).trim() }).then(function (res) {
          var p = res.data;
          if (!p || !p.id) return null;
          return { id: String(p.id), name: String(p.name || p.id), role: String(p.role || 'player') };
        });
      },
      publicPlayers: function () {
        return rpc('public_players', {}).then(function (res) {
          var list = Array.isArray(res.data) ? res.data : [];
          var cleaned = list.filter(function (p) { return p && p.id; }).map(function (p) {
            return { id: String(p.id), name: String(p.name || p.id), role: String(p.role || 'player') };
          });
          return cleaned.length ? cleaned : clone(DEFAULT_PLAYERS);
        });
      },
      listLetters: function () {
        return request('/rest/v1/letters?select=*&order=created_at.desc,id.desc').then(function (res) {
          return Array.isArray(res.data) ? res.data : [];
        });
      },
      saveLetter: function (input) {
        var data = input || {};
        return rpc('save_letter', {
          p_code: String(data.code == null ? '' : data.code).trim(),
          p_title: String(data.title == null ? '' : data.title),
          p_subtitle: String(data.subtitle == null ? '' : data.subtitle),
          p_body: data.body === undefined ? null : data.body,
          p_format: data.format || 'text',
          p_id: data.id || null
        }).then(function (res) { return res.data; });
      },
      deleteLetter: function (input) {
        var data = input || {};
        return rpc('delete_letter', {
          p_code: String(data.code == null ? '' : data.code).trim(),
          p_id: data.id
        }).then(function (res) { return Boolean(res.data); });
      },
      fetchGame: function (limit) {
        var take = Math.max(1, Math.min(60, Number(limit) || 30));
        return request('/rest/v1/game_rounds?select=*&order=id.desc&limit=' + take).then(function (res) {
          var rounds = Array.isArray(res.data) ? res.data : [];
          var ids = rounds.map(function (r) { return String(r.id); }).filter(function (id) { return /^\d+$/.test(id); });
          var clockP = res.serverNow !== null ? Promise.resolve(res.serverNow) : syncClock().then(function (offset) {
            return Date.now() + (offset || 0);
          });
          var answersP = ids.length
            ? request('/rest/v1/game_answers?select=*&round_id=in.(' + ids.join(',') + ')&order=round_id.desc,player_id.asc').then(function (ansRes) {
                return Array.isArray(ansRes.data) ? ansRes.data : [];
              })
            : Promise.resolve([]);
          return Promise.all([clockP, answersP]).then(function (out) {
            return { rounds: rounds, answers: out[1], serverNow: out[0] };
          });
        });
      },
      startRound: function (letter, startedBy) {
        return rpc('start_round', {
          p_letter: String(letter == null ? '' : letter),
          p_started_by: startedBy == null ? null : String(startedBy)
        }).then(function (res) { return res.data; });
      },
      saveAnswer: function (input) {
        var data = input || {};
        return rpc('save_answer', answerArgs(data.roundId, data.playerId, data.fields)).then(function (res) {
          return Boolean(res.data);
        });
      },
      submitDone: function (input) {
        var data = input || {};
        return rpc('submit_done', answerArgs(data.roundId, data.playerId, data.fields)).then(function (res) {
          return res.data;
        });
      },
      finishRound: function (roundId, result) {
        return rpc('finish_round', { p_round_id: roundId, p_result: result }).then(function (res) {
          return res.data;
        });
      }
    };
  }

  function createBackend(config) {
    var cfg = config || {};
    var url = String(cfg.supabaseUrl == null ? '' : cfg.supabaseUrl).trim();
    var key = String(cfg.supabaseKey == null ? '' : cfg.supabaseKey).trim();
    if (url && key) return makeSupabase(url, key);
    return makeLocal();
  }

  root.MehooshBackend = {
    create: createBackend,
    BackendError: BackendError,
    DEFAULT_PLAYERS: DEFAULT_PLAYERS,
    STORE_KEY: STORE_KEY,
    normalizeCode: normalizeCode
  };
})(typeof window !== 'undefined' ? window : globalThis);
