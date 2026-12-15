# Medal Rush: Track & Field Party

A 3D browser athletics party game for playing with friends. It has a full stadium with an animated, reacting crowd, a 400 m track with lane lines and numbers, sun and shadows, and five events. There is no build step and no server: the game is plain HTML/JS using three.js r128 from a CDN.

## Events
| Event | Controls |
|---|---|
| **100 m Sprint** | Tap to run. Keep the rhythm needle in the **green**. Too slow drops into the low red; too fast pushes into the high red and makes you stumble. Includes on your marks / set / gun, false-start detection (first offence is a warning, the second is a DQ; a reaction under 0.100 s also counts as a false start), photo finish, and reaction times. |
| **110 m Hurdles** | Same rhythm running, plus **ACTION** to jump. Take off about 2 m before each hurdle. Clipping or crashing a hurdle knocks it over and costs speed. |
| **Long Jump** | Rhythm run-up. **Hold ACTION** near the board to raise the angle, then release at about 22°. Releasing past the board is a foul. 3 attempts; your best counts. |
| **Javelin** | Rhythm run-up. **Hold ACTION** to draw back, then release at about 36°. A throw that is too flat (under 9°) or past the line is a foul. 3 attempts. |
| **Weightlifting** | Clean & jerk with the weight rising every round: **PULL** (tap fast), **CATCH** (time ACTION in the green), **STAND** (tap fast), **JERK** (timing), **HOLD** (balance with TAP ◀ ▶ ACTION). Two misses and you are out. |

**Full Games** runs all 5 events. Each event awards 10-8-6-5-4-3-2-1 points, and the overall champions finish on the podium.

Runners are locked in their own lanes. Every event ends with a medal ceremony on the podium (with confetti). Each device keeps leaderboards per event.

## Playing with friends
- **Same keyboard (hot-seat / split keys):** up to 4 players.
  - P1: `A` tap / `S` action (also `Space` to tap)
  - P2: `K` / `L`
  - P3: `V` / `B`
  - P4: `←` / `→`
  - Field events and weightlifting take turns. Press `Esc` to fast-forward CPU turns.
- **Online private rooms:** one player clicks *Create private room* and shares the code or invite link (`?room=CODE`). Room traffic is relayed through free public MQTT brokers over secure WebSockets (HiveMQ, EMQX, shiftr.io), so it works on mobile data and strict Wi-Fi. No server is needed.
- **Phones:** on-screen TAP / ACTION buttons appear on touch screens.
- **CPU athletes:** add 0–7 to fill the lanes.

## Run locally
```
python -m http.server 8080
```
Then open http://localhost:8080. Add `?lowgfx` to the URL for a lighter crowd and smaller shadows on weak GPUs.

## Deploy
This is a static site. GitHub Pages works (serve the repo root), and so does Render (`render.yaml` is included).
