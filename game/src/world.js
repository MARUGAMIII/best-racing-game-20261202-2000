// world.js — the race itself, with no drawing and no browser in it: the
// state machine (title → countdown → racing → results → game over), lap
// and position tracking, the score, and the championship rounds. step()
// advances one fixed step and returns the events that happened, so the
// caller can react (sounds, announcements) without the world knowing
// about screens or sound.

import { AI, CAR, CARS, CREDITS, LAPS, SCORE, STEP } from './config.js';
import { buildTrack } from './track.js';
import { clamp, mulberry32 } from './random.js';
import { collideCars, driveAI, initProgress, makeCar, resetCarToGrid, stepCar } from './cars.js';

export const STATE_TITLE = 'title';
export const STATE_COUNTDOWN = 'countdown';
export const STATE_RACING = 'racing';
export const STATE_RESULTS = 'results';
export const STATE_GAMEOVER = 'gameover';

export const EVENT_LAP = 1;
export const EVENT_OVERTAKE = 2;
export const EVENT_CRASH = 4;
export const EVENT_FINISH = 8;
export const EVENT_BEST_LAP = 16;
export const EVENT_DRIFT = 32;
export const EVENT_NEAR_MISS = 64;

export function createWorld(seed) {
  const rng = mulberry32(seed);
  const track = buildTrack();
  const cars = CARS.map((def, i) => makeCar(def, i, track, rng));
  for (const car of cars) initProgress(car);
  return {
    seed,
    rng,
    track,
    cars,
    player: cars[0],
    state: STATE_TITLE,
    round: 1,
    credits: CREDITS,
    score: 0,
    displayScore: 0,
    time: 0,
    raceTime: 0,
    countdown: 0,
    countdownStep: -1,
    resultsTimer: 0,
    bestLapMs: 0,
    bestLapRound: 0,
    lapsWon: 0,
    racesRun: 0,
    overtakes: 0,
    drifts: 0,
    nearMisses: 0,
    crashes: 0,
    finalPosition: 0,
    finalScore: 0,
    deathCause: '',
    message: '',
    messageTimer: 0,
    banner: '',
    bannerTimer: 0,
    sector: 0,
    particles: [],
    floaters: [],
    cameraX: 0,
    cameraY: 0,
    attract: true,
  };
}

/** The player starts a championship: credits and score reset, round 1. */
export function startChampionship(world) {
  world.round = 1;
  world.credits = CREDITS;
  world.score = 0;
  world.displayScore = 0;
  world.lapsWon = 0;
  world.racesRun = 0;
  world.bestLapMs = 0;
  world.overtakes = 0;
  world.drifts = 0;
  world.nearMisses = 0;
  world.crashes = 0;
  startRace(world);
}

/** Line the cars up and run the countdown lights. */
export function startRace(world) {
  for (const car of world.cars) {
    resetCarToGrid(car, world.track, world.rng);
    initProgress(car);
  }
  world.state = STATE_COUNTDOWN;
  world.countdown = 3.6;
  world.countdownStep = -1;
  world.raceTime = 0;
  world.resultsTimer = 0;
  world.sector = 0;
  world.particles = [];
  world.floaters = [];
  world.banner = `ROUND ${world.round}`;
  world.bannerTimer = 2.2;
  world.message = '';
  world.attract = false;
  const start = world.track.samples[world.track.startIndex];
  world.cameraX = start.x;
  world.cameraY = start.y;
}

function addScore(world, points, x, y, text) {
  world.score += points;
  if (x !== undefined) world.floaters.push({ x, y, text, life: 1.1, max: 1.1 });
}

function burst(world, x, y, color, count, speed, life, size) {
  for (let i = 0; i < count; i++) {
    const a = world.rng() * Math.PI * 2;
    const v = speed * (0.3 + world.rng() * 0.7);
    world.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: life * (0.5 + world.rng() * 0.5), max: life,
      color, size: size * (0.6 + world.rng() * 0.8),
    });
  }
}

/** Rank the cars by race progress; the player is cars[0]. */
function rankCars(world) {
  const order = [...world.cars].sort((a, b) => b.progress - a.progress);
  order.forEach((car, i) => { car.position = i + 1; });
  return order;
}

/** A lap time in milliseconds, formatted m:ss.mmm. */
export function formatLap(ms) {
  if (!ms) return '--:--.---';
  const total = Math.floor(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const rem = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(rem).padStart(3, '0')}`;
}

/** Speed readout: world units per second read as km/h. */
export function kmh(car) {
  return Math.round(Math.abs(car.speed) * 0.62);
}

function stepParticles(world, dt) {
  for (const p of world.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-2.2 * dt);
    p.vy *= Math.exp(-2.2 * dt);
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  for (const f of world.floaters) {
    f.life -= dt;
    f.y -= 26 * dt;
  }
  world.floaters = world.floaters.filter((f) => f.life > 0);
}

/**
 * One fixed step. `drive` is the player's input for this step
 * ({ steer, throttle, brake, nitro }). Returns an event bitmask.
 */
export function stepWorld(world, drive, dt = STEP) {
  let events = 0;
  world.time += dt;
  if (world.bannerTimer > 0) world.bannerTimer -= dt;
  if (world.messageTimer > 0) world.messageTimer -= dt;
  stepParticles(world, dt);
  // The score on screen chases the real one, so it ticks up nicely.
  if (world.displayScore < world.score) {
    world.displayScore = Math.min(world.score, world.displayScore + Math.max(1, Math.ceil((world.score - world.displayScore) * dt * 6)));
  }

  if (world.state === STATE_TITLE) {
    // Attract mode: the rivals circulate on their own behind the title.
    const field = world.cars.map((c) => c.progress);
    for (const car of world.cars) {
      stepCar(car, driveAI(car, world.track, 1, field, dt), world.track, dt, world.time);
    }
    for (let i = 0; i < world.cars.length; i++) {
      for (let j = i + 1; j < world.cars.length; j++) collideCars(world.cars[i], world.cars[j]);
    }
    rankCars(world);
    return events;
  }

  if (world.state === STATE_COUNTDOWN) {
    world.countdown -= dt;
    const step = world.countdown > 2.6 ? 3 : world.countdown > 1.6 ? 2 : world.countdown > 0.6 ? 1 : 0;
    if (step !== world.countdownStep) {
      world.countdownStep = step;
      world.banner = step === 0 ? 'GO!' : String(step);
      world.bannerTimer = 0.9;
    }
    if (world.countdown <= 0) {
      world.state = STATE_RACING;
      world.banner = 'GO!';
      world.bannerTimer = 0.9;
      for (const car of world.cars) car.lapStart = 0;
    }
    return events;
  }

  if (world.state === STATE_RACING || world.state === STATE_RESULTS) {
    world.raceTime += dt;
    const player = world.player;
    const prevPosition = player.position;
    const prevLap = player.lap;
    const prevSector = world.sector;

    const field = world.cars.map((c) => c.progress);
    for (const car of world.cars) {
      if (car.finished) continue;
      const d = car === player ? drive : driveAI(car, world.track, world.round, field, dt);
      stepCar(car, d, world.track, dt, world.time);
      // Rivals show their lap too; the player's lap is set by the lap
      // event below, so its crossing is announced exactly once.
      if (car !== player) car.lap = Math.max(1, Math.min(LAPS, Math.floor(car.progress) + 1));
    }
    // Car-to-car contact: sparks, a speed trade, and a near-miss bonus
    // when a rival is passed at speed with inches to spare.
    for (let i = 0; i < world.cars.length; i++) {
      for (let j = i + 1; j < world.cars.length; j++) {
        const a = world.cars[i];
        const b = world.cars[j];
        const before = Math.hypot(b.x - a.x, b.y - a.y);
        if (collideCars(a, b)) {
          if (a === player || b === player) {
            world.crashes++;
            events |= EVENT_CRASH;
            const other = a === player ? b : a;
            burst(world, (a.x + b.x) / 2, (a.y + b.y) / 2, '#ffd166', 10, 260, 0.5, 3);
            if (before < 60 && Math.abs(a.speed - b.speed) > 120) {
              world.nearMisses++;
              events |= EVENT_NEAR_MISS;
              addScore(world, SCORE.nearMiss, player.x, player.y - 40, `NEAR MISS +${SCORE.nearMiss}`);
            }
          }
        }
      }
    }
    rankCars(world);

    // Drift smoke and drift points for the player.
    if (player.drifting && world.state === STATE_RACING) {
      world.drifts += dt;
      const backX = player.x - Math.cos(player.heading) * 18;
      const backY = player.y - Math.sin(player.heading) * 18;
      if (world.rng() < 0.6) {
        world.particles.push({
          x: backX + (world.rng() - 0.5) * 14, y: backY + (world.rng() - 0.5) * 14,
          vx: (world.rng() - 0.5) * 30, vy: (world.rng() - 0.5) * 30,
          life: 0.7, max: 0.7, color: '#cfd6dd', size: 5,
        });
      }
      if (player.driftTime > 0.8 && Math.floor(player.driftTime * 2) !== Math.floor((player.driftTime - dt) * 2)) {
        addScore(world, SCORE.driftPerSecond / 2, player.x, player.y - 44, 'DRIFT');
        events |= EVENT_DRIFT;
      }
    }

    // Sectors: a tenth of a lap each, for the steady tick of points.
    const sector = Math.floor(((player.progress % 1) + 1) % 1 * 10);
    if (sector !== prevSector && world.state === STATE_RACING) {
      world.sector = sector;
      addScore(world, SCORE.sector, player.x, player.y - 44, `+${SCORE.sector}`);
    }

    // Laps: progress is laps completed since the start line.
    const lapNow = Math.min(LAPS, Math.floor(player.progress) + 1);
    if (lapNow > prevLap && world.state === STATE_RACING) {
      player.lap = lapNow;
      const lapMs = (world.raceTime - player.lapStart) * 1000;
      player.lapStart = world.raceTime;
      player.lastLapMs = lapMs;
      if (!world.bestLapMs || lapMs < world.bestLapMs) {
        world.bestLapMs = lapMs;
        world.bestLapRound = world.round;
        events |= EVENT_BEST_LAP;
        addScore(world, SCORE.bestLap, player.x, player.y - 44, `BEST LAP +${SCORE.bestLap}`);
      }
      addScore(world, SCORE.lap, player.x, player.y - 44, `LAP ${lapNow} +${SCORE.lap}`);
      world.banner = lapNow > LAPS ? 'FINISH' : `LAP ${lapNow}/${LAPS}`;
      world.bannerTimer = 1.6;
      events |= EVENT_LAP;
    }

    // Overtakes: the player's position improving.
    if (player.position < prevPosition && world.state === STATE_RACING) {
      world.overtakes++;
      events |= EVENT_OVERTAKE;
      addScore(world, SCORE.overtake, player.x, player.y - 44, `P${player.position} +${SCORE.overtake}`);
    }

    // The finish: the player crosses after LAPS laps; rivals keep their
    // progress as it stands, and the results screen settles the order.
    if (player.progress >= LAPS && !player.finished) {
      player.finished = true;
      player.finishMs = world.raceTime * 1000;
      events |= EVENT_FINISH;
      finishRace(world);
    }
    // A rival finishing first cannot happen before the player in this
    // build: the race is decided when the player crosses.
    for (const car of world.cars) {
      if (car !== player && car.progress >= LAPS && !car.finished) {
        car.finished = true;
        car.finishMs = world.raceTime * 1000;
      }
    }

    if (world.state === STATE_RESULTS) {
      world.resultsTimer += dt;
      // The results linger, then the next round or the game-over screen.
      if (world.resultsTimer > 6.5) {
        if (world.finalPosition <= 3) {
          world.round++;
          world.lapsWon++;
          startRace(world);
        } else if (world.credits > 0) {
          startRace(world);
        } else {
          endGame(world);
        }
      }
    }
    return events;
  }

  return events;
}

/** Settle a finished race: points, credits, and the results screen. */
function finishRace(world) {
  const player = world.player;
  world.racesRun++;
  rankCars(world);
  world.finalPosition = player.position;
  let bonus = SCORE.finish;
  if (player.position === 1) bonus += SCORE.win;
  else if (player.position <= 3) bonus += SCORE.podium;
  addScore(world, bonus, player.x, player.y - 60, `P${player.position} +${bonus}`);
  if (player.position <= 3) {
    world.message = player.position === 1 ? 'VICTORY — ROUND CLEAR!' : `PODIUM — P${player.position}!`;
  } else {
    world.credits--;
    world.message = world.credits > 0
      ? `P${player.position} — NO PODIUM. 1 CREDIT SPENT.`
      : `P${player.position} — NO PODIUM. NO CREDITS LEFT.`;
  }
  world.messageTimer = 6.5;
  world.banner = player.position === 1 ? '🏁 VICTORY' : `FINISH — P${player.position}`;
  world.bannerTimer = 2.4;
  world.state = STATE_RESULTS;
  world.resultsTimer = 0;
  world.finalScore = world.score;
  burst(world, player.x, player.y, '#ffc93c', 40, 380, 1.0, 4);
  burst(world, player.x, player.y, '#ffffff', 24, 300, 0.8, 3);
}

/** The championship is over: the game-over screen with the final score. */
function endGame(world) {
  world.state = STATE_GAMEOVER;
  world.finalScore = world.score;
  world.finalPosition = world.player.position;
  world.deathCause = world.credits <= 0
    ? 'Out of credits — the championship ends here.'
    : 'Championship complete.';
  world.displayScore = world.score;
}

/** Back to the title from game over, keeping the best score. */
export function toTitle(world) {
  world.state = STATE_TITLE;
  world.attract = true;
  world.score = 0;
  world.displayScore = 0;
  world.credits = CREDITS;
  world.round = 1;
  for (const car of world.cars) {
    resetCarToGrid(car, world.track, world.rng);
    initProgress(car);
  }
  rankCars(world);
}
