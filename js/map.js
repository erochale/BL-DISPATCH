/* Leaflet network map drawn from bundled land outlines (no tile server, no API key). */
(function () {
  'use strict';
  const { AIRPORTS, ROUTES, PLANNED } = BLU.data;
  const HUBS = ['KSJC', 'KPDX', 'KPHX', 'MMGL'];
  let map, arcLayer, nodeLayer, selected = null, onSelect = () => {};

  // Japan is drawn west of Hawaii so Pacific routes don't wrap the wrong way.
  const lon = x => (x > 60 ? x - 360 : x);
  const pos = c => [AIRPORTS[c][1], lon(AIRPORTS[c][2])];
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;

  // Great-circle points, with a slight extra bow so short sectors still read as arcs.
  function arc(a, b) {
    [a, b] = [a, b].sort();
    const v = c => {
      const la = rad(AIRPORTS[c][1]), lo = rad(AIRPORTS[c][2]);
      return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
    };
    const p = v(a), q = v(b);
    const w = Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]));
    const pts = [];
    let prev = pos(a)[1];
    for (let i = 0; i <= 64; i++) {
      const t = i / 64, k1 = Math.sin((1 - t) * w) / Math.sin(w), k2 = Math.sin(t * w) / Math.sin(w);
      const [x, y, z] = [0, 1, 2].map(j => k1 * p[j] + k2 * q[j]);
      let lng = deg(Math.atan2(y, x));
      while (lng - prev > 180) lng -= 360;
      while (lng - prev < -180) lng += 360;
      prev = lng;
      pts.push([deg(Math.atan2(z, Math.hypot(x, y))), lng]);
    }
    const [y1, x1] = pts[0], [y2, x2] = pts[64];
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    let nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
    if (ny < 0) { nx = -nx; ny = -ny; }
    return pts.map(([la, lo], i) => {
      const bow = Math.sin(Math.PI * i / 64) * Math.min(len * 0.07, 2.5);
      return [la + ny * bow, lo + nx * bow];
    });
  }

  const PAIRS = [...new Map(ROUTES.map(r => [[r.from, r.to].sort().join('-'), [r.from, r.to].sort()])).values()];
  const FUTURE = PLANNED.map(r => [r.from, r.to]);
  const NODES = [...new Set([...PAIRS, ...FUTURE].flat())];
  const LIVE = new Set(PAIRS.flat());

  function init(el, select) {
    onSelect = select;
    map = L.map(el, { zoomSnap: 0.25, minZoom: 1.5, maxZoom: 8, worldCopyJump: false, preferCanvas: false });
    map.attributionControl.setPrefix('Leaflet').addAttribution('Natural Earth');
    const flip = ([x, y]) => [y, x];
    L.polygon(BLU_GEO.land.coordinates.map(p => p.map(r => r.map(flip))),
      { color: '#aab7c6', weight: 0.8, fillColor: '#DCE3EC', fillOpacity: 1, interactive: false }).addTo(map);
    L.polyline(BLU_GEO.states.coordinates.map(l => l.map(flip)),
      { color: '#b9c5d3', weight: 0.6, interactive: false }).addTo(map);
    arcLayer = L.layerGroup().addTo(map);
    nodeLayer = L.layerGroup().addTo(map);
    map.on('click', () => selected && onSelect(null));
    map.on('zoomend moveend', declutter);
    view('all');
    draw(null);
  }

  function draw(code) {
    selected = code;
    arcLayer.clearLayers();
    nodeLayer.clearLayers();
    const connected = new Set();
    for (const [a, b] of FUTURE) {
      const on = !code || a === code || b === code;
      if (code && on) connected.add(a).add(b);
      L.polyline(arc(a, b), {
        className: on ? 'arc planned' : 'arc planned dim', interactive: false, dashArray: '5 6',
        color: '#64748b', weight: code && on ? 2 : 1, opacity: on ? 0.75 : 0.08
      }).addTo(arcLayer);
    }
    // Draw unrelated (dimmed) arcs first so the highlighted ones sit on top.
    for (const [a, b] of [...PAIRS].sort((x, y) => x.includes(code) - y.includes(code))) {
      const on = !code || a === code || b === code;
      if (code && on) connected.add(a).add(b);
      const hub = a === 'KSJC' || b === 'KSJC';
      L.polyline(arc(a, b), {
        className: on ? 'arc' : 'arc dim', interactive: false,
        color: !on ? '#8fa0b5' : hub ? '#1D6FD8' : '#0E8A9D',
        weight: !on ? 0.5 : code ? 2.4 : 1.4, opacity: !on ? 0.12 : code ? 0.95 : 0.7
      }).addTo(arcLayer);
    }
    for (const c of NODES) {
      const hub = HUBS.includes(c);
      const faded = code && c !== code && !connected.has(c);
      const marker = L.circleMarker(pos(c), {
        radius: c === 'KSJC' ? 7 : hub ? 5.5 : 4, color: '#0B2545', weight: hub ? 2.5 : 1.5,
        fillColor: c === code ? '#0E8A9D' : hub ? '#1D6FD8' : '#F8FAFC',
        fillOpacity: faded ? 0.3 : 1, opacity: faded ? 0.3 : 1, bubblingMouseEvents: false
      }).addTo(nodeLayer);
      marker.code = c;
      marker.priority = c === code ? 0 : c === 'KSJC' ? 1 : hub ? 2 : faded ? 6 : LIVE.has(c) ? 3 : 4;
      marker.bindTooltip(c, {
        permanent: true, direction: 'right', offset: [6, 0], interactive: true,
        className: `apt${hub ? ' hub' : ''}${faded ? ' faded' : ''}`
      });
      // Both the dot and its label are click targets; neither should reach the map's own click.
      const pick = e => { L.DomEvent.stopPropagation(e); onSelect(c === selected ? null : c); };
      marker.on('click', pick);
      marker.getTooltip().on('click', pick);
    }
    declutter();
  }

  // Hide labels that would overlap a more important one; zooming in reveals them.
  function declutter() {
    if (!nodeLayer) return;
    const placed = [];
    const markers = nodeLayer.getLayers().sort((a, b) => a.priority - b.priority);
    for (const m of markers) {
      const tip = m.getTooltip().getElement();
      if (!tip) continue;
      const p = map.latLngToContainerPoint(m.getLatLng());
      const box = (side) => {
        const w = m.code.length * 8 + 6;
        const x = side === 'right' ? p.x + 8 : p.x - 8 - w;
        return [x, p.y - 7, x + w, p.y + 7];
      };
      const dot = o => { const q = map.latLngToContainerPoint(o.getLatLng()); return [q.x - 5, q.y - 5, q.x + 5, q.y + 5]; };
      const hits = b => placed.concat(markers.filter(o => o !== m && o.priority <= m.priority).map(dot)).some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
      const side = !hits(box('right')) ? 'right' : !hits(box('left')) ? 'left' : null;
      tip.style.display = side ? '' : 'none';
      if (!side) continue;
      const t = m.getTooltip();
      if (t.options.direction !== side) {
        t.options.direction = side;
        t.options.offset = L.point(side === 'right' ? 6 : -6, 0);
        t.update();
      }
      placed.push(box(side));
    }
  }

  function view(name) {
    const codes = {
      west: ['CYLW', 'KGEG', 'KSLC', 'KPHX', 'KSAN', 'KSJC'],
      americas: ['PANC', 'PHNL', 'MMMM', 'KBOS', 'KATL']
    }[name] || NODES;
    map.fitBounds(L.latLngBounds(codes.map(pos)), { padding: [30, 30], animate: false });
    declutter();
  }

  BLU.map = {
    init, draw, view,
    refresh: () => { if (map) { map.invalidateSize(); declutter(); } },
    ready: () => !!map
  };
})();
