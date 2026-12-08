// Keyboard and mouse, read every frame. Edge-triggered actions (shoot, pass,
// confirm) are consumed once by the loop and then cleared.
import { FIELD } from './config.js';

export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_RESTART = 'restart';

const KEYS = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'shoot',
  KeyX: 'pass',
  Enter: 'confirm',
  KeyP: 'pause',
  Escape: 'pause',
  KeyR: 'restart',
};

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  let mouse = { x: null, y: null, clicked: false };

  function onKeyDown(ev) {
    const action = KEYS[ev.code];
    if (!action) return;
    ev.preventDefault();
    if (!ev.repeat) pressed.add(action);
    held.add(action);
  }
  function onKeyUp(ev) {
    const action = KEYS[ev.code];
    if (action) held.delete(action);
  }
  function onMouseDown(ev) {
    const rect = canvas.getBoundingClientRect();
    mouse = {
      x: ((ev.clientX - rect.left) / rect.width) * FIELD.width,
      y: ((ev.clientY - rect.top) / rect.height) * FIELD.height,
      clicked: true,
    };
    pressed.add(ACTION_CONFIRM);
  }
  function onMouseMove(ev) {
    const rect = canvas.getBoundingClientRect();
    mouse = {
      x: ((ev.clientX - rect.left) / rect.width) * FIELD.width,
      y: ((ev.clientY - rect.top) / rect.height) * FIELD.height,
      clicked: mouse.clicked,
    };
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mousemove', onMouseMove);

  return {
    /** The movement vector and one-shot actions for this frame. */
    read() {
      const mx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      const my = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
      const out = {
        mx,
        my,
        shoot: pressed.has('shoot') || mouse.clicked,
        pass: pressed.has('pass'),
        aimX: mouse.clicked ? mouse.x : null,
        aimY: mouse.clicked ? mouse.y : null,
        confirm: pressed.has(ACTION_CONFIRM),
        pause: pressed.has(ACTION_PAUSE),
        restart: pressed.has(ACTION_RESTART),
      };
      pressed.clear();
      mouse.clicked = false;
      return out;
    },
  };
}
