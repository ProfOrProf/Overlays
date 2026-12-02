(function () {
  var real = window.fetch.bind(window);
  var THEME = "exze";
  var FIELD = 18;
  var JOIN_MS = 5000, GAP_MS = 4200, DONE_MS = 9000;

  var racers = [], plan = [FIELD, 12, 8, 4], alive = [], out = [];
  var phase = "idle", round = -1, roundId = "", seed = 1, winner = null;
  var phaseEnds = 0, generation = 0, ready = false;

  function now() { return Date.now(); }

  function planFor(n) {
    n = Math.max(n, 6);
    var a1 = Math.ceil(n * 2 / 3), a2 = Math.ceil(a1 * 0.6);
    var fin = Math.max(3, Math.ceil(a2 * 0.5));
    a2 = Math.max(a2, fin + 1); a1 = Math.max(a1, a2 + 1);
    return [n, a1, a2, fin];
  }

  var NAMES = ["pugtatooo", "soulcatter", "KelpTV", "ChaosKitten", "NibiruCat", "IreneCatler",
               "CatOrCat", "Pinky", "mossgremlin", "tinderbox", "velvetpaw", "nightjar",
               "quillfeather", "sixfold", "amberwick", "lanternjaw", "driftwood", "porchlight"];

  function build(theme) {
    var shells = (theme.shells || []).map(function (s) { return typeof s === "string" ? s : s.art; });
    var rares = theme.rares || [];
    var testers = (theme.testers || []).map(function (t) { return typeof t === "string" ? t : t.art; });
    var list = [], i;
    for (i = 0; i < rares.length && list.length < 4; i++) {
      list.push({ id: rares[i].id, name: rares[i].name || rares[i].owner, login: rares[i].owner,
                  bot: false, rare: true, art: rares[i].art, hue: -1, parts: null, color: null });
    }
    var pool = shells.concat(testers);
    while (list.length < FIELD && pool.length) {
      var art = pool[list.length % pool.length];
      var human = list.length < 12;
      list.push({ id: "d" + list.length, name: human ? NAMES[list.length % NAMES.length] : "",
                  login: human ? NAMES[list.length % NAMES.length] : "", bot: !human, rare: false,
                  art: art, hue: human ? -1 : Math.floor((list.length * 53) % 360), parts: null, color: null });
    }
    return list;
  }

  function openJoin() {
    generation++;
    phase = "joining";
    round = -1; winner = null; out = [];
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
    if (!ready || now() < phaseEnds) return;
    if (phase === "joining") startRound(0);
    else if (phase === "intermission") startRound(round + 1);
    else if (phase === "done") openJoin();
  }

  function snapshot() {
    tick();
    return {
      phase: phase, nowMs: now(), phaseEndsMs: phaseEnds,
      theme: THEME, themeName: "Catchinko", partCanvas: 0, tintLayers: [],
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
    .then(function (t) { racers = build(t); ready = true; openJoin(); })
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
})();
