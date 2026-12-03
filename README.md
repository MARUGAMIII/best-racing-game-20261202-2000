# SOLSTICE SPRINT

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/MARUGAMIII/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/MARUGAMIII/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A top-down circuit racing game for the make.fun "Make the best racing game" bounty
(`best-racing-game-20261202-2000`).

Drive **SOL** (car #7, sun-yellow) around the Solstice Circuit — a sunset
coastal loop with a hairpin, an S-curve section and a long start straight —
against five rivals: CRIMSON, AZURE, JADE, VIOLET and EMBER. Three laps,
one podium, three credits.

## How to play

| Input | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| Space (hold) | Nitro boost |
| Mouse (hold) | Accelerate, steer toward the pointer |
| P | Pause |
| M | Mute |
| R | Restart the round |

- **Score** is big at the top centre; **round**, **lap** and **position**
  at the top left; **credits** (¢) at the top right; **speed** and the
  **nitro meter** at the bottom right. The **minimap** shows the whole
  circuit and every car on it.
- Overtakes, drifts, near misses, sectors and laps all pay points. A best
  lap pays a bonus. Finishing 1st pays $500 points, a podium $250.
- Finish outside the podium and one credit is spent; at zero credits the
  championship ends and the game-over screen shows the final score. Win a
  round and the next one is faster.
- Brake early for the hairpin: the chevron boards mark the sharp corners.
  Grass slows the car hard, and the tyre stacks are not soft.

## Run it

```sh
node serve.ts        # serves game/ at http://localhost:8080
```

Open `game/index.html` in desktop Chrome. No build step, no network
request: all art is drawn on canvas and all sound is synthesised with
WebAudio. Screenshots in `screenshots/` are real renders of the game's own
code (`shots.json` lists the `?shot=` states that stage them).

## Files

| File | Job |
| --- | --- |
| `game/src/config.js` | Tuning, colours, the circuit points, the six cars |
| `game/src/random.js` | Seeded RNG and small math helpers |
| `game/src/track.js` | The circuit spline, nearest-point and bend queries |
| `game/src/cars.js` | Car physics, drift, AI drivers, car-to-car contact |
| `game/src/world.js` | Race state machine, laps, positions, score, credits |
| `game/src/render.js` | Canvas drawing: track, scenery, cars, HUD, screens |
| `game/src/input.js` | Keyboard and mouse |
| `game/src/audio.js` | Synthesised engine, skids, beeps, music |
| `game/src/shots.js` | Deterministic screenshot states (`?shot=`) |
| `game/src/main.js` | Entry point: loop, wiring, play-test hook |
| `main.ts` | The hand-in program: copies game/ + screenshots/ to /output and writes the dossier |
