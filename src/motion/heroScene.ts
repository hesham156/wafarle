/**
 * مشهد هالات البانر الرئيسي — Three.js بمادة شيدر واحدة على مستوى واحد.
 *
 * هذا الملف يُحمَّل ديناميكياً من HeroCanvas، ولا يدخل حزمة الصفحة الأولى.
 * نستورد الأسماء المستخدمة فقط من three (لا `import * as THREE`) حتى يحذف
 * المُجمِّع بقية المكتبة.
 *
 * التكلفة: مستوى واحد (draw call واحد) بمعدل بكسلات أقل من دقة الشاشة،
 * والرسم يتوقف عند خروج البانر من الشاشة أو إخفاء التبويب.
 */
import {
  AdditiveBlending,
  Camera,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
} from 'three';

export type HeroSceneHandle = { dispose: () => void };

const VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const FRAGMENT = `
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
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
  col += vec3(0.22, 0.87, 0.68) * glow(p, c0, 0.34) * 0.55;
  col += vec3(0.23, 0.40, 0.92) * glow(p, c1, 0.42) * 0.40;
  col += vec3(0.07, 0.72, 0.62) * glow(p, c2, 0.30) * 0.32;

  vec2 pp = vec2((uPointer.x - 0.5) * aspect, uPointer.y - 0.5);
  col += vec3(0.35, 0.95, 0.80) * glow(p, pp, 0.45) * 0.22;

  // تلاشٍ عند الأطراف حتى لا يظهر حدّ للصورة
  col *= smoothstep(1.1, 0.3, length(p));

  float alpha = clamp(max(col.r, max(col.g, col.b)) * 1.6, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha * 0.9);
}
`;

export function createHeroScene(canvas: HTMLCanvasElement): HeroSceneHandle | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
  } catch {
    // متصفح رفض سياق WebGL (أو لا يدعمه): البانر يبقى على تصميمه الثابت
    return null;
  }

  renderer.setClearAlpha(0);

  const scene = new Scene();
  const camera = new Camera();
  const uniforms = {
    uTime: { value: 0 },
    uRes: { value: new Vector2(1, 1) },
    uPointer: { value: new Vector2(0.5, 0.5) },
  };
  const geometry = new PlaneGeometry(2, 2);
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    // أقل من دقة الشاشة: التوهج الناعم لا يُظهر الفرق، والتكلفة تنخفض للنصف تقريباً
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * 0.6);
    renderer.setSize(width, height, false);
    uniforms.uRes.value.set(width, height);
  };
  resize();

  const pointerTarget = new Vector2(0.5, 0.5);
  const onPointer = (event: PointerEvent) => {
    pointerTarget.set(
      event.clientX / Math.max(window.innerWidth, 1),
      1 - event.clientY / Math.max(window.innerHeight, 1)
    );
  };

  let inView = true;
  const intersection = new IntersectionObserver((entries) => {
    inView = entries.some((entry) => entry.isIntersecting);
  });
  intersection.observe(canvas);

  let frame = 0;
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (inView && !document.hidden) {
      uniforms.uTime.value += dt;
      uniforms.uPointer.value.lerp(pointerTarget, 0.06);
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
    dispose() {
      cancelAnimationFrame(frame);
      intersection.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
