/**
 * Fundo do card das redes sociais: ondas de pixels que saem do mascote, como
 * um sinal sendo transmitido. É o shader "dithering" do Paper Shaders na forma
 * "ripple", no mesmo estilo pontilhado (Bayer 4x4) do fundo da Hero.
 *
 * O Paper já pausa o desenho quando o card sai da tela ou a aba fica oculta.
 * Com "reduzir movimento", as ondas aparecem paradas.
 */
import {
  ShaderMount,
  ShaderFitOptions,
  DitheringShapes,
  DitheringTypes,
  getShaderColorFromString,
  ditheringFragmentShader,
} from '@paper-design/shaders';

const INK = { dark: '#9b5cf6', light: '#8b5cf6' } as const;

export function mountSocialShader(el: HTMLElement) {
  const root = document.documentElement;
  const ink = () => getShaderColorFromString(INK[root.classList.contains('light') ? 'light' : 'dark']);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const mount = new ShaderMount(
    el,
    ditheringFragmentShader,
    {
      u_fit: ShaderFitOptions.cover,
      u_scale: 0.9,
      u_rotation: 0,
      u_originX: 0.5,
      u_originY: 0.5,
      // Centro das ondas atrás do mascote (canto inferior direito do card)
      u_offsetX: 0.32,
      u_offsetY: -0.28,
      u_worldWidth: 0,
      u_worldHeight: 0,
      u_colorBack: [0, 0, 0, 0],
      u_colorFront: ink(),
      u_shape: DitheringShapes.ripple,
      u_type: DitheringTypes['4x4'],
      u_pxSize: 3,
    },
    undefined,
    still ? 0 : 0.7,
    0,
    1,
    800 * 600,
  );

  new MutationObserver(() => mount.setUniforms({ u_colorFront: ink() })).observe(root, {
    attributes: true,
    attributeFilter: ['class'],
  });
  el.classList.add('is-live');
}
