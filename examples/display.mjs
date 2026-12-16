// Keep game logic and pointer coordinates in the original design space.
export function fitCanvas(canvas) {
  const { width, height } = canvas;
  const ctx = canvas.getContext('2d');
  const observer = new ResizeObserver(([{ contentRect }]) => {
    // Limit the backing store on high-density screens.
    const scale = Math.min(3, contentRect.width * devicePixelRatio / width);
    if (scale <= 0) return;
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    if (canvas.width === w && canvas.height === h) return;
    canvas.width = w;
    canvas.height = h;
    ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
  });
  observer.observe(canvas);
  return ctx;
}
