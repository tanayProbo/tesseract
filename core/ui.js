// ui.js — premium HUD: loader, title card, gesture legend, telemetry.
export function createUI({ title, subtitle, accent = '#38f6ff', gestures = [] }) {
  document.documentElement.style.setProperty('--accent', accent);
  const root = document.createElement('div');
  root.className = 'cv-ui';
  root.innerHTML = `
    <div class="cv-loader" id="cv-loader">
      <div class="cv-loader-inner">
        <div class="cv-ring"><span></span><span></span><span></span></div>
        <h1 class="cv-loader-title">${title}</h1>
        <p class="cv-loader-sub">${subtitle}</p>
        <div class="cv-bar"><i id="cv-bar"></i></div>
        <p class="cv-status" id="cv-status">Initializing…</p>
      </div>
    </div>
    <header class="cv-header glass">
      <div class="cv-dot"></div>
      <div><h2>${title}</h2><p>${subtitle}</p></div>
    </header>
    <aside class="cv-legend glass">
      <h3>Gestures</h3>
      ${gestures.map((g) => `<div class="cv-g"><span>${g[0]}</span><b>${g[1]}</b></div>`).join('')}
      <div class="cv-g dim"><span>H</span><b>Toggle camera preview</b></div>
    </aside>
    <footer class="cv-telemetry glass" id="cv-telemetry"></footer>`;
  document.body.appendChild(root);
  const bar = root.querySelector('#cv-bar');
  const status = root.querySelector('#cv-status');
  const tele = root.querySelector('#cv-telemetry');
  const loader = root.querySelector('#cv-loader');
  let fpsFrames = 0, fpsT = performance.now(), fps = 0;
  return {
    status(msg, p = null, warn = false) {
      status.textContent = msg;
      status.classList.toggle('warn', warn);
      if (p !== null) bar.style.width = `${Math.round(p * 100)}%`;
      if (p === 1) setTimeout(() => loader.classList.add('done'), warn ? 1600 : 500);
    },
    /** Call every render frame with key/value telemetry. */
    telemetry(tracker, extra = {}) {
      fpsFrames++;
      const now = performance.now();
      if (now - fpsT > 500) { fps = Math.round((fpsFrames * 1000) / (now - fpsT)); fpsFrames = 0; fpsT = now; }
      else return;
      const hands = tracker.getHands();
      const rows = {
        RENDER: `${fps} fps`,
        TRACK: tracker.usingMouse ? 'mouse' : `${tracker.fps} hz`,
        HANDS: hands.length,
        GESTURE: hands.map((h) => (h.pinching ? 'PINCH' : h.fist ? 'FIST' : h.open ? 'OPEN' : h.point ? 'POINT' : h.peace ? 'PEACE' : '—')).join(' · ') || '—',
        ...extra,
      };
      tele.innerHTML = Object.entries(rows).map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    },
  };
}
