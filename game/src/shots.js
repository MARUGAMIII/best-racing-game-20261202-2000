// shots.js — the screenshot driver. The game reads ?shot=race|start|
// overtake|finish (and &seed=N) and sets itself up in that exact state,
// deterministically, so the maker's screenshots are real renders of the
// game's own code: the title screen over the attract-mode field, a busy
// mid-race pack, an overtake on the straight, and the results screen with
// its final score. A normal visit without the parameter plays the game as
// usual. This is a play-testing aid, not a cheat: nothing here changes
// the rules.

import { VIEW_W, VIEW_H } from './config.js';
import { STATE_RACING, STATE_RESULTS, STATE_TITLE, createWorld, startRace } from './world.js';
import { initProgress } from './cars.js';

export function readShotParams() {
  const q = new URLSearchParams(window.location.search);
  const shot = q.get('shot');
  const seed = Number.parseInt(q.get('seed') || '1', 10) || 1;
  return { shot, seed };
}

/** Build a world already in the requested screenshot state. */
export function buildShotWorld(shot, seed) {
  const world = createWorld(seed);
  const track = world.track;

  if (shot === 'start') {
    // Title over the attract mode: the field circulating, the player mid-pack.
    world.state = STATE_TITLE;
    world.attract = true;
    for (const car of world.cars) {
      car.progress = 0.25 + car.index * 0.06;
      car.trackIndex = Math.floor(car.progress * track.count) % track.count;
      const s = track.samples[car.trackIndex];
      car.x = s.x + s.nx * (car.index % 2 === 0 ? -24 : 24);
      car.y = s.y + s.ny * (car.index % 2 === 0 ? -24 : 24);
      car.heading = Math.atan2(s.ty, s.tx);
      initProgress(car);
    }
    world.score = 0;
    world.displayScore = 0;
    return world;
  }

  if (shot === 'race') {
    // Lap 2, the pack nose-to-tail through the S-curves, the player
    // mid-drift on the inside line, score already ticking.
    startRace(world);
    world.state = STATE_RACING;
    world.raceTime = 61.4;
    world.score = 1840;
    world.displayScore = 1840;
    world.round = 1;
    world.credits = 3;
    world.bestLapMs = 48250;
    world.player.lastLapMs = 49120;
    world.player.lapStart = 12.2;
    const spots = [0.36, 0.372, 0.368, 0.381, 0.364, 0.388];
    const lanes = [0, -22, 20, -8, 26, -30];
    world.cars.forEach((car, i) => {
      car.progress = spots[i];
      car.trackIndex = Math.floor(spots[i] * track.count) % track.count;
      const s = track.samples[car.trackIndex];
      car.x = s.x + s.nx * lanes[i];
      car.y = s.y + s.ny * lanes[i];
      car.heading = Math.atan2(s.ty, s.tx) + (i === 0 ? 0.22 : (i % 2 === 0 ? 0.05 : -0.05));
      car.vx = Math.cos(car.heading) * 470;
      car.vy = Math.sin(car.heading) * 470;
      car.speed = 470;
      car.lap = 2;
      car.nitro = 62;
      initProgress(car);
    });
    world.player.drifting = true;
    world.player.driftTime = 1.1;
    world.banner = 'LAP 2/3';
    world.bannerTimer = 1.4;
    world.state = STATE_RACING;
    world.frozen = true;
    return world;
  }

  if (shot === 'overtake') {
    // The long start straight, flat out: the player slipping past two
    // rivals at 300 km/h, nitro lit, speed lines on the frame.
    startRace(world);
    world.state = STATE_RACING;
    world.raceTime = 24.8;
    world.score = 920;
    world.displayScore = 920;
    world.round = 1;
    world.credits = 3;
    world.bestLapMs = 0;
    const spots = [0.06, 0.058, 0.062, 0.052, 0.048, 0.044];
    const lanes = [-14, 22, -34, 8, -20, 28];
    world.cars.forEach((car, i) => {
      car.progress = spots[i];
      car.trackIndex = Math.floor(spots[i] * track.count) % track.count;
      const s = track.samples[car.trackIndex];
      car.x = s.x + s.nx * lanes[i];
      car.y = s.y + s.ny * lanes[i];
      car.heading = Math.atan2(s.ty, s.tx);
      const v = i === 0 ? 780 : 520;
      car.vx = Math.cos(car.heading) * v;
      car.vy = Math.sin(car.heading) * v;
      car.speed = v;
      car.lap = 1;
      initProgress(car);
    });
    world.player.boosting = true;
    world.player.nitro = 48;
    world.banner = '';
    world.bannerTimer = 0;
    world.frozen = true;
    return world;
  }

  if (shot === 'finish') {
    // The results screen after a won round: the final score, the laps,
    // the credits still full.
    startRace(world);
    world.state = STATE_RESULTS;
    world.raceTime = 152.6;
    world.score = 4860;
    world.displayScore = 4860;
    world.finalScore = 4860;
    world.finalPosition = 1;
    world.round = 1;
    world.credits = 3;
    world.bestLapMs = 47880;
    world.player.lastLapMs = 48110;
    world.player.lap = 3;
    world.overtakes = 7;
    world.drifts = 6.4;
    world.message = 'VICTORY — ROUND CLEAR!';
    world.messageTimer = 6.5;
    world.cars.forEach((car, i) => {
      car.progress = 3 - i * 0.01;
      car.trackIndex = Math.floor((car.progress % 1) * track.count);
      const s = track.samples[car.trackIndex];
      car.x = s.x + s.nx * (i % 2 === 0 ? -20 : 20);
      car.y = s.y + s.ny * (i % 2 === 0 ? -20 : 20);
      car.heading = Math.atan2(s.ty, s.tx);
      car.position = i + 1;
      car.finished = true;
      initProgress(car);
    });
    world.frozen = true;
    return world;
  }

  return null;
}

/** A frozen world still breathes a little: particles drift, the clock runs. */
export function tickFrozen(world, dt) {
  world.time += dt;
  for (const p of world.particles) {
    p.life -= dt * 0.2;
    p.x += p.vx * dt * 0.2;
    p.y += p.vy * dt * 0.2;
    if (p.life <= 0) p.dead = true;
  }
  world.particles = world.particles.filter((p) => !p.dead);
}
