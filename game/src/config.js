// config.js — every tuning number, colour and the circuit itself in one
// place. The race is a top-down circuit racer: one closed loop, six cars,
// three laps. The view is a fixed 1280x720 logical area; the renderer
// follows the player's car, so no rule below depends on the screen size.

export const VIEW_W = 1280;
export const VIEW_H = 720;

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** A race is this many laps; a championship round adds speed, not laps. */
export const LAPS = 3;

/** Credits: finish outside the podium and one is spent; at zero the run ends. */
export const CREDITS = 3;

/** World units: the circuit is about 2600 wide, 1700 tall. */
export const TRACK = {
  /** Half the asphalt width; the kerb + shoulder add a little more. */
  halfWidth: 62,
  /** Beyond the asphalt + this, the grass drags hard and the car is pushed back. */
  shoulder: 46,
  /** Samples per control-point segment of the spline. */
  samplesPerSegment: 24,
};

/**
 * The Solstice Circuit: a closed loop of control points (world units).
 * Start/finish straight along the bottom, a hairpin top-right, an S through
 * the middle, and a long sweeper back home. The shape is the game's
 * signature: the minimap and the screenshots read it at a glance.
 */
export const CIRCUIT_POINTS = [
  [380, 1420],
  [900, 1500],
  [1480, 1480],
  [2050, 1400],
  [2380, 1180],
  [2340, 860],
  [2060, 700],
  [1920, 430],
  [1620, 300],
  [1200, 340],
  [960, 560],
  [720, 720],
  [460, 660],
  [300, 900],
  [260, 1180],
];

/** The six cars on the grid. The player is index 0: sun-yellow #7. */
export const CARS = [
  { name: 'SOL', color: '#ffc93c', dark: '#c78d12', number: 7, ai: false },
  { name: 'CRIMSON', color: '#e5534b', dark: '#a02c26', number: 11, ai: true },
  { name: 'AZURE', color: '#4fc3f7', dark: '#1f7fb0', number: 23, ai: true },
  { name: 'JADE', color: '#4ade80', dark: '#1f8a4c', number: 5, ai: true },
  { name: 'VIOLET', color: '#b388ff', dark: '#6d4fc2', number: 88, ai: true },
  { name: 'EMBER', color: '#ff8a3d', dark: '#b3540f', number: 42, ai: true },
];

export const CAR = {
  /** Half-length / half-width of the car body, in world units. */
  halfLength: 21,
  halfWidth: 11,
  collisionRadius: 17,
  /** Top speed, world units per second (≈ 310 km/h on the readout). */
  maxSpeed: 540,
  maxReverse: 130,
  accel: 430,
  brake: 760,
  /** Nitro multiplies top speed and accel while it lasts. */
  nitroBoost: 1.45,
  nitroMax: 100,
  nitroDrain: 42,
  nitroRefill: 7,
  /** Off the asphalt the car is dragged down to this fraction of speed. */
  grassDrag: 0.42,
};

export const AI = {
  /** Base top-speed fraction of the player's; rounds add pace. */
  basePace: 0.9,
  pacePerRound: 0.045,
  /** How far ahead the driver aims, in spline samples. */
  lookahead: 14,
  /** Cornering caution: target speed falls with the bend ahead. */
  cornerCaution: 620,
  /** Rubber-banding: a car this far behind gains up to this much pace. */
  catchup: 0.09,
  /** A leader this far ahead is eased back by up to this much. */
  easeOff: 0.05,
  /** Lateral offset each driver prefers from the centre line. */
  laneSpread: 26,
};

export const SCORE = {
  sector: 10,
  lap: 150,
  overtake: 25,
  driftPerSecond: 30,
  nearMiss: 15,
  win: 500,
  podium: 250,
  finish: 100,
  bestLap: 200,
};

export const PALETTE = {
  grass: '#3d7a3a',
  grassDark: '#356b33',
  sand: '#c9a86a',
  water: '#2f7fb8',
  asphalt: '#3a3f47',
  asphaltEdge: '#2c3038',
  kerbRed: '#d84a3a',
  kerbWhite: '#f2ede2',
  line: '#f5f0dc',
  grandstand: '#8a6f4d',
  grandstandRoof: '#b3540f',
  tree: '#2c6b2f',
  treeDark: '#245824',
  sky: '#1c2733',
  panel: 'rgba(12, 16, 22, 0.78)',
  panelEdge: 'rgba(255, 255, 255, 0.16)',
  text: '#f2f4f7',
  muted: '#aab3c0',
  gold: '#ffc93c',
  speed: '#7ee787',
  danger: '#ff6b5e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'solstice-sprint.best';
