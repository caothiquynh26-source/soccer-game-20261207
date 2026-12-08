// Everything the eye sees: the dusk stadium, the pitch, the players, the
// scoreboard and the screens. One canvas, one fixed 1280x720 logical area.
import { BALL, FIELD, GOAL, PITCH, PALETTE, PLAYER, TEAMS } from './config.js';
import { clockText, matchMinute } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_GOAL = 'goal';

const CX = PITCH.x + PITCH.width / 2;
const CY = PITCH.y + PITCH.height / 2;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackground(ctx, state) {
  const g = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  g.addColorStop(0, '#2a1b5e');
  g.addColorStop(0.45, PALETTE.dusk);
  g.addColorStop(1, PALETTE.duskDeep);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);

  // Floodlight glow in the corners.
  for (const [x, y] of [[70, 40], [FIELD.width - 70, 40], [70, FIELD.height - 40], [FIELD.width - 70, FIELD.height - 40]]) {
    const glow = ctx.createRadialGradient(x, y, 4, x, y, 260);
    glow.addColorStop(0, 'rgba(255, 236, 180, 0.20)');
    glow.addColorStop(1, 'rgba(255, 236, 180, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 260, y - 260, 520, 520);
  }

  // The stands: dark bands with the crowd in them.
  ctx.fillStyle = PALETTE.stand;
  ctx.fillRect(0, 0, FIELD.width, PITCH.y - 14);
  ctx.fillRect(0, PITCH.y + PITCH.height + 14, FIELD.width, FIELD.height - PITCH.y - PITCH.height - 14);
  ctx.fillRect(0, PITCH.y - 14, PITCH.x - 14, PITCH.height + 28);
  ctx.fillRect(PITCH.x + PITCH.width + 14, PITCH.y - 14, FIELD.width - PITCH.x - PITCH.width - 14, PITCH.height + 28);

  // The crowd, bouncing when a goal goes in.
  const t = state.tick / 60;
  const cheer = state.cheer;
  const colours = [PALETTE.crowdA, PALETTE.crowdB, PALETTE.crowdC, PALETTE.crowdD];
  for (const fan of state.crowd) {
    const bounce = cheer > 0 ? Math.abs(Math.sin(t * 9 + fan.ph)) * 7 * cheer : Math.sin(t * 1.5 + fan.ph) * 0.8;
    ctx.fillStyle = colours[fan.c];
    ctx.beginPath();
    ctx.arc(fan.x, fan.y - bounce, 3.1, 0, 6.2832);
    ctx.fill();
  }
}

function drawPitch(ctx) {
  // Mowing stripes.
  const stripes = 12;
  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
    ctx.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes + 1, PITCH.height);
  }

  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 3;
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);

  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(CX, PITCH.y);
  ctx.lineTo(CX, PITCH.y + PITCH.height);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(CX, CY, 78, 0, 6.2832);
  ctx.stroke();
  ctx.fillStyle = PALETTE.line;
  ctx.beginPath();
  ctx.arc(CX, CY, 4, 0, 6.2832);
  ctx.fill();

  // Penalty boxes and goal areas, both ends.
  for (const side of [0, 1]) {
    const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(x0, x0 + dir * 150), CY - 130, 150, 260);
    ctx.strokeRect(Math.min(x0, x0 + dir * 62), CY - 78, 62, 156);
    // Penalty spot.
    ctx.beginPath();
    ctx.arc(x0 + dir * 108, CY, 4, 0, 6.2832);
    ctx.fill();
    // Corner arcs.
    for (const cy of [PITCH.y, PITCH.y + PITCH.height]) {
      ctx.beginPath();
      ctx.arc(x0, cy, 16, 0, 6.2832);
      ctx.stroke();
    }
  }
}

function drawGoals(ctx) {
  for (const side of [0, 1]) {
    const x0 = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
    const y0 = CY - GOAL.mouth / 2;
    // Net.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(Math.min(x0, x0 + GOAL.depth), y0, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i += 1) {
      const ny = y0 + (i * GOAL.mouth) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.min(x0, x0 + GOAL.depth), ny);
      ctx.lineTo(Math.min(x0, x0 + GOAL.depth) + GOAL.depth, ny);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side === 0 ? PITCH.x : PITCH.x + PITCH.width, y0);
    ctx.lineTo(side === 0 ? PITCH.x : PITCH.x + PITCH.width, y0 + GOAL.mouth);
    ctx.stroke();
  }
}

function drawPlayers(ctx, state, screen) {
  for (let i = 0; i < state.players.length; i += 1) {
    const p = state.players[i];
    const team = TEAMS[p.team];
    // Shadow.
    ctx.fillStyle = PALETTE.shadow;
    ctx.beginPath();
    ctx.ellipse(p.x + 3, p.y + PLAYER.radius - 3, PLAYER.radius, 6, 0, 0, 6.2832);
    ctx.fill();
    // Body.
    ctx.fillStyle = team.colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER.radius, 0, 6.2832);
    ctx.fill();
    ctx.strokeStyle = team.dark;
    ctx.lineWidth = 3;
    ctx.stroke();
    // Number.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.num), p.x, p.y + 1);
    // Facing tick.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x + p.face * (PLAYER.radius - 4), p.y);
    ctx.lineTo(p.x + p.face * (PLAYER.radius + 6), p.y);
    ctx.stroke();
    // The controlled player gets a ring and an arrow.
    if (screen === SCREEN_PLAY && i === state.controlled) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius + 6, 0, 6.2832);
      ctx.stroke();
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - PLAYER.radius - 20);
      ctx.lineTo(p.x - 8, p.y - PLAYER.radius - 8);
      ctx.lineTo(p.x + 8, p.y - PLAYER.radius - 8);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawBall(ctx, state) {
  const b = state.ball;
  ctx.fillStyle = PALETTE.shadow;
  ctx.beginPath();
  ctx.ellipse(b.x + 3, b.y + BALL.radius - 2, BALL.radius, 5, 0, 0, 6.2832);
  ctx.fill();
  ctx.fillStyle = PALETTE.ball;
  ctx.beginPath();
  ctx.arc(b.x, b.y, BALL.radius, 0, 6.2832);
  ctx.fill();
  ctx.strokeStyle = '#9ca3af';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = PALETTE.ballMark;
  ctx.beginPath();
  ctx.arc(b.x - 2, b.y - 2, 2.6, 0, 6.2832);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(b.x + 3, b.y + 3, 1.8, 0, 6.2832);
  ctx.fill();
}

function drawScoreboard(ctx, state) {
  const w = 460;
  const h = 52;
  const x = (FIELD.width - w) / 2;
  const y = 18;
  ctx.fillStyle = PALETTE.board;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = PALETTE.boardEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`${TEAMS[0].short}  ${state.score[0]} – ${state.score[1]}  ${TEAMS[1].short}`, FIELD.width / 2, y + 19);
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText(`${clockText(state)}  ·  ${matchMinute(state)}'`, FIELD.width / 2, y + 41);
}

function drawCommentary(ctx, state) {
  if (!state.commentary || state.commentTimer <= 0) return;
  ctx.font = '17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const text = state.commentary;
  const w = ctx.measureText(text).width + 36;
  const x = (FIELD.width - w) / 2;
  const y = FIELD.height - 40;
  ctx.fillStyle = 'rgba(23, 18, 51, 0.85)';
  roundRect(ctx, x, y, w, 30, 15);
  ctx.fill();
  ctx.fillStyle = PALETTE.text;
  ctx.fillText(text, FIELD.width / 2, y + 16);
}

function drawOverlay(ctx, title, lines, accent) {
  ctx.fillStyle = 'rgba(12, 8, 32, 0.55)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = accent || PALETTE.text;
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText(title, FIELD.width / 2, FIELD.height / 2 - 40);
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.text;
  lines.forEach((line, i) => {
    ctx.fillText(line, FIELD.width / 2, FIELD.height / 2 + 8 + i * 34);
  });
}

export function createRenderer(canvas) {
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  const ctx = canvas.getContext('2d');

  function draw(state, screen, best) {
    drawBackground(ctx, state);
    drawPitch(ctx);
    drawGoals(ctx);
    drawPlayers(ctx, state, screen);
    drawBall(ctx, state);
    drawScoreboard(ctx, state);
    drawCommentary(ctx, state);

    if (screen === SCREEN_TITLE) {
      drawOverlay(ctx, 'SUNSET STRIKERS', [
        'Five-a-side football at golden hour — Amber Strikers vs Teal Rovers.',
        'Move with WASD or arrows · Space shoots · X passes · Click shoots at the mouse.',
        'Two minutes on the clock. The team with more goals wins.',
        'Press ENTER or click to kick off.',
      ]);
      // A small sun badge over the title.
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.arc(FIELD.width / 2, FIELD.height / 2 - 150, 26, 0, 6.2832);
      ctx.fill();
      ctx.strokeStyle = 'rgba(251,191,36,0.5)';
      ctx.lineWidth = 4;
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * 6.2832;
        ctx.beginPath();
        ctx.moveTo(FIELD.width / 2 + Math.cos(a) * 34, FIELD.height / 2 - 150 + Math.sin(a) * 34);
        ctx.lineTo(FIELD.width / 2 + Math.cos(a) * 44, FIELD.height / 2 - 150 + Math.sin(a) * 44);
        ctx.stroke();
      }
    } else if (screen === SCREEN_GOAL) {
      const name = TEAMS[state.scorer].name;
      drawOverlay(ctx, 'GOAL!', [`${name} score — ${state.score[0]}–${state.score[1]}.`, 'The crowd is on its feet.'], PALETTE.gold);
    } else if (screen === SCREEN_OVER) {
      const winner = state.score[0] === state.score[1] ? null : state.score[0] > state.score[1] ? 0 : 1;
      drawOverlay(ctx, 'FULL TIME', [
        winner === null
          ? `All square at ${state.score[0]}–${state.score[1]}.`
          : `${TEAMS[winner].name} win ${state.score[0]}–${state.score[1]}!`,
        best > 0 ? `Your best result: ${best} goals for Amber.` : ' ',
        'Press R or click to play again.',
      ]);
    } else if (screen === SCREEN_PAUSED) {
      drawOverlay(ctx, 'PAUSED', ['Press P or click to carry on.']);
    }
  }

  return { draw };
}
