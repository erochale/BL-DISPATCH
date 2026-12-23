/* UI: rendering, events and persistence. */
(function () {
  'use strict';
  const { AIRPORTS, TYPES, LIVERIES, ROUTES, PLANNED } = BLU.data;
  const E = BLU.engine;
  const $ = s => document.querySelector(s);
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // All github.io project sites share one origin, so the key includes this site's folder.
  const KEY = 'bluops:v2:' + location.pathname.replace(/[^/]*$/, '');
  const LABEL = { available: 'Available', inflight: 'In Flight (AI)', maintenance: 'Maintenance', turnaround: 'Turnaround' };

  let storageOk = true;
  let state = load();
  let selectedTail = state.brief ? state.brief.tail : null;
  let mapAirport = null;
  let autoTimer = null;

  function load() {
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch { storageOk = false; }
    if (!saved) return E.defaultState();
    try {
      return E.sanitize(JSON.parse(saved));
    } catch (err) {
      console.error(err);
      try { localStorage.setItem(KEY + ':corrupt', saved); } catch { /* ignore */ }
      return E.defaultState();
    }
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; }
    catch { storageOk = false; toast('Could not save. Use Export JSON to back up.'); }
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t.timer);
    t.timer = setTimeout(() => t.classList.remove('show'), 3500);
  }

  const zulu = v => v.slice(0, 16).replace('T', ' ') + 'Z';
  const local = (v, code) => new Intl.DateTimeFormat('en-US', {
    timeZone: AIRPORTS[code][3], month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).format(new Date(v));
  const hm = min => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
  const weight = lb => state.settings.units === 'kg'
    ? `${Math.round(lb * 0.45359237).toLocaleString('en-US')} kg` : `${lb.toLocaleString('en-US')} lbs`;
  const badge = s => `<span class="badge ${s}">${LABEL[s]}</span>`;
  const swatch = livery => {
    const [a, b] = LIVERIES[livery];
    return `<i class="swatch" style="background:linear-gradient(135deg,${a} 50%,${b} 50%)"></i>`;
  };

  function planeCard(tail) {
    const ac = state.fleet[tail], meta = E.TAILS[tail];
    const yours = state.brief && state.brief.tail === tail;
    return `<button class="plane${selectedTail === tail ? ' selected' : ''}" data-act="pick" data-tail="${tail}">
      <span class="reg">${tail}</span>${yours ? '<span class="badge yours">Your dispatch</span>' : badge(ac.status)}
      ${meta.name ? `<span class="livery"><b>${esc(meta.name)}</b></span>` : ''}
      <span class="livery">${swatch(meta.livery)}${esc(meta.livery)}</span>
      <span class="meta">${E.hoursLeft(state, tail)} h · ${E.legsLeft(state, tail)} legs to maintenance</span>
      ${ac.flight ? `<span class="meta">${ac.flight.from} → ${ac.flight.to}, arrives ${zulu(ac.flight.arrive)}</span>` : ''}
    </button>`;
  }

  /* ---------- Dispatch tab ---------- */
  function renderDispatch() {
    const type = state.settings.type;
    const tails = Object.keys(state.fleet).filter(t => E.TAILS[t].type === type);
    const parked = {};
    for (const t of tails) if (state.fleet[t].status !== 'inflight') (parked[state.fleet[t].airport] ||= []).push(t);
    const airborne = tails.filter(t => state.fleet[t].status === 'inflight');

    $('#tab-dispatch').innerHTML = `
    <div class="dispatch">
      <div>
        <div class="panel">
          <h2><em>1</em> Aircraft type</h2>
          <div class="segmented">${Object.keys(TYPES).map(t =>
            `<button data-act="type" data-type="${t}" class="${t === type ? 'on' : ''}">${t}</button>`).join('')}</div>
        </div>
        <div class="panel">
          <h2><em>2</em> Locations &amp; registrations</h2>
          ${Object.keys(parked).sort().map(code => `
            <h3>${code} <small>${AIRPORTS[code][0]}${AIRPORTS[code][4] ? ' · ' + AIRPORTS[code][4] : ''}</small></h3>
            <div class="planes">${parked[code].map(planeCard).join('')}</div>`).join('')}
          ${airborne.length ? `<h3>Airborne</h3><div class="planes">${airborne.map(planeCard).join('')}</div>` : ''}
        </div>
      </div>
      <div>
        ${state.brief ? briefCard(state.brief) : ''}
        ${aircraftPanel(type)}
      </div>
    </div>`;
  }

  function aircraftPanel(type) {
    const tail = selectedTail;
    if (!tail || E.TAILS[tail].type !== type) {
      return '<div class="panel empty"><h2><em>3</em> Route</h2><p>Select an aircraft to see its routes.</p></div>';
    }
    const ac = state.fleet[tail];
    const head = `<h2><em>3</em> Routes for <span class="reg">${tail}</span></h2>`;
    if (ac.status === 'inflight') {
      return `<div class="panel">${head}<p>${tail} is flying ${ac.flight.from} → ${ac.flight.to}. Advance time to land it.</p></div>`;
    }
    if (ac.status === 'maintenance') {
      return `<div class="panel">${head}<p>${esc(ac.note)}. Returns ${zulu(ac.until)}.</p>
        <button class="btn" data-act="release" data-tail="${tail}">Release from maintenance</button></div>
        ${repositionPanel(tail)}`;
    }
    const routes = E.routesFrom(ac.airport, type)
      .sort((a, b) => E.inSeason(b, state.simTime) - E.inSeason(a, state.simTime) || !!state.flown[a.id] - !!state.flown[b.id] || a.num - b.num);
    const ready = ac.status === 'available';
    const open = r => E.inSeason(r, state.simTime);
    return `<div class="panel">${head}
      <p class="muted">Departing ${ac.airport} (${AIRPORTS[ac.airport][0]}).
      ${ready ? '' : `In turnaround until ${zulu(ac.until)}; advance time to dispatch.`}</p>
      ${routes.length ? `<div class="scroll"><table><thead><tr><th>Flight</th><th>Destination</th><th>Schedule</th><th>nm</th><th>Block</th><th>Status</th><th></th></tr></thead><tbody>
      ${routes.map(r => {
        const f = state.flown[r.id];
        return `<tr class="${f ? 'flown' : ''}"><td class="reg">BL ${r.num}</td>
          <td><b>${r.to}</b> <small>${AIRPORTS[r.to][0]}</small></td>
          <td>${r.times.join(', ') || 'Return leg'}<br><small>${r.freq}${r.season ? ' · seasonal' : ''}</small></td>
          <td>${E.distanceNm(r.from, r.to)}</td><td>${hm(E.blockMinutes(r.from, r.to, type))}</td>
          <td><span class="badge ${f ? 'flownb' : 'open'}">${f ? `Already Flown${f.by === 'AI' ? ' (AI)' : ''}` : 'Open'}</span>${open(r) ? '' : '<br><small>Out of season</small>'}</td>
          <td><button class="btn small primary" data-act="route" data-to="${r.to}" data-num="${r.num}" ${ready && open(r) ? '' : 'disabled'}>${f ? 'Fly again' : 'Dispatch'}</button></td></tr>`;
      }).join('')}</tbody></table></div>`
      : `<p>No ${type} routes from ${ac.airport}. Reposition the aircraft below.</p>`}
    </div>${repositionPanel(tail)}`;
  }

  function repositionPanel(tail) {
    const ac = state.fleet[tail], type = E.TAILS[tail].type;
    const targets = E.served(type).filter(c => c !== ac.airport && E.distanceNm(ac.airport, c) <= TYPES[type].range);
    const canFly = ac.status === 'available';
    const canAI = canFly || ac.status === 'turnaround';
    return `<div class="panel"><h2>Reposition <span class="reg">${tail}</span></h2>
      <p class="muted">Move it from ${ac.airport} to where you want to start your route.</p>
      <div class="row">
        <label class="sr-only" for="target">Target airport</label>
        <select id="target">${targets.map(c => `<option value="${c}">${c} · ${AIRPORTS[c][0]} (${E.distanceNm(ac.airport, c)} nm)</option>`).join('')}</select>
        <button class="btn" data-act="ferry" ${canFly ? '' : 'disabled'}>Fly an Empty Repositioning Leg</button>
        <button class="btn" data-act="aimove" ${canAI ? '' : 'disabled'}>Have AI Reposition</button>
      </div></div>`;
  }

  function simbriefUrl(b) {
    const std = new Date(b.std);
    const kg = state.settings.units === 'kg';
    const q = new URLSearchParams({
      airline: 'BLU', fltnum: b.num, callsign: 'BLU' + b.num, type: TYPES[b.type].simbrief,
      orig: b.from, dest: b.to, reg: b.tail, fl: 'FL' + b.fl,
      deph: std.getUTCHours(), depm: std.getUTCMinutes(),
      steh: Math.floor(b.blockMin / 60), stem: b.blockMin % 60,
      units: kg ? 'KGS' : 'LBS', pax: b.pax,
      cargo: ((kg ? b.cargoLb * 0.45359237 : b.cargoLb) / 1000).toFixed(1)
    });
    return 'https://dispatch.simbrief.com/options/custom?' + q;
  }

  function briefText(b) {
    return [
      `BL ${b.num}  PACIFICA ${b.num} (BLU${b.num})${b.kind === 'ferry' ? '  EMPTY REPOSITIONING' : ''}`,
      `${b.from} -> ${b.to}   ${b.distance} nm   FL${b.fl}`,
      `Aircraft ${b.tail} ${E.TAILS[b.tail].name} ${b.type}, livery: ${b.livery}`,
      `STD ${zulu(b.std)}  STA ${zulu(b.sta)}  Block ${hm(b.blockMin)}`,
      `PAX ${b.pax} (${Object.entries(b.cabin).map(([k, v]) => `${k} ${v}`).join(', ')})`,
      `Cargo ${weight(b.cargoLb)}`
    ].join('\n');
  }

  function briefCard(b) {
    const u = state.settings.units;
    return `<article class="brief">
      <header>
        <div><span class="kicker">${b.kind === 'ferry' ? 'Positioning dispatch' : 'Dispatch brief'}</span>
          <div class="fltno">BL ${b.num}</div>
          <div class="callsign">PACIFICA ${b.num} · BLU${b.num}</div></div>
        <div class="od"><div><strong>${b.from}</strong><small>${AIRPORTS[b.from][0]}</small></div>
          <span aria-label="to">→</span><div><strong>${b.to}</strong><small>${AIRPORTS[b.to][0]}</small></div></div>
      </header>
      <div class="loadthis">${swatch(b.livery)}
        <div><small>Load this aircraft in MSFS 2020</small><strong>${b.tail} · ${esc(b.livery)}</strong>
          <small>${[LIVERIES[b.livery][2], E.TAILS[b.tail].name, b.type === 'A320neo' ? 'FlyByWire A32NX' : b.type, E.TAILS[b.tail].info].filter(Boolean).map(esc).join(' · ')}</small></div>
      </div>
      <dl>
        <div><dt>STD (local)</dt><dd>${local(b.std, b.from)}</dd><small>${zulu(b.std)}</small></div>
        <div><dt>STA (local)</dt><dd>${local(b.sta, b.to)}</dd><small>${zulu(b.sta)}</small></div>
        <div><dt>Est. block</dt><dd>${hm(b.blockMin)}</dd></div>
        <div><dt>Distance</dt><dd>${b.distance.toLocaleString('en-US')} nm</dd><small>great circle</small></div>
        <div><dt>Cruise</dt><dd>FL${b.fl}</dd></div>
        <div><dt>Passengers</dt><dd>${b.pax}</dd><small>${Object.entries(b.cabin).map(([k, v]) => `${k} ${v}`).join(' · ')}</small></div>
        <div><dt>Cargo</dt><dd>${weight(b.cargoLb)}</dd>
          <span class="segmented mini"><button data-act="units" data-u="lbs" class="${u === 'lbs' ? 'on' : ''}">lbs</button><button data-act="units" data-u="kg" class="${u === 'kg' ? 'on' : ''}">kg</button></span></div>
      </dl>
      <div class="row">
        <a class="btn primary" href="${esc(simbriefUrl(b))}" target="_blank" rel="noopener">Open in SimBrief</a>
        <button class="btn" data-act="copy">Copy brief</button>
        <button class="btn ghost" data-act="cancel">Cancel dispatch</button>
      </div>
      <form id="logForm">
        <h2><em>✓</em> End-of-flight log</h2>
        <div class="row">
          <label>Block hours <input name="h" type="number" min="0" max="24" step="1" value="${Math.floor(b.blockMin / 60)}" required></label>
          <label>Minutes <input name="m" type="number" min="0" max="59" step="1" value="${b.blockMin % 60}" required></label>
        </div>
        <label>Notes <textarea name="notes" maxlength="500" rows="2" placeholder="Weather, runway, landing…"></textarea></label>
        <button class="btn accent" type="submit">Complete flight</button>
      </form>
    </article>`;
  }

  /* ---------- Map side panel ---------- */
  function renderMapInfo() {
    const c = mapAirport;
    $('#clearFilter').hidden = !c;
    if (!c) {
      $('#mapInfo').innerHTML = `<h2>Network</h2><p class="muted">${new Set(ROUTES.map(r => [r.from, r.to].sort().join())).size} city pairs flying today.
        Dashed lines are planned (A321neo/LR on order, A350-900 on standby). Select an airport to filter.</p><ul class="hubs">${['KSJC', 'KPDX', 'KPHX', 'MMGL'].map(h =>
          `<li><button class="btn" data-act="hub" data-code="${h}"><b>${h}</b> ${AIRPORTS[h][4]}</button></li>`).join('')}</ul>`;
      return;
    }
    const byDest = new Map();
    for (const r of ROUTES) {
      const other = r.from === c ? r.to : r.to === c ? r.from : null;
      if (other) byDest.set(other, [...(byDest.get(other) || []), r.num]);
    }
    const future = PLANNED.filter(r => r.from === c || r.to === c);
    const dest = (code, detail) => `<li><button data-act="hub" data-code="${code}"><b>${code}</b> ${AIRPORTS[code][0]}</button><small>${detail}</small></li>`;
    const ground = Object.keys(state.fleet).filter(t => state.fleet[t].airport === c && state.fleet[t].status !== 'inflight');
    $('#mapInfo').innerHTML = `<h2>${c}</h2><p>${AIRPORTS[c][0]}${AIRPORTS[c][4] ? ' · ' + AIRPORTS[c][4] : ''}</p>
      <h3>Connected destinations (${byDest.size})</h3>
      <ul class="dests">${[...byDest].sort((a, b) => a[0].localeCompare(b[0])).map(([code, nums]) =>
        dest(code, `BL ${Math.min(...nums)}–${Math.max(...nums)}`)).join('')}</ul>
      ${future.length ? `<h3>Planned, not yet flying (${future.length})</h3><ul class="dests">${future.map(r =>
        dest(r.from === c ? r.to : r.from, `BL ${r.num}/${r.num + 1} · ${r.aircraft}`)).join('')}</ul>` : ''}
      <h3>Aircraft on the ground (${ground.length})</h3>
      ${ground.length ? `<ul class="dests">${ground.map(t =>
        `<li><span class="reg">${t}</span> <small>${E.TAILS[t].type}</small> ${badge(state.fleet[t].status)}</li>`).join('')}</ul>` : '<p class="muted">None.</p>'}`;
  }

  function selectAirport(code) {
    mapAirport = code;
    BLU.map.draw(code);
    renderMapInfo();
  }

  /* ---------- Fleet & Logbook tab ---------- */
  function renderFleet() {
    const flownCount = Object.keys(state.flown).length;
    $('#tab-fleet').innerHTML = `
    <div class="panel"><h2>Data &amp; controls</h2>
      <div class="row">
        <button class="btn primary" data-act="export">Export JSON</button>
        <button class="btn" data-act="import">Import JSON</button>
        <input type="file" id="importFile" accept=".json,application/json" hidden>
        <button class="btn" data-act="resetRoutes">Reset routes (${flownCount} flown)</button>
        <button class="btn" data-act="resetFleet">Reset fleet</button>
        <button class="btn danger" data-act="resetAll">Reset everything</button>
        <label class="toggle"><input type="checkbox" id="aiFlown" ${state.settings.aiMarksFlown ? 'checked' : ''}> AI flights mark routes as flown</label>
      </div>
      ${storageOk ? '' : '<p class="warn">Browser storage is unavailable, so changes will be lost on reload.</p>'}
    </div>
    <div class="panel"><h2>Fleet (${Object.keys(state.fleet).length})</h2><div class="scroll"><table>
      <thead><tr><th>Reg</th><th>Name</th><th>Type</th><th>Livery</th><th>Airport</th><th>Status</th><th>Hours to mx</th><th>Legs to mx</th><th>Total h</th><th></th></tr></thead>
      <tbody>${Object.entries(state.fleet).map(([t, ac]) => `<tr>
        <td class="reg">${t}</td><td>${esc(E.TAILS[t].name) || '—'}<br><small>${esc(E.TAILS[t].info)}</small></td><td>${E.TAILS[t].type}</td><td>${swatch(E.TAILS[t].livery)}${esc(E.TAILS[t].livery)}</td>
        <td>${ac.flight ? `${ac.flight.from} → ${ac.flight.to}` : ac.airport}</td>
        <td>${badge(ac.status)}${ac.note ? `<br><small>${esc(ac.note)}</small>` : ''}</td>
        <td>${E.hoursLeft(state, t)}</td><td>${E.legsLeft(state, t)}</td><td>${Math.round(ac.totalHours)}</td>
        <td>${ac.status === 'maintenance' ? `<button class="btn small" data-act="release" data-tail="${t}">Release</button>` : ''}</td>
      </tr>`).join('')}</tbody></table></div></div>
    <div class="panel"><h2>Flight Logbook (${state.logbook.length})</h2>
      ${state.logbook.length ? `<div class="scroll"><table><thead><tr><th>Logged</th><th>Flight</th><th>Route</th><th>Aircraft</th><th>Block</th><th>nm</th><th>PAX</th><th>Cargo</th><th>Notes</th></tr></thead>
      <tbody>${state.logbook.map(e => `<tr><td>${zulu(e.at)}</td><td class="reg">BL ${e.num}${e.kind === 'ferry' ? ' <small>ferry</small>' : ''}</td>
        <td>${e.from} → ${e.to}</td><td>${e.tail}<br><small>${esc(e.livery)}</small></td><td>${hm(Math.round(e.blockHours * 60))}</td>
        <td>${e.distance}</td><td>${e.pax}</td><td>${weight(e.cargoLb)}</td><td class="notes">${esc(e.notes)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="muted">No completed flights yet.</p>'}</div>
    <div class="panel"><h2>Ops feed</h2>
      ${state.ops.length ? `<ul class="feed">${state.ops.map(o => `<li><small>${zulu(o.at)}</small> ${esc(o.text)}</li>`).join('')}</ul>`
      : '<p class="muted">Advance time to see AI operations.</p>'}</div>`;
  }

  function currentTab() {
    const h = location.hash.slice(1);
    return ['dispatch', 'map', 'fleet'].includes(h) ? h : 'dispatch';
  }

  function render() {
    const tab = currentTab();
    document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
    document.querySelectorAll('.tab').forEach(s => s.classList.toggle('active', s.id === 'tab-' + tab));
    $('#simClock').textContent = zulu(state.simTime);
    if (tab === 'dispatch') {
      // Keep anything half-typed in the log form when auto-step redraws the page.
      const old = $('#logForm');
      const kept = old && old.dataset.key === briefKey() ? [...new FormData(old)] : null;
      const focused = document.activeElement?.closest('#logForm') ? document.activeElement.name : null;
      const target = $('#target')?.value;
      renderDispatch();
      const form = $('#logForm');
      if (form) {
        form.dataset.key = briefKey();
        kept?.forEach(([k, v]) => { form.elements[k].value = v; });
        if (focused) form.elements[focused].focus();
      }
      if (target && [...($('#target')?.options || [])].some(o => o.value === target)) $('#target').value = target;
    } else if (tab === 'fleet') {
      renderFleet();
    } else {
      if (!BLU.map.ready()) { BLU.map.init($('#map'), selectAirport); BLU.map.draw(mapAirport); }
      BLU.map.refresh();
      renderMapInfo();
    }
  }
  const briefKey = () => state.brief ? `${state.brief.tail}-${state.brief.num}-${state.brief.std}` : '';

  function commit(msg) {
    save();
    render();
    if (msg) toast(msg);
  }

  function exportJson() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    a.download = `blue-airlines-backup-${state.simTime.slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const actions = {
    type: d => { state.settings.type = d.type; selectedTail = null; commit(); },
    pick: d => {
      selectedTail = d.tail;
      commit();
      if (innerWidth < 1000) $('#tab-dispatch .dispatch > div:last-child').scrollIntoView({ behavior: 'smooth' });
    },
    route: d => {
      E.makeBrief(state, selectedTail, d.to, 'revenue', Number(d.num));
      commit('Dispatch brief ready.');
      $('.brief').scrollIntoView({ behavior: 'smooth' });
    },
    ferry: () => {
      E.makeBrief(state, selectedTail, $('#target').value, 'ferry');
      commit('Positioning brief ready.');
      $('.brief').scrollIntoView({ behavior: 'smooth' });
    },
    aimove: () => {
      const to = $('#target').value;
      const ac = state.fleet[selectedTail];
      const type = E.TAILS[selectedTail].type;
      const hours = E.blockMinutes(ac.airport, to, type) / 60;
      const trips = hours >= E.hoursLeft(state, selectedTail) || E.legsLeft(state, selectedTail) <= 1;
      if (trips && !confirm(`This ferry will put ${selectedTail} into maintenance at ${to}. Continue?`)) return;
      E.aiReposition(state, selectedTail, to);
      commit(`${selectedTail} is now at ${to}.`);
    },
    cancel: () => { state.brief = null; commit('Dispatch cancelled.'); },
    units: d => { state.settings.units = d.u; commit(); },
    copy: async () => {
      try { await navigator.clipboard.writeText(briefText(state.brief)); toast('Brief copied.'); }
      catch { toast('Copy is blocked in this browser.'); }
    },
    release: d => { E.release(state, d.tail); commit(`${d.tail} released.`); },
    hub: d => selectAirport(d.code),
    export: exportJson,
    import: () => $('#importFile').click(),
    resetRoutes: () => {
      if (confirm('Mark every route as Open again?')) { state.flown = {}; commit('Routes reset.'); }
    },
    resetFleet: () => {
      if (!confirm('Return all aircraft to their starting positions? Logbook and routes are kept.')) return;
      const d = E.defaultState();
      const now = Date.parse(state.simTime), shift = now - Date.parse(d.simTime);
      const move = v => new Date(Date.parse(v) + shift).toISOString();
      for (const ac of Object.values(d.fleet)) {
        if (ac.until) ac.until = move(ac.until);
        if (ac.flight) ac.flight.arrive = move(ac.flight.arrive);
      }
      state.fleet = d.fleet;
      state.brief = null;
      selectedTail = null;
      commit('Fleet reset.');
    },
    resetAll: () => {
      if (!confirm('Erase all progress, including the logbook?')) return;
      state = E.defaultState();
      selectedTail = null;
      commit('Airline reset.');
    }
  };

  document.addEventListener('click', ev => {
    const tab = ev.target.closest('.tabs button');
    if (tab) { location.hash = tab.dataset.tab; return; }
    const view = ev.target.closest('[data-view]');
    if (view) { BLU.map.view(view.dataset.view); return; }
    if (ev.target.closest('#clearFilter')) { selectAirport(null); return; }
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    try { actions[el.dataset.act](el.dataset); }
    catch (err) { toast(err.message); }
  });

  document.addEventListener('submit', ev => {
    if (ev.target.id !== 'logForm') return;
    ev.preventDefault();
    const f = ev.target.elements;
    try {
      const b = state.brief;
      E.completeFlight(state, Number(f.h.value) + Number(f.m.value) / 60, f.notes.value.trim());
      selectedTail = b.tail;
      commit(`Flight logged. ${b.tail} is now at ${b.to}.`);
    } catch (err) { toast(err.message); }
  });

  document.addEventListener('change', async ev => {
    if (ev.target.id === 'aiFlown') { state.settings.aiMarksFlown = ev.target.checked; commit(); }
    if (ev.target.id === 'importFile' && ev.target.files[0]) {
      try {
        const next = E.sanitize(JSON.parse(await ev.target.files[0].text()));
        if (!confirm('Replace the current airline state with this backup?')) return;
        state = next;
        selectedTail = state.brief ? state.brief.tail : null;
        commit('Backup imported.');
      } catch { toast('Import failed: not a valid Blue Airlines backup.'); }
      finally { ev.target.value = ''; }
    }
  });

  function step() {
    E.advance(state, Number($('#stepHours').value));
    commit();
  }
  $('#advanceBtn').addEventListener('click', step);
  $('#autoStep').addEventListener('change', ev => {
    clearInterval(autoTimer);
    if (ev.target.checked) autoTimer = setInterval(step, 6000);
  });
  addEventListener('hashchange', render);
  // Stay in step if the app is open in a second browser tab.
  addEventListener('storage', ev => { if (ev.key === KEY) { state = load(); render(); } });

  render();
})();
