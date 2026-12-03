// render.js — every pixel: the circuit and its scenery, the cars, the
// particles, and the interface (score, lap, position, speed, credits,
// minimap), plus the title, countdown, results and game-over screens.
// The camera follows the player's car with a look-ahead, so speed reads
// in the frame; the minimap keeps the whole circuit shape in view.

import { CAR, CARS, FONT, LAPS, PALETTE, VIEW_H, VIEW_W } from './config.js';
import { STATE_COUNTDOWN, STATE_GAMEOVER, STATE_RACING, STATE_RESULTS, STATE_TITLE, formatLap, kmh } from './world.js';
import { bendAhead, nearestSample } from './track.js';
import { clamp, lerp, mulberry32 } from './random.js';

const ZOOM = 0.72;

/** Scenery placed once, deterministically, from the track's own seed. */
export function buildScenery(track) {
  const rng = mulberry32(20261202);
  const trees = [];
  const tires = [];
  const chevrons = [];
  const distToTrack = (x, y) => {
    let best = Infinity;
    for (const s of track.samples) {
      const d = (x - s.x) ** 2 + (y - s.y) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };
  // Trees: scattered on the grass, clear of the asphalt and the pond.
  let guard = 0;
  while (trees.length < 46 && guard++ < 800) {
    const x = track.bounds.minX - 80 + rng() * (track.bounds.w + 160);
    const y = track.bounds.minY - 80 + rng() * (track.bounds.h + 160);
    if (distToTrack(x, y) < 130) continue;
    if (Math.hypot(x - 1500, y - 900) < 260) continue; // the pond
    trees.push({ x, y, r: 16 + rng() * 14, shade: rng() });
  }
  // Tyre stacks guard the outside of the sharpest corners.
  for (let i = 0; i < track.count; i += 6) {
    const bend = bendAhead(track, i, 24);
    if (Math.abs(bend) > 0.34) {
      const s = track.samples[i];
      const side = bend > 0 ? -1 : 1; // outside of the corner
      const ox = s.x + s.nx * side * 92;
      const oy = s.y + s.ny * side * 92;
      if (distToTrack(ox, oy) > 90) tires.push({ x: ox, y: oy });
      chevrons.push({ x: s.x + s.nx * side * 84, y: s.y + s.ny * side * 84, angle: Math.atan2(s.ty, s.tx), flip: side });
    }
  }
  return { trees, tires, chevrons };
}

function trackPath(ctx, track) {
  ctx.beginPath();
  const s0 = track.samples[0];
  ctx.moveTo(s0.x, s0.y);
  for (let i = 1; i < track.count; i++) ctx.lineTo(track.samples[i].x, track.samples[i].y);
  ctx.closePath();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawTree(ctx, t) {
  ctx.fillStyle = t.shade > 0.5 ? PALETTE.tree : PALETTE.treeDark;
  ctx.beginPath();
  ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.55, 0, Math.PI * 2);
  ctx.fill();
}

function drawCar(ctx, car, isPlayer, time) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  const def = car.def;
  // Nitro flame behind the car.
  if (car.boosting) {
    ctx.fillStyle = Math.sin(time * 40) > 0 ? '#ff9a3d' : '#ffd166';
    ctx.beginPath();
    ctx.moveTo(-CAR.halfLength - 2, -7);
    ctx.lineTo(-CAR.halfLength - 16 - Math.random() * 8, 0);
    ctx.lineTo(-CAR.halfLength - 2, 7);
    ctx.closePath();
    ctx.fill();
  }
  // Wheels.
  ctx.fillStyle = '#14171c';
  for (const [wx, wy] of [[-14, -12], [12, -12], [-14, 12], [12, 12]]) {
    roundRect(ctx, wx - 6, wy - 3, 12, 6, 2);
    ctx.fill();
  }
  // Body: nose, cockpit, rear wing — a silhouette per car.
  ctx.fillStyle = def.color;
  roundRect(ctx, -CAR.halfLength, -CAR.halfWidth, CAR.halfLength * 2, CAR.halfWidth * 2, 8);
  ctx.fill();
  ctx.fillStyle = def.dark;
  ctx.fillRect(-CAR.halfLength - 2, -CAR.halfWidth - 2, 7, CAR.halfWidth * 2 + 4); // rear wing
  ctx.fillStyle = '#1c2733';
  ctx.beginPath();
  ctx.ellipse(2, 0, 9, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = def.dark;
  ctx.beginPath();
  ctx.moveTo(CAR.halfLength - 2, -7);
  ctx.lineTo(CAR.halfLength + 6, 0);
  ctx.lineTo(CAR.halfLength - 2, 7);
  ctx.closePath();
  ctx.fill();
  // Number on the nose, and a gold ring for the player.
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(def.number), 8, 0);
  if (isPlayer) {
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2.5;
    roundRect(ctx, -CAR.halfLength - 3, -CAR.halfWidth - 3, CAR.halfLength * 2 + 6, CAR.halfWidth * 2 + 6, 10);
    ctx.stroke();
  }
  // A bump flashes sparks.
  if (car.sparkTimer > 0) {
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + time * 9;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 20);
      ctx.lineTo(Math.cos(a) * 30, Math.sin(a) * 30);
      ctx.stroke();
    }
  }
  ctx.restore();
  // Name tag above rivals, so the field reads at a glance.
  if (!isPlayer) {
    ctx.fillStyle = 'rgba(12,16,22,0.7)';
    ctx.font = `bold 10px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const w = ctx.measureText(def.name).width + 10;
    roundRect(ctx, car.x - w / 2, car.y - 34, w, 14, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(def.name, car.x, car.y - 21);
  }
}

function drawMinimap(ctx, world, x, y, w, h) {
  const b = world.track.bounds;
  const scale = Math.min(w / (b.w + 120), h / (b.h + 120));
  const ox = x + (w - b.w * scale) / 2 - b.minX * scale + 60 * scale;
  const oy = y + (h - b.h * scale) / 2 - b.minY * scale + 60 * scale;
  ctx.save();
  ctx.fillStyle = 'rgba(12,16,22,0.78)';
  roundRect(ctx, x - 6, y - 6, w + 12, h + 12, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  world.track.samples.forEach((s, i) => {
    const px = ox + s.x * scale;
    const py = oy + s.y * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = '#8b93a3';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = '#f5f0dc';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Start line tick.
  const s0 = world.track.samples[0];
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ox + s0.x * scale - s0.nx * 5, oy + s0.y * scale - s0.ny * 5);
  ctx.lineTo(ox + s0.x * scale + s0.nx * 5, oy + s0.y * scale + s0.ny * 5);
  ctx.stroke();
  // The cars, the player gold and larger.
  for (const car of world.cars) {
    const px = ox + car.x * scale;
    const py = oy + car.y * scale;
    ctx.fillStyle = car === world.player ? PALETTE.gold : car.def.color;
    ctx.beginPath();
    ctx.arc(px, py, car === world.player ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car === world.player) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawHud(ctx, world) {
  const player = world.player;
  ctx.textBaseline = 'alphabetic';
  // Top-left: round, lap, position.
  panel(ctx, 14, 12, 250, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `bold 17px ${FONT}`;
  ctx.fillText(`ROUND ${world.round}`, 28, 36);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText(`LAP ${Math.min(player.lap, LAPS)}/${LAPS}`, 28, 62);
  ctx.fillStyle = player.position === 1 ? PALETTE.gold : PALETTE.text;
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText(`P${player.position}/6`, 28, 90);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `13px ${FONT}`;
  ctx.fillText(`TIME ${formatLap(world.raceTime * 1000)}`, 150, 36);
  ctx.fillText(`BEST ${formatLap(world.bestLapMs)}`, 150, 62);
  ctx.fillText(`LAST ${formatLap(player.lastLapMs)}`, 150, 90);

  // Top-centre: the score, big.
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText('SCORE', VIEW_W / 2, 30);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText(String(Math.floor(world.displayScore)).padStart(6, '0'), VIEW_W / 2, 64);

  // Top-right: credits, then the minimap below.
  panel(ctx, VIEW_W - 264, 12, 250, 40);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillText('CREDITS', VIEW_W - 250, 38);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < world.credits ? PALETTE.gold : 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.arc(VIEW_W - 158 + i * 26, 32, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#14171c';
    ctx.font = `bold 10px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('¢', VIEW_W - 158 + i * 26, 36);
  }
  // (The panel is only as wide as the label and the three credit coins.)
  drawMinimap(ctx, world, VIEW_W - 244, 62, 220, 138);

  // Bottom-right: speed and nitro.
  panel(ctx, VIEW_W - 264, VIEW_H - 96, 250, 82);
  ctx.textAlign = 'right';
  ctx.fillStyle = player.boosting ? '#ff9a3d' : PALETTE.speed;
  ctx.font = `bold 44px ${FONT}`;
  ctx.fillText(String(kmh(player)), VIEW_W - 96, VIEW_H - 36);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText('km/h', VIEW_W - 28, VIEW_H - 36);
  ctx.textAlign = 'left';
  ctx.fillStyle = player.offTrack ? PALETTE.danger : PALETTE.muted;
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillText(player.boosting ? 'NITRO!' : player.offTrack ? 'OFF TRACK' : player.drifting ? 'DRIFT!' : 'GRIP', VIEW_W - 250, VIEW_H - 66);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, VIEW_W - 250, VIEW_H - 56, 120, 10, 5);
  ctx.fill();
  ctx.fillStyle = player.nitro > 25 ? '#ff9a3d' : PALETTE.danger;
  roundRect(ctx, VIEW_W - 250, VIEW_H - 56, 120 * (player.nitro / 100), 10, 5);
  ctx.fill();
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `11px ${FONT}`;
  ctx.fillText('SPACE = NITRO', VIEW_W - 250, VIEW_H - 26);

  // Bottom-left: the controls, quiet and out of the way — not on the title
  // screen, which lists them already.
  if (world.state !== STATE_TITLE) {
    ctx.fillStyle = 'rgba(12,16,22,0.6)';
    ctx.font = `12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('W accelerate - S brake - A/D steer - SPACE nitro - P pause - M mute', 16, VIEW_H - 16);
  }

  // Centre banner (GO!, LAP 2/3, VICTORY...).
  if (world.bannerTimer > 0 && world.banner) {
    const alpha = clamp(world.bannerTimer / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.font = `bold 54px ${FONT}`;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(world.banner, VIEW_W / 2 + 3, VIEW_H / 2 - 130 + 3);
    ctx.fillStyle = world.banner === 'GO!' ? PALETTE.speed : PALETTE.gold;
    ctx.fillText(world.banner, VIEW_W / 2, VIEW_H / 2 - 130);
    ctx.restore();
  }
  // Floating score popups are drawn in world space; the message line here.
  if (world.messageTimer > 0 && world.message) {
    ctx.textAlign = 'center';
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(world.message, VIEW_W / 2, VIEW_H - 118);
  }
}

function drawTitle(ctx, world, best) {
  ctx.fillStyle = 'rgba(10, 14, 20, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `bold 76px ${FONT}`;
  ctx.fillText('SOLSTICE SPRINT', VIEW_W / 2, 210);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillText('Six cars. Three laps. One sunset circuit.', VIEW_W / 2, 252);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `17px ${FONT}`;
  ctx.fillText('Out-brake the field into the hairpin, drift the S-curves, save your nitro for the straight.', VIEW_W / 2, 284);
  const pulse = 0.65 + 0.35 * Math.sin(world.time * 3);
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillText('PRESS SPACE OR CLICK TO RACE', VIEW_W / 2, 360);
  ctx.restore();
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `16px ${FONT}`;
  ctx.fillText('W accelerate    S brake & reverse    A / D steer    SPACE nitro    P pause    M mute', VIEW_W / 2, 420);
  ctx.fillText('Mouse: hold to accelerate, steer toward the pointer. Finish on the podium to keep your credits.', VIEW_W / 2, 448);
  if (best > 0) {
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillText(`BEST SCORE  ${best.toLocaleString('en-US')}`, VIEW_W / 2, 500);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.font = `13px ${FONT}`;
  ctx.fillText('An original game — code, art and sound made for this bounty. No real cars, tracks or names.', VIEW_W / 2, VIEW_H - 18);
}

function drawCountdown(ctx, world) {
  const step = world.countdownStep;
  ctx.textAlign = 'center';
  // The start lights.
  const cx = VIEW_W / 2;
  const cy = 200;
  for (let i = 0; i < 3; i++) {
    const lit = step >= 0 && step <= 3 && (3 - step) > i;
    ctx.fillStyle = '#1c2733';
    ctx.beginPath();
    ctx.arc(cx - 70 + i * 70, cy, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255,59,48,0.25)';
    ctx.beginPath();
    ctx.arc(cx - 70 + i * 70, cy, 24, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 64px ${FONT}`;
  const label = step === 0 ? 'GO!' : step > 0 ? String(step) : 'READY';
  ctx.fillText(label, VIEW_W / 2, 320);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `17px ${FONT}`;
  ctx.fillText('Hold ↑ to launch — the lights decide the start.', VIEW_W / 2, 356);
}

function drawResults(ctx, world) {
  ctx.fillStyle = 'rgba(10, 14, 20, 0.6)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 300, 120, 600, 400);
  ctx.textAlign = 'center';
  ctx.fillStyle = world.finalPosition === 1 ? PALETTE.gold : PALETTE.text;
  ctx.font = `bold 46px ${FONT}`;
  ctx.fillText(world.finalPosition === 1 ? '🏁 VICTORY!' : `FINISH — P${world.finalPosition}`, VIEW_W / 2, 190);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `18px ${FONT}`;
  ctx.fillText(`Round ${world.round} · ${LAPS} laps · Solstice Circuit`, VIEW_W / 2, 224);
  const rows = [
    ['SCORE', String(Math.floor(world.score)).padStart(6, '0')],
    ['BEST LAP', formatLap(world.bestLapMs)],
    ['LAST LAP', formatLap(world.player.lastLapMs)],
    ['OVERTAKES', String(world.overtakes)],
    ['DRIFT TIME', `${world.drifts.toFixed(1)}s`],
    ['CREDITS LEFT', String(world.credits)],
  ];
  ctx.font = `bold 20px ${FONT}`;
  rows.forEach(([label, value], i) => {
    const y = 268 + i * 34;
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(label, VIEW_W / 2 - 20, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(value, VIEW_W / 2 + 20, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillText(
    world.finalPosition <= 3 ? 'Next round — the field gets faster.' : world.credits > 0 ? 'Same round again — a credit is spent.' : 'No credits left.',
    VIEW_W / 2, 490,
  );
}

function drawGameOver(ctx, world, best) {
  ctx.fillStyle = 'rgba(10, 14, 20, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 300, 130, 600, 380);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.danger;
  ctx.font = `bold 44px ${FONT}`;
  ctx.fillText('GAME OVER', VIEW_W / 2, 200);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `17px ${FONT}`;
  ctx.fillText(world.deathCause, VIEW_W / 2, 232);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillText('FINAL SCORE', VIEW_W / 2, 290);
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `bold 54px ${FONT}`;
  ctx.fillText(String(Math.floor(world.finalScore)).padStart(6, '0'), VIEW_W / 2, 348);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `17px ${FONT}`;
  ctx.fillText(`Best score ${Math.max(best, world.finalScore).toLocaleString('en-US')}  ·  Rounds won ${world.lapsWon}  ·  Overtakes ${world.overtakes}`, VIEW_W / 2, 392);
  const pulse = 0.65 + 0.35 * Math.sin(world.time * 3);
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillText('PRESS R OR CLICK TO RACE AGAIN', VIEW_W / 2, 452);
  ctx.restore();
}

/** The whole frame: world space through the camera, then the interface. */
export function render(ctx, world, scenery, best) {
  const player = world.player;
  // Camera: follow the player with a look-ahead along its velocity, and
  // clamp it so the view never leaves the circuit's neighbourhood.
  const lookX = player.x + player.vx * 0.28;
  const lookY = player.y + player.vy * 0.28;
  const camX = clamp(lookX, VIEW_W / 2 / ZOOM - 160, world.track.bounds.maxX + 160 - VIEW_W / 2 / ZOOM);
  const camY = clamp(lookY, VIEW_H / 2 / ZOOM - 160, world.track.bounds.maxY + 160 - VIEW_H / 2 / ZOOM);

  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(ZOOM, ZOOM);
  ctx.translate(-camX, -camY);

  // Grass mowing stripes, for speed to read against.
  ctx.fillStyle = PALETTE.grassDark;
  const b = world.track.bounds;
  for (let x = b.minX - 200; x < b.maxX + 200; x += 160) {
    ctx.fillRect(x, b.minY - 200, 80, b.h + 400);
  }
  // The pond inside the loop, ringed with sand.
  ctx.fillStyle = PALETTE.sand;
  ctx.beginPath();
  ctx.ellipse(1500, 900, 260, 170, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.water;
  ctx.beginPath();
  ctx.ellipse(1500, 900, 225, 140, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(1500, 900, 190, 112, 0.3, 0.4, 1.4);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(1500, 900, 150, 88, 0.3, 2.4, 3.6);
  ctx.stroke();

  // The track: kerb, asphalt, edge lines, centre dashes.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash([26, 26]);
  trackPath(ctx, world.track);
  ctx.strokeStyle = PALETTE.kerbRed;
  ctx.lineWidth = 62 * 2 + 12;
  ctx.stroke();
  ctx.setLineDash([26, 26]);
  ctx.lineDashOffset = 26;
  trackPath(ctx, world.track);
  ctx.strokeStyle = PALETTE.kerbWhite;
  ctx.lineWidth = 62 * 2 + 12;
  ctx.stroke();
  ctx.setLineDash([]);
  trackPath(ctx, world.track);
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = 62 * 2;
  ctx.stroke();
  trackPath(ctx, world.track);
  ctx.strokeStyle = PALETTE.asphaltEdge;
  ctx.lineWidth = 62 * 2 - 8;
  ctx.stroke();
  ctx.setLineDash([34, 30]);
  trackPath(ctx, world.track);
  ctx.strokeStyle = 'rgba(245,240,220,0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);

  // The start/finish line: a chequered band across the asphalt.
  const s0 = world.track.samples[0];
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(Math.atan2(s0.ty, s0.tx));
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#11141b' : '#f5f0dc';
      ctx.fillRect(-8 + row * 8, -62 + col * 15.5, 8, 15.5);
    }
  }
  ctx.restore();

  // Chevron boards on the sharp corners.
  for (const c of scenery.chevrons) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.angle + (c.flip > 0 ? Math.PI : 0));
    ctx.fillStyle = '#ffd166';
    roundRect(ctx, -22, -12, 44, 24, 4);
    ctx.fill();
    ctx.strokeStyle = '#11141b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-12, -7);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-12, 7);
    ctx.moveTo(0, -7);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 7);
    ctx.moveTo(12, -7);
    ctx.lineTo(20, 0);
    ctx.lineTo(12, 7);
    ctx.stroke();
    ctx.restore();
  }

  // Grandstand along the start straight, outside the loop.
  ctx.save();
  ctx.translate(760, 1640);
  ctx.fillStyle = PALETTE.grandstand;
  roundRect(ctx, -190, -26, 380, 52, 6);
  ctx.fill();
  ctx.fillStyle = PALETTE.grandstandRoof;
  roundRect(ctx, -190, -34, 380, 16, 6);
  ctx.fill();
  ctx.fillStyle = '#f2ede2';
  for (let i = 0; i < 24; i++) {
    ctx.fillRect(-178 + (i % 12) * 30, -20 + Math.floor(i / 12) * 22, 8, 10);
  }
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('SOLSTICE GRANDSTAND', 0, 44);
  ctx.restore();

  // Tyre stacks and trees.
  for (const t of scenery.tires) {
    ctx.fillStyle = '#1c2129';
    ctx.beginPath();
    ctx.arc(t.x, t.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a3f47';
    ctx.beginPath();
    ctx.arc(t.x, t.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const t of scenery.trees) drawTree(ctx, t);

  // The cars: rivals first, the player on top.
  for (const car of world.cars) if (car !== player) drawCar(ctx, car, false, world.time);
  drawCar(ctx, player, true, world.time);

  // Particles and floating score text.
  for (const p of world.particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.font = `bold 15px ${FONT}`;
  for (const f of world.floaters) {
    ctx.globalAlpha = clamp(f.life / f.max, 0, 1);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Speed lines at the screen edge when the player is flat out.
  const speed = Math.abs(player.speed);
  if (speed > 430 && world.state === STATE_RACING) {
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2;
    const n = Math.floor((speed - 430) / 40);
    for (let i = 0; i < n; i++) {
      const a = (i * 2.399) % (Math.PI * 2);
      const r0 = 330 + (i % 3) * 30;
      const r1 = r0 + 46;
      ctx.beginPath();
      ctx.moveTo(VIEW_W / 2 + Math.cos(a) * r0, VIEW_H / 2 + Math.sin(a) * r0 * 0.7);
      ctx.lineTo(VIEW_W / 2 + Math.cos(a) * r1, VIEW_H / 2 + Math.sin(a) * r1 * 0.7);
      ctx.stroke();
    }
  }

  // Interface and screens.
  if (world.state === STATE_TITLE) {
    drawHud(ctx, world);
    drawTitle(ctx, world, best);
  } else if (world.state === STATE_COUNTDOWN) {
    drawHud(ctx, world);
    drawCountdown(ctx, world);
  } else if (world.state === STATE_RACING) {
    drawHud(ctx, world);
  } else if (world.state === STATE_RESULTS) {
    drawHud(ctx, world);
    drawResults(ctx, world);
  } else if (world.state === STATE_GAMEOVER) {
    drawGameOver(ctx, world, best);
  }
}
