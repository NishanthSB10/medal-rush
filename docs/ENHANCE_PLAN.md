# Medal Rush — enhancement swarm plan (binding for all agents)

Goal: make the game look stunning and feel smooth: crisp graphics, juicy feedback, tight controls,
fair mechanics, smooth on phones and PCs. Keep it a static site (no build step) deployed on Render via `render.yaml`.
Keep ALL 18 events, programmes, hot-seat keys, online rooms (MQTT) and leaderboards working.
Never use the word "Olympic" or ring logos (trademarked). Three.js stays **r128** (vendored in `vendor/three/`,
loaded as classic scripts with globals — no CDN, no modules). Every JS file is a classic script sharing globals; the load
order is in index.html.

## Ownership (edit ONLY your files; ask the lead via your final report for anything else)
| Agent | Owns |
|---|---|
| WORLD | `js/world.js`, `js/gfx.js` (new), `js/cine.js` |
| ATHLETE | `js/athlete.js`, `js/anim.js` (new) |
| EVENTS-A | `js/events.js` (sprint, hurdles, 200/400, long jump, javelin, weightlifting, races…) |
| EVENTS-B | `js/events2.js`, `js/events3.js`, `js/events4.js` (throws, jumps, archery, trap, vault, climbing, bowling…) |
| UI | `js/game.js`, `js/fx.js` (new), `js/audio.js`, `js/net.js`, `index.html`, `style.css` |

## Shared APIs (implement early — within your first ~20 minutes — so others can use them; always call defensively
`if (window.FX) FX.judge(...)` / `World.shake && World.shake(0.3)` until they exist)
- **UI → `FX`** (js/fx.js): `FX.judge(p, kind, text?)` kind = 'perfect' | 'great' | 'good' | 'miss' | 'foul' (styled popup near
  that player's HUD/lane, sound, optional haptic `navigator.vibrate`), `FX.pop(text, opts?)` big centre callout,
  `FX.meter(...)` — a reusable crisp timing-meter/power-bar DOM component with clearly drawn target windows
  (create(id, {kind:'needle'|'bar'|'arc', zones:[{from,to,cls}]}) → {set(v), flash(kind), destroy()}),
  `FX.hitstop(ms)` (brief freeze via G.timeScale), `FX.slowmo(scale, secs)`, `FX.flash(color, ms)`,
  `FX.combo(p, n)`. Respect reduced motion.
- **WORLD → `World`** additions (keep all existing members): `World.shake(amount, secs?)`, `World.quality` ('low'|'medium'|'high',
  auto-detected + `?lowgfx`, auto-downgrade on low fps), `World.setAtmos('day'|'golden'|'night')` (night = floodlit stadium),
  `World.dust(x,y,z,n)` / existing `World.puff`, `World.trail(obj, color)` optional motion trails.
- **ATHLETE**: keep the existing public API of `Athlete` and equipment builders EXACTLY (grep all uses in events/game/cine before
  changing anything). Add, don't break. New poses/animation helpers go in `js/anim.js` (`Anim.*`).
- **EVENTS-A/B**: use `FX` for feedback and `World.shake` for impacts; improve controls & mechanics in your events.

## Quality bar
- Graphics: rich but clean — fix grass moiré/aliasing (mipmaps, anisotropy, texture scale), better track/infield textures,
  stadium lighting & floodlights, soft shadows, sky, crowd life, better athletes (proportions, smooth limbs, kit details),
  smoother cameras (no jerky cuts, closer framing during play, dynamic angles), replays.
- Mechanics: inputs must register instantly (use keydown/pointerdown, no click delay), clear visual targets, fair timing windows,
  satisfying feedback on every press (sound + visual), consistent difficulty, good bots, phone-friendly (big buttons, haptics).
- Performance: 60 fps on mid phones at 'low'/'medium'; no per-frame allocations in hot paths; dispose meshes on event end.

## Testing
- Local server: `cd /home/claude/medal-rush && python3 -m http.server 8090 &` (one may already run).
- Screenshot/smoke tools (outside the repo): `node /home/claude/mr-tools/smoke.mjs [events...]` runs each event headlessly
  with one human pressing keys and reports page errors; `node /home/claude/mr-tools/shot.mjs <event> <out.jpg> [w h waitMs]`.
  Chrome is software-rendered (slow): keep shots ≤ 1280×720 and also check 844×390 (phone).
- Look at your screenshots with the Read tool and iterate. No page errors allowed. Don't run git commands.

## Status at resume (agents restarted; previous work is on disk)
- Baseline commit before the swarm: `0843632`. Run `git diff 0843632 -- <your files>` to see what was already done in your area
  (read-only git use is fine; never commit/push).
- `FX` is implemented in js/fx.js (API documented at its top): `FX.judge(p,kind,text?)`, `FX.pop(text,{kind,sub,ms,size})`,
  `FX.meter(id,{kind:'needle'|'bar'|'arc',zones,label,ticks,vertical,big,parent,width})` → `{set,zones,label,value,flash,show,destroy}`,
  `FX.hint(text,ms?)` (one short auto-fading line; `{TAP}`/`{ACTION}` become device keys), `FX.hitstop`, `FX.slowmo`, `FX.flash`,
  `FX.combo`, `FX.shake(a,s)` → World.shake, `FX.haptic`. Audio2 gained `judge, sting, swell, impact, aww, whoosh, ui, tick`.
- USER DIRECTION: all text sleek & minimal — one short line per instruction (use `FX.hint`), short judgement words, visual cues
  over words; menus use cards/chips instead of dropdowns; nothing crowded.
- At resume all 18 events run without page errors (smoke OK). Keep it that way.
