/* Static airline data. Edit this file to change airports, routes, tails or liveries.
   Liveries and types are read from here at runtime; positions and hours live in localStorage. */
(function (root) {
  'use strict';

  const AIRPORTS = {
    // code: [city, lat, lon, IANA time zone, role]
    KSJC: ['San Jose', 37.3626, -121.929, 'America/Los_Angeles', 'Primary hub'],
    KPDX: ['Portland', 45.5887, -122.5975, 'America/Los_Angeles', 'Secondary hub'],
    KPHX: ['Phoenix', 33.4343, -112.0116, 'America/Phoenix', 'Focus city'],
    MMGL: ['Guadalajara', 20.5218, -103.3112, 'America/Mexico_City', 'Focus city'],
    KRNO: ['Reno', 39.4991, -119.7681, 'America/Los_Angeles'],
    KPSP: ['Palm Springs', 33.8297, -116.5067, 'America/Los_Angeles'],
    KLAX: ['Los Angeles', 33.9425, -118.4081, 'America/Los_Angeles'],
    KSAN: ['San Diego', 32.7338, -117.1933, 'America/Los_Angeles'],
    KLAS: ['Las Vegas', 36.084, -115.1537, 'America/Los_Angeles'],
    KDEN: ['Denver', 39.8561, -104.6737, 'America/Denver'],
    KSLC: ['Salt Lake City', 40.7899, -111.9791, 'America/Denver'],
    KAUS: ['Austin', 30.1975, -97.6664, 'America/Chicago'],
    KBOI: ['Boise', 43.5644, -116.2228, 'America/Boise'],
    KGEG: ['Spokane', 47.6199, -117.5338, 'America/Los_Angeles'],
    KEUG: ['Eugene', 44.1246, -123.212, 'America/Los_Angeles'],
    CYYJ: ['Victoria', 48.6469, -123.4258, 'America/Vancouver'],
    CYLW: ['Kelowna', 49.9561, -119.3778, 'America/Vancouver'],
    KSEA: ['Seattle', 47.449, -122.3093, 'America/Los_Angeles'],
    CYVR: ['Vancouver', 49.1947, -123.1792, 'America/Vancouver'],
    PANC: ['Anchorage', 61.1743, -149.9962, 'America/Anchorage'],
    KABQ: ['Albuquerque', 35.0402, -106.6092, 'America/Denver'],
    KTUS: ['Tucson', 32.1161, -110.941, 'America/Phoenix'],
    MMSD: ['Los Cabos', 23.1518, -109.721, 'America/Mazatlan'],
    MMPR: ['Puerto Vallarta', 20.6801, -105.2542, 'America/Mexico_City'],
    MMMX: ['Mexico City', 19.4363, -99.0721, 'America/Mexico_City'],
    MMLO: ['León / Bajío', 20.9935, -101.481, 'America/Mexico_City'],
    MMMM: ['Morelia', 19.8499, -101.0255, 'America/Mexico_City'],
    RJAA: ['Tokyo Narita', 35.772, 140.3929, 'Asia/Tokyo'],
    RKSI: ['Seoul Incheon', 37.4602, 126.4407, 'Asia/Seoul'],
    RCTP: ['Taipei', 25.0797, 121.2342, 'Asia/Taipei'],
    EGLL: ['London Heathrow', 51.47, -0.4543, 'Europe/London'],
    EDDF: ['Frankfurt', 50.0379, 8.5622, 'Europe/Berlin'],
    LFPG: ['Paris CDG', 49.0097, 2.5479, 'Europe/Paris'],
    PHNL: ['Honolulu', 21.3187, -157.9225, 'Pacific/Honolulu'],
    PHOG: ['Kahului', 20.8987, -156.4305, 'Pacific/Honolulu'],
    PHKO: ['Kona', 19.7388, -156.0456, 'Pacific/Honolulu'],
    KJFK: ['New York', 40.6413, -73.7781, 'America/New_York'],
    KBOS: ['Boston', 42.3656, -71.0096, 'America/New_York'],
    KIAD: ['Washington Dulles', 38.9531, -77.4565, 'America/New_York'],
    KORD: ['Chicago', 41.9742, -87.9073, 'America/Chicago'],
    KATL: ['Atlanta', 33.6407, -84.4277, 'America/New_York'],
    NZAA: ['Auckland', -37.0082, 174.785, 'Pacific/Auckland'],
    YSSY: ['Sydney', -33.9399, 151.1753, 'Australia/Sydney'],
    WSSS: ['Singapore', 1.3644, 103.9915, 'Asia/Singapore']
  };

  const TYPES = {
    'A220-300': {
      simbrief: 'BCS3', speed: 447, range: 3400, maxFL: 410,
      cabin: { First: 12, 'Extra Legroom': 30, Main: 95 },
      cargoLb: [1500, 6000], maintHours: 60, maintLegs: 24, maintDuration: 18
    },
    A320neo: {
      simbrief: 'A20N', speed: 450, range: 3400, maxFL: 390,
      cabin: { First: 12, 'Extra Legroom': 36, Main: 126 },
      cargoLb: [2500, 9000], maintHours: 60, maintLegs: 24, maintDuration: 18
    },
    'A330-900neo': {
      simbrief: 'A339', speed: 470, range: 7200, maxFL: 410,
      cabin: { Business: 29, 'Premium': 28, 'Extra Legroom': 56, Main: 168 },
      cargoLb: [15000, 45000], maintHours: 90, maintLegs: 16, maintDuration: 30
    }
  };

  // name: [swatch colour 1, swatch colour 2, description]
  const LIVERIES = {
    '2027 Renovated': ['#0B2545', '#1D6FD8', ''],
    '1992 Classic Coastal': ['#1e3a8a', '#7dd3fc', 'Retro'],
    '2004 Flag Carrier Blue': ['#F8FAFC', '#2563eb', 'Retro'],
    '1992 Heritage Widebody': ['#F8FAFC', '#1e3a8a', 'Retro'],
    'Puget Sound': ['#14532d', '#0E8A9D', 'PNW Forest & Sea'],
    'Go Corsairs': ['#020617', '#1D6FD8', 'RiverView Football Dark-Mode Jet'],
    'Pacifica One': ['#0B2545', '#94B8E8', '35th Anniversary Flagship Wave'],
    'All-white, Blue titles': ['#ffffff', '#ffffff', '']
  };

  // [tail, type, name, livery, base, hours since check, note, start status]
  const S = 'A220-300', M = 'A320neo', W = 'A330-900neo', NEW = '2027 Renovated';
  const FLEET = [
    ['PC-101', S, 'Spirit of Pacifica', NEW, 'KSJC', 12.4, 'Owned'],
    ['PC-102', S, 'RiverView Express', '1992 Classic Coastal', 'KSJC', 33.1, 'Owned'],
    ['PC-103', S, 'Cascade Breeze', NEW, 'KPDX', 8.0, 'Leased'],
    ['PC-104', S, 'Willamette Valley', NEW, 'KPDX', 41.5, 'Leased'],
    ['PC-105', S, 'Puget Sound', 'Puget Sound', 'KPDX', 21.7, 'Owned'],
    ['PC-106', S, 'Sonoran Sky', NEW, 'KPHX', 40.2, 'Leased'],
    ['PC-107', S, 'Sierra Madre', NEW, 'MMGL', 17.9, 'Leased'],
    ['PC-108', S, 'Golden Coast', NEW, 'KSJC', 2.5, 'Owned · Spare / rotation'],
    ['PC-201', M, 'City of RiverView', NEW, 'KSJC', 5.3, 'Owned · Flagship, 35 Years decal'],
    ['PC-202', M, 'Bay of Pacifica', NEW, 'KSJC', 44.9, 'Owned'],
    ['PC-203', M, 'Silicon Valley', NEW, 'KSJC', 17.6, 'Owned'],
    ['PC-204', M, 'Blue Horizon', NEW, 'KSJC', 29.0, 'Owned'],
    ['PC-205', M, 'Pacific Crest', NEW, 'KSJC', 36.2, 'Leased'],
    ['PC-206', M, 'Emerald Coast', NEW, 'KSJC', 13.8, 'Leased'],
    ['PC-207', M, 'Columbia River', NEW, 'KPDX', 51.0, 'Leased'],
    ['PC-208', M, 'Mount Hood', NEW, 'KPDX', 9.4, 'Owned'],
    ['PC-209', M, 'Northern Lights', NEW, 'KPDX', 24.8, 'Owned'],
    ['PC-210', M, 'Desert Star', '2004 Flag Carrier Blue', 'KPHX', 47.3, 'Leased'],
    ['PC-211', M, 'Red Rock', NEW, 'KPHX', 6.1, 'Leased'],
    ['PC-212', M, 'Perla Tapatía', NEW, 'MMGL', 31.7, 'Owned'],
    ['PC-213', M, 'Costa Azul', NEW, 'MMGL', 19.2, 'Leased'],
    ['PC-214', M, 'Blue Stadium', 'Go Corsairs', 'KSJC', 60.0, 'Owned · Spare / heavy check', 'maintenance'],
    ['EI-BLG', M, '', 'All-white, Blue titles', 'KSJC', 27.5, 'Short-term lease'],
    ['N482BL', M, '', NEW, 'MMGL', 38.6, 'US lessor lease · Mexico/US turns'],
    ['PC-501', W, 'Pacifica One', 'Pacifica One', 'KSJC', 26.5, 'Owned · Flagship long-haul'],
    ['PC-502', W, 'RiverView Pride', NEW, 'KSJC', 48.0, 'Owned'],
    ['PC-503', W, 'Pacific Spirit', NEW, 'KSJC', 61.3, 'Leased'],
    ['PC-504', W, 'Star of Pacifica', '1992 Heritage Widebody', 'KSJC', 19.9, 'Leased'],
    ['PC-505', W, 'Blue Voyager', NEW, 'KSJC', 72.4, 'Owned · Rotation'],
    ['PC-506', W, 'Oceanic Dream', NEW, 'KSJC', 90.0, 'Leased · Spare / heavy check', 'maintenance']
  ];

  // [outbound number, base, destination, type, local departures from base, frequency, season months]
  // The return leg is number + 1.
  const PAIRS = [
    [101, 'KSJC', 'KRNO', S, ['07:10', '17:45'], '2× daily'],
    [105, 'KSJC', 'KPSP', S, ['11:15'], '1× daily', [10, 11, 12, 1, 2, 3, 4, 5]],
    [201, 'KSJC', 'KPDX', M, ['07:00'], 'daily'], [203, 'KSJC', 'KPDX', M, ['12:00'], 'daily'], [205, 'KSJC', 'KPDX', M, ['18:00'], 'daily'],
    [207, 'KSJC', 'KPHX', M, ['07:45'], 'daily'], [209, 'KSJC', 'KPHX', M, ['17:30'], 'daily'],
    [211, 'KSJC', 'KLAX', M, ['06:30'], 'daily'], [213, 'KSJC', 'KLAX', M, ['11:30'], 'daily'], [215, 'KSJC', 'KLAX', M, ['17:00'], 'daily'],
    [217, 'KSJC', 'KSAN', M, ['07:20'], 'daily'], [219, 'KSJC', 'KSAN', M, ['16:30'], 'daily'],
    [221, 'KSJC', 'KLAS', M, ['08:30'], 'daily'], [223, 'KSJC', 'KLAS', M, ['18:30'], 'daily'],
    [225, 'KSJC', 'KDEN', M, ['07:15'], 'daily'], [227, 'KSJC', 'KDEN', M, ['16:15'], 'daily'],
    [229, 'KSJC', 'KSLC', M, ['08:40'], '1× daily'], [231, 'KSJC', 'KAUS', M, ['08:15'], '1× daily'],
    [301, 'KSJC', 'MMGL', M, ['07:50', '18:45'], '2× daily'],
    [1, 'KSJC', 'RJAA', W, ['12:20'], '1× daily'], [5, 'KSJC', 'RKSI', W, ['12:55'], '5× weekly'],
    [9, 'KSJC', 'RCTP', W, ['23:50'], '4× weekly'], [21, 'KSJC', 'EGLL', W, ['17:50'], '1× daily'],
    [25, 'KSJC', 'EDDF', W, ['18:15'], '5× weekly'], [29, 'KSJC', 'LFPG', W, ['17:20'], '4× weekly', [4, 5, 6, 7, 8, 9, 10]],
    [501, 'KPDX', 'KBOI', S, ['07:30', '17:20'], '2× daily'], [505, 'KPDX', 'KGEG', S, ['07:50', '18:00'], '2× daily'],
    [509, 'KPDX', 'KEUG', S, ['08:15', '16:40'], '2× daily'], [513, 'KPDX', 'CYYJ', S, ['09:10'], '1× daily'],
    [517, 'KPDX', 'CYLW', S, ['12:15'], '3× weekly', [12, 1, 2, 3, 6, 7, 8, 9]],
    [521, 'KPDX', 'KSEA', M, ['06:45', '17:10'], '2× daily'], [525, 'KPDX', 'CYVR', M, ['08:00', '16:30'], '2× daily'],
    [529, 'KPDX', 'PANC', M, ['12:45'], '1× daily', [5, 6, 7, 8, 9]], [533, 'KPDX', 'KPHX', M, ['09:00'], '1× daily'],
    [601, 'KPHX', 'KPSP', S, ['10:00'], '1× daily', [10, 11, 12, 1, 2, 3, 4, 5]], [605, 'KPHX', 'KABQ', S, ['08:15', '17:45'], '2× daily'],
    [609, 'KPHX', 'KTUS', S, ['13:00'], '1× daily'],
    [621, 'KPHX', 'KDEN', M, ['07:30', '17:15'], '2× daily'], [625, 'KPHX', 'KLAS', M, ['08:40', '19:00'], '2× daily'],
    [629, 'KPHX', 'MMGL', M, ['11:30'], '1× daily'], [633, 'KPHX', 'MMSD', M, ['11:10'], '1× daily', [10, 11, 12, 1, 2, 3, 4]],
    [637, 'KPHX', 'MMPR', M, ['12:00'], '4× weekly', [11, 12, 1, 2, 3, 4]],
    [701, 'MMGL', 'KLAX', M, ['07:15', '18:20'], '2× daily'], [705, 'MMGL', 'KDEN', M, ['10:30'], '4× weekly'],
    [709, 'MMGL', 'MMMX', M, ['06:45', '17:00'], '2× daily'], [713, 'MMGL', 'MMSD', M, ['12:20'], '1× daily'],
    [717, 'MMGL', 'MMPR', M, ['14:00'], '1× daily'], [731, 'MMGL', 'MMLO', S, ['08:30'], '1× daily'],
    [735, 'MMGL', 'MMMM', S, ['09:45'], '1× daily']
  ];
  const ROUTES = PAIRS.flatMap(([n, a, b, type, times, freq, season]) => [
    { id: 'BL' + n, num: n, from: a, to: b, types: [type], times, freq, season },
    { id: 'BL' + (n + 1), num: n + 1, from: b, to: a, types: [type], times: [], freq }
  ]);

  // Not yet flyable: [outbound number, base, destination, aircraft]. Shown dashed on the map.
  const PLANNED = [
    [401, 'KSJC', 'PHNL', 'A321neo'], [405, 'KSJC', 'PHOG', 'A321neo'], [421, 'KSJC', 'KJFK', 'A321LR'],
    [425, 'KSJC', 'KBOS', 'A321LR'], [429, 'KSJC', 'KIAD', 'A321LR'], [433, 'KSJC', 'KORD', 'A321neo'],
    [541, 'KPDX', 'PHKO', 'A321neo'], [545, 'KPDX', 'KATL', 'A321LR'],
    [51, 'KSJC', 'NZAA', 'A350-900'], [55, 'KSJC', 'YSSY', 'A350-900'], [59, 'KSJC', 'WSSS', 'A350-900']
  ].map(([num, from, to, aircraft]) => ({ num, from, to, aircraft }));

  root.BLU = root.BLU || {};
  root.BLU.data = { AIRPORTS, TYPES, LIVERIES, FLEET, ROUTES, PLANNED };
})(typeof window !== 'undefined' ? window : globalThis);
