import * as THREE from "three";

export type LoopOptions = {
  primary: string;
  secondary: string;
  accent: string;
  /** Idle rotation speed. */
  speed: number;
  float: number;
  pointer: number;
  light: number;
  reflection: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  /** Tilt towards the viewer, degrees. */
  tilt: number;
  /** Resting in-plane angle, degrees. */
  angle: number;
  scrollMotion: boolean;
  quality: "high" | "low";
  still: boolean;
  modelUrl?: string;
};

export type LoopController = {
  setActive: (active: boolean) => void;
  setPointer: (x: number, y: number) => void;
  setScroll: (progress: number) => void;
  dispose: () => void;
};

const TAU = Math.PI * 2;

/* ───────────── Geometry: one continuous ribbon ───────────── */

/**
 * Centre line. `u` runs 0..1 and wraps the centre twice (4π), so a single band sweeps an outer arc, dives
 * under itself and returns as a tighter inner arc, leaving the middle open.
 */
function centre(u: number, out: THREE.Vector3) {
  const a = u * TAU * 2;
  const h = a / 2;
  const radius = 1.42 + 0.4 * Math.cos(h) + 0.07 * Math.sin(a + 0.6);
  return out.set(
    radius * Math.cos(a) * 1.1 - 0.1,
    radius * Math.sin(a) * 0.94 + 0.08 * Math.sin(h),
    0.52 * Math.sin(h) + 0.14 * Math.sin(a + 1.1),
  );
}

/** Band roll around the centre line. One half-turn in total, so inner and outer faces become one surface. */
const roll = (u: number) => u * Math.PI + 0.42 + 0.62 * Math.sin(u * TAU + 0.2) + 0.3 * Math.sin(u * TAU * 2 + 0.3);

const halfWidth = (u: number) => 0.36 + 0.1 * Math.cos(u * TAU) + 0.05 * Math.sin(u * TAU * 2 + 0.8);
const halfThickness = (u: number) => 0.088 + 0.026 * Math.sin(u * TAU + 1.2);

const VIEW = new THREE.Vector3(0, 0, 1);
const p0 = new THREE.Vector3();
const p1 = new THREE.Vector3();
const p2 = new THREE.Vector3();
const tangent = new THREE.Vector3();
const facing = new THREE.Vector3();
const side = new THREE.Vector3();
const across = new THREE.Vector3();
const through = new THREE.Vector3();

function surface(u: number, v: number, out: THREE.Vector3) {
  centre(u, p0);
  tangent.subVectors(centre(u + 1e-3, p1), centre(u - 1e-3, p2)).normalize();
  facing.copy(VIEW).addScaledVector(tangent, -VIEW.dot(tangent)).normalize();
  side.crossVectors(tangent, facing);
  const phi = roll(u);
  across.copy(side).multiplyScalar(Math.cos(phi)).addScaledVector(facing, Math.sin(phi));
  through.copy(facing).multiplyScalar(Math.cos(phi)).addScaledVector(side, -Math.sin(phi));
  const c = Math.cos(v);
  const s = Math.sin(v);
  // Soft rolled edges with a shallow channel along the face, which bends reflections like poured metal.
  return out
    .copy(p0)
    .addScaledVector(across, halfWidth(u) * c)
    .addScaledVector(through, halfThickness(u) * s * (0.72 + 1.15 * c * c));
}

/** Contact shading: how much of the hemisphere above a surface point is covered by the rest of the ribbon. */
function occlusion(u: number, position: THREE.Vector3, normal: THREE.Vector3, line: THREE.Vector3[]) {
  let covered = 0;
  for (let k = 0; k < line.length; k++) {
    const distance = Math.abs(k / line.length - u);
    if (Math.min(distance, 1 - distance) < 0.14) continue;
    p1.subVectors(line[k], position);
    const length = p1.length();
    covered += Math.max(0, p1.dot(normal) / length) / (0.12 + length * length * length);
  }
  return Math.max(0.16, Math.exp((-covered / line.length) * 3.4));
}

function ribbonGeometry(segmentsU: number, segmentsV: number) {
  const line = Array.from({ length: 72 }, (_, k) => centre(k / 72, new THREE.Vector3()));
  const count = (segmentsU + 1) * (segmentsV + 1);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const indices: number[] = [];
  const point = new THREE.Vector3();
  const du = new THREE.Vector3();
  const dv = new THREE.Vector3();
  const next = new THREE.Vector3();
  const e = 1.5e-3;
  for (let i = 0; i <= segmentsU; i++) {
    const u = i / segmentsU;
    for (let j = 0; j <= segmentsV; j++) {
      const v = (j / segmentsV) * TAU;
      const at = (i * (segmentsV + 1) + j) * 3;
      surface(u, v, point).toArray(positions, at);
      // Analytic-quality normals: no visible seam where the half-twisted band closes.
      du.subVectors(surface(u + e, v, next), point);
      dv.subVectors(surface(u, v + 0.02, next), point);
      du.cross(dv).normalize().negate().toArray(normals, at);
      const shade = occlusion(u, point, du, line);
      colors.set([shade * shade, shade, Math.pow(shade, 0.8)], at);
      if (i < segmentsU && j < segmentsV) {
        const a = i * (segmentsV + 1) + j;
        const b = a + segmentsV + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.center();
  return geometry;
}

/* ───────────── Studio environment (procedural, no HDR download) ───────────── */

function studioScene(primary: THREE.Color, secondary: THREE.Color, accent: THREE.Color) {
  const scene = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uBlue: { value: primary },
      uTeal: { value: secondary },
      uRed: { value: accent },
      uDeep: { value: new THREE.Color("#07182C") },
      uSonic: { value: new THREE.Color("#276397") },
      uWhite: { value: new THREE.Color("#EAF2FA") },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uBlue, uTeal, uRed, uDeep, uSonic, uWhite;
      // Soft-edged rectangular light centred on direction c.
      float box(vec3 d, vec3 c, vec2 size, float soft){
        c = normalize(c);
        vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), c) + vec3(1e-4, 0.0, 0.0));
        vec3 t = cross(c, r);
        float z = dot(d, c);
        vec2 p = vec2(dot(d, r), dot(d, t)) / max(z, 1e-3);
        vec2 q = smoothstep(size + soft, size - soft, abs(p));
        return z > 0.0 ? q.x * q.y : 0.0;
      }
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = mix(uDeep * 0.35, uSonic * 0.42, smoothstep(-0.6, 1.0, d.y));
        col += uSonic * 0.5 * smoothstep(0.22, 0.0, abs(d.y + 0.12));
        col += uWhite * 6.0 * box(d, vec3(-0.35, 1.0, 0.45), vec2(1.1, 0.17), 0.09);
        col += uWhite * 3.4 * box(d, vec3(-0.15, 0.42, 1.0), vec2(0.85, 0.05), 0.045);
        col += uWhite * 2.2 * box(d, vec3(0.62, 0.05, 1.0), vec2(0.07, 0.75), 0.06);
        col += uBlue * 5.4 * box(d, vec3(-1.0, 0.12, 0.5), vec2(0.38, 1.2), 0.24);
        col += uBlue * 1.5 * box(d, vec3(-0.35, -0.35, 1.0), vec2(0.4, 0.2), 0.22);
        col += uBlue * 2.4 * box(d, vec3(0.2, -0.4, -1.0), vec2(1.2, 0.4), 0.35);
        col += uTeal * 5.2 * box(d, vec3(1.0, -0.3, 0.38), vec2(0.42, 0.75), 0.26);
        col += uRed * 0.7 * box(d, vec3(0.35, -1.0, 0.5), vec2(0.3, 0.05), 0.06);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), material));
  return scene;
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  });
}

/* ───────────── Scene ───────────── */

export function createSonicLoopScene(canvas: HTMLCanvasElement, opts: LoopOptions, onLost?: () => void): LoopController {
  const high = opts.quality === "high";
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: high ? "high-performance" : "low-power" });
  let pixelRatio = Math.min(window.devicePixelRatio || 1, high ? 2 : 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40);

  const primary = new THREE.Color(opts.primary);
  const secondary = new THREE.Color(opts.secondary);
  const accent = new THREE.Color(opts.accent);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = studioScene(primary, secondary, accent);
  const environment = pmrem.fromScene(studio, 0.012);
  scene.environment = environment.texture;
  scene.environmentIntensity = opts.reflection;
  disposeTree(studio);
  pmrem.dispose();

  const chrome = new THREE.MeshPhysicalMaterial({
    color: "#c9dcee",
    vertexColors: true,
    metalness: 1,
    roughness: 0.13,
    clearcoat: 0.45,
    clearcoatRoughness: 0.08,
    iridescence: 0.55,
    iridescenceIOR: 1.35,
    iridescenceThicknessRange: [180, 420],
  });

  // root: placement + scroll · pose: pointer + sway · spin: slow in-plane turn that keeps the open centre readable.
  const root = new THREE.Group();
  const pose = new THREE.Group();
  const spin = new THREE.Group();
  root.add(pose);
  pose.add(spin);
  scene.add(root);
  const ribbon = new THREE.Mesh(ribbonGeometry(high ? 420 : 240, high ? 44 : 28), chrome);
  spin.add(ribbon);

  const key = new THREE.DirectionalLight(primary, 2.4 * opts.light);
  key.position.set(-4, 3, 4);
  const fill = new THREE.DirectionalLight(secondary, 1.8 * opts.light);
  fill.position.set(5, -2, 3);
  const rim = new THREE.DirectionalLight("#EAF2FA", 1.6 * opts.light);
  rim.position.set(1, 3, -5);
  scene.add(key, fill, rim);

  let disposed = false;
  let frame = 0;
  let still = opts.still;
  let intro = still ? 1 : 0;
  let time = 0;
  let last = 0;
  let scroll = 0;
  let scrollEased = 0;
  const pointer = new THREE.Vector2();
  const pointerEased = new THREE.Vector2();
  const rad = THREE.MathUtils.degToRad;
  // Signature pose of the Sonic Loop; uploaded models start from their own neutral orientation.
  const baseTilt = opts.modelUrl ? 0 : -20;
  const baseAngle = opts.modelUrl ? 0 : -24;

  function render(delta: number) {
    time += delta;
    intro = Math.min(1, intro + delta / 2.2);
    const ease = 1 - Math.pow(1 - intro, 4);
    const follow = 1 - Math.exp(-delta * 4);
    pointerEased.lerp(pointer, follow);
    scrollEased += (scroll - scrollEased) * follow;
    const s = opts.scrollMotion ? scrollEased : 0;
    const t = time * opts.speed;

    root.scale.setScalar(opts.scale * (0.78 + 0.22 * ease) * (1 - s * 0.16));
    root.position.set(opts.offsetX, opts.offsetY + Math.sin(time * 0.7) * 0.055 * opts.float - s * 0.35, 0);
    pose.rotation.set(
      rad(baseTilt + opts.tilt) + Math.sin(t * 0.31) * 0.1 + pointerEased.y * 0.14 * opts.pointer + s * 0.25,
      Math.sin(t * 0.23 + 0.5) * 0.24 + pointerEased.x * 0.22 * opts.pointer - (1 - ease) * 0.9,
      0,
    );
    spin.rotation.z = rad(baseAngle + opts.angle) + t * 0.07 - (1 - ease) * 0.7;
    // The studio drifts very slightly around the object, so highlights travel along the surface.
    scene.environmentRotation.y = Math.sin(t * 0.17) * 0.22 + pointerEased.x * 0.1 * opts.pointer;
    renderer.toneMappingExposure = (0.15 + 0.85 * ease) * (0.7 + 0.3 * opts.light);
    renderer.render(scene, camera);
  }

  /* Adaptive quality: lower the resolution first, then settle on a still frame if the GPU cannot keep up. */
  let samples = 0;
  let sampleTime = 0;
  function measure(raw: number) {
    if (intro < 1 || raw > 0.5) return;
    samples++;
    sampleTime += raw;
    if (samples < 45) return;
    const average = sampleTime / samples;
    samples = sampleTime = 0;
    if (average < 0.034) return;
    if (pixelRatio > 1) {
      pixelRatio = Math.max(1, pixelRatio * 0.7);
      renderer.setPixelRatio(pixelRatio);
      resize();
    } else if (average > 0.07) {
      still = true;
      stop();
    }
  }

  function loop(now: number) {
    const raw = last ? (now - last) / 1000 : 0;
    last = now;
    render(Math.min(raw, 0.05));
    frame = requestAnimationFrame(loop);
    measure(raw);
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height || disposed) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.position.z = 10.6 / Math.min(1, camera.aspect);
    camera.updateProjectionMatrix();
    render(0);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  const lost = (event: Event) => {
    event.preventDefault();
    stop();
    if (!disposed) onLost?.();
  };
  canvas.addEventListener("webglcontextlost", lost);

  if (opts.modelUrl) {
    const url = opts.modelUrl;
    ribbon.visible = false;
    void import("three/examples/jsm/loaders/GLTFLoader.js")
      .then(({ GLTFLoader }) => new GLTFLoader().loadAsync(url))
      .then(({ scene: model }) => {
        if (disposed) return disposeTree(model);
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        const fit = 3.4 / (Math.max(size.x, size.y, size.z) || 1);
        model.scale.multiplyScalar(fit);
        model.position.sub(bounds.getCenter(new THREE.Vector3()).multiplyScalar(fit));
        spin.add(model);
        render(0);
      })
      .catch((error) => {
        console.warn("Custom 3D model failed to load; showing the Sonic Loop.", error);
        if (disposed) return;
        ribbon.visible = true;
        render(0);
      });
  }

  return {
    setActive(active) {
      if (active && !still && !frame && !disposed) frame = requestAnimationFrame(loop);
      else if (!active && frame) stop();
    },
    setPointer: (x, y) => void pointer.set(x, y),
    setScroll: (progress) => void (scroll = progress),
    dispose() {
      disposed = true;
      stop();
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      disposeTree(scene);
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
