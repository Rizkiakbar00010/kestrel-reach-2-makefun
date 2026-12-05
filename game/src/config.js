// KESTREL REACH II — THE ECHO LOOP. Every tuning number, colour, place and
// log entry in one file. One sun, six bodies, one ten-minute loop: the sun dies,
// the loop resets, and only the logbook survives. The playfield is a fixed
// 4800 x 3600 star map; the renderer follows the ship and paints a 1280 x 720
// window of it, so no rule below depends on the screen.

export const FIELD = { width: 4800, height: 3600 };
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

/** One loop, in seconds: ten minutes, then the sun goes supernova. */
export const LOOP_SECONDS = 600;
/** The dying-sun warning starts this many seconds before the end. */
export const LOOP_WARN_AT = 540;
/** How long the supernova plays before the next loop begins. */
export const SUPERNOVA_SECONDS = 4;

export const SHIP = {
  radius: 16,
  turnSpeed: 3.4, // radians per second
  thrust: 300, // px per second squared
  brake: 220,
  drag: 0.25, // velocity lost per second (fraction)
  maxSpeed: 430,
  thrustFuel: 3.4, // fuel per second of thrust
  brakeFuel: 1.6,
  scanFuel: 3,
  scanCooldown: 5,
  scanRange: 950,
  dockSpeed: 70, // must be slower than this to dock
  dockTime: 1.2, // seconds held in range to finish docking
  invulnerable: 1.0,
};

export const START = { fuel: 100, hull: 100 };

/** The sun: its pull, its burn, and where it sits. */
export const SUN = {
  x: 2400, y: 1800, radius: 210,
  gravity: 12000000, // pull = gravity / distance^2, capped below
  maxPull: 70, // px per second squared
  pullRange: 1600,
  burnRange: 80, // hull burns this far past the sun's edge
  hullPerSecond: 6,
};

/** The Hourglass Twins: two worlds sharing one stream of sand. */
export const TWINS = {
  midX: 1500, midY: 1500, orbitRadius: 240, period: 240,
  /** Ash's ruin is readable before this loop second; Cinder's after it. */
  sandTurnsAt: 300,
};

/** The brittle world: it comes apart as the loop runs out. */
export const SHATTER = {
  crackAt: 150, // hairline cracks
  breakAt: 300, // chunks start to drift
  coreAt: 450, // only the core is left, drifting on its own
  fragmentOrbit: 120, // the core's slow circle around where the planet was
  fragmentPeriod: 90,
};

/** The water giant: three cyclones that throw you back into the sky. */
export const TEMPEST = {
  cycloneCount: 3,
  cycloneOrbit: 0.72, // fraction of the planet's radius
  cycloneSpeed: 0.25, // radians per second
  cycloneRadius: 75, // how close before it catches you
  cycloneKick: 520, // px per second of outward fling
  islandOrbit: 150, // the floating island's distance from the planet's centre
  islandPeriod: 180,
};

/** The dark world: fog closes in; only the ship's light and the spores show. */
export const MAZE = {
  fogRange: 260, // darkness reaches this far past the planet's edge
  sporeCount: 5,
};

/** The frozen moon: it circles Tempest, its secret buried under the ice. */
export const FROST = {
  orbitRadius: 320, period: 200, phase: 1.1,
};

/**
 * Every place worth reaching. `log` is the entry landing there reads — the
 * mystery is the win condition, not cargo. `gated` names a rule in world.js:
 * 'sand-early' (readable before TWINS.sandTurnsAt), 'sand-late' (after it),
 * 'buried' (needs a survey pulse to reveal first).
 */
export const BODIES = [
  {
    id: 'haven', name: 'HAVEN STATION', kind: 'station', x: 620, y: 620, radius: 74,
    color: '#7fd4ff',
    blurb: 'Home base. Refuel and repair here; every loop begins at Haven.',
    log: null,
  },
  {
    id: 'ash', name: 'ASH', kind: 'twin', x: 1740, y: 1500, radius: 88,
    color: '#d8a05a', gated: 'sand-early',
    blurb: 'One of the Hourglass Twins. Its sand is leaving — a little at a time.',
    log: {
      title: "THE TWINS' LEDGER",
      lines: [
        'The Vesselwrights used the twins as a clock.',
        'While the sand leaves Ash, the gate on Cinder',
        'stays shut. When the sand is gone, it opens.',
        'Come back after the sixth minute.',
      ],
    },
  },
  {
    id: 'cinder', name: 'CINDER', kind: 'twin', x: 1260, y: 1500, radius: 80,
    color: '#8a7f8d', gated: 'sand-late',
    blurb: 'The other twin. Its gate opens only once the sand has left Ash.',
    log: {
      title: 'THE GATE',
      lines: [
        "Beneath Cinder's gate: the Engine's first key,",
        'and the names of the crew who carried it.',
        'Aurora Vale passed here. She never came back.',
      ],
    },
  },
  {
    id: 'shatter', name: 'SHATTER', kind: 'brittle', x: 3300, y: 1100, radius: 96,
    color: '#7fb8c9',
    blurb: 'A brittle world, coming apart as the loop runs out.',
    log: {
      title: 'THE CORE',
      lines: [
        'Shatter was whole once. The Engine\u2019s failure',
        'is shaking it apart, piece by piece.',
        'The second key sits in the core. Reach it',
        'before the planet finishes falling apart.',
      ],
    },
  },
  {
    id: 'tempest', name: 'TEMPEST', kind: 'giant', x: 3100, y: 2700, radius: 150,
    color: '#3f8fd2',
    blurb: 'A water giant. Its cyclones throw anything light back into the sky.',
    log: {
      title: 'THE STORMS',
      lines: [
        'The cyclones are the Engine\u2019s breath, still',
        'turning long after its heart stopped.',
        'They throw anything light back into the sky.',
        'The third key waits on the island below.',
      ],
    },
  },
  {
    id: 'maze', name: 'THE MAZE', kind: 'dark', x: 1100, y: 2600, radius: 130,
    color: '#2a2140',
    blurb: 'A dark world. The fog is thick; follow the spores.',
    log: {
      title: 'THE DARK',
      lines: [
        'The Maze grew around the Engine\u2019s heart.',
        'The dark is not empty. Follow the spores \u2014',
        'they remember the way in. The fourth key',
        'sleeps at the center. Do not rush the dark.',
      ],
    },
  },
  {
    id: 'frost', name: 'FROST', kind: 'moon', x: 3420, y: 2700, radius: 56,
    color: '#cfe8ff', gated: 'buried',
    blurb: 'A frozen moon. Something sleeps under the ice.',
    log: {
      title: 'THE SLEEPER',
      lines: [
        'Under the ice: the Aurora Vale, frozen',
        'mid-sentence. Her captain\u2019s last log:',
        '\u2018The Engine is not broken. It is finished.',
        'The sun was always going to die. The Engine',
        'only bought us time to learn why.\u2019',
      ],
    },
  },
];

/** The launch log: handed to the player when a fresh expedition begins. */
export const LAUNCH_LOG = {
  id: 'haven',
  title: 'LAUNCH LOG \u2014 LOOP 1',
  lines: [
    'The sun will die in ten minutes. It always does.',
    'Seven logs hide across the system. Find them.',
    'The log remembers. You will not. Fly.',
  ],
};

/** The truth, shown when the seventh log is read. */
export const SOLVED_LINES = [
  'The Engine bought time so someone would learn.',
  'The sun will die again in ten minutes \u2014 and so will you.',
  'But the log remembers. That is the whole point.',
];

/** Floating supply caches left by the expedition that came before. */
export const PICKUPS = [
  { kind: 'fuel', x: 2000, y: 700, amount: 30 },
  { kind: 'fuel', x: 2900, y: 1400, amount: 30 },
  { kind: 'fuel', x: 1800, y: 2200, amount: 30 },
  { kind: 'fuel', x: 2600, y: 3200, amount: 30 },
  { kind: 'fuel', x: 3900, y: 2000, amount: 30 },
  { kind: 'repair', x: 900, y: 1400, amount: 25 },
  { kind: 'repair', x: 3600, y: 1800, amount: 25 },
];

export const ASTEROIDS = {
  count: 28,
  minRadius: 12,
  maxRadius: 34,
  minSpeed: 6,
  maxSpeed: 26,
  damage: 8,
};

/** Rescue when stranded with no fuel: a Haven drone tows you home. */
export const RESCUE = { strandedSeconds: 3, fuelGiven: 40 };

export const PALETTE = {
  space: '#070a18',
  spaceEdge: '#0d1230',
  star: '#ffffff',
  ship: '#d9f6ff',
  shipTrim: '#37c8f5',
  thrust: '#ffb03a',
  thrustCore: '#fff3c4',
  panel: 'rgba(8, 14, 32, 0.78)',
  panelEdge: '#2b3d66',
  text: '#eef3ff',
  muted: '#93a3c4',
  amber: '#ffc857',
  green: '#5ff2a0',
  red: '#ff6a5e',
  cyan: '#57d9ff',
  logText: '#cfe0ff',
  beacon: '#ffd166',
  sunCore: '#fff3c4',
  sunMid: '#ffb03a',
  sunEdge: '#ff5a2a',
  spore: '#b7ff6a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best loop count is kept between visits (this browser only). */
export const BEST_KEY = 'kestrel-reach-2.best';
