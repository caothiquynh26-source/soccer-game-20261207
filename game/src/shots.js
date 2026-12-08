// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered
// by a simple autopilot (chase the ball, dribble upfield, shoot in range),
// so the frame is what a short game really looks like and the same seed
// always gives the same frame.
import { EVENT_GOAL, EVENT_OVER, stepWorld } from './world.js';
import { PITCH, STEP } from './config.js';
import { SCREEN_GOAL, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 3;
const PLAY_SECONDS = 26;
const GOAL_LIMIT_SECONDS = 240;
const END_LIMIT_SECONDS = 600;

/**
 * The autopilot's input for the controlled Amber player: chase the ball when
 * the other side has it, dribble toward their goal with it, shoot in range,
 * pass when a defender is right on top of the carrier.
 */
export function autopilot(world) {
  const s = world.state;
  const ball = s.ball;
  const me = s.players[s.controlled];
  const goalX = PITCH.x + PITCH.width;
  const goalY = PITCH.y + PITCH.height / 2;
  const out = { mx: 0, my: 0, shoot: false, pass: false, aimX: null, aimY: null };
  if (!me) return out;

  const ownerTeam = ball.owner === null ? null : s.players[ball.owner].team;
  let tx;
  let ty;
  if (ownerTeam === 0) {
    const carrier = s.players[ball.owner];
    const gd = Math.hypot(goalX - ball.x, goalY - ball.y);
    if (ball.owner === s.controlled) {
      // A fresh kickoff is a lay-off backwards, not a dribble into the press.
      if (s.kickoffFresh) {
        out.pass = true;
        return out;
      }
      // With the ball: run at the goal; shoot once in range. A defender
      // behind the carrier cannot stop the dribble (tackles only work from
      // the front or side), so only lay it off when a defender is actually
      // blocking the way ahead — and never instead of a shot.
      if (gd < 330) {
        // Shoot at the far post: across the keeper, who must travel the
        // whole mouth to reach it.
        out.shoot = true;
        out.aimX = goalX;
        out.aimY = goalY + (carrier.y < goalY ? 56 : -56);
        return out;
      }
      const gx = goalX - carrier.x;
      const gy = goalY - carrier.y;
      const gl = Math.hypot(gx, gy) || 1;
      let blockers = 0;
      let dodgeY = 0;
      for (const q of s.players) {
        if (q.team !== 1) continue;
        const d = Math.hypot(q.x - carrier.x, q.y - carrier.y);
        if (d > 90) continue;
        const ahead = ((q.x - carrier.x) * gx + (q.y - carrier.y) * gy) / (d * gl);
        if (ahead > 0.3) {
          blockers += 1;
          // Veer to the side the defender is not on.
          dodgeY += q.y > carrier.y ? -1 : 1;
        }
      }
      if (blockers >= 2 && gd > 400) {
        out.pass = true;
        return out;
      }
      tx = goalX - 40;
      ty = goalY + (carrier.num % 2 === 0 ? -130 : 130) + dodgeY * 90;
    } else {
      // A team-mate has it: get up the pitch in support.
      tx = carrier.x + 120;
      ty = carrier.y;
    }
  } else {
    // Chase the ball.
    tx = ball.x + ball.vx * 0.12;
    ty = ball.y + ball.vy * 0.12;
  }
  const dx = tx - me.x;
  const dy = ty - me.y;
  const d = Math.hypot(dx, dy) || 1;
  out.mx = dx / d;
  out.my = dy / d;
  return out;
}

function runSteps(world, seconds, stopOn) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = stepWorld(world, autopilot(world), STEP);
    if (stopOn !== undefined && events & stopOn) return events;
    if (world.state.phase === 'over') return EVENT_OVER;
  }
  return 0;
}

/**
 * Set `world` to the named scene (start, play, goal or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    runSteps(world, START_SECONDS);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    runSteps(world, PLAY_SECONDS);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'goal') {
    // Play until somebody scores, then freeze part-way through the celebration.
    const events = runSteps(world, GOAL_LIMIT_SECONDS, EVENT_GOAL);
    if (events & EVENT_GOAL) {
      runSteps(world, 0.7);
      return { screen: SCREEN_GOAL, best: 0 };
    }
    // Nobody scored in four minutes of autopilot: fall back to a play frame.
    return { screen: SCREEN_PLAY, best: 0 };
  }
  runSteps(world, END_LIMIT_SECONDS, EVENT_OVER);
  const s = world.state;
  const best = s.score[0];
  return { screen: SCREEN_OVER, best };
}
