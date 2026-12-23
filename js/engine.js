/* Operations engine: pure state logic, no DOM. */
(function (root) {
  'use strict';
  const { AIRPORTS, TYPES, FLEET, ROUTES } = root.BLU.data;

  const HOUR = 3600e3;
  const AI_FLOWN_CAP = 20;
  const STATUS = ['available', 'inflight', 'maintenance', 'turnaround'];
  const TAILS = Object.fromEntries(FLEET.map(([tail, type, name, livery, , , info]) => [tail, { tail, type, name, livery, info }]));
  const rad = d => d * Math.PI / 180;
  const round1 = n => Math.round(n * 10) / 10;
  const iso = ms => new Date(ms).toISOString();

  function distanceNm(a, b) {
    const [, la1, lo1] = AIRPORTS[a], [, la2, lo2] = AIRPORTS[b];
    const h = Math.sin(rad(la2 - la1) / 2) ** 2 +
      Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2;
    return Math.round(2 * 3440.065 * Math.asin(Math.sqrt(h)));
  }

  function bearing(a, b) {
    const [, la1, lo1] = AIRPORTS[a], [, la2, lo2] = AIRPORTS[b];
    const y = Math.sin(rad(lo2 - lo1)) * Math.cos(rad(la2));
    const x = Math.cos(rad(la1)) * Math.sin(rad(la2)) -
      Math.sin(rad(la1)) * Math.cos(rad(la2)) * Math.cos(rad(lo2 - lo1));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  // Taxi + climb allowance, plus a simple westerly wind (eastbound is faster).
  function blockMinutes(from, to, type) {
    const wind = 45 * Math.sin(rad(bearing(from, to)));
    const air = distanceNm(from, to) / (TYPES[type].speed + wind) * 60;
    return Math.round((air + 28) / 5) * 5;
  }

  // Hemispheric rule on true course: eastbound odd levels, westbound even (RVSM).
  function cruiseFL(from, to, type) {
    const d = distanceNm(from, to);
    const east = bearing(from, to) < 180;
    let fl;
    if (d < 130) fl = east ? 190 : 200;
    else if (d < 250) fl = east ? 270 : 280;
    else if (d < 450) fl = east ? 330 : 320;
    else if (d < 900) fl = east ? 350 : 360;
    else fl = east ? 370 : 380;
    const max = TYPES[type].maxFL;
    while (fl > max) fl -= 20;
    return fl;
  }

  // Seeded random so a dispatch card is repeatable.
  function seeded(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return () => {
      h = Math.imul(h ^ (h >>> 15), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      return ((h ^= h >>> 16) >>> 0) / 4294967296;
    };
  }

  function loadFor(type, seed) {
    const rnd = seeded(seed), t = TYPES[type];
    const factor = 0.68 + rnd() * 0.29;
    const cabin = {};
    let pax = 0;
    for (const [name, seats] of Object.entries(t.cabin)) {
      const n = Math.min(seats, Math.round(seats * (factor + (rnd() - 0.5) * 0.12)));
      cabin[name] = n;
      pax += n;
    }
    const [lo, hi] = t.cargoLb;
    return { pax, cabin, cargoLb: Math.round((lo + rnd() * (hi - lo)) / 10) * 10 };
  }

  function defaultState() {
    const start = Date.UTC(2027, 0, 1, 15, 0);
    const fleet = {};
    for (const [tail, type, , , airport, used, , status = 'available'] of FLEET) {
      fleet[tail] = {
        airport, status, hours: used, legs: Math.round(used / 6),
        totalHours: 1200 + Math.round(used * 37), until: null, flight: null, note: ''
      };
      if (status === 'maintenance') {
        fleet[tail].until = iso(start + 14 * 24 * HOUR);
        fleet[tail].note = 'Heavy check';
      }
    }
    return {
      version: 2, simTime: iso(start), fleet, flown: {}, brief: null, logbook: [], ops: [],
      ferrySeq: 901, settings: { units: 'lbs', aiMarksFlown: true, type: 'A220-300' }
    };
  }

  const hoursLeft = (state, tail) => round1(Math.max(0, TYPES[TAILS[tail].type].maintHours - state.fleet[tail].hours));
  const legsLeft = (state, tail) => Math.max(0, TYPES[TAILS[tail].type].maintLegs - state.fleet[tail].legs);

  function addOps(state, text) {
    state.ops.unshift({ at: state.simTime, text });
    state.ops.length = Math.min(state.ops.length, 80);
  }

  function startMaintenance(state, tail, hours, note) {
    const ac = state.fleet[tail];
    ac.status = 'maintenance';
    ac.flight = null;
    ac.until = iso(Date.parse(state.simTime) + hours * HOUR);
    ac.note = note;
    addOps(state, `${tail} at ${ac.airport}: ${note}`);
  }

  function release(state, tail) {
    const ac = state.fleet[tail];
    if (ac.status !== 'maintenance') return;
    // A completed or manually released check resets the counters; a short hold does not.
    if (!ac.note.startsWith('Temporary hold') || hoursLeft(state, tail) === 0) { ac.hours = 0; ac.legs = 0; }
    ac.status = 'available';
    ac.until = null;
    ac.note = '';
    addOps(state, `${tail} released from maintenance at ${ac.airport}`);
  }

  // Shared by your flights, AI flights and AI ferries.
  function arrive(state, tail, to, hours) {
    const ac = state.fleet[tail], t = TYPES[TAILS[tail].type];
    ac.airport = to;
    ac.flight = null;
    ac.hours = round1(ac.hours + hours);
    ac.totalHours = round1(ac.totalHours + hours);
    ac.legs += 1;
    if (ac.hours >= t.maintHours || ac.legs >= t.maintLegs) {
      startMaintenance(state, tail, t.maintDuration,
        ac.hours >= t.maintHours ? 'Maintenance: hour limit reached' : 'Maintenance: leg limit reached');
    } else {
      ac.status = 'turnaround';
      ac.until = iso(Date.parse(state.simTime) + 0.75 * HOUR);
      ac.note = '';
    }
  }

  // AI traffic never closes more than AI_FLOWN_CAP routes; the oldest one reopens first.
  function reopenOldest(state) {
    const ai = Object.entries(state.flown).filter(([, v]) => v.by === 'AI').sort((a, b) => a[1].at.localeCompare(b[1].at));
    ai.slice(0, Math.max(0, ai.length - AI_FLOWN_CAP)).forEach(([id]) => delete state.flown[id]);
  }

  // Move the clock and finish anything that falls due, in time order.
  function settle(state, hours) {
    const end = Date.parse(state.simTime) + hours * HOUR;
    for (;;) {
      let next = null;
      for (const [tail, ac] of Object.entries(state.fleet)) {
        const due = ac.status === 'inflight' ? Date.parse(ac.flight.arrive) : ac.until ? Date.parse(ac.until) : null;
        const reserved = state.brief && state.brief.tail === tail;
        if (due !== null && !reserved && due <= end && (!next || due < next.due)) next = { tail, due };
      }
      if (!next) break;
      state.simTime = iso(Math.max(Date.parse(state.simTime), next.due));
      const ac = state.fleet[next.tail];
      if (ac.status === 'inflight') {
        const f = ac.flight;
        addOps(state, `${next.tail} landed ${f.to} (BL ${f.num} from ${f.from})`);
        if (state.settings.aiMarksFlown && ROUTES.some(r => r.num === f.num && r.from === f.from)) {
          if (!state.flown['BL' + f.num]) state.flown['BL' + f.num] = { by: 'AI', at: state.simTime };
          reopenOldest(state);
        }
        arrive(state, next.tail, f.to, f.hours);
      } else if (ac.status === 'maintenance') {
        release(state, next.tail);
      } else {
        ac.status = 'available';
        ac.until = null;
      }
    }
    state.simTime = iso(end);
  }

  function dispatchAI(state, random) {
    const reservedRoute = state.brief ? state.brief.routeId : null;
    const busy = new Set(Object.values(state.fleet).filter(a => a.flight).map(a => 'BL' + a.flight.num));
    for (const [tail, ac] of Object.entries(state.fleet)) {
      if (ac.status !== 'available' || (state.brief && state.brief.tail === tail)) continue;
      const type = TAILS[tail].type;
      if (random() < 0.015) {
        startMaintenance(state, tail, 6, 'Temporary hold: inspection');
        continue;
      }
      // Always leave you at least one available aircraft of each type.
      const spare = Object.keys(state.fleet).filter(x => TAILS[x].type === type && state.fleet[x].status === 'available');
      if (spare.length <= 1 || random() > 0.35) continue;
      const options = ROUTES.filter(r => r.from === ac.airport && r.types.includes(type) &&
        r.id !== reservedRoute && !busy.has(r.id) && inSeason(r, state.simTime));
      if (!options.length) continue;
      const open = options.filter(r => !state.flown[r.id]);
      const pool = open.length ? open : options;
      const r = pool[Math.floor(random() * pool.length)];
      const block = blockMinutes(r.from, r.to, type) / 60;
      ac.status = 'inflight';
      ac.until = null;
      ac.flight = { from: r.from, to: r.to, num: r.num, arrive: iso(Date.parse(state.simTime) + block * HOUR), hours: round1(block) };
      busy.add(r.id);
      addOps(state, `${tail} departed ${r.from} → ${r.to} as BL ${r.num}`);
    }
  }

  function advance(state, hours, random = Math.random) {
    // Work in 3-hour slices so long jumps still generate a realistic amount of flying.
    for (let left = hours; left > 0; left -= 3) {
      settle(state, Math.min(3, left));
      dispatchAI(state, random);
    }
  }

  // Season limits apply to the departure from base; the return is always allowed.
  function inSeason(route, when) {
    if (!route.season) return true;
    const month = Number(new Intl.DateTimeFormat('en-US', { timeZone: AIRPORTS[route.from][3], month: 'numeric' }).format(new Date(when)));
    return route.season.includes(month);
  }

  // Next published local departure at least an hour from now; returns have no published time.
  function departureFor(state, route, from) {
    const earliest = Math.ceil((Date.parse(state.simTime) + HOUR) / 300e3) * 300e3;
    if (!route || !route.times.length) return earliest;
    const [h, m] = new Intl.DateTimeFormat('en-US', {
      timeZone: AIRPORTS[from][3], hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).format(new Date(earliest)).split(':').map(Number);
    const now = h * 60 + m;
    const waits = route.times.map(t => (Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) - now + 1440) % 1440);
    return earliest + Math.min(...waits) * 60e3;
  }

  const served = type => [...new Set(ROUTES.filter(r => r.types.includes(type)).map(r => r.from))].sort();

  const routesFrom = (airport, type) => ROUTES.filter(r => r.from === airport && r.types.includes(type));

  function makeBrief(state, tail, to, kind, num_ = null, restoring = false) {
    const ac = state.fleet[tail], { type, livery } = TAILS[tail];
    if (ac.status !== 'available') throw new Error(`${tail} is not available.`);
    if (to === ac.airport) throw new Error(`${tail} is already at ${to}.`);
    let route = null;
    if (kind === 'revenue') {
      const options = routesFrom(ac.airport, type).filter(r => r.to === to);
      route = options.find(r => r.num === num_) || options[0];
      if (route && !restoring && !inSeason(route, state.simTime)) throw new Error(`BL ${route.num} is out of season.`);
      if (!route) throw new Error('No route for this aircraft from its current airport.');
    } else if (distanceNm(ac.airport, to) > TYPES[type].range) {
      throw new Error(`${to} is beyond ${type} range.`);
    }
    const num = route ? route.num : state.ferrySeq;
    if (!route) state.ferrySeq = state.ferrySeq >= 999 ? 901 : state.ferrySeq + 1;
    const block = blockMinutes(ac.airport, to, type);
    const std = departureFor(state, route, ac.airport);
    const load = route ? loadFor(type, `${tail}${route.id}${state.simTime.slice(0, 10)}`)
      : { pax: 0, cabin: Object.fromEntries(Object.keys(TYPES[type].cabin).map(k => [k, 0])), cargoLb: 0 };
    state.brief = {
      kind, tail, type, livery, num, routeId: route ? route.id : null, from: ac.airport, to,
      distance: distanceNm(ac.airport, to), blockMin: block, fl: cruiseFL(ac.airport, to, type),
      std: iso(std), sta: iso(std + block * 60e3), ...load
    };
    return state.brief;
  }

  function completeFlight(state, blockHours, notes) {
    const b = state.brief;
    if (!b) throw new Error('There is no active dispatch.');
    if (!(blockHours > 0 && blockHours <= 24)) throw new Error('Block time must be between 0 and 24 hours.');
    state.brief = null;
    // Put the clock at arrival: any wait until scheduled departure, then the block.
    settle(state, Math.max(0, Date.parse(b.std) - Date.parse(state.simTime)) / HOUR + blockHours);
    if (b.routeId) state.flown[b.routeId] = { by: 'you', at: state.simTime };
    state.logbook.unshift({
      at: state.simTime, kind: b.kind, num: b.num, tail: b.tail, type: b.type, livery: b.livery,
      from: b.from, to: b.to, distance: b.distance, blockHours: Math.round(blockHours * 100) / 100,
      pax: b.pax, cargoLb: b.cargoLb, notes: String(notes || '').slice(0, 500)
    });
    arrive(state, b.tail, b.to, blockHours);
  }

  function aiReposition(state, tail, to) {
    const ac = state.fleet[tail], { type } = TAILS[tail];
    if (ac.status !== 'available' && ac.status !== 'turnaround') throw new Error(`${tail} can't be moved right now.`);
    if (to === ac.airport) throw new Error(`${tail} is already at ${to}.`);
    if (distanceNm(ac.airport, to) > TYPES[type].range) throw new Error(`${to} is beyond ${type} range.`);
    if (state.brief && state.brief.tail === tail) state.brief = null;
    const from = ac.airport;
    addOps(state, `AI repositioned ${tail} ${from} → ${to}`);
    arrive(state, tail, to, blockMinutes(from, to, type) / 60);
    // The ferry is instant, so the aircraft is ready unless it tripped a check.
    if (ac.status === 'turnaround') { ac.status = 'available'; ac.until = null; }
  }

  // Rebuild a saved or imported object from known fields only.
  function sanitize(raw) {
    const fail = () => { throw new Error('Not a valid Blue Airlines backup.'); };
    if (!raw || raw.version !== 2 || typeof raw.fleet !== 'object' || !raw.fleet) fail();
    const s = defaultState();
    const time = v => (typeof v === 'string' && !isNaN(Date.parse(v)) ? iso(Date.parse(v)) : null);
    const num = (v, d) => (Number.isFinite(v) && v >= 0 ? v : d);
    const text = v => String(v ?? '').slice(0, 500);
    const code = v => (Object.hasOwn(AIRPORTS, v) ? v : fail());
    s.simTime = time(raw.simTime) || fail();
    for (const tail of Object.keys(s.fleet)) {
      const r = raw.fleet[tail];
      if (!r) continue; // tail added to data.js after this backup was made
      const status = STATUS.includes(r.status) ? r.status : fail();
      const f = r.flight;
      s.fleet[tail] = {
        airport: code(r.airport), status, hours: num(r.hours, 0), legs: num(r.legs, 0),
        totalHours: num(r.totalHours, 0), until: time(r.until), note: text(r.note),
        flight: status === 'inflight'
          ? { from: code(f?.from), to: code(f?.to), num: num(f?.num, 0), arrive: time(f?.arrive) || fail(), hours: num(f?.hours, 1) }
          : null
      };
    }
    for (const [id, v] of Object.entries(raw.flown || {})) {
      if (ROUTES.some(r => r.id === id)) s.flown[id] = { by: v?.by === 'you' ? 'you' : 'AI', at: time(v?.at) || s.simTime };
    }
    s.logbook = (Array.isArray(raw.logbook) ? raw.logbook : []).filter(e => e && Object.hasOwn(TAILS, e.tail)).map(e => ({
      at: time(e.at) || s.simTime, kind: e.kind === 'ferry' ? 'ferry' : 'revenue', num: num(e.num, 0),
      tail: e.tail, type: TAILS[e.tail].type, livery: TAILS[e.tail].livery, from: code(e.from), to: code(e.to),
      distance: num(e.distance, 0), blockHours: num(e.blockHours, 0), pax: num(e.pax, 0),
      cargoLb: num(e.cargoLb, 0), notes: text(e.notes)
    }));
    s.ops = (Array.isArray(raw.ops) ? raw.ops : []).slice(0, 80).map(o => ({ at: time(o?.at) || s.simTime, text: text(o?.text) }));
    s.ferrySeq = Number.isInteger(raw.ferrySeq) && raw.ferrySeq >= 901 && raw.ferrySeq <= 999 ? raw.ferrySeq : 901;
    const st = raw.settings || {};
    s.settings = {
      units: st.units === 'kg' ? 'kg' : 'lbs', aiMarksFlown: st.aiMarksFlown !== false,
      type: Object.hasOwn(TYPES, st.type) ? st.type : 'A220-300'
    };
    const b = raw.brief;
    if (b && Object.hasOwn(TAILS, b.tail) && s.fleet[b.tail].status === 'available' && s.fleet[b.tail].airport === b.from) {
      // Recompute the card from trusted data rather than copying it.
      try {
        const seq = s.ferrySeq;
        makeBrief(s, b.tail, b.to, b.kind === 'ferry' ? 'ferry' : 'revenue', b.num, true);
        s.ferrySeq = seq;
        if (b.kind === 'ferry') s.brief.num = num(b.num, seq);
        const std = time(b.std);
        if (std) { s.brief.std = std; s.brief.sta = iso(Date.parse(std) + s.brief.blockMin * 60e3); }
        s.brief.pax = num(b.pax, s.brief.pax);
        s.brief.cargoLb = num(b.cargoLb, s.brief.cargoLb);
        for (const k of Object.keys(s.brief.cabin)) s.brief.cabin[k] = num(b.cabin?.[k], s.brief.cabin[k]);
      } catch { s.brief = null; }
    }
    return s;
  }

  root.BLU.engine = {
    TAILS, distanceNm, blockMinutes, cruiseFL, defaultState, sanitize, advance, release, makeBrief,
    completeFlight, aiReposition, inSeason, routesFrom, served, hoursLeft, legsLeft
  };
})(typeof window !== 'undefined' ? window : globalThis);
