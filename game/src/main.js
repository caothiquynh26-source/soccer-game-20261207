// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: title,
// play, paused and full time.
//
// ?seed=N fixes the kick-off pattern. ?shot=start|play|goal|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, stepWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer, SCREEN_GOAL, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261207;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Debug hook for the playtest driver (not part of the game): a snapshot of
  // the match state.
  window.__soccer = {
    state() {
      const s = world.state;
      return {
        screen,
        phase: s.phase,
        score: [...s.score],
        elapsed: Math.round(s.elapsed * 10) / 10,
        ball: { x: Math.round(s.ball.x), y: Math.round(s.ball.y), owner: s.ball.owner },
        controlled: s.controlled,
        controlledPos: { x: Math.round(s.players[s.controlled].x), y: Math.round(s.players[s.controlled].y) },
      };
    },
  };

  function setStatus(text) {
    status.textContent = text;
  }

  function frame(now) {
    const elapsed = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    const act = input.read();

    if (act.pause && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) {
      screen = screen === SCREEN_PLAY ? SCREEN_PAUSED : SCREEN_PLAY;
    }

    if (screen === SCREEN_TITLE) {
      if (act.confirm) {
        world.reset();
        screen = SCREEN_PLAY;
        setStatus('Match started. Amber Strikers against Teal Rovers.');
      }
    } else if (screen === SCREEN_PLAY) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        stepWorld(world, act, STEP);
        accumulator -= STEP;
        act.shoot = false;
        act.pass = false;
      }
      const s = world.state;
      if (s.phase === 'goal') screen = SCREEN_GOAL;
      else if (s.phase === 'over') {
        screen = SCREEN_OVER;
        if (s.score[0] > best) {
          best = s.score[0];
          saveBest(best);
        }
        setStatus(`Full time: Amber ${s.score[0]}, Teal ${s.score[1]}.`);
      }
    } else if (screen === SCREEN_GOAL) {
      accumulator += elapsed;
      while (accumulator >= STEP) {
        stepWorld(world, { mx: 0, my: 0, shoot: false, pass: false, aimX: null, aimY: null }, STEP);
        accumulator -= STEP;
      }
      if (world.state.phase === 'play') screen = SCREEN_PLAY;
    } else if (screen === SCREEN_OVER) {
      if (act.restart || act.confirm) {
        world.reset();
        screen = SCREEN_PLAY;
      }
    }

    renderer.draw(world.state, screen, best);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
