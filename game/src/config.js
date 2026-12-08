// Every tuning number and colour in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule
// below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

// The pitch itself, inside the stands. Goals sit just outside it, left and right.
export const PITCH = { x: 48, y: 96, width: 1184, height: 528 };
export const GOAL = { mouth: 132, depth: 30 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match lasts two minutes of play. */
export const MATCH_SECONDS = 120;

/** How long the goal celebration lasts before the next kick-off. */
export const GOAL_CELEBRATION = 2.5;

export const PLAYER = {
  radius: 16,
  speed: 305,
  carrySpeed: 225,
  accel: 2600,
  gkSpeed: 280,
  gkDive: 500,
};

export const BALL = {
  radius: 9,
  friction: 0.55,
  stopSpeed: 12,
  trapSpeed: 300,
  shootSpeed: 780,
  shootCharge: 260,
  passSpeed: 480,
  deflect: 0.45,
};

/** An opponent must stay this close to the carrier this long to win the ball.
 * The radius is just above the 30 px the players are kept apart at, so a
 * tackle can actually happen. */
export const TACKLE = { radius: 32, time: 0.5 };

export const TEAMS = [
  {
    name: 'Amber Strikers',
    short: 'AMB',
    colour: '#f59e0b',
    dark: '#b45309',
    trim: '#fff7ed',
    attacksRight: true,
  },
  {
    name: 'Teal Rovers',
    short: 'TEA',
    colour: '#14b8a6',
    dark: '#0f766e',
    trim: '#ecfeff',
    attacksRight: false,
  },
];

export const PALETTE = {
  dusk: '#1c1440',
  duskDeep: '#120d2e',
  stand: '#2b2358',
  standDark: '#221b45',
  crowdA: '#f8b4d9',
  crowdB: '#a5b4fc',
  crowdC: '#fde68a',
  crowdD: '#86efac',
  grassA: '#3f9e4d',
  grassB: '#379147',
  line: 'rgba(255,255,255,0.92)',
  lineSoft: 'rgba(255,255,255,0.55)',
  board: '#171233',
  boardEdge: '#3b2f6b',
  text: '#f4f1ff',
  muted: '#b9b3d9',
  gold: '#fbbf24',
  ball: '#ffffff',
  ballMark: '#1f2937',
  shadow: 'rgba(10,6,32,0.35)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'sunset-strikers.best';
