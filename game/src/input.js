// Keyboard and mouse, read once a frame. Keys set held flags; confirm, scan and
// pause arrive as one-shot actions the loop takes and clears. A mouse click on the
// map sets a navigation beacon; clicks on screen buttons are hit-tested by main.js.

export const ACTION_CONFIRM = 1;
export const ACTION_SCAN = 2;
export const ACTION_PAUSE = 4;
export const ACTION_MUTE = 8;
export const ACTION_REFIT_1 = 16;
export const ACTION_REFIT_2 = 32;
export const ACTION_REFIT_3 = 64;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let click = null;
  let mouse = { x: 0, y: 0 };

  function keyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys.add(event.key.toLowerCase());
    if (event.key === ' ' || event.key === 'Enter') actions |= ACTION_CONFIRM;
    if (event.key.toLowerCase() === 'e') actions |= ACTION_SCAN;
    if (event.key.toLowerCase() === 'p' || event.key === 'Escape') actions |= ACTION_PAUSE;
    if (event.key.toLowerCase() === 'm') actions |= ACTION_MUTE;
    // Refit keys: only spent while docked at Haven (main.js checks that).
    if (event.key === '1') actions |= ACTION_REFIT_1;
    if (event.key === '2') actions |= ACTION_REFIT_2;
    if (event.key === '3') actions |= ACTION_REFIT_3;
  }

  function keyUp(event) {
    keys.delete(event.key.toLowerCase());
  }

  function onMouseMove(event) {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function onClick(event) {
    const rect = canvas.getBoundingClientRect();
    click = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('click', onClick);

  /** -1, 0 or 1: which way the ship turns this frame. */
  function turn() {
    const left = keys.has('a') || keys.has('arrowleft');
    const right = keys.has('d') || keys.has('arrowright');
    return (right ? 1 : 0) - (left ? 1 : 0);
  }

  function thrusting() {
    return keys.has('w') || keys.has('arrowup');
  }

  function braking() {
    return keys.has('s') || keys.has('arrowdown');
  }

  function takeActions() {
    const taken = actions;
    actions = 0;
    return taken;
  }

  function takeClick() {
    const taken = click;
    click = null;
    return taken;
  }

  return { turn, thrusting, braking, takeActions, takeClick, mouse: () => mouse };
}
