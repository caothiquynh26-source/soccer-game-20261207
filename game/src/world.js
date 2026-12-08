// The match itself: players, ball, goals, clock. Fixed 1/60 s steps, seeded
// randomness only, so the same seed always plays the same match.
import { BALL, FIELD, GOAL, GOAL_CELEBRATION, MATCH_SECONDS, PITCH, PLAYER, TACKLE, TEAMS } from './config.js';

export const EVENT_NONE = 0;
export const EVENT_GOAL = 1;
export const EVENT_OVER = 2;
export const EVENT_KICKOFF = 4;
export const EVENT_SAVE = 8;

const CX = PITCH.x + PITCH.width / 2;
const CY = PITCH.y + PITCH.height / 2;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Kick-off formation anchors, for a team attacking right; mirrored for the other. */
function anchor(team, role, index) {
  const attackingRight = TEAMS[team].attacksRight;
  const left = (x) => (attackingRight ? PITCH.x + x : PITCH.x + PITCH.width - x);
  if (role === 'gk') return { x: left(30), y: CY };
  if (role === 'df') return { x: left(300), y: CY + (index === 0 ? -140 : 140) };
  return { x: left(560), y: CY + (index === 0 ? -120 : 120) };
}

function makePlayer(team, role, index, random) {
  const a = anchor(team, role, index);
  return {
    team,
    role,
    num: role === 'gk' ? 1 : role === 'df' ? index + 2 : index + 4,
    x: a.x,
    y: a.y,
    vx: 0,
    vy: 0,
    homeX: a.x,
    homeY: a.y,
    face: TEAMS[team].attacksRight ? 1 : -1,
    tackle: 0,
    stumble: 0,
    jitter: random(),
  };
}

export function createWorld(random) {
  const crowd = [];
  for (let i = 0; i < 260; i += 1) {
    // The stands ring around the pitch.
    const side = Math.floor(random() * 4);
    let x;
    let y;
    if (side === 0) { x = 14 + random() * (FIELD.width - 28); y = 8 + random() * 74; }
    else if (side === 1) { x = 14 + random() * (FIELD.width - 28); y = FIELD.height - 82 + random() * 74; }
    else if (side === 2) { x = 8 + random() * 26; y = 90 + random() * 540; }
    else { x = FIELD.width - 34 + random() * 26; y = 90 + random() * 540; }
    crowd.push({ x, y, c: Math.floor(random() * 4), ph: random() * 6.28 });
  }

  const world = {
    random,
    crowd,
    state: null,
    reset() {
      const players = [];
      for (let t = 0; t < 2; t += 1) {
        players.push(makePlayer(t, 'gk', 0, random));
        players.push(makePlayer(t, 'df', 0, random));
        players.push(makePlayer(t, 'df', 1, random));
        players.push(makePlayer(t, 'fw', 0, random));
        players.push(makePlayer(t, 'fw', 1, random));
      }
      this.state = {
        players,
        crowd: this.crowd,
        ball: { x: CX, y: CY, vx: 0, vy: 0, owner: null, trapCooldown: 0, intended: null, lastKicker: null },
        score: [0, 0],
        elapsed: 0,
        phase: 'play',
        goalTimer: 0,
        scorer: null,
        commentary: 'Kick-off! The Amber Strikers get us going.',
        commentTimer: 4,
        controlled: 3,
        tick: 0,
        cheer: 0,
      };
      // Amber kick off: the nearest forward takes the ball on the centre spot.
      players[3].x = CX;
      players[3].y = CY;
      players[3].vx = 0;
      players[3].vy = 0;
      this.state.ball.owner = 3;
      this.state.ball.x = players[3].x;
      this.state.ball.y = players[3].y;
      this.state.kickoffFresh = true;
      return this.state;
    },
  };
  world.reset();
  return world;
}

/** Which goal line a team attacks: team 0 (Amber) attacks right. */
function goalX(team) {
  return TEAMS[team].attacksRight ? PITCH.x + PITCH.width : PITCH.x;
}

function ownGoalX(team) {
  return TEAMS[team].attacksRight ? PITCH.x : PITCH.x + PITCH.width;
}

function inMouth(y) {
  return Math.abs(y - CY) < GOAL.mouth / 2;
}

function moveToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  let vx = 0;
  let vy = 0;
  if (d > 4) {
    vx = (dx / d) * speed;
    vy = (dy / d) * speed;
  }
  const k = Math.min(1, 10 * dt);
  p.vx += (vx - p.vx) * k;
  p.vy += (vy - p.vy) * k;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (Math.abs(p.vx) + Math.abs(p.vy) > 20) p.face = p.vx >= 0 ? 1 : -1;
}

function steerAI(world, p, dt) {
  const s = world.state;
  const ball = s.ball;
  // The ball carrier is steered by the dribble block in stepWorld, not here.
  if (ball.owner !== null && s.players[ball.owner] === p) return;
  const myGoal = ownGoalX(p.team);
  const attacking = TEAMS[p.team].attacksRight ? 1 : -1;
  const ballX = ball.x;
  const shift = clamp((ballX - CX) / CX, -1, 1);

  if (p.role === 'gk') {
    // Guard the line and track the ball along it; when a shot comes in hot,
    // burst sideways along the line to meet it — never charge out and leave
    // the goal empty behind you.
    const gx = myGoal + (TEAMS[p.team].attacksRight ? 16 : -16);
    const incoming =
      ball.owner === null &&
      Math.abs(ball.vx) > 220 &&
      ((ball.vx < 0 && myGoal < CX) || (ball.vx > 0 && myGoal > CX)) &&
      dist(ball.x, ball.y, gx, p.y) < 320;
    const ty = clamp(ball.y, CY - GOAL.mouth / 2 - 10, CY + GOAL.mouth / 2 + 10);
    moveToward(p, gx, ty, incoming ? PLAYER.gkDive : PLAYER.gkSpeed, dt);
    return;
  }

  const ownerTeam = ball.owner === null ? null : s.players[ball.owner].team;
  const weHaveIt = ownerTeam === p.team;
  const theyHaveIt = ownerTeam !== null && ownerTeam !== p.team;

  // Home anchor, shifted with the play.
  const anchorX = p.homeX + shift * 150 * attacking;
  const anchorY = p.homeY + clamp((ball.y - CY) / CY, -1, 1) * 90;

  let tx = anchorX;
  let ty = anchorY;
  let speed = PLAYER.speed * 0.85;

  if (ball.owner === null) {
    // Loose ball: the closest outfield player on each side chases it —
    // but a pass has a named receiver, and that receiver runs onto it
    // instead of standing at their anchor while an opponent intercepts.
    let closest = null;
    let closestD = Infinity;
    for (const q of s.players) {
      if (q.team !== p.team || q.role === 'gk') continue;
      const d = dist(q.x, q.y, ball.x, ball.y);
      if (d < closestD) { closestD = d; closest = q; }
    }
    if (ball.intended !== null && s.players[ball.intended] === p) {
      closest = p;
    }
    if (closest === p) {
      tx = ball.x + ball.vx * 0.12;
      ty = ball.y + ball.vy * 0.12;
      speed = PLAYER.speed;
    }
  } else if (weHaveIt) {
    if (s.players[ball.owner] !== p) {
      // Support: push up, stay open ahead of the ball.
      tx = anchorX + 170 * attacking;
      ty = anchorY;
      if (p.role === 'df') { tx = anchorX + 60 * attacking; }
    }
  } else if (theyHaveIt) {
    // Nearest presses the carrier, the rest drop toward their own goal.
    const carrier = s.players[ball.owner];
    let closest = null;
    let closestD = Infinity;
    for (const q of s.players) {
      if (q.team !== p.team || q.role === 'gk') continue;
      const d = dist(q.x, q.y, carrier.x, carrier.y);
      if (d < closestD) { closestD = d; closest = q; }
    }
    if (closest === p) {
      // Press the carrier: chase its current spot. Cutting across its
      // path made the press steal the ball on the spot.
      tx = carrier.x;
      ty = carrier.y;
      speed = PLAYER.speed;
    } else {
      tx = anchorX - 90 * attacking;
      ty = anchorY;
    }
  }
  moveToward(p, tx, ty, speed, dt);
}

function kickoff(world, team) {
  const s = world.state;
  for (const p of s.players) {
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.tackle = 0;
    p.stumble = 0;
  }
  const fw = s.players.find((p) => p.team === team && p.role === 'fw');
  // The kickoff taker stands on the centre spot with the ball.
  fw.x = CX;
  fw.y = CY;
  fw.vx = 0;
  fw.vy = 0;
  s.ball.x = CX;
  s.ball.y = CY;
  s.ball.vx = 0;
  s.ball.vy = 0;
  s.ball.owner = s.players.indexOf(fw);
  s.ball.trapCooldown = 0;
  s.ball.intended = null;
  s.ball.lastKicker = null;
  s.phase = 'play';
  s.goalTimer = 0;
  s.scorer = null;
  s.kickoffFresh = true;
  s.commentary = team === 0
    ? 'Amber Strikers restart from the centre.'
    : 'Teal Rovers restart from the centre.';
  s.commentTimer = 3;
}

function doGoal(world, scoringTeam) {
  const s = world.state;
  s.score[scoringTeam] += 1;
  s.phase = 'goal';
  s.goalTimer = GOAL_CELEBRATION;
  s.scorer = scoringTeam;
  s.cheer = 1;
  const name = TEAMS[scoringTeam].name;
  s.commentary = `GOAL! ${name} score — ${s.score[0]}–${s.score[1]}.`;
  s.commentTimer = GOAL_CELEBRATION;
  s.ball.vx = 0;
  s.ball.vy = 0;
  s.ball.owner = null;
  s.ball.intended = null;
  s.ball.lastKicker = null;
}

/**
 * One fixed step. `input` steers the controlled Amber player:
 * { mx, my, shoot, pass, aimX, aimY }. Returns an event bitmask.
 */
export function stepWorld(world, input, dt) {
  const s = world.state;
  const ball = s.ball;
  let events = EVENT_NONE;
  s.tick += 1;
  if (s.commentTimer > 0) s.commentTimer -= dt;
  if (s.cheer > 0) s.cheer = Math.max(0, s.cheer - dt * 0.4);

  if (s.phase === 'over') return events;

  if (s.phase === 'goal') {
    s.goalTimer -= dt;
    // Players drift back toward the centre for the restart.
    for (const p of s.players) moveToward(p, CX + (p.team === 0 ? -60 : 60), CY + (p.num - 3) * 40, PLAYER.speed * 0.4, dt);
    if (s.goalTimer <= 0) {
      kickoff(world, s.scorer === 0 ? 1 : 0);
      events |= EVENT_KICKOFF;
    }
    return events;
  }

  // Play phase: the clock runs.
  s.elapsed += dt;
  if (s.elapsed >= MATCH_SECONDS) {
    s.elapsed = MATCH_SECONDS;
    s.phase = 'over';
    s.commentary = s.score[0] === s.score[1]
      ? `Full time — all square at ${s.score[0]}–${s.score[1]}.`
      : `Full time — ${TEAMS[s.score[0] > s.score[1] ? 0 : 1].name} win ${s.score[0]}–${s.score[1]}!`;
    s.commentTimer = 99;
    return EVENT_OVER;
  }

  if (ball.trapCooldown > 0) ball.trapCooldown -= dt;

  // Pick the controlled player: the carrier when Amber have it, else the
  // closest Amber outfield player to the ball.
  if (ball.owner !== null && s.players[ball.owner].team === 0) {
    s.controlled = ball.owner;
  } else {
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < s.players.length; i += 1) {
      const p = s.players[i];
      if (p.team !== 0 || p.role === 'gk') continue;
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best !== null) s.controlled = best;
  }

  // Move every player.
  for (let i = 0; i < s.players.length; i += 1) {
    const p = s.players[i];
    if (p.stumble > 0) p.stumble -= dt;
    if (i === s.controlled && p.stumble <= 0) {
      const len = Math.hypot(input.mx, input.my);
      const nx = len > 0 ? input.mx / len : 0;
      const ny = len > 0 ? input.my / len : 0;
      const speed = ball.owner === i ? PLAYER.carrySpeed : PLAYER.speed;
      const k = Math.min(1, 10 * dt);
      p.vx += (nx * speed - p.vx) * k;
      p.vy += (ny * speed - p.vy) * k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (len > 0.1) p.face = nx >= 0 ? 1 : -1;
    } else if (p.stumble <= 0) {
      steerAI(world, p, dt);
    } else {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    // Keep players on the pitch (goalkeepers may step into their goal mouth).
    const margin = p.role === 'gk' ? GOAL.depth : 0;
    p.x = clamp(p.x, PITCH.x - margin, PITCH.x + PITCH.width + margin);
    p.y = clamp(p.y, PITCH.y, PITCH.y + PITCH.height);
  }

  // Players never stack: push overlapping pairs apart.
  for (let i = 0; i < s.players.length; i += 1) {
    for (let j = i + 1; j < s.players.length; j += 1) {
      const a = s.players[i];
      const b = s.players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER.radius * 2 - 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  // Shoot / pass from the carrier.
  const carrier = ball.owner !== null ? s.players[ball.owner] : null;
  if (carrier !== null && ball.owner === s.controlled) {
    const targetX = goalX(0);
    if (input.shoot) {
      s.kickoffFresh = false;
      let ax = targetX;
      let ay = CY + (world.random() - 0.5) * GOAL.mouth * 0.85;
      if (input.aimX !== null && input.aimY !== null) {
        ax = input.aimX;
        ay = input.aimY;
      }
      const dx = ax - ball.x;
      const dy = ay - ball.y;
      const d = Math.hypot(dx, dy) || 1;
      const power = BALL.shootSpeed + world.random() * 60;
      ball.vx = (dx / d) * power;
      ball.vy = (dy / d) * power;
      ball.owner = null;
      ball.trapCooldown = 0.3;
      ball.intended = null;
      ball.lastKicker = s.controlled;
      s.commentary = 'A shot on goal!';
      s.commentTimer = 1.2;
    } else if (input.pass) {
      // Best team-mate: the most forward one with a clear lane. A pass
      // should move the attack on, never backwards to the keeper — except
      // a fresh kickoff, which is a lay-off to the nearest mate behind.
      const allowBack = s.kickoffFresh;
      s.kickoffFresh = false;
      let bestMate = null;
      let bestScore = -Infinity;
      const forwardDir = TEAMS[0].attacksRight ? 1 : -1;
      for (let i = 0; i < s.players.length; i += 1) {
        const p = s.players[i];
        if (p.team !== 0 || i === ball.owner) continue;
        const forward = (p.x - carrier.x) * forwardDir;
        if (forward < -60 && !allowBack) continue;
        let nearestFoe = Infinity;
        for (const q of s.players) {
          if (q.team === 1) nearestFoe = Math.min(nearestFoe, dist(p.x, p.y, q.x, q.y));
        }
        const score = allowBack
          ? nearestFoe - dist(p.x, p.y, carrier.x, carrier.y) * 0.2
          : forward * 1.5 + nearestFoe * 0.3 - dist(p.x, p.y, carrier.x, carrier.y) * 0.15;
        if (score > bestScore) { bestScore = score; bestMate = p; }
      }
      if (bestMate) {
        const dx = bestMate.x + bestMate.vx * 0.25 - ball.x;
        const dy = bestMate.y + bestMate.vy * 0.25 - ball.y;
        const d = Math.hypot(dx, dy) || 1;
        ball.vx = (dx / d) * BALL.passSpeed;
        ball.vy = (dy / d) * BALL.passSpeed;
        ball.owner = null;
        ball.trapCooldown = 0.3;
        // The pass is meant for this mate: they trap it on arrival, however
        // fast it is travelling, so a pass under pressure actually works.
        ball.intended = s.players.indexOf(bestMate);
        ball.lastKicker = s.controlled;
      }
    }
  } else if (carrier !== null && ball.owner !== s.controlled) {
    // The AI carrier dribbles upfield and shoots when in range. It always
    // drives at the goal and only swerves sideways around defenders ahead
    // of it — never backwards, so it actually gets to shooting range.
    // A fresh kickoff is a pass backwards, not a dribble into the press.
    const gx = goalX(carrier.team);
    const gd = dist(ball.x, ball.y, gx, CY);
    if (s.kickoffFresh) {
      s.kickoffFresh = false;
      const mates = s.players.filter(
        (p) => p.team === carrier.team && p !== carrier,
      );
      // Nearest mate behind the carrier (toward its own goal) with the
      // most space — a kickoff lay-off to a marked mate gets intercepted.
      const behind = mates.filter((p) => (carrier.team === 0
        ? p.x < carrier.x
        : p.x > carrier.x));
      const candidates = behind.length > 0 ? behind : mates;
      let target = null;
      let bestRoom = -Infinity;
      for (const m of candidates) {
        let nearestFoe = Infinity;
        for (const q of s.players) {
          if (q.team !== carrier.team) {
            nearestFoe = Math.min(nearestFoe, dist(m.x, m.y, q.x, q.y));
          }
        }
        const room = nearestFoe - dist(m.x, m.y, carrier.x, carrier.y) * 0.2;
        if (room > bestRoom) { bestRoom = room; target = m; }
      }
      if (target) {
        const dx = target.x + target.vx * 0.25 - ball.x;
        const dy = target.y + target.vy * 0.25 - ball.y;
        const d = Math.hypot(dx, dy) || 1;
        const speed = BALL.passSpeed;
        ball.vx = (dx / d) * speed;
        ball.vy = (dy / d) * speed;
        ball.owner = null;
        ball.trapCooldown = 0.3;
        // The pass is meant for this mate: they trap it on arrival.
        ball.intended = s.players.indexOf(target);
        ball.lastKicker = s.players.indexOf(carrier);
        return events;
      }
    }
    const dirX = gx > ball.x ? 1 : -1;
    // Attack down a wide lane (off-centre, like the autopilot), so the
    // shot comes at an angle the keeper has to travel for — a straight
    // central shot from range is a comfortable save.
    const laneY = CY + (carrier.num % 2 === 0 ? -110 : 110);
    let dirY = clamp((laneY - ball.y) * 0.004, -0.6, 0.6);
    for (const q of s.players) {
      if (q.team === carrier.team) continue;
      const d = dist(q.x, q.y, ball.x, ball.y);
      if (d > 130) continue;
      const ahead = ((q.x - ball.x) * dirX) / d;
      if (ahead > 0.1) {
        dirY += q.y > ball.y ? -1.0 : 1.0;
      }
    }
    dirY = clamp(dirY, -1, 1);
    const k = Math.min(1, 10 * dt);
    carrier.vx += (dirX * PLAYER.carrySpeed - carrier.vx) * k;
    carrier.vy += (dirY * PLAYER.carrySpeed - carrier.vy) * k;
    carrier.x += carrier.vx * dt;
    carrier.y += carrier.vy * dt;
    if (gd < 180) {
      // Shoot at the far post, across the keeper. In close, the keeper
      // cannot travel the mouth in the ball's flight time.
      const ay = CY + (ball.y < CY ? 1 : -1) * (50 + world.random() * 12);
      const dx = gx - ball.x;
      const dy = ay - ball.y;
      const d = Math.hypot(dx, dy) || 1;
      const power = BALL.shootSpeed + world.random() * 60;
      ball.vx = (dx / d) * power;
      ball.vy = (dy / d) * power;
      ball.owner = null;
      ball.trapCooldown = 0.3;
      ball.intended = null;
      ball.lastKicker = s.players.indexOf(carrier);
      if (carrier.team === 1) {
        s.commentary = 'Teal Rovers shoot!';
        s.commentTimer = 1.2;
      }
    }
  }

  // Tackles: an opponent lingering on the carrier wins the ball — but only
  // from the front or the side. A dribbler who has beaten their marker and
  // is running away cannot be caught from directly behind.
  if (ball.owner !== null) {
    const c = s.players[ball.owner];
    const cspeed = Math.hypot(c.vx, c.vy);
    for (let i = 0; i < s.players.length; i += 1) {
      const p = s.players[i];
      if (p.team === c.team || i === ball.owner) continue;
      const d = dist(p.x, p.y, c.x, c.y);
      let canTackle = d < TACKLE.radius;
      if (canTackle && cspeed > 60) {
        const dot = ((p.x - c.x) * c.vx + (p.y - c.y) * c.vy) / (d * cspeed);
        canTackle = dot > -0.35;
      }
      if (canTackle) {
        p.tackle += dt;
        if (p.tackle >= TACKLE.time) {
          ball.owner = i;
          ball.trapCooldown = 0.2;
          ball.intended = null;
          ball.lastKicker = null;
          c.stumble = 0.4;
          p.tackle = 0;
          s.commentary = p.team === 1 ? 'Teal win it back!' : 'Amber win it back!';
          s.commentTimer = 1.2;
        }
      } else {
        p.tackle = 0;
      }
    }
  }

  // The ball: carried, or free physics.
  if (ball.owner !== null) {
    const c = s.players[ball.owner];
    ball.x = c.x + c.face * (PLAYER.radius + BALL.radius + 2);
    ball.y = c.y;
    ball.vx = 0;
    ball.vy = 0;
  } else {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const damp = Math.exp(-BALL.friction * dt);
    ball.vx *= damp;
    ball.vy *= damp;
    if (Math.hypot(ball.vx, ball.vy) < BALL.stopSpeed) {
      ball.vx = 0;
      ball.vy = 0;
    }
    // Top and bottom walls bounce.
    if (ball.y < PITCH.y + BALL.radius) { ball.y = PITCH.y + BALL.radius; ball.vy = Math.abs(ball.vy) * 0.6; }
    if (ball.y > PITCH.y + PITCH.height - BALL.radius) { ball.y = PITCH.y + PITCH.height - BALL.radius; ball.vy = -Math.abs(ball.vy) * 0.6; }

    // Goal lines.
    const leftLine = PITCH.x;
    const rightLine = PITCH.x + PITCH.width;
    if (ball.x < leftLine) {
      if (inMouth(ball.y)) {
        doGoal(world, 1);
        return EVENT_GOAL;
      }
      if (ball.x < leftLine - 4) {
        // Goal kick: Amber's keeper takes it.
        const gk = s.players.find((p) => p.team === 0 && p.role === 'gk');
        ball.x = leftLine + 60;
        ball.y = CY + (ball.y < CY ? -60 : 60);
        ball.vx = 0;
        ball.vy = 0;
        ball.owner = s.players.indexOf(gk);
        ball.trapCooldown = 0.2;
        ball.intended = null;
        ball.lastKicker = null;
      } else {
        ball.x = leftLine;
        ball.vx = Math.abs(ball.vx) * 0.5;
      }
    } else if (ball.x > rightLine) {
      if (inMouth(ball.y)) {
        doGoal(world, 0);
        return EVENT_GOAL;
      }
      if (ball.x > rightLine + 4) {
        const gk = s.players.find((p) => p.team === 1 && p.role === 'gk');
        ball.x = rightLine - 60;
        ball.y = CY + (ball.y < CY ? -60 : 60);
        ball.vx = 0;
        ball.vy = 0;
        ball.owner = s.players.indexOf(gk);
        ball.trapCooldown = 0.2;
        ball.intended = null;
        ball.lastKicker = null;
      } else {
        ball.x = rightLine;
        ball.vx = -Math.abs(ball.vx) * 0.5;
      }
    }

    // Trap or deflect off a player. A fast ball always deflects — the
    // trap cooldown after a shot only stops the shooter trapping it straight
    // back, it never stops a keeper blocking it.
    const speed = Math.hypot(ball.vx, ball.vy);
    for (let i = 0; i < s.players.length; i += 1) {
      const p = s.players[i];
      if (i === ball.lastKicker && ball.trapCooldown > 0) continue;
      const d = dist(ball.x, ball.y, p.x, p.y);
      if (d < PLAYER.radius + BALL.radius + 2) {
        const meantForMe = ball.intended === i;
        if (meantForMe || (speed < BALL.trapSpeed && ball.trapCooldown <= 0)) {
          ball.owner = i;
          ball.vx = 0;
          ball.vy = 0;
          ball.trapCooldown = 0.15;
          ball.intended = null;
          ball.lastKicker = null;
        } else {
          // A fast ball bounces off the player; a keeper's block is a save.
          const nx = (ball.x - p.x) / (d || 1);
          const ny = (ball.y - p.y) / (d || 1);
          const dot = ball.vx * nx + ball.vy * ny;
          if (dot < 0) {
            ball.vx -= 2 * dot * nx;
            ball.vy -= 2 * dot * ny;
            ball.vx *= 0.55;
            ball.vy *= 0.55;
            ball.x = p.x + nx * (PLAYER.radius + BALL.radius + 3);
            ball.y = p.y + ny * (PLAYER.radius + BALL.radius + 3);
            if (p.role === 'gk') {
              events |= EVENT_SAVE;
              s.commentary = p.team === 0 ? 'What a save by the Amber keeper!' : 'What a save by the Teal keeper!';
              s.commentTimer = 1.5;
            }
          }
          ball.intended = null;
        }
        break;
      }
    }
  }

  return events;
}

/** Match minute, 1–90, mapped from the two-minute clock. */
export function matchMinute(state) {
  return 1 + Math.floor((state.elapsed / MATCH_SECONDS) * 89);
}

export function clockText(state) {
  const total = Math.floor(state.elapsed);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}
