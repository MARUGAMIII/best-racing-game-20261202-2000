// cars.js — the cars themselves: a player's arcade physics (velocity
// vector with a grippy forward axis and a loose sideways one, so hard
// steering at speed breaks into a drift) and the AI drivers, who chase a
// point up the road, brake for bends and rubber-band to keep the field
// close for a whole race.

import { AI, CAR, TRACK } from './config.js';
import { clamp, wrapAngle } from './random.js';
import { bendAhead, nearestSample, sampleAhead } from './track.js';

/** Place a car on the grid: two rows of three, behind the start line. */
export function makeCar(def, index, track, rng) {
  const start = track.samples[track.startIndex];
  const row = Math.floor(index / 2);
  const side = index % 2 === 0 ? -1 : 1;
  const back = 46 + row * 52;
  const lateral = side * 26;
  const x = start.x - start.tx * back + start.nx * lateral;
  const y = start.y - start.ty * back + start.ny * lateral;
  return {
    def,
    index,
    x,
    y,
    heading: Math.atan2(start.ty, start.tx),
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    throttle: 0,
    nitro: CAR.nitroMax,
    boosting: false,
    drifting: false,
    driftTime: 0,
    trackIndex: track.startIndex,
    lateral: 0,
    offTrack: false,
    progress: -back / track.length,
    lap: 1,
    lapStart: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    finished: false,
    finishMs: 0,
    position: index + 1,
    overtook: 0,
    // AI state: a preferred lane and a little wobble so rivals differ.
    lane: (rng() - 0.5) * 2 * AI.laneSpread,
    wobble: rng() * Math.PI * 2,
    wobbleSpeed: 0.4 + rng() * 0.5,
    targetSpeed: 0,
    spin: 0,
    sparkTimer: 0,
  };
}

/** Reset a car to the grid for a new round, keeping its championship form. */
export function resetCarToGrid(car, track, rng) {
  const fresh = makeCar(car.def, car.index, track, rng);
  car.x = fresh.x;
  car.y = fresh.y;
  car.heading = fresh.heading;
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
  car.nitro = CAR.nitroMax;
  car.boosting = false;
  car.drifting = false;
  car.driftTime = 0;
  car.trackIndex = fresh.trackIndex;
  car.lateral = 0;
  car.offTrack = false;
  car.progress = fresh.progress;
  car.lap = 1;
  car.finished = false;
  car.finishMs = 0;
  car.position = car.index + 1;
  car.lane = fresh.lane;
}

/**
 * One physics step for any car. `drive` is { steer (-1..1), throttle
 * (0..1), brake (0..1), nitro (bool) }. The velocity is split into forward
 * and sideways parts every step: forward grips, sideways slides, and
 * sliding is what a drift is.
 */
export function stepCar(car, drive, track, dt, time) {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const px = -fy;
  const py = fx;
  let vf = car.vx * fx + car.vy * fy;
  let vl = car.vx * px + car.vy * py;

  const wantNitro = drive.nitro && car.nitro > 0 && drive.throttle > 0.2 && vf > 60;
  car.boosting = wantNitro;
  if (wantNitro) car.nitro = Math.max(0, car.nitro - CAR.nitroDrain * dt);
  else car.nitro = Math.min(CAR.nitroMax, car.nitro + CAR.nitroRefill * dt);

  const top = CAR.maxSpeed * (wantNitro ? CAR.nitroBoost : 1);
  if (drive.throttle > 0) vf += CAR.accel * (wantNitro ? 1.5 : 1) * drive.throttle * dt;
  if (drive.brake > 0) {
    if (vf > 30) vf -= CAR.brake * drive.brake * dt;
    else vf -= CAR.accel * 0.7 * drive.brake * dt; // reverse
  }
  // Drag and rolling resistance, heavier off the asphalt.
  const near = nearestSample(track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.lateral = near.lateral;
  car.offTrack = Math.abs(near.lateral) > TRACK.halfWidth;
  const drag = car.offTrack ? 1.9 : 0.55;
  vf -= vf * drag * dt * 0.35;
  if (car.offTrack) vf = Math.min(vf, CAR.maxSpeed * CAR.grassDrag + 40);
  vf = clamp(vf, -CAR.maxReverse, top);

  // Steering: sharper at low speed, lazier flat out; a drift loosens the rear.
  const steerInput = clamp(drive.steer, -1, 1);
  car.steer = steerInput;
  const speedFactor = clamp(Math.abs(vf) / 170, 0, 1) * (1 - Math.abs(vf) / top * 0.42);
  const turnRate = steerInput * 2.7 * speedFactor * (vf < 0 ? -1 : 1);
  car.heading += turnRate * dt;

  // A drift starts when the wheel is hard over at speed, and lasts while
  // the car keeps sliding sideways.
  const sliding = Math.abs(vl) > 55;
  car.drifting = Math.abs(steerInput) > 0.72 && Math.abs(vf) > 300 && (sliding || car.drifting);
  if (car.drifting) car.driftTime += dt;
  else car.driftTime = 0;
  const lateralGrip = car.drifting ? 1.4 : 9.0;
  vl *= Math.exp(-lateralGrip * dt);
  // A drift scrubs a little speed, a scrape against the kerb more.
  if (car.drifting) vf -= vf * 0.06 * dt;

  const nfx = Math.cos(car.heading);
  const nfy = Math.sin(car.heading);
  const npx = -nfy;
  const npy = nfx;
  car.vx = nfx * vf + npx * vl;
  car.vy = nfy * vf + npy * vl;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Too far off the road and the marshals push the car back: a soft wall.
  // Only the velocity pointing out of the track is killed, so the car
  // slides along the wall instead of stopping dead against it.
  const far = TRACK.halfWidth + TRACK.shoulder;
  if (Math.abs(car.lateral) > far) {
    const s = track.samples[car.trackIndex];
    const pull = Math.abs(car.lateral) - far;
    const sign = car.lateral > 0 ? 1 : -1;
    car.x -= s.nx * sign * pull;
    car.y -= s.ny * sign * pull;
    const outward = (car.vx * s.nx + car.vy * s.ny) * sign;
    if (outward > 0) {
      car.vx -= s.nx * sign * outward * 1.2;
      car.vy -= s.ny * sign * outward * 1.2;
    }
    car.sparkTimer = 0.25;
  }

  // Race progress: the spline index, advanced only by small steps so a
  // shortcut across the grass can never jump a lap.
  const rawDelta = car.trackIndex - car._prevIndex;
  let delta = rawDelta;
  if (delta > track.count / 2) delta -= track.count;
  if (delta < -track.count / 2) delta += track.count;
  delta = clamp(delta, -3, 3);
  car._prevIndex = car.trackIndex;
  car.progress += delta / track.count;
  if (car.sparkTimer > 0) car.sparkTimer -= dt;
  car.wobble += car.wobbleSpeed * dt;
}

/** Initialise the per-car previous-index bookkeeping. */
export function initProgress(car) {
  car._prevIndex = car.trackIndex;
}

/**
 * The AI driver: aim at a point up the road (its lane, wobbling a little),
 * brake for the bend ahead, and rubber-band so the field stays close.
 * Returns a drive object shaped like the player's.
 */
export function driveAI(car, track, round, fieldProgress, dt) {
  const look = sampleAhead(track, car.trackIndex, AI.lookahead);
  const lane = car.lane + Math.sin(car.wobble) * 8;
  const tx = look.x + look.nx * lane;
  const ty = look.y + look.ny * lane;
  const wantHeading = Math.atan2(ty - car.y, tx - car.x);
  const headingError = wrapAngle(wantHeading - car.heading);
  const steer = clamp(headingError * 2.4, -1, 1);

  // Brake for the bend: the sharper the road ahead, the slower the target.
  const bend = Math.abs(bendAhead(track, car.trackIndex, AI.lookahead + 10));
  let target = CAR.maxSpeed * (AI.basePace + AI.pacePerRound * (round - 1));
  target *= 1 / (1 + bend * AI.cornerCaution / 100);
  target = Math.max(150, target);

  // Rubber-band: behind the leader the car finds pace, ahead it eases off.
  const leader = Math.max(...fieldProgress);
  const behind = leader - car.progress;
  if (behind > 0.02) target *= 1 + Math.min(AI.catchup, behind * 1.2);
  else if (behind < -0.02) target *= 1 - AI.easeOff;
  car.targetSpeed = target;

  const speed = Math.hypot(car.vx, car.vy);
  const throttle = speed < target ? 1 : 0;
  const brake = speed > target * 1.08 ? 0.9 : 0;
  return { steer, throttle, brake, nitro: false };
}

/**
 * Two cars touching: push them apart and trade a little speed along the
 * impact line. Returns true when a bump happened this step.
 */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = CAR.collisionRadius * 2;
  if (dist >= min || dist === 0) return false;
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (min - dist) / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const relVx = b.vx - a.vx;
  const relVy = b.vy - a.vy;
  const closing = relVx * nx + relVy * ny;
  if (closing < 0) {
    const impulse = -closing * 0.55;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    a.sparkTimer = 0.3;
    b.sparkTimer = 0.3;
  }
  return true;
}
