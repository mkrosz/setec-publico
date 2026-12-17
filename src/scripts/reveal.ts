/**
 * Entrada ao rolar: elementos com [data-reveal] sobem e aparecem quando entram
 * na tela; filhos de [data-reveal-stagger] aparecem um depois do outro.
 * Com "reduzir movimento" nada é animado.
 */
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (const el of document.querySelectorAll<HTMLElement>('[data-reveal]')) {
    gsap.from(el, {
      y: 28,
      autoAlpha: 0,
      duration: 1,
      ease: 'expo.out',
      scrollTrigger: { trigger: el, start: 'top 88%', once: true },
    });
  }

  for (const group of document.querySelectorAll<HTMLElement>('[data-reveal-stagger]')) {
    gsap.from(group.children, {
      y: 40,
      autoAlpha: 0,
      duration: 1.1,
      ease: 'expo.out',
      stagger: 0.12,
      scrollTrigger: { trigger: group, start: 'top 85%', once: true },
    });
  }
}
