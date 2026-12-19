# Medal Rush: Track & Field Party

A 3D browser athletics party game for playing with friends. It has a full stadium with an animated, reacting crowd, a 400 m track with lane lines and numbers, sun and shadows, and 19 events (including Kart Sprint, a 3-lap kart race on an infield circuit). There is no build step and no server: the game is plain HTML/JS using three.js r128 from a CDN.

## ▶ Play now

**[https://medal-rush.onrender.com](https://medal-rush.onrender.com)**  
Also on GitHub Pages: [shibistephenk-1999.github.io/medal-rush](https://shibistephenk-1999.github.io/medal-rush/)

## Events
| Event | Controls |
|---|---|
| **100 m Sprint** | Tap to run. Keep the rhythm needle in the **green**. Too slow drops into the low red; too fast pushes into the high red and makes you stumble. Includes on your marks / set / gun, false-start detection (first offence is a warning, the second is a DQ; a reaction under 0.100 s also counts as a false start), photo finish, and reaction times. |
| **110 m Hurdles** | Same rhythm running, plus **ACTION** to jump. Take off about 2 m before each hurdle. Clipping or crashing a hurdle knocks it over and costs speed. |
| **Long Jump** | Rhythm run-up. **Hold ACTION** near the board to raise the angle, then release at about 22°. Releasing past the board is a foul. 3 attempts; your best counts. |
| **Javelin** | Rhythm run-up. **Hold ACTION** to draw back, then release at about 36°. A throw that is too flat (under 9°) or past the line is a foul. 3 attempts. |
| **Weightlifting** | Clean & jerk with the weight rising every round: **PULL** (tap fast), **CATCH** (time ACTION in the green), **STAND** (tap fast), **JERK** (timing), **HOLD** (balance with TAP ◀ ▶ ACTION). Two misses and you are out. |
| **Triple Jump** | Long-jump run-up and take-off at about 16°, then press **ACTION** as each foot lands for the hop and the step. Good contacts keep your speed. |
| **High Jump** | Short rhythm run-up, then **ACTION** on the take-off mark. The bar rises after each round; 3 tries per height, fewest misses breaks ties. |
| **Pole Vault** | Long rhythm run-up carrying the pole, **ACTION** on the mark to plant it. Same rising-bar rules as the high jump. |
| **Shot Put** | **Mash TAP** for power, then press **ACTION** when the swinging angle needle is near 40°. |
| **Discus** | **Tap in rhythm** to spin, then **ACTION** at about 36°. Too flat or too steep lands out of the sector. |
| **Hammer Throw** | Like the discus, with a longer spin; release at about 42°. |
| **Archery** | **TAP** to draw, **ACTION** to loose while the sight sways. The wind pushes the arrow, so loose while the sight is upwind of the gold. 3 arrows. |
| **200 m** | Staggered start on the bend, then the home straight. Rhythm tapping like the 100 m. |
| **400 m** | A full lap with a stamina bar: tapping hard drains it, so stay low in the green early, then kick for home. |
| **Trap Shooting** | **TAP** calls "PULL!", **ACTION** fires as the swinging sight crosses the clay. 2 shots per clay, 2 rounds of 5. |
| **Vault** | Run in rhythm, **ACTION** on the springboard, then **hold ACTION** to tuck and flip and let go to open up and land upright. Scored on difficulty + execution, best of 2. |
| **Speed Climbing** | Everyone races up a 15 m wall at once: tap in rhythm, press **ACTION** at each yellow hold or slip back down. |
| **Bowling** | **TAP** locks your line, **ACTION** on the power meter (green = full, clean power), then steer the rolling ball with the **mouse**, **A / D** or the arrow keys (drag on a phone). 5 frames with real scoring: strikes and spares earn bonus pins. |

Programmes: **Classic Games** (the original 5), **Throws Day**, **Jumps Day**, **Speed Day**, **Skills Day**, **Festival Mix** and **Grand Games** (all 19). Or pick **Custom** and tap the events you want, in the order you want to play them. Each event awards 10-8-6-5-4-3-2-1 points, and the overall champions finish on the podium.

Runners are locked in their own lanes. Every event ends with a medal ceremony on the podium (with confetti). Each device keeps leaderboards per event.

## Playing with friends
- **Same keyboard (hot-seat / split keys):** up to 4 players.
  - P1: `A` tap / `S` action (also `Space` to tap)
  - P2: `K` / `L`
  - P3: `V` / `B`
  - P4: `←` / `→`
  - Field events and weightlifting take turns. Press `Esc` (or the menu's *Bot turns: skip*) to skip CPU turns; friends' turns always play out.
- **Online private rooms:** one player clicks *Create private room* and shares the code or invite link (`?room=CODE`). Room traffic is relayed through free public MQTT brokers over secure WebSockets (HiveMQ, EMQX, shiftr.io), so it works on mobile data and strict Wi-Fi. No server is needed. Players who lock their phone or switch apps stay in the room: they reconnect and catch up to the current event when they come back.
- **Phones:** on-screen TAP / ACTION buttons appear on touch screens.
- **CPU athletes:** add 0–7 to fill the lanes.

## Run locally
```
python -m http.server 8080
```
Then open http://localhost:8080. Add `?lowgfx` to the URL for a lighter crowd and smaller shadows on weak GPUs.

## Deploy
This is a static site. GitHub Pages works (serve the repo root), and so does Render (`render.yaml` is included).
