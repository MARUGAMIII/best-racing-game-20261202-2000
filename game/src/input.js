// input.js — keyboard and mouse, edge-triggered for the actions (start,
// pause, restart, mute) and held for the driving (steer, throttle, brake,
// nitro). The mouse steers toward the pointer while it is held, so the
// game plays with one hand as well as two.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let pointerDown = false;
  let pointerX = 0;
  let pointerY = 0;
  let pointerSeen = false;
  let pointerSeenAt = 0;

  const down = (event) => {
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'Enter') {
      actions |= ACTION_CONFIRM;
      event.preventDefault();
    }
    if (event.code === 'KeyP') actions |= ACTION_PAUSE;
    if (event.code === 'KeyR') actions |= ACTION_RESTART;
    if (event.code === 'KeyM') actions |= ACTION_MUTE;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  };
  const up = (event) => keys.delete(event.code);
  const blur = () => keys.clear();

  const pointerMove = (event) => {
    const rect = canvas.getBoundingClientRect();
    pointerX = (event.clientX - rect.left) * (canvas.width / rect.width);
    pointerY = (event.clientY - rect.top) * (canvas.height / rect.height);
    pointerSeen = true;
    pointerSeenAt = performance.now();
  };
  const pointerDownHandler = (event) => {
    pointerMove(event);
    pointerDown = true;
    actions |= ACTION_CONFIRM;
  };
  const pointerUpHandler = () => { pointerDown = false; };

  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', blur);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerdown', pointerDownHandler);
  window.addEventListener('pointerup', pointerUpHandler);

  const held = (...codes) => codes.some((c) => keys.has(c));

  return {
    /** The driving input for this step, given the player's car. */
    drive(player) {
      let steer = 0;
      let throttle = 0;
      let brake = 0;
      let nitro = false;
      if (held('ArrowLeft', 'KeyA')) steer -= 1;
      if (held('ArrowRight', 'KeyD')) steer += 1;
      if (held('ArrowUp', 'KeyW')) throttle = 1;
      if (held('ArrowDown', 'KeyS')) brake = 1;
      if (held('ShiftLeft', 'ShiftRight', 'Space')) nitro = true;
      // Mouse: hold to accelerate and steer toward the pointer.
      if (pointerDown && pointerSeen) {
        throttle = 1;
        const dx = pointerX - 640;
        steer = Math.max(-1, Math.min(1, dx / 260));
        if (pointerY < 200) nitro = true;
      }
      // A stale pointer never steers: only a pointer moved in the last
      // 2.5 seconds counts as the driver.
      if (pointerSeen && performance.now() - pointerSeenAt > 2500) pointerSeen = false;
      return { steer, throttle, brake, nitro };
    },
    /** The edge-triggered actions since the last call; clears them. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
