/**
 * Orquestra a Hero: entrada animada (GSAP) e fundo de pixels em shader
 * (Paper Shaders) que deriva devagar e reage ao mouse e ao dedo.
 *
 * - prefers-reduced-motion: o fundo aparece parado e não reage.
 * - Sem WebGL: fica só a cor de fundo da Hero.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { HeroShader } from './shader';

gsap.registerPlugin(ScrollTrigger);

const root = document.documentElement;
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/<>_';

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Efeito "decodificando": as letras embaralham até formar o texto final. */
function scramble(el: HTMLElement, duration = 1.1) {
  const final = el.textContent ?? '';
  const state = { p: 0 };
  return gsap.to(state, {
    p: 1,
    duration,
    ease: 'none',
    onUpdate: () => {
      const fixed = Math.floor(state.p * final.length);
      let out = final.slice(0, fixed);
      for (let i = fixed; i < final.length; i++) {
        out += final[i] === ' ' ? ' ' : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      }
      el.textContent = out;
    },
    onComplete: () => {
      el.textContent = final;
    },
  });
}

function initHero(hero: HTMLElement) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const lite = coarse || window.innerWidth < 768;
  const hasGL = webglAvailable();

  const shaderEl = hero.querySelector<HTMLElement>('[data-hero-shader]');
  const canvasEl = hero.querySelector<HTMLElement>('[data-shader-canvas]');
  const contentEl = hero.querySelector<HTMLElement>('[data-hero-content]');
  const badgeText = hero.querySelector<HTMLElement>('[data-hero-badge-text]');
  const all = (sel: string) => Array.from(hero.querySelectorAll<HTMLElement>(sel));

  // ---------- Entrada do texto ----------
  const intro = gsap.timeline({ paused: true, defaults: { ease: 'expo.out' } });
  if (!reduced) {
    intro
      .fromTo(all('[data-hero-meta] .hero-reveal'), { y: -12, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1, stagger: 0.1 }, 0)
      .fromTo(all('[data-hero-kicker]'), { y: 12, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1 }, 0.1)
      // A edição ("SETEC XXXIII") se "decodifica" letra a letra
      .add(badgeText ? scramble(badgeText) : gsap.timeline(), 0.1)
      // Linhas do título sobem de trás de uma máscara
      .fromTo(
        all('.hero-line-inner'),
        { yPercent: 110, skewY: 6, autoAlpha: 1 },
        { yPercent: 0, skewY: 0, autoAlpha: 1, duration: 1.4, stagger: 0.14 },
        0.25,
      )
      .fromTo(all('[data-hero-copy]'), { y: 20, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1.2 }, 0.75)
      .fromTo(all('[data-hero-actions] .hero-reveal'), { y: 20, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1.1, stagger: 0.1 }, 0.9);
  }
  // O estado inicial já foi aplicado pelo GSAP: libera o CSS que escondia o texto
  root.classList.remove('hero-pending');
  intro.play();

  // ---------- Shader de fundo (carregado sob demanda) ----------
  let shader: HeroShader | null = null;
  if (hasGL && shaderEl && canvasEl) {
    import('./shader')
      .then(({ createHeroShader }) => {
        const created = createHeroShader(canvasEl, { lite, still: reduced });
        shader = created;
        const applyTheme = () => created.setTheme(root.classList.contains('light') ? 'light' : 'dark');
        applyTheme();
        new MutationObserver(applyTheme).observe(root, { attributes: true, attributeFilter: ['class'] });
        return created.ready;
      })
      .then(() => shaderEl.classList.add('is-live'))
      .catch(() => shaderEl.classList.remove('is-live'));
  }

  if (reduced) return;

  // ---------- Mouse / dedo ----------
  // O tecido só se mexe quando o ponteiro se move. No toque, o dedo deslizando
  // conta também durante a rolagem (touchmove).
  const point = (clientX: number, clientY: number) => {
    const r = hero.getBoundingClientRect();
    shader?.setPointer((clientX - r.left) / r.width, (clientY - r.top) / r.height);
  };
  hero.addEventListener('pointermove', (e) => point(e.clientX, e.clientY), { passive: true });
  hero.addEventListener(
    'touchmove',
    (e) => {
      const t = e.touches[0];
      if (t) point(t.clientX, t.clientY);
    },
    { passive: true },
  );

  // ---------- Rolagem ----------
  const range = { trigger: hero, start: 'top top', end: 'bottom top' };
  if (contentEl) {
    gsap.to(contentEl, { y: -80, autoAlpha: 0, ease: 'none', scrollTrigger: { ...range, end: '70% top', scrub: 0.5 } });
  }
}

const hero = document.querySelector<HTMLElement>('[data-hero]');
if (hero) initHero(hero);
else root.classList.remove('hero-pending');
