// audio.js — every sound synthesised with WebAudio: no audio files, no
// network. An engine hum that follows the player's speed, a skid, the
// countdown beeps, a lap chime, a crash thud and a little bassline that
// keeps time under the race. Mute with M; nothing plays until the first
// interaction, as browsers require.

let ctx = null;
let master = null;
let engineOsc = null;
let engineGain = null;
let muted = false;
let musicTimer = null;
let musicStep = 0;

function ensure() {
  if (ctx) return true;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return false;
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    engineOsc.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
  } catch {
    return false;
  }
  return true;
}

export function unlockAudio() {
  if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
}

/** The engine hum follows speed (and the nitro, an octave up). */
export function setEngine(speed, boosting, racing) {
  if (!ensure() || muted) {
    if (engineGain) engineGain.gain.value = 0;
    return;
  }
  const target = racing ? 0.05 + Math.min(0.16, Math.abs(speed) / 540 * 0.16) : 0;
  engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.1);
  engineOsc.frequency.setTargetAtTime(55 + Math.abs(speed) * 0.32 + (boosting ? 55 : 0), ctx.currentTime, 0.08);
}

function blip(freq, dur, type, vol, when = 0) {
  if (!ensure() || muted) return;
  const t = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function noise(dur, vol, filterFreq) {
  if (!ensure() || muted) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.value = vol;
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start();
}

export function playCount(final) {
  blip(final ? 880 : 440, 0.22, 'square', 0.16);
}

export function playGo() {
  blip(880, 0.35, 'square', 0.2);
  blip(1320, 0.3, 'square', 0.12, 0.05);
}

export function playLap() {
  blip(660, 0.12, 'sine', 0.2);
  blip(880, 0.18, 'sine', 0.2, 0.12);
}

export function playOvertake() {
  blip(990, 0.1, 'sine', 0.14);
}

export function playCrash() {
  noise(0.25, 0.35, 300);
  blip(90, 0.3, 'sine', 0.3);
}

export function playFinish(win) {
  const notes = win ? [523, 659, 784, 1047] : [523, 659, 784];
  notes.forEach((f, i) => blip(f, 0.3, 'triangle', 0.2, i * 0.14));
}

/** A quiet two-bar bassline; the race keeps its own time. */
export function startMusic() {
  if (!ensure() || musicTimer) return;
  const bass = [55, 0, 65.4, 0, 55, 0, 49, 0, 55, 0, 65.4, 0, 73.4, 0, 82.4, 0];
  musicTimer = window.setInterval(() => {
    if (muted) return;
    const f = bass[musicStep % bass.length];
    if (f) blip(f, 0.22, 'triangle', 0.1);
    musicStep++;
  }, 210);
}

export function stopMusic() {
  if (musicTimer) {
    window.clearInterval(musicTimer);
    musicTimer = null;
  }
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

export function isMuted() {
  return muted;
}
