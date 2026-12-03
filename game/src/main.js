// main.js — the entry point: canvas setup, the game loop, the state
// machine's wiring (title → countdown → racing → results → game over),
// and the connection between input, world, audio and render. One frame
// is: read input, step the world at fixed 60 Hz steps, paint the frame,
// clear the edge-triggered keys.

import { BEST_KEY, STEP, VIEW_H, VIEW_W } from './config.js';
import {
  EVENT_BEST_LAP, EVENT_CRASH, EVENT_FINISH, EVENT_LAP, EVENT_OVERTAKE,
  STATE_COUNTDOWN, STATE_GAMEOVER, STATE_RACING, STATE_RESULTS, STATE_TITLE,
  createWorld, startChampionship, startRace, stepWorld, toTitle,
} from './world.js';
import { buildScenery, render } from './render.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { buildShotWorld, readShotParams, tickFrozen } from './shots.js';
import * as sfx from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

let best = 0;
try {
  best = Number(localStorage.getItem(BEST_KEY) || 0) || 0;
} catch {
  best = 0;
}
let world = null;
let scenery = null;
let frozen = false;
let paused = false;

// Play-test hook: the CDP driver reads the live state through this, and any
// uncaught page error is recorded here for the test run to report.
window.__raceErrors = [];
window.addEventListener('error', (event) => {
  window.__raceErrors.push(String(event.message || event.error || 'unknown error'));
});
window.__raceDebug = () => {
  if (!world) return { state: 'none' };
  return {
    state: world.state,
    score: world.score,
    round: world.round,
    lap: world.player.lap,
    position: world.player.position,
    credits: world.credits,
    speed: Math.round(world.player.speed),
    progress: Number(world.player.progress.toFixed(3)),
    cars: world.cars.map((c) => ({ name: c.def.name, lap: c.lap, pos: c.position, prog: Number(c.progress.toFixed(3)) })),
    errors: window.__raceErrors.length,
  };
};

function saveBest(value) {
  try {
    localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Private mode or no storage: the best score just lives for the visit.
  }
}

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = VIEW_W * dpr;
  canvas.height = VIEW_H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function setup() {
  resize();
  window.addEventListener('resize', resize);
  const input = createInput(canvas);
  const { shot, seed } = readShotParams();

  if (shot) {
    world = buildShotWorld(shot, seed);
    frozen = shot === 'race' || shot === 'overtake' || shot === 'finish';
    if (!world) world = createWorld(seed);
    if (world.state === STATE_GAMEOVER) best = Math.max(best, world.finalScore);
  } else {
    world = createWorld((Date.now() % 2147483647) | 0);
    world.state = STATE_TITLE;
  }
  scenery = buildScenery(world.track);

  let last = performance.now();
  let accumulator = 0;

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      sfx.setMuted(!sfx.isMuted());
      announce(sfx.isMuted() ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_PAUSE && world.state === STATE_RACING) {
      paused = !paused;
      announce(paused ? 'Paused.' : 'Racing.');
    }
    if (actions & ACTION_CONFIRM) {
      sfx.unlockAudio();
      if (world.state === STATE_TITLE) {
        startChampionship(world);
        sfx.startMusic();
        announce('Round 1. Three laps — finish on the podium.');
      } else if (world.state === STATE_GAMEOVER) {
        toTitle(world);
        startChampionship(world);
        announce('Round 1. Three laps — finish on the podium.');
      }
    }
    if (actions & ACTION_RESTART) {
      if (world.state === STATE_GAMEOVER) {
        toTitle(world);
        startChampionship(world);
      } else if (world.state === STATE_RACING || world.state === STATE_COUNTDOWN || world.state === STATE_RESULTS) {
        startRace(world);
        announce('Restarted the round.');
      }
    }
  }

  function react(events) {
    if (events & EVENT_LAP) {
      sfx.playLap();
      announce(`Lap ${world.player.lap} of 3.`);
    }
    if (events & EVENT_OVERTAKE) sfx.playOvertake();
    if (events & EVENT_CRASH) sfx.playCrash();
    if (events & EVENT_BEST_LAP) announce(`Best lap ${world.bestLapMs} ms.`);
    if (events & EVENT_FINISH) {
      sfx.playFinish(world.finalPosition === 1);
      if (world.finalScore > best) {
        best = world.finalScore;
        saveBest(best);
      }
      announce(world.finalPosition === 1 ? 'Victory!' : `Finished P${world.finalPosition}.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    handleActions();
    if (!frozen && !paused && (world.state === STATE_TITLE || world.state === STATE_COUNTDOWN || world.state === STATE_RACING || world.state === STATE_RESULTS)) {
      accumulator += dt;
      while (accumulator >= STEP) {
        const events = stepWorld(world, input.drive(world.player), STEP);
        react(events);
        accumulator -= STEP;
        if (world.state === STATE_GAMEOVER) break;
      }
    } else if (frozen) {
      tickFrozen(world, dt);
    }
    // The countdown beeps once per light, the engine hum follows speed.
    if (world.state === STATE_COUNTDOWN && world.countdownStep >= 0) {
      const step = world.countdownStep;
      if (step !== frame._lastCount) {
        frame._lastCount = step;
        if (step === 0) sfx.playGo();
        else sfx.playCount(false);
      }
    } else {
      frame._lastCount = -1;
    }
    sfx.setEngine(world.player.speed, world.player.boosting, world.state === STATE_RACING);
    render(ctx, world, scenery, best);
  }

  // Leaving the tab pauses a running race rather than letting rivals go on.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && world.state === STATE_RACING) {
      paused = true;
      announce('Paused.');
    }
  });

  announce('Solstice Sprint. Press Space or click to race.');
  requestAnimationFrame(frame);
}

setup();
