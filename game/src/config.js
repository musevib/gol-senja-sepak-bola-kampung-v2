// Every tuning number and colour for Gol Senja v2, in one place.
// The match is played on a fixed 1280x720 logical field; the renderer scales it to
// whatever window the browser gives it, so no rule below depends on screen size.
// Senja FC (red, you) attacks the right-hand goal; Biru FC (blue, AI) attacks the left.
// One real second is one match minute, so a full match lasts 90 seconds.

export const FIELD = { width: 1280, height: 720 };

/** The pitch, with room above it for the scoreboard and around it for the stands. */
export const PITCH = { left: 84, top: 118, right: 1196, bottom: 602 };
export const GOAL = { halfHeight: 62, depth: 26 };
export const CENTRE = { x: 640, y: 360 };

/** The simulation's fixed step: 60 updates a second, whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match in real seconds (1 second = 1 match minute). */
export const MATCH_SECONDS = 90;

export const PLAYER = {
  radius: 14,
  keeperRadius: 15,
  /** Top speed of an outfielder, pitch units per second. */
  speed: 258,
  keeperSpeed: 218,
  /** Holding Shift sprints: faster, but it burns stamina. */
  sprintBoost: 1.32,
  /** A carrier's sprint burst is quicker than a chaser's: the escape tool. */
  carrierSprintBoost: 1.48,
  /** Carrying the ball slows a player down. */
  carryFactor: 0.9,
  accel: 12,
};

export const STAMINA = {
  max: 100,
  /** Drained per second while sprinting (a carrier burns a little more). */
  sprintDrain: 26,
  carrierDrain: 34,
  /** Recovered per second while not sprinting. */
  regen: 17,
  /** Below this, sprinting is locked out until it recovers past the floor. */
  floor: 18,
};

export const BALL = {
  radius: 7,
  /** How fast a shot leaves the boot. */
  shotSpeed: 800,
  passSpeed: 570,
  /** A free ball slows down this fast (exponential damping per second). Low enough
   * that a shot still arrives too fast to catch cleanly. */
  friction: 1.0,
  /** Below this speed a loose ball can be picked up. */
  pickupSpeed: 280,
  pickupRange: 22,
  /** How far in front of its carrier the ball is dribbled. */
  dribbleGap: 21,
};

export const TACKLE = {
  /** How close a defender must stay to the carrier... */
  range: 26,
  /** ...and for how long, before the ball is won. */
  time: 0.35,
  /** After losing the ball a player cannot tackle again until this runs out. */
  cooldown: 0.5,
};

export const KEEPER = {
  /** How close a dribbler must get before the keeper rushes out at them. */
  rushRange: 135,
  /** How long a keeper holds a caught ball before distributing it. */
  holdTime: 0.4,
};

export const AI = {
  /** An AI carrier shoots once it is this close to the goal it attacks. */
  shootRange: 310,
  /** ...and passes when a defender gets this close. */
  passUnderPressure: 50,
  /** How far ahead of a moving target a pass is led. */
  passLead: 0.24,
};

export const TEAMS = {
  senja: { name: 'Senja', short: 'SENJA', colour: '#ef4444', dark: '#991b1b', attack: 1 },
  biru: { name: 'Biru', short: 'BIRU', colour: '#3b82f6', dark: '#1d4ed8', attack: -1 },
};

/** Seconds the GOOOL! celebration lasts before the conceding team kicks off. */
export const GOAL_CELEBRATION = 2.5;

export const PALETTE = {
  skyTop: '#2b1a4d',
  skyMid: '#7c3f6e',
  skyLow: '#e2703a',
  sun: '#ffd166',
  stand: '#241a38',
  pitchA: '#4c9a3f',
  pitchB: '#438a37',
  line: '#f4f7e8',
  goal: '#f8f5ec',
  net: '#cfc8b4',
  ball: '#ffffff',
  panel: '#1e1433',
  text: '#fdf6e3',
  muted: '#c9bfa9',
  gold: '#f5c542',
  ring: '#ffffff',
  keeper: '#facc15',
  keeperDark: '#a16207',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best goals tally is kept between visits (this browser only). */
export const BEST_KEY = 'gol-senja.best-goals';
