/**
 * Orquestra a Hero: entrada animada (GSAP), partículas que formam o mascote
 * (Three.js), reação ao mouse e à rolagem (ScrollTrigger).
 *
 * - prefers-reduced-motion: o mascote aparece montado e parado, sem animações.
 * - Sem WebGL: fica só o texto sobre o fundo em CSS.
 * - Toque (sem mouse): os pontos reagem ao dedo enquanto ele desliza.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { HeroParticles } from './particles';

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

  const sceneEl = hero.querySelector<HTMLElement>('[data-hero-scene]');
  const contentEl = hero.querySelector<HTMLElement>('[data-hero-content]');
  const badgeText = hero.querySelector<HTMLElement>('[data-hero-badge-text]');
  const all = (sel: string) => Array.from(hero.querySelectorAll<HTMLElement>(sel));

  // ---------- Entrada do texto ----------
  const intro = gsap.timeline({ paused: true, defaults: { ease: 'expo.out' } });
  if (!reduced) {
    intro
      .fromTo(all('[data-hero-meta] .hero-reveal'), { y: -12, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1, stagger: 0.1 }, 0)
      .fromTo(all('[data-hero-badge]'), { x: -16, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 1 }, 0.15)
      .add(badgeText ? scramble(badgeText) : gsap.timeline(), 0.15)
      // Linhas do título sobem de trás de uma máscara
      .fromTo(
        all('.hero-line-inner'),
        { yPercent: 110, skewY: 6, autoAlpha: 1 },
        { yPercent: 0, skewY: 0, autoAlpha: 1, duration: 1.4, stagger: 0.14 },
        0.25,
      )
      .fromTo(all('[data-hero-copy]'), { y: 20, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1.2 }, 0.75)
      .fromTo(all('[data-hero-actions] .hero-reveal'), { y: 20, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1.1, stagger: 0.1 }, 0.9)
      .fromTo(all('[data-hero-foot] .hero-reveal'), { y: 12, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 1, stagger: 0.1 }, 1.1)
      .fromTo(all('[data-hero-foot]'), { '--line': 0 }, { '--line': 1, duration: 1.6, ease: 'expo.inOut' }, 0.9);
  }
  // O estado inicial já foi aplicado pelo GSAP: libera o CSS que escondia o texto
  root.classList.remove('hero-pending');
  intro.play();

  // ---------- Partículas (carregadas sob demanda) ----------
  let particles: HeroParticles | null = null;
  let visible = true;
  const syncActive = () => particles?.setActive(visible && !document.hidden);

  // As partículas entram logo depois do título, para a amostragem das imagens
  // não disputar quadros com a animação do texto
  const loadParticles = () => {
    if (!hasGL || !sceneEl) return;
    import('./particles')
      .then(({ createHeroParticles }) => {
        const created = createHeroParticles(sceneEl, { lite, still: reduced });
        particles = created;
        const applyTheme = () => created.setTheme(root.classList.contains('light') ? 'light' : 'dark');
        applyTheme();
        new MutationObserver(applyTheme).observe(root, { attributes: true, attributeFilter: ['class'] });
        return created.ready;
      })
      .then(() => {
        if (!particles) return;
        gsap.to(sceneEl, { autoAlpha: 1, duration: reduced ? 0 : 0.6 });
        if (reduced) return;
        particles.playIntro(3.2);
        syncActive();
      })
      .catch(() => sceneEl.remove());
  };
  window.setTimeout(loadParticles, reduced ? 0 : 600);

  if (reduced) return;

  // ---------- Pausa fora da tela ----------
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncActive();
  }).observe(hero);
  document.addEventListener('visibilitychange', syncActive);

  // ---------- Mouse / dedo ----------
  const onMove = (e: PointerEvent) => {
    const r = hero.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const ny = -(((e.clientY - r.top) / r.height) * 2 - 1);
    particles?.setPointer(nx, ny, true);
  };
  const onLeave = () => particles?.setPointer(0, 0, false);
  hero.addEventListener('pointermove', onMove, { passive: true });
  hero.addEventListener('pointerleave', onLeave);
  hero.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') onLeave();
  });
  hero.addEventListener('pointercancel', onLeave);

  // ---------- Rolagem ----------
  const range = { trigger: hero, start: 'top top', end: 'bottom top' };
  ScrollTrigger.create({ ...range, onUpdate: (self) => particles?.setScroll(self.progress) });
  if (contentEl) {
    gsap.to(contentEl, { y: -80, autoAlpha: 0, ease: 'none', scrollTrigger: { ...range, end: '70% top', scrub: 0.5 } });
  }
}

const hero = document.querySelector<HTMLElement>('[data-hero]');
if (hero) initHero(hero);
else root.classList.remove('hero-pending');
