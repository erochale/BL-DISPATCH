# Blue Airlines · Dispatch & Operations Hub

Static web app for Blue Airlines (ICAO `BLU`, callsign `PACIFICA`). Plain HTML, CSS and JavaScript with Leaflet.
No build step, no server, no API keys. Leaflet, the Montserrat font and the map outlines are all in the repo.

## Folder structure

```
blue-airlines-ops/
├── index.html                  App shell (all paths relative)
├── .nojekyll                   Tells Pages to serve files as they are
├── .github/workflows/deploy.yml   Optional Actions deployment
├── css/styles.css
├── js/
│   ├── data.js                 Airports, aircraft types, fleet, liveries, routes
│   ├── engine.js               Dispatch, ops simulation, maintenance, backup validation
│   ├── map.js                  Leaflet route map
│   └── app.js                  UI, events, localStorage, export/import
├── assets/
│   ├── geo/map-data.js         Land and US state outlines (Natural Earth)
│   └── img/favicon.svg
└── vendor/
    ├── leaflet/                Leaflet 1.9 and its licence
    └── fonts/                  Montserrat 400/500/800 and its licence
```

## Run locally

Double-click `index.html`, or run `python -m http.server 8000` in this folder and open <http://localhost:8000/>.
Saves made from a double-clicked file are separate from saves on the website.

## Publish to GitHub Pages

You need Git and the GitHub CLI (`gh`). On a free GitHub plan the repository must be public.
Run these inside this folder. Pick **one** option.

### First, either option

```bash
gh auth login
gh auth refresh -h github.com -s workflow     # only needed for Option B
```

### Option A: branch hosting from `/ (root)` (simplest)

```bash
rm .github/workflows/deploy.yml               # not used with branch hosting
git init
git add .
git commit -m "Blue Airlines Dispatch and Ops Hub"
git branch -M main
gh repo create blue-airlines-ops --public --source=. --remote=origin --push
gh api -X POST "repos/{owner}/{repo}/pages" -f "source[branch]=main" -f "source[path]=/"
```

Web alternative for the last line: **Settings → Pages → Deploy from a branch → main / (root) → Save**.

### Option B: GitHub Actions (`deploy.yml`)

```bash
git init
git add .
git commit -m "Blue Airlines Dispatch and Ops Hub"
git branch -M main
gh repo create blue-airlines-ops --public --source=. --remote=origin --push
gh api -X POST "repos/{owner}/{repo}/pages" -f build_type=workflow
gh workflow run deploy.yml                    # the first push ran before Pages was on
gh run watch
```

If Pages was already set to branch hosting, switch it with
`gh api -X PUT "repos/{owner}/{repo}/pages" -f build_type=workflow`.

Your site: `https://<username>.github.io/blue-airlines-ops/` (the first deploy can take a few minutes).
Get the exact address with `gh api "repos/{owner}/{repo}/pages" --jq .html_url`.

## Updating

```bash
git add -A
git commit -m "Describe the change"
git push
```

## How it works

| Topic | Rule |
|---|---|
| Sim clock | Starts 2027-01-01 15:00Z. Moves when you press Advance Time, use Auto-step, or log a flight. It does not run while the app is closed. |
| Network and fleet | From the Blue Airlines encyclopedia entry: 30 active aircraft and their routes. A321neo/LR and A350-900 routes are map-only (dashed). |
| Departure times | Departures from a base use the published local time. Returns have no published time, so they leave about 1 h after dispatch. |
| Seasons | Out-of-season departures from base are disabled; returns stay available. Weekly frequencies are shown but not enforced. |
| Heavy check | PC-214 and PC-506 start in a 14-day check. Release them early if you like. |
| Maintenance | A220 and A320: 60 h or 24 legs, 18 h in the hangar. A330: 90 h or 16 legs, 30 h. Release early any time. |
| Your dispatch | One active brief at a time. AI won't move that aircraft or fly that route. A new brief replaces the old one. |
| Flown routes | Your flights stay flown until you reset routes. AI flights close at most 20 routes at once; the oldest reopens. Can be turned off. |
| AI traffic | Leaves at least one available aircraft of each type when dispatching. Maintenance can still ground a whole type. |
| AI reposition | Instant. Adds the block time to the airframe and can trigger maintenance. |
| Block time | Great-circle distance, type cruise speed, a simple westerly wind, plus 28 min for taxi and climb. |
| Cruise level | By distance, odd levels eastbound and even westbound (true course). Check SimBrief's suggestion. |
| SimBrief button | Pre-fills the SimBrief form (type, route, registration, times, level, passengers, cargo). Fuel stays in SimBrief. |

Schedules, loads, fleet positions and the route network are fictional game data. Edit `js/data.js` to change them.
Adding a tail there works with existing saves; after moving a start position, use **Reset fleet**.
Hours, cabin layouts, maintenance limits and cargo weights are game values, not from the entry.
`PC-` registrations are fictional; check SimBrief accepts them as typed.

## Troubleshooting

**The site shows 404.** Wait a few minutes after the first deploy. Check that `index.html` is at the repository root
(not inside an extra `blue-airlines-ops/` folder) and that Pages is enabled: `gh api "repos/{owner}/{repo}/pages"`.

**404 on refresh.** Tabs use `#dispatch`, `#map` and `#fleet`, so refreshing works. If you add real URL paths later,
Pages will return 404 for them because it has no rewrite rules.

**Page loads unstyled or the map is blank.** A path or filename is wrong. Keep paths starting with `./`, never `/`
(a leading slash points to `github.io/`, not your repo). Pages is case-sensitive: `App.js` is not `app.js`.

**Changes don't appear.** Hard refresh (Ctrl+F5, or Cmd+Shift+R). Check the run with `gh run list`.

**Actions run fails at "configure-pages" or "deploy-pages".** Settings → Pages → Source must be **GitHub Actions**.

**`git push` rejects the workflow file.** Run `gh auth refresh -h github.com -s workflow`, then push again.

**My airline reset.** Saves live in one browser on one device. They are lost or hidden if you clear site data, use a
private window, switch browser or device, rename the repo, or change domain. Some browsers also evict storage for
sites not visited in a while. Use **Export JSON** regularly and **Import JSON** to restore.
If a save can't be read, the app starts fresh and keeps the old text under a `...:corrupt` key in localStorage.

**Two tabs open.** They sync through localStorage, but avoid running Auto-step in both.
