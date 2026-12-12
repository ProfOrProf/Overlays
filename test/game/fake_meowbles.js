(function () {
  var real = window.fetch.bind(window);
  var THEME = "exze";
  var FIELD = 16;
  var JOIN_MS = 3200, GAP_MS = 9000, DONE_MS = 999999;

  var pool = [], racers = [], plan = [FIELD, 8, 5, 3], alive = [], out = [];
  var phase = "idle", round = -1, roundId = "", seed = 1, winner = null;
  var phaseEnds = 0, generation = 0, ready = false;

  function now() { return Date.now(); }

  function planFor(n) {
    n = Math.max(n, 6);
    var a1 = Math.ceil(n / 2), a2 = Math.ceil(a1 * 0.6);
    var fin = Math.max(3, Math.ceil(a2 * 0.5));
    a2 = Math.max(a2, fin + 1); a1 = Math.max(a1, a2 + 1);
    return [n, a1, a2, fin];
  }

  var NAMES = ["pugtatooo", "soulcatter", "KelpTV", "ChaosKitten", "NibiruCat", "IreneCatler",
               "CatOrCat", "Pinky", "mossgremlin", "tinderbox", "velvetpaw", "nightjar",
               "quillfeather", "sixfold", "amberwick", "lanternjaw", "driftwood", "porchlight",
               "halfmoonbay", "paperlantern"];

  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function assemble(theme, field) {
    var layers = (theme.parts && theme.parts.layers) || [];
    if (!layers.length) return null;
    var taken = {};
    for (var f = 0; f < field.length; f++)
      if (field[f].parts) taken[field[f].parts.join("|")] = true;
    var pick = [];
    for (var attempt = 0; attempt < 24; attempt++) {
      pick = layers.map(function (layer, i) {
        var art = layer.art || [];
        var fewest = Infinity, counts = {};
        for (var a = 0; a < art.length; a++) {
          var n = 0;
          for (var k = 0; k < field.length; k++)
            if (field[k].parts && field[k].parts[i] === art[a]) n++;
          counts[art[a]] = n;
          if (n < fewest) fewest = n;
        }
        var pool = art.filter(function (a2) { return counts[a2] === fewest; });
        return pool[Math.floor(Math.random() * pool.length)];
      });
      if (!taken[pick.join("|")]) break;
    }
    return pick;
  }

  function build(theme) {
    var rares = theme.rares || [];
    var list = [], i;
    var names = shuffle(NAMES);
    var picked = shuffle(rares).slice(0, 5);
    for (i = 0; i < picked.length; i++) {
      list.push({ id: picked[i].id, name: picked[i].name || picked[i].owner, login: picked[i].owner,
                  bot: false, rare: true, art: picked[i].art, hue: -1, parts: null, color: null });
    }
    var used = {};
    for (i = 0; i < list.length; i++) used[String(list[i].name).toLowerCase()] = true;
    while (list.length < FIELD) {
      var who = null;
      for (var n = 0; n < names.length; n++) {
        var cand = names[(list.length + n) % names.length];
        if (used[String(cand).toLowerCase()]) continue;
        who = cand; used[who.toLowerCase()] = true; break;
      }
      if (!who) break;
      var parts = assemble(theme, list);
      if (!parts) break;
      list.push({ id: "d" + list.length, name: who, login: who, bot: false, rare: false,
                  art: parts[0], hue: -1, parts: parts, color: null });
    }
    return list;
  }

  function openJoin() {
    generation++;
    phase = "joining";
    round = -1; winner = null; out = [];
    racers = build(pool);
    alive = racers.map(function (r) { return r.id; });
    plan = planFor(racers.length);
    phaseEnds = now() + JOIN_MS;
  }

  function startRound(n) {
    round = n;
    phase = "racing";
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    roundId = generation + "-" + n;
    phaseEnds = now() + 150000;
  }

  function applyResult(body) {
    if (!body || body.roundId !== roundId || phase !== "racing") return;
    var order = body.order || [];
    var final = round === 3;
    var keep = final ? 1 : plan[round + 1];
    var advance = order.slice(0, keep);
    var dropped = order.slice(keep);
    out = out.concat(dropped);
    alive = advance;
    if (final || alive.length <= 1) {
      winner = racers.filter(function (r) { return r.id === alive[0]; })[0] || null;
      phase = "done";
      phaseEnds = now() + DONE_MS;
    } else {
      phase = "intermission";
      phaseEnds = now() + GAP_MS;
    }
  }

  function tick() {
    if (!ready || phase === "idle" || now() < phaseEnds) return;
    if (phase === "joining") startRound(0);
    else if (phase === "intermission") startRound(round + 1);
  }

  function snapshot() {
    tick();
    return {
      phase: phase, nowMs: now(), phaseEndsMs: phaseEnds,
      theme: THEME, themeName: "Meowbles", partCanvas: 0, tintLayers: [],
      joined: racers.length, fieldSize: FIELD, racers: racers,
      plan: plan, round: round, roundId: roundId,
      final: round === 3, seed: seed, alive: alive, knockedOut: out,
      keep: round >= 0 && round < 3 && plan.length > round + 1 ? plan[round + 1] : 1,
      winner: winner
    };
  }

  function reply(obj) {
    return Promise.resolve(new Response(JSON.stringify(obj),
      { status: 200, headers: { "Content-Type": "application/json" } }));
  }

  real("themes/" + THEME + "/theme.json", { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (t) { pool = t; ready = true; })
    .catch(function () { ready = false; });

  window.fetch = function (u, opts) {
    var url = String(u);
    if (/(^|\/)state(\?|$)/.test(url)) return reply({ state: snapshot() });
    if (/(^|\/)result$/.test(url)) {
      var body = null;
      try { body = JSON.parse((opts && opts.body) || "{}"); } catch (e) {}
      applyResult(body);
      return reply({ ok: true });
    }
    if (url.indexOf("/api/chat") >= 0) return reply({ seq: 0, messages: [] });
    return real.apply(window, arguments);
  };

  window.MEOWBLES_READY = function () { return ready; };
  window.MEOWBLES_PHASE = function () { return phase; };
  window.MEOWBLES_START = function () {
    if (!ready || phase !== "idle") return false;
    openJoin();
    return true;
  };
  window.MEOWBLES_RESTART = function () {
    if (!ready) return false;
    phase = "idle"; round = -1; winner = null; out = []; alive = []; racers = [];
    phaseEnds = 0;
    openJoin();
    return true;
  };
})();
