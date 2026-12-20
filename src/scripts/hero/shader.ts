/**
 * Fundo da Hero: padrão de pixels pontilhados (dithering Bayer 4x4) em duas
 * cores, feito com o shader "dithering" do Paper Shaders na forma "warp":
 * manchas de tinta roxa que se desfazem em pontinhos sobre o fundo escuro.
 *
 * Movimento:
 * - Sozinho, o desenho deriva bem devagar (DRIFT), desenhado a no máximo 30
 *   quadros por segundo, e pausa quando a Hero sai da tela ou a aba fica oculta.
 * - O mouse ou o dedo dão um empurrão: a distância percorrida pelo ponteiro
 *   avança o "tempo" do shader, com inércia, e o desenho volta ao ritmo lento.
 */
import {
  ShaderMount,
  ShaderFitOptions,
  DitheringShapes,
  DitheringTypes,
  getShaderColorFromString,
  ditheringFragmentShader,
} from '@paper-design/shaders';

export interface HeroShader {
  /** Posição do ponteiro de 0 a 1 dentro da Hero. */
  setPointer(x: number, y: number): void;
  setTheme(theme: 'dark' | 'light'): void;
  ready: Promise<void>;
  dispose(): void;
}

// Fundo e "tinta" de cada tema
const PALETTES = {
  dark: { back: '#0b0a10', front: '#9b5cf6' },
  light: { back: '#f8fafc', front: '#7c3aed' },
} as const;

/** Ritmo do movimento sozinho (1 = tempo real do shader). */
const DRIFT = 0.12;
/** Intervalo mínimo entre quadros no ritmo lento: ~30 fps. */
const IDLE_FRAME_MS = 1000 / 30;
/** Quanto o desenho "anda" para cada tela de distância que o ponteiro percorre. */
const FLOW = 3600;
/** Momento inicial do shader: escolhido por ter manchas bonitas. */
const START_FRAME = 6000;

export function createHeroShader(
  el: HTMLElement,
  { lite, still = false }: { lite: boolean; still?: boolean },
): HeroShader {
  let theme: 'dark' | 'light' = 'dark';
  const colors = () => ({
    u_colorBack: getShaderColorFromString(PALETTES[theme].back),
    u_colorFront: getShaderColorFromString(PALETTES[theme].front),
  });

  const mount = new ShaderMount(
    el,
    ditheringFragmentShader,
    {
      u_fit: ShaderFitOptions.cover,
      u_scale: lite ? 0.75 : 0.6,
      u_rotation: -25,
      u_originX: 0.5,
      u_originY: 0.5,
      u_offsetX: 0,
      u_offsetY: 0,
      u_worldWidth: 0,
      u_worldHeight: 0,
      ...colors(),
      u_shape: DitheringShapes.warp,
      u_type: DitheringTypes['4x4'],
      // Tamanho do "pixel" em px de tela
      u_pxSize: lite ? 3 : 4,
    },
    undefined,
    0, // sem animação própria
    START_FRAME,
    1, // pixel a pixel: sem suavização, os quadradinhos ficam nítidos
    lite ? 1280 * 800 : 1920 * 1080 * 2,
  );
  const ready = Promise.resolve();

  // ---------- Movimento: deriva lenta + empurrão do ponteiro ----------
  const target = { x: 0.5, y: 0.5 };
  const pos = { x: 0.5, y: 0.5 };
  let frame = START_FRAME;
  let raf = 0;
  let last = 0;

  const draw = () => {
    // Uma só renderização por quadro: o tempo vai junto com os uniforms
    (mount as unknown as { currentFrame: number }).currentFrame = frame;
    mount.setUniforms({
      u_offsetX: (pos.x - 0.5) * 0.06,
      u_offsetY: -(pos.y - 0.5) * 0.06,
    });
  };

  let lastDraw = 0;
  let visible = true;

  const tick = (now: number) => {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // Suavização exponencial: segue rápido e chega devagar (sem tranco)
    const k = 1 - Math.exp(-dt * 3.2);
    const dx = (target.x - pos.x) * k;
    const dy = (target.y - pos.y) * k;
    pos.x += dx;
    pos.y += dy;
    const moving = Math.abs(target.x - pos.x) + Math.abs(target.y - pos.y) > 0.0005;
    frame += Math.hypot(dx, dy) * FLOW + (still ? 0 : dt * 1000 * DRIFT);

    // No ritmo lento basta ~30 fps; com o ponteiro mexendo, todo quadro
    if (moving || now - lastDraw >= IDLE_FRAME_MS) {
      draw();
      lastDraw = now;
    }
    if ((moving || !still) && visible && !document.hidden) raf = requestAnimationFrame(tick);
  };

  const start = () => {
    if (raf || !visible || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };

  // Pausa fora da tela e com a aba oculta
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !still) start();
    else if (!visible) stop();
  });
  io.observe(el);
  const onVisibility = () => (document.hidden ? stop() : !still && start());
  document.addEventListener('visibilitychange', onVisibility);
  if (!still) start();

  return {
    setPointer(x, y) {
      target.x = x;
      target.y = y;
      start();
    },
    setTheme(next) {
      theme = next;
      mount.setUniforms(colors());
    },
    ready,
    dispose() {
      stop();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      mount.dispose();
    },
  };
}
