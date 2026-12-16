(() => {
  const road = document.querySelector('[data-road]');
  const context = road.getContext('2d');
  const intro = document.querySelector('[data-intro]');
  const finish = document.querySelector('[data-finish]');
  const drive = document.querySelector('[data-drive]');
  const count = document.querySelector('[data-count]');
  const time = document.querySelector('[data-time]');
  const feedback = document.querySelector('[data-feedback]');
  const result = document.querySelector('[data-result]');
  const chime = document.querySelector('[data-chime]');
  const sound = document.querySelector('[data-sound]');
  const left = document.querySelector('[data-left]');
  const replay = document.querySelector('[data-replay]');
  const parentOrigin = new URLSearchParams(location.search).get('parentOrigin');
  const duration = 60_000;
  const stopSpacing = 3_000;
  const route = [1, 0, 2, 1, 2, 0, 1, 0, 2, 2, 1, 0, 2, 0, 1, 2, 1, 0, 2, 1];
  const laneNames = ['左侧', '中间', '右侧'];
  const crossing = 157;
  let lane = 1;
  let delivered = 0;
  let passed = 0;
  let checkpointLanes = [];
  let startedAt = 0;
  let pausedAt = null;
  let frame = 0;
  let active = false;

  function report(type, value, proof) {
    if (parent !== window && parentOrigin && /^https?:\/\/[^/]+$/.test(parentOrigin)) {
      parent.postMessage({ channel: 'youxia', version: 1, type, value, proof }, parentOrigin);
    }
  }

  function playChime() {
    if (!chime.muted) {
      chime.currentTime = 0;
      chime.play().catch(() => {});
    }
  }

  function roadX(laneIndex, y) {
    const progress = (y - 31) / (road.height - 31);
    return road.width / 2 + (laneIndex - 1) * (23 + 105 * progress);
  }

  function polygon(points, color) {
    context.fillStyle = color;
    context.beginPath();
    points.forEach(([x, y], index) => index === 0 ? context.moveTo(x, y) : context.lineTo(x, y));
    context.closePath();
    context.fill();
  }

  function rect(x, y, width, height, color) {
    context.fillStyle = color;
    context.fillRect(Math.round(x), Math.round(y), width, height);
  }

  function paint(elapsed) {
    if (!context) return;
    context.clearRect(0, 0, road.width, road.height);
    polygon([[200, 31], [280, 31], [460, 210], [20, 210]], '#392e48');
    polygon([[197, 31], [200, 31], [27, 210], [20, 210]], '#f2aa8a');
    polygon([[280, 31], [283, 31], [460, 210], [453, 210]], '#f2aa8a');
    for (let dash = 0; dash < 8; dash += 1) {
      const y = 32 + (dash * 23 + elapsed / 18) % 178;
      for (const border of [0.5, 1.5]) {
        rect(roadX(border, y) - 1, y, y > 120 ? 4 : 2, y > 120 ? 9 : 5, '#e5beab');
      }
    }
    for (let mark = 0; mark < 17; mark += 1) {
      rect(roadX(-0.48, crossing) + mark * 18, crossing, 10, 2, '#ffd97f');
    }
    if (passed < route.length) {
      const fraction = (elapsed - passed * stopSpacing) / stopSpacing;
      const y = 37 + fraction * (crossing - 37);
      const x = roadX(route[passed], y);
      const width = Math.round(13 + fraction * 20);
      rect(x - width / 2, y - 16, width, 16, '#ffd98d');
      rect(x - width / 2 + 3, y - 13, width - 6, 4, '#a65b62');
      rect(x - 2, y, 4, 7, '#fff1cb');
    }
    const carX = roadX(lane, crossing + 20);
    rect(carX - 15, crossing + 10, 30, 24, '#efb365');
    rect(carX - 11, crossing + 4, 22, 13, '#ffe0a0');
    rect(carX - 8, crossing + 8, 16, 8, '#57465e');
    rect(carX - 14, crossing + 25, 28, 6, '#b25e72');
    rect(carX - 13, crossing + 34, 7, 4, '#21182f');
    rect(carX + 6, crossing + 34, 7, 4, '#21182f');
  }

  function showNext(message = '') {
    const laneName = laneNames[route[passed]];
    feedback.textContent = [message, laneName && `下一站在${laneName}车道。`].filter(Boolean).join('');
  }

  function end() {
    active = false;
    drive.hidden = true;
    road.hidden = true;
    finish.hidden = false;
    result.textContent = `${delivered} 件已送达`;
    replay.focus({ preventScroll: true });
    report('finished', delivered, checkpointLanes);
  }

  function tick(now) {
    if (!active || pausedAt !== null) return;
    const elapsed = Math.min(Math.max(0, now - startedAt), duration);
    const reached = Math.floor(elapsed / stopSpacing);
    if (reached > passed) {
      if (reached === passed + 1) checkpointLanes[passed] = lane;
      const success = checkpointLanes[passed] === route[passed];
      passed = reached;
      if (success) {
        delivered += 1;
        count.textContent = `${delivered} 件`;
        playChime();
      }
      showNext(success ? '快件已送达。' : '错过一个门牌。');
    }
    time.textContent = `${Math.ceil((duration - elapsed) / 1000)} 秒`;
    if (elapsed === duration) {
      end();
      return;
    }
    paint(elapsed);
    frame = requestAnimationFrame(tick);
  }

  function start() {
    if (active) return;
    active = true;
    startedAt = performance.now();
    pausedAt = null;
    lane = 1;
    delivered = 0;
    passed = 0;
    checkpointLanes = Array(route.length).fill(null);
    count.textContent = '0 件';
    time.textContent = '60 秒';
    intro.hidden = true;
    finish.hidden = true;
    road.hidden = false;
    drive.hidden = false;
    showNext();
    paint(0);
    left.focus({ preventScroll: true });
    playChime();
    report('started');
    frame = requestAnimationFrame(tick);
  }

  function changeLane(step) {
    if (active) lane = Math.min(2, Math.max(0, lane + step));
  }

  document.querySelector('[data-begin]').addEventListener('click', start);
  replay.addEventListener('click', start);
  left.addEventListener('click', () => changeLane(-1));
  document.querySelector('[data-right]').addEventListener('click', () => changeLane(1));
  sound.addEventListener('click', () => {
    chime.muted = !chime.muted;
    sound.setAttribute('aria-pressed', String(!chime.muted));
    sound.textContent = chime.muted ? '已静音' : '音效开启';
  });
  document.addEventListener('keydown', (event) => {
    if (!active || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    changeLane(event.key === 'ArrowLeft' ? -1 : 1);
  });
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    if (document.hidden) {
      pausedAt = performance.now();
      cancelAnimationFrame(frame);
      return;
    }
    if (pausedAt !== null) {
      startedAt += performance.now() - pausedAt;
      pausedAt = null;
      frame = requestAnimationFrame(tick);
    }
  });
  report('ready');
})();
