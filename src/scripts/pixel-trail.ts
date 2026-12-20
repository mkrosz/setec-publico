/**
 * Rastro de pixels: por onde o mouse (ou o dedo) passa, acende uma mancha de
 * quadradinhos roxos, no mesmo estilo pontilhado (Bayer 4x4) do fundo da Hero.
 * O rastro vai apagando sozinho, devagar, em cerca de 3 a 4 segundos.
 *
 * Leve: um canvas 2D, e o laço de desenho só roda enquanto há pixel aceso.
 * Com "reduzir movimento", não faz nada.
 */

/** Lado de cada célula da grade, em px de tela. */
const CELL = 8;
/** Lado do quadradinho desenhado dentro da célula. */
const DOT = 6;
/** Raio do pincel, em px. */
const RADIUS = 84;
/** Quanto a intensidade cai por segundo (exponencial): maior = some mais rápido. */
const FADE = 0.9;

// Matriz de Bayer 4x4 normalizada: limiar de cada célula para o pontilhado
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

const COLORS = { dark: '155, 92, 246', light: '124, 58, 237' } as const;

export function attachPixelTrail(host: HTMLElement, canvas: HTMLCanvasElement) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const cells = new Map<number, number>(); // chave (col, lin) → intensidade 0..1
  let cols = 0;
  let rows = 0;
  let dpr = 1;
  let raf = 0;
  let last = 0;
  let prev: { x: number; y: number } | null = null;

  const resize = () => {
    const r = host.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    cols = Math.ceil(r.width / CELL);
    rows = Math.ceil(r.height / CELL);
  };
  new ResizeObserver(resize).observe(host);
  resize();

  const stamp = (x: number, y: number) => {
    const c0 = Math.max(0, Math.floor((x - RADIUS) / CELL));
    const c1 = Math.min(cols - 1, Math.floor((x + RADIUS) / CELL));
    const r0 = Math.max(0, Math.floor((y - RADIUS) / CELL));
    const r1 = Math.min(rows - 1, Math.floor((y + RADIUS) / CELL));
    for (let c = c0; c <= c1; c++) {
      for (let r = r0; r <= r1; r++) {
        const d = Math.hypot(c * CELL + CELL / 2 - x, r * CELL + CELL / 2 - y) / RADIUS;
        if (d >= 1) continue;
        const v = 1 - d * d; // mais forte no centro do pincel
        const key = r * cols + c;
        if ((cells.get(key) ?? 0) < v) cells.set(key, v);
      }
    }
  };

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const decay = Math.exp(-dt * FADE);
    const color = COLORS[document.documentElement.classList.contains('light') ? 'light' : 'dark'];

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = `rgb(${color})`;
    const off = (CELL - DOT) / 2;

    for (const [key, v] of cells) {
      const nv = v * decay;
      if (nv < 0.04) {
        cells.delete(key);
        continue;
      }
      cells.set(key, nv);
      const c = key % cols;
      const r = Math.floor(key / cols);
      // Pontilhado: a célula só acende se a intensidade passa do limiar de Bayer
      if (nv > BAYER[(r % 4) * 4 + (c % 4)]) {
        ctx.globalAlpha = Math.min(1, 0.35 + nv);
        ctx.fillRect(c * CELL + off, r * CELL + off, DOT, DOT);
      }
    }
    ctx.globalAlpha = 1;
    raf = cells.size ? requestAnimationFrame(frame) : 0;
  };

  const move = (clientX: number, clientY: number) => {
    const r = host.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    // Preenche o caminho entre dois movimentos para o rastro sair contínuo
    if (prev) {
      const dist = Math.hypot(x - prev.x, y - prev.y);
      const steps = Math.min(24, Math.ceil(dist / (RADIUS / 3)));
      for (let i = 1; i < steps; i++) stamp(prev.x + ((x - prev.x) * i) / steps, prev.y + ((y - prev.y) * i) / steps);
    }
    stamp(x, y);
    prev = { x, y };
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };

  host.addEventListener('pointermove', (e) => move(e.clientX, e.clientY), { passive: true });
  host.addEventListener(
    'touchmove',
    (e) => {
      const t = e.touches[0];
      if (t) move(t.clientX, t.clientY);
    },
    { passive: true },
  );
  host.addEventListener('pointerleave', () => (prev = null));
  host.addEventListener('touchend', () => (prev = null));
}
