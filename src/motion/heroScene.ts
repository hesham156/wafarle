/**
 * مشهد البانر الرئيسي — «عالم وفرلي»: كرة من الجزيئات تدور حولها مداران.
 *
 *  - الجزيئات تتجمّع من التشتت إلى الكرة عند أول تشغيل (مقدمة ~2.4 ثانية).
 *  - الكرة تميل نحو المؤشر، وتتفكك وتبهت مع النزول بالصفحة (setProgress من ScrollTrigger).
 *  - خلفها هالات الضوء القديمة (شيدر على مستوى كامل) كما هي.
 *
 * هذا الملف يُحمَّل ديناميكياً من HeroCanvas، ولا يدخل حزمة الصفحة الأولى.
 * نستورد الأسماء المستخدمة فقط من three حتى يحذف المُجمِّع بقية المكتبة.
 *
 * التكلفة: 4 draw calls (هالات + كرة + مداران + توهج المركز)، نحو 3,100 نقطة،
 * والرسم يتوقف عند خروج البانر من الشاشة أو إخفاء التبويب.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Camera,
  Color,
  Group,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
} from 'three';

export type HeroSceneHandle = {
  /** تقدّم التمرير داخل البانر: 0 أعلى الصفحة، 1 عند خروج البانر */
  setProgress: (progress: number) => void;
  dispose: () => void;
};

const MINT = new Color('#38DFAE');
const BLUE = new Color('#3B65F5');

/* ---------------- الهالات (الخلفية) ---------------- */

const AURORA_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const AURORA_FRAGMENT = `
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform float uFade;
varying vec2 vUv;

float glow(vec2 p, vec2 c, float r) {
  return pow(smoothstep(r, 0.0, length(p - c)), 2.0);
}

void main() {
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2((vUv.x - 0.5) * aspect, vUv.y - 0.5);

  vec3 col = vec3(0.0);
  vec2 c0 = vec2(sin(uTime * 0.11) * 0.34, cos(uTime * 0.09) * 0.16 + 0.04);
  vec2 c1 = vec2(cos(uTime * 0.07 + 1.7) * 0.40, sin(uTime * 0.13 + 0.6) * 0.20);
  vec2 c2 = vec2(sin(uTime * 0.05 + 3.4) * 0.46, cos(uTime * 0.08 + 2.2) * 0.14);
  col += vec3(0.22, 0.87, 0.68) * glow(p, c0, 0.34) * 0.45;
  col += vec3(0.23, 0.40, 0.92) * glow(p, c1, 0.42) * 0.34;
  col += vec3(0.07, 0.72, 0.62) * glow(p, c2, 0.30) * 0.26;

  vec2 pp = vec2((uPointer.x - 0.5) * aspect, uPointer.y - 0.5);
  col += vec3(0.35, 0.95, 0.80) * glow(p, pp, 0.45) * 0.18;

  col *= smoothstep(1.1, 0.3, length(p)) * uFade;

  float alpha = clamp(max(col.r, max(col.g, col.b)) * 1.6, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha * 0.9);
}
`;

/* ---------------- كرة الجزيئات ---------------- */

const GLOBE_VERTEX = `
uniform float uTime;
uniform float uIntro;
uniform float uScatter;
uniform float uSize;
uniform float uPixelRatio;
uniform vec3 uColorA;
uniform vec3 uColorB;
attribute vec3 aScatter;
attribute float aSeed;
varying vec3 vColor;
varying float vAlpha;

void main() {
  // تنفّس خفيف لكل نقطة بطور مختلف
  vec3 sphere = position * (1.0 + 0.025 * sin(uTime * 1.3 + aSeed * 6.2831));
  // المقدمة: من موضع متناثر إلى الكرة، والنقاط البعيدة تصل متأخرة قليلاً
  float intro = clamp((uIntro - aSeed * 0.25) / 0.75, 0.0, 1.0);
  intro = 1.0 - pow(1.0 - intro, 3.0);
  vec3 pos = mix(aScatter, sphere, intro);
  // التمرير: الكرة تتفكك للخارج
  pos += normalize(position) * uScatter * (0.8 + aSeed * 2.4);

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;

  float twinkle = 0.65 + 0.35 * sin(uTime * (1.5 + aSeed * 2.5) + aSeed * 40.0);
  gl_PointSize = uSize * (0.55 + aSeed * 0.9) * uPixelRatio * (1.0 / -mv.z);

  // الوجه القريب من الكاميرا أوضح من الخلفي، فيظهر عمق الكرة
  vec3 n = normalize((modelViewMatrix * vec4(position, 0.0)).xyz);
  float facing = smoothstep(-0.7, 0.8, n.z);
  vAlpha = twinkle * mix(0.3, 1.25, facing) * (1.0 - uScatter * 0.35);
  vColor = mix(uColorA, uColorB, smoothstep(-1.0, 1.0, position.y + (aSeed - 0.5) * 0.8));
}
`;

const POINT_FRAGMENT = `
uniform float uOpacity;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float core = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor, core * core * vAlpha * uOpacity);
}
`;

/* ---------------- المداران ---------------- */

const RING_VERTEX = `
uniform float uTime;
uniform float uIntro;
uniform float uSpeed;
uniform float uSize;
uniform float uPixelRatio;
uniform vec3 uColor;
attribute float aAngle;
attribute float aSeed;
varying vec3 vColor;
varying float vAlpha;

const float TAU = 6.28318530718;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;

  // مذنّبان يدوران على المدار: رأس لامع وذيل يتلاشى
  float phase = fract(aAngle / TAU * 2.0 - uTime * uSpeed);
  float tail = pow(phase, 6.0);
  float head = smoothstep(0.985, 1.0, phase);
  // المقدمة: المدار يُرسم تدريجياً حول الكرة
  float drawn = step(aAngle / TAU, uIntro);

  gl_PointSize = uSize * (0.6 + tail * 1.2 + head * 4.0) * uPixelRatio * (1.0 / -mv.z);
  vAlpha = drawn * (0.45 + tail * 0.9 + head) * (0.7 + aSeed * 0.3);
  vColor = mix(uColor, vec3(1.0), head * 0.6);
}
`;

/* ---------------- توهج المركز ---------------- */

const CORE_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const CORE_FRAGMENT = `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float g = pow(smoothstep(1.0, 0.0, d), 2.6);
  float pulse = 0.85 + 0.15 * sin(uTime * 1.4);
  gl_FragColor = vec4(uColor, g * 0.32 * pulse * uOpacity);
}
`;

/* ---------------- أدوات ---------------- */

/** نقاط موزّعة بالتساوي على سطح كرة (حلزون فيبوناتشي) */
function fibonacciSphere(count: number, radius: number) {
  const positions = new Float32Array(count * 3);
  const scatter = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = golden * i;
    // اهتزاز بسيط حتى لا تبدو الشبكة منتظمة أكثر من اللازم
    const jitter = 1 + (Math.random() - 0.5) * 0.06;
    positions[i * 3] = Math.cos(theta) * r * radius * jitter;
    positions[i * 3 + 1] = y * radius * jitter;
    positions[i * 3 + 2] = Math.sin(theta) * r * radius * jitter;

    // موضع البداية: سحابة واسعة حول الكرة
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    const dist = radius * (2.5 + Math.random() * 4);
    scatter[i * 3] = Math.cos(a) * s * dist;
    scatter[i * 3 + 1] = u * dist;
    scatter[i * 3 + 2] = Math.sin(a) * s * dist;

    seeds[i] = Math.random();
  }
  return { positions, scatter, seeds };
}

function ringGeometry(count: number, radius: number) {
  const positions = new Float32Array(count * 3);
  const angles = new Float32Array(count);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const wobble = 1 + (Math.random() - 0.5) * 0.02;
    positions[i * 3] = Math.cos(a) * radius * wobble;
    positions[i * 3 + 1] = (Math.random() - 0.5) * radius * 0.01;
    positions[i * 3 + 2] = Math.sin(a) * radius * wobble;
    angles[i] = a;
    seeds[i] = Math.random();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('aAngle', new BufferAttribute(angles, 1));
  geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));
  return geometry;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
};

/* ---------------- المشهد ---------------- */

export function createHeroScene(canvas: HTMLCanvasElement): HeroSceneHandle | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
  } catch {
    // متصفح رفض سياق WebGL (أو لا يدعمه): البانر يبقى على تصميمه الثابت
    return null;
  }

  renderer.setClearAlpha(0);
  renderer.autoClear = false;

  const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);

  // --- الخلفية: الهالات ---
  const bgScene = new Scene();
  const bgCamera = new Camera();
  const auroraUniforms = {
    uTime: { value: 0 },
    uRes: { value: new Vector2(1, 1) },
    uPointer: { value: new Vector2(0.5, 0.5) },
    uFade: { value: 1 },
  };
  const auroraGeometry = new PlaneGeometry(2, 2);
  const auroraMaterial = new ShaderMaterial({
    vertexShader: AURORA_VERTEX,
    fragmentShader: AURORA_FRAGMENT,
    uniforms: auroraUniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const aurora = new Mesh(auroraGeometry, auroraMaterial);
  aurora.frustumCulled = false;
  bgScene.add(aurora);

  // --- المقدمة: الكرة والمداران ---
  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 12);

  /** الكرة كلها تتحرك كوحدة (موضع/حجم) */
  const anchor = new Group();
  /** الدوران فقط (المؤشر والوقت) — التوهج خارجه حتى يبقى مواجهاً للكاميرا */
  const spinner = new Group();
  anchor.add(spinner);
  scene.add(anchor);

  const RADIUS = 1;
  const sphere = fibonacciSphere(2200, RADIUS);
  const globeGeometry = new BufferGeometry();
  globeGeometry.setAttribute('position', new BufferAttribute(sphere.positions, 3));
  globeGeometry.setAttribute('aScatter', new BufferAttribute(sphere.scatter, 3));
  globeGeometry.setAttribute('aSeed', new BufferAttribute(sphere.seeds, 1));

  const shared = {
    uTime: { value: 0 },
    uIntro: { value: 0 },
    uPixelRatio: { value: pixelRatio },
  };
  const globeUniforms = {
    ...shared,
    uScatter: { value: 0 },
    uSize: { value: 58 },
    uOpacity: { value: 1 },
    uColorA: { value: BLUE },
    uColorB: { value: MINT },
  };
  const globeMaterial = new ShaderMaterial({
    vertexShader: GLOBE_VERTEX,
    fragmentShader: POINT_FRAGMENT,
    uniforms: globeUniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const globe = new Points(globeGeometry, globeMaterial);
  globe.frustumCulled = false;
  spinner.add(globe);

  const ringOpacity = { value: 1 };
  const makeRing = (radius: number, speed: number, color: Color, tiltX: number, tiltZ: number) => {
    const geometry = ringGeometry(460, radius);
    const material = new ShaderMaterial({
      vertexShader: RING_VERTEX,
      fragmentShader: POINT_FRAGMENT,
      uniforms: {
        ...shared,
        uSpeed: { value: speed },
        uSize: { value: 42 },
        uColor: { value: color },
        uOpacity: ringOpacity,
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const ring = new Points(geometry, material);
    ring.frustumCulled = false;
    ring.rotation.set(tiltX, 0, tiltZ);
    anchor.add(ring);
    return { ring, geometry, material };
  };
  const rings = [
    makeRing(RADIUS * 1.5, 0.08, MINT, 1.2, 0.35),
    makeRing(RADIUS * 1.85, -0.055, MINT, 1.32, -0.5),
  ];

  const coreGeometry = new PlaneGeometry(RADIUS * 4.2, RADIUS * 4.2);
  const coreUniforms = { uTime: shared.uTime, uOpacity: { value: 1 }, uColor: { value: MINT } };
  const coreMaterial = new ShaderMaterial({
    vertexShader: CORE_VERTEX,
    fragmentShader: CORE_FRAGMENT,
    uniforms: coreUniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const core = new Mesh(coreGeometry, coreMaterial);
  core.renderOrder = -1;
  anchor.add(core);

  /** موضع الكرة وحجمها الأساسيان (يُحسبان عند تغيير المقاس) */
  const base = { x: 0, y: 0, scale: 1 };

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    auroraUniforms.uRes.value.set(width, height);

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    // تحويل بكسلات البانر إلى إحداثيات المشهد عند عمق الكرة (z = 0)
    const halfH = Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
    const halfW = halfH * camera.aspect;
    const pxToWorld = (2 * halfH) / height;

    // الكرة خلف العنوان نفسه (يمين المحتوى في RTL)، والرسم الأصلي على الشمال يبقى ظاهراً
    const contentRight = Math.min(width, (width + 1200) / 2) - 32;
    const radiusPx = Math.min(270, height * 0.28, width * 0.17);
    const cx = contentRight - radiusPx * 1.1;
    const cy = height * 0.46;
    base.x = (cx / width) * 2 * halfW - halfW;
    base.y = halfH - cy * pxToWorld;
    base.scale = radiusPx * pxToWorld;
  };
  resize();

  // --- المؤشر ---
  const pointerTarget = new Vector2(0.5, 0.5);
  const pointer = new Vector2(0.5, 0.5);
  const onPointer = (event: PointerEvent) => {
    pointerTarget.set(
      event.clientX / Math.max(window.innerWidth, 1),
      1 - event.clientY / Math.max(window.innerHeight, 1)
    );
  };

  // --- التمرير (يأتي من HeroCanvas عبر ScrollTrigger) ---
  let progressTarget = 0;
  let progress = 0;

  let inView = true;
  const intersection = new IntersectionObserver((entries) => {
    inView = entries.some((entry) => entry.isIntersecting);
  });
  intersection.observe(canvas);

  let introTime = 0;
  let spin = 0;
  let frame = 0;
  let last = performance.now();

  const loop = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (inView && !document.hidden) {
      shared.uTime.value += dt;
      auroraUniforms.uTime.value += dt;

      introTime += dt;
      shared.uIntro.value = Math.min(introTime / 2.4, 1);

      pointer.lerp(pointerTarget, 0.05);
      auroraUniforms.uPointer.value.copy(pointer);
      progress = lerp(progress, progressTarget, 0.12);

      // دوران ثابت يتسارع مع التمرير، وميلان نحو المؤشر
      spin += dt * (0.12 + progress * 0.9);
      const px = pointer.x - 0.5;
      const py = pointer.y - 0.5;
      spinner.rotation.y = spin + px * 0.9;
      spinner.rotation.x = 0.25 - py * 0.6;

      // انزياح خفيف مع المؤشر (عمق)، ثم الكرة تكبر وتصعد مع التمرير
      const scroll = smoothstep(0, 1, progress);
      anchor.position.set(base.x + px * base.scale * 0.25, base.y + py * base.scale * 0.18 + scroll * base.scale * 0.8, 0);
      anchor.scale.setScalar(base.scale * (1 + scroll * 0.55));
      rings[0].ring.rotation.z = 0.35 + px * 0.3;
      rings[1].ring.rotation.z = -0.5 - px * 0.25;

      globeUniforms.uScatter.value = smoothstep(0.12, 1, progress) * 2.2;
      const fade = 1 - smoothstep(0.35, 1, progress);
      // خلف النص: أهدأ من كرة مستقلة حتى يبقى العنوان أوضح شيء
      globeUniforms.uOpacity.value = 0.2 + fade * 0.4;
      ringOpacity.value = fade;
      coreUniforms.uOpacity.value = fade * Math.min(introTime / 1.2, 1);
      auroraUniforms.uFade.value = 0.6 + fade * 0.4;

      renderer.clear();
      renderer.render(bgScene, bgCamera);
      renderer.render(scene, camera);
    }
    frame = requestAnimationFrame(loop);
  };
  frame = requestAnimationFrame(loop);

  const onVisibility = () => {
    last = performance.now();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  window.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  return {
    setProgress(value: number) {
      progressTarget = Math.min(Math.max(value, 0), 1);
    },
    dispose() {
      cancelAnimationFrame(frame);
      intersection.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
      auroraGeometry.dispose();
      auroraMaterial.dispose();
      globeGeometry.dispose();
      globeMaterial.dispose();
      rings.forEach(({ geometry, material }) => {
        geometry.dispose();
        material.dispose();
      });
      coreGeometry.dispose();
      coreMaterial.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
