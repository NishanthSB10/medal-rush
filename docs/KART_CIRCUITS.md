# Kart circuits — contract (lead-owned; builders read only)

Kart Sprint (`js/events5.js`) now runs any circuit registered in `KTRACKS`. Each circuit is its own event
(`EVENTS[def.key]`), so the menu's Events list, programmes (auto-added to "Kart Grand Prix"), online room picks,
results and leaderboards work with no extra code. The stadium circuit (`KTRACKS.stadium`, key `kart`) is the reference.

## Ownership
| Circuit | File (the ONLY file you edit) | id / key |
|---|---|---|
| Forest Ring (fast parkland GP) | `js/kart/forest.js` | `forest` / `kart_forest` |
| Marina Night GP (harbour street circuit) | `js/kart/marina.js` | `marina` / `kart_marina` |
| Desert Oasis (modern desert GP) | `js/kart/desert.js` | `desert` / `kart_desert` |

Do NOT edit `js/events5.js`, `index.html` (script tags already exist, `?v=38`), `js/game.js`, `js/world.js`, or anyone else's file.
Do NOT commit or push. Test scripts go under `/home/claude/mr-tools/kart/<id>/`. If you need a core change, work around it
inside your own def (hooks below) and list the request in your final report.

## The definition
```js
KTRACKS.add({
  id: 'forest', key: 'kart_forest', name: 'Forest Ring', title: 'FOREST RING', icon: '🌲', laps: 3,
  venue: 'open',                    // hides the whole stadium (stands, crowd, pitch, ground, masts); lights + sky stay
  desc: 'One short sentence (shown in How to play).', sub: 'Three · short · steps',   // sub: menu card line
  CP: [[x, z], ...],                // centre-line control points IN RACE DIRECTION (centripetal Catmull-Rom, closed loop)
  FIN: [x, z],                      // start/finish line, on a straight; >= ~40 m straight BEHIND it for the 8-kart grid
  HW: 5.2,                          // optional half width (default 4.6; stay within 4.6..6.5)
  runoff: 6,                        // optional max barrier distance beyond the edge (default 5.2)
  bound: (x, z) => false,           // optional: true where a barrier may NOT reach (buildings, water...)
  pit: (x, z) => bool, pitWall: (x, z, HW) => offset|null,   // optional pit straight: concrete pit wall on the LEFT side
  pitProps(ev, group, box, T) {},   // optional: add boxes to `group` (baked into 1 draw call) — see the stadium version
  strips: [[x, z], ...],            // optional boost-strip spots; default = middles of the 3 longest straights
  intro: { orbit: { cx, cz, rx, rz, y }, corners: [[x, z], [x, z]] },   // optional; default auto from the bounding box
  spots(T) { return [{ x, y, z }, ...]; },                             // optional TV-camera spots; default auto
  scenery(ev, h) { },               // build the venue. h = { T, add(mesh), box, KG, Y, HW, tp(s, d, y), gantry }
  update(ev, dt) { },               // optional per-frame (flags, boats, blinking lights) — keep it cheap
  dispose(ev) { }                   // optional; meshes passed to h.add() are removed/disposed for you
});
```
Track data `T` (from `KT.build`): `N` samples every `ds`≈1 m; `X,Z` centre, `TX,TZ` tangent, `H` heading,
`K` curvature (+ = left), `S` arc length, `bL,bR` barrier offsets, `LN` racing line, `KB` kerb mask, `PIT`, `L` length,
`box` [x0,x1,z0,z1], `w(i)` wraps an index, `near(x,z)` nearest sample. Left normal = (TZ, -TX).
The core already draws: asphalt + edge lines, kerbs, start line + grid boxes, boost chevrons, tyre-wall barriers
(pit wall where `pit`), reflectors, the start gantry + 5 lights, skid marks/smoke/sparks. You build everything else.

## Lead updates (read these)
- **Place your circuit away from the origin.** world.js has an analytic stadium-shadow term in every lit material that darkens
  anything inside the (hidden) stadium bowl footprint, even on open venues. Desert sits at x≈+600. Put **Forest at x≈-650**
  and **Marina at z≈+650** (offset all CP/FIN/scenery coordinates; sky, fog, shadows, intro and TV spots follow the camera).
- **`nightDim: 0..1`** (optional def field): the core dims the key/fill/hemi light at night for your venue (0.5 is a good start),
  so asphalt and ground don't look moonlit-bright; your own emissive lamps/windows then carry the night look.

## Targets
- **Lap time:** a skilled driver (autopilot with drift) laps **60–75 s** ⇒ roughly 1.3–1.7 km depending on corners
  (karts top out at ~23.5 m/s / 85 km/h). CPU flying laps within ~10 % of that.
- **Fun:** a real F1-style flow — 2+ long straights (boost strips), fast sweepers, 1–2 hairpins that reward a drift-turbo,
  a chicane, an esses section; distinct signature corner. Flat physics (no elevation on the racing surface, no crossovers);
  scenery can have hills, banks and bridges *over* the track only if they are purely visual and clear by ≥ 6 m.
- **Geometry rules:** min corner radius ≈ 9 m; parts of the circuit that run side by side need ≥ 2·HW + 10 m between
  centre lines (barriers are auto-fitted, but too-close sections get no run-off); no self-intersection.
- **Clean:** 0 stuck episodes, 0 skilled-driver respawns, 0 wrong-way frames, no page errors.
- **Look:** sleek, few colours, consistent with the rest of the game; original (no real circuit names, sponsors, brands,
  no "Olympic"); good in **day, golden and night** (`World.setAtmos`), night needs its own light sources (emissive lamps,
  lit windows, light poles) since the stadium floodlights are hidden. Ground under/around the track must not z-fight
  (track surface is at y=0.07, asphalt skirt down to 0.005; put ground at y≈-0.02).
- **Cost:** your scenery ≤ ~45 draw calls and ≤ ~350k triangles on `?gfx=high`; use `InstancedMesh`, `bakeMeshes([...], World.scene)`,
  merged geometry, canvas textures via `World.ctex(w, h, (g, w, h) => ...)`. `KT.build` must stay < 500 ms. Fine at 844×390 on `?gfx=low`.

## Tools (local server: `cd /home/claude/medal-rush && python3 -m http.server 8090 &` if it is down)
- `node /home/claude/mr-tools/kart/circuit.mjs <key> both <day|golden|night> 2` — build time, length, lap times (skilled + CPU),
  stuck/respawn/wall/wrong-way counts, draw calls, screenshots `/tmp/circ/<key>_<atmos>_{aerial,top,chase,cockpit,chase2}.jpg`.
  Phone check: `GFX=low node circuit.mjs <key> shots night 2 844 390`.
- `node /home/claude/mr-tools/smoke.mjs <key> kart` — quick run, page errors.
- Look at your screenshots with the Read tool and iterate until it looks great.
