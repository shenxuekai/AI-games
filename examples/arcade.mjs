const parentOrigin = new URLSearchParams(location.search).get('parentOrigin');

export function report(type, payload = {}) {
  if (window.parent !== window && parentOrigin && /^https?:\/\/[^/]+$/.test(parentOrigin)) {
    window.parent.postMessage({ channel: 'youxia', version: 1, type, ...payload }, parentOrigin);
  }
}

export function mountArcade({ tickMillis, totalTicks, reset, step, draw, finish }) {
  let tick = 0;
  let active = false;
  let lastFrame = null;
  let accumulator = 0;

  function start() {
    if (active) return;
    reset();
    tick = 0;
    accumulator = 0;
    lastFrame = null;
    active = true;
    report('started');
  }

  function frame(now) {
    const delta = lastFrame === null ? 0 : Math.min(100, Math.max(0, now - lastFrame));
    lastFrame = now;
    if (active && !document.hidden) {
      accumulator += delta;
      while (active && accumulator >= tickMillis) {
        accumulator -= tickMillis;
        step(++tick);
        if (tick === totalTicks) {
          active = false;
          report('finished', finish());
        }
      }
    }
    draw();
    requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', () => { lastFrame = null; });
  requestAnimationFrame(frame);
  report('ready');
  return { start, get active() { return active; } };
}
