/**
 * Partículas da Hero: milhares de pontos de luz que formam o mascote da SETEC.
 *
 * - Entrada: os pontos vêm espalhados de longe e se juntam no mascote.
 * - Mouse: os pontos perto do cursor se afastam e voltam sozinhos (tudo na GPU).
 * - Rolagem: o mascote se desfaz e vira a cabeça do logo em traço; no fim, os
 *   pontos se espalham.
 *
 * As formas saem das próprias imagens em /public: cada ponto é um pixel
 * sorteado da imagem, com a cor dele.
 */
import * as THREE from 'three';

export interface ParticleOptions {
  lite: boolean;
  still: boolean;
}

export interface HeroParticles {
  setPointer(x: number, y: number, active: boolean): void;
  setScroll(progress: number): void;
  /** Começa a entrada (os pontos se juntam). Segue o relógio real, não os quadros. */
  playIntro(duration: number): void;
  setTheme(theme: 'dark' | 'light'): void;
  setActive(active: boolean): void;
  ready: Promise<void>;
  dispose(): void;
}

interface Shape {
  positions: Float32Array;
  colors: Float32Array;
  /** Luminância original de cada pixel (0 = contorno preto, 1 = branco). */
  lums: Float32Array;
}

interface SampleOptions {
  count: number;
  /** Altura da forma em unidades da cena. */
  height: number;
  /** Recorte da imagem original [x, y, largura, altura], em pixels. */
  crop?: [number, number, number, number];
  /** Resolução da amostragem (largura em pixels). */
  resolution: number;
  /** Profundidade: pontos mais claros vêm para frente. */
  depth: number;
}

const rand = (() => {
  let s = 20261217;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
})();

async function loadImage(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

/** Sorteia `count` pixels visíveis da imagem e devolve posições e cores. */
function sampleImage(img: HTMLImageElement, o: SampleOptions): Shape {
  const [cx, cy, cw, ch] = o.crop ?? [0, 0, img.naturalWidth, img.naturalHeight];
  const w = o.resolution;
  const h = Math.round((w * ch) / cw);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, cx, cy, cw, ch, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  // Pixels visíveis e o retângulo que os contém (para centralizar a forma)
  const visible: number[] = [];
  let minX = w, maxX = 0, minY = h, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 110) {
        visible.push(y * w + x);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const unit = o.height / Math.max(1, maxY - minY);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const positions = new Float32Array(o.count * 3);
  const colors = new Float32Array(o.count * 3);
  const lums = new Float32Array(o.count);

  for (let i = 0; i < o.count; i++) {
    const idx = visible[Math.floor(rand() * visible.length)] ?? 0;
    const px = idx % w;
    const py = Math.floor(idx / w);
    let r = data[idx * 4] / 255;
    let g = data[idx * 4 + 1] / 255;
    let b = data[idx * 4 + 2] / 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    lums[i] = lum;

    // O contorno preto do desenho sumiria no fundo escuro: vira roxo profundo
    if (lum < 0.18) {
      r = 0.36;
      g = 0.16;
      b = 0.72;
    }

    positions[i * 3] = (px + rand() - 0.5 - midX) * unit;
    positions[i * 3 + 1] = -(py + rand() - 0.5 - midY) * unit;
    positions[i * 3 + 2] = (lum - 0.45) * o.depth + (rand() - 0.5) * 0.25;
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  return { positions, colors, lums };
}

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uIntro;
  uniform float uMorph;
  uniform float uScatter;
  uniform vec3 uMouse;
  uniform float uMouseForce;
  uniform float uSize;
  uniform float uPixelRatio;
  uniform vec3 uColorB;
  uniform vec3 uColorHot;
  uniform float uDarken;

  attribute vec3 aTargetB;
  attribute vec3 aColorA;
  attribute float aLum;
  attribute vec3 aFar;
  attribute vec3 aDir;
  attribute float aSeed;
  attribute float aSize;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    // Cada ponto tem seu próprio atraso: a forma se monta e se desfaz em ondas
    float intro = smoothstep(aSeed * 0.45, aSeed * 0.45 + 0.55, uIntro);
    float morph = smoothstep(aSeed * 0.5, aSeed * 0.5 + 0.5, uMorph);

    vec3 shape = mix(position, aTargetB, morph);
    // No meio da troca de forma os pontos fazem um arco para fora
    shape += aDir * sin(morph * 3.14159) * 1.4;

    vec3 p = mix(aFar, shape, intro);

    // Respiração: cada ponto oscila de leve
    p += vec3(
      sin(uTime * 0.9 + aSeed * 40.0),
      cos(uTime * 0.7 + aSeed * 31.0),
      sin(uTime * 0.6 + aSeed * 17.0)
    ) * 0.025;

    // Mouse: empurra os pontos próximos para fora e para frente
    vec2 d = p.xy - uMouse.xy;
    float dist = length(d);
    float push = smoothstep(1.6, 0.0, dist) * uMouseForce;
    p.xy += normalize(d + 0.0001) * push * (0.9 + aSeed * 0.6);
    p.z += push * 1.2;

    // Fim da rolagem: a forma explode
    p += aDir * uScatter * (5.0 + aSeed * 6.0);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * aSize * uPixelRatio * (10.0 / -mv.z) * (1.0 + push * 0.8);

    // Tema claro: escala de roxos pela luminância original do desenho, do
    // contorno quase preto ao rosto lilás, para o mascote ter contraste no branco
    vec3 ink = vec3(0.09, 0.03, 0.20);
    vec3 violet = vec3(0.36, 0.09, 0.76);
    vec3 purple = vec3(0.60, 0.33, 0.97);
    vec3 lilac = vec3(0.78, 0.62, 1.0);
    vec3 onLight = mix(ink, violet, smoothstep(0.05, 0.28, aLum));
    onLight = mix(onLight, purple, smoothstep(0.35, 0.65, aLum));
    onLight = mix(onLight, lilac, smoothstep(0.75, 0.95, aLum));
    vec3 base = mix(mix(aColorA, onLight, uDarken), uColorB, morph);
    vColor = mix(base, uColorHot, push * 0.85);
    vAlpha = (0.35 + 0.65 * intro) * (1.0 - uScatter * 0.85);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uAlpha;
  uniform float uHard;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    // Escuro: brilho suave. Claro: ponto de borda nítida, que aparece no branco
    a = mix(a * a, smoothstep(0.5, 0.32, d), uHard);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a * vAlpha * uAlpha);
  }
`;

export function createHeroParticles(container: HTMLElement, opts: ParticleOptions): HeroParticles {
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 12);

  const holder = new THREE.Group();
  scene.add(holder);

  const count = opts.lite ? 7000 : 16000;
  const uniforms = {
    uTime: { value: 0 },
    uIntro: { value: opts.still ? 1 : 0 },
    uMorph: { value: 0 },
    uScatter: { value: 0 },
    uMouse: { value: new THREE.Vector3(99, 99, 0) },
    uMouseForce: { value: 0 },
    uSize: { value: opts.lite ? 5.2 : 4.4 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uColorB: { value: new THREE.Color('#d8b4fe') },
    uColorHot: { value: new THREE.Color('#f0abfc') },
    uAlpha: { value: 1 },
    uDarken: { value: 0 },
    uHard: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  let points: THREE.Points | null = null;

  // ---------- Estado ----------
  const pointer = new THREE.Vector2();
  const pointerSmooth = new THREE.Vector2();
  let pointerActive = false;
  let force = 0;
  let scroll = 0;
  let active = false;
  let shapeHeight = 5;
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3();
  let last = performance.now();
  let introStart = -1;
  let introDuration = 3200;
  // power3.inOut, a mesma curva do GSAP
  const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  const ready = Promise.all([loadImage('/logo-mascote.png'), loadImage('/logo-outline.png')]).then(
    ([mascot, outline]) => {
      const a = sampleImage(mascot, { count, height: 5.4, resolution: opts.lite ? 180 : 260, depth: 1.4 });
      // Só a cabeça do logo em traço (lado esquerdo da imagem)
      const b = sampleImage(outline, {
        count,
        height: 4.6,
        resolution: opts.lite ? 200 : 300,
        crop: [50, 20, 470, 500],
        depth: 0.2,
      });

      const far = new Float32Array(count * 3);
      const dir = new Float32Array(count * 3);
      const seed = new Float32Array(count);
      const size = new Float32Array(count);
      const v = new THREE.Vector3();
      for (let i = 0; i < count; i++) {
        v.randomDirection();
        dir.set([v.x, v.y, v.z], i * 3);
        const r = 7 + rand() * 9;
        far.set([v.x * r * 1.6, v.y * r, v.z * r - 4], i * 3);
        seed[i] = rand();
        // Poucos pontos grandes dão brilho de "estrela"
        size[i] = rand() > 0.97 ? 2.4 : 0.6 + rand() * 0.8;
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(a.positions, 3));
      geometry.setAttribute('aColorA', new THREE.BufferAttribute(a.colors, 3));
      geometry.setAttribute('aLum', new THREE.BufferAttribute(a.lums, 1));
      geometry.setAttribute('aTargetB', new THREE.BufferAttribute(b.positions, 3));
      geometry.setAttribute('aFar', new THREE.BufferAttribute(far, 3));
      geometry.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      geometry.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40);

      points = new THREE.Points(geometry, material);
      holder.add(points);
      resize();
      render(0);
    },
  );

  function resize() {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    const aspect = w / h;
    renderer.setSize(w, h, false);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    const halfH = camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const halfW = halfH * aspect;
    if (aspect >= 1.05) {
      // Tela deitada: mascote à direita, texto à esquerda
      shapeHeight = Math.min(halfH * 1.5, halfW * 0.9);
      holder.position.set(halfW * 0.42, -halfH * 0.02, 0);
    } else {
      // Tela em pé: mascote em cima, texto embaixo
      shapeHeight = Math.min(halfH * 0.85, halfW * 1.5);
      holder.position.set(0, halfH * 0.42, 0);
    }
    holder.scale.setScalar(shapeHeight / 5.4);
    if (!active) render(0);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  function render(dt: number) {
    uniforms.uTime.value += dt;
    if (introStart >= 0) {
      uniforms.uIntro.value = easeInOut(Math.min(1, (performance.now() - introStart) / introDuration));
    }
    const k = opts.still ? 1 : 1 - Math.pow(0.004, dt);
    pointerSmooth.lerp(pointer, k);
    force += ((pointerActive ? 1 : 0) - force) * (opts.still ? 1 : 1 - Math.pow(0.05, dt));

    // O mascote vira um pouco na direção do cursor
    holder.rotation.y = pointerSmooth.x * 0.35 + Math.sin(uniforms.uTime.value * 0.25) * 0.08;
    holder.rotation.x = -pointerSmooth.y * 0.18;

    // Cursor no espaço da forma
    holder.updateMatrixWorld();
    raycaster.setFromCamera(pointerSmooth, camera);
    if (raycaster.ray.intersectPlane(plane, hit)) {
      holder.worldToLocal(hit);
      uniforms.uMouse.value.copy(hit);
    }
    uniforms.uMouseForce.value = force;
    uniforms.uMorph.value = Math.min(1, scroll / 0.5);
    uniforms.uScatter.value = Math.max(0, (scroll - 0.55) / 0.45);

    renderer.render(scene, camera);
  }

  function loop() {
    const now = performance.now();
    render(Math.min((now - last) / 1000, 1 / 20));
    last = now;
  }

  return {
    ready,
    setPointer(x, y, isActive) {
      pointer.set(x, y);
      pointerActive = isActive;
    },
    setScroll(p) {
      scroll = p;
      if (!active) render(0);
    },
    playIntro(duration) {
      introStart = performance.now();
      introDuration = duration * 1000;
    },
    setTheme(theme) {
      const light = theme === 'light';
      // Soma de luz some no fundo branco: no claro os pontos são pintados por cima
      material.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
      uniforms.uColorB.value.set(light ? '#6d28d9' : '#d8b4fe');
      uniforms.uColorHot.value.set(light ? '#c026d3' : '#f0abfc');
      uniforms.uAlpha.value = light ? 0.95 : 1;
      uniforms.uDarken.value = light ? 1 : 0;
      uniforms.uHard.value = light ? 1 : 0;
      uniforms.uSize.value = (opts.lite ? 5.2 : 4.4) * (light ? 0.85 : 1);
      material.needsUpdate = true;
      if (!active) render(0);
    },
    setActive(next) {
      if (opts.still || next === active) return;
      active = next;
      if (active) {
        last = performance.now();
        renderer.setAnimationLoop(loop);
      } else {
        renderer.setAnimationLoop(null);
      }
    },
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      points?.geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
