'use client';
import { useEffect, useRef } from 'react';

function buildWaveCurve(THREE, points) {
  return new THREE.CatmullRomCurve3(
    points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  );
}

function createTickerTexture(THREE, line1, line2) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.font = '800 84px "Space Grotesk", "Inter", system-ui, sans-serif';
  ctx.fillText(line1, 20, 92);

  ctx.font = '600 42px "JetBrains Mono", monospace';
  ctx.fillStyle = '#d4d4d4';
  ctx.fillText(line2, 20, 192);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

const DOT_MATRIX_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Curved 360° LED Dot-Matrix Telemetry Shader (adapted from spite/F*MMXX dark-banner.js)
const DOT_MATRIX_FS = `
precision highp float;
uniform sampler2D uText;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uTime;
uniform float uSpeed;
uniform float uOpacity;
varying vec2 vUv;

void main() {
  vec2 uv = vec2(fract(vUv.x + uTime * uSpeed), vUv.y);
  vec2 res = vec2(320.0, 44.0);
  vec2 cell = floor(uv * res);
  vec2 nuv = (cell + 0.5) / res;
  float sampleVal = texture2D(uText, nuv).r;

  vec2 local = fract(uv * res) - 0.5;
  float dist = length(local);
  float dotMask = 1.0 - smoothstep(0.16, 0.44, dist);

  float edgeFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
  float glow = sampleVal * dotMask * edgeFade;
  float subtleGrid = 0.055 * dotMask * edgeFade;

  vec3 col = mix(uColorA, uColorB, 0.5 + 0.5 * sin(vUv.x * 6.28318 + uTime * 0.45));
  float alpha = clamp((glow * 0.94 + subtleGrid) * uOpacity, 0.0, 1.0);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col * (1.05 + glow * 0.78), alpha);
}
`;

// Enclosing Reflective Ribbed Chamber Shader (adapted from spite/F*MMXX effects/cylinder-material.js)
const CHAMBER_VS = `
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vEyePos;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vEyePos = (viewMatrix * wp).xyz;
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const CHAMBER_FS = `
precision highp float;
uniform sampler2D uText;
uniform vec3 uLightA;
uniform vec3 uLightB;
uniform vec3 uBaseColor;
uniform float uTime;
uniform float uOpacity;
varying vec3 vWorldPos;
varying vec3 vNormal;
varying vec3 vEyePos;
varying vec2 vUv;

void main() {
  vec3 n = normalize(vNormal);
  vec3 viewDir = normalize(-vEyePos);

  // Architectural ribbed specular waves along the enclosing cylinder
  float ribs = 0.5 + 0.5 * sin(vUv.x * 160.0 + sin(vUv.y * 12.0 + uTime * 0.35) * 2.5);
  float fresnel = pow(1.0 - max(dot(abs(n), viewDir), 0.0), 2.4);

  // Dual contrasting directional rim lights (Sunset Gold + Royal Orchid/Crimson)
  vec3 l1 = normalize(vec3(0.75, 0.45, 0.65));
  vec3 l2 = normalize(vec3(-0.75, -0.35, 0.55));
  float d1 = max(dot(-n, l1), 0.0);
  float d2 = max(dot(-n, l2), 0.0);
  float spec1 = pow(max(dot(reflect(-l1, -n), viewDir), 0.0), 10.0);
  float spec2 = pow(max(dot(reflect(-l2, -n), viewDir), 0.0), 8.0);

  // Cylindrical projected dot-matrix reflection onto the chamber walls
  float angle = 0.5 + atan(vWorldPos.z, vWorldPos.x) / 6.2831853 + uTime * 0.012;
  float h = clamp(0.5 + vWorldPos.y / 14.0, 0.0, 1.0);
  vec2 projUv = vec2(fract(angle), h) + 0.025 * vec2(ribs - 0.5, 0.0);
  float reflectedText = texture2D(uText, projUv).r;

  vec3 col = uBaseColor * (0.28 + 0.25 * ribs);
  col += uLightA * (d1 * 0.28 + spec1 * 0.42 + reflectedText * 0.22);
  col += uLightB * (d2 * 0.26 + spec2 * 0.36 + fresnel * 0.35);

  float vFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
  gl_FragColor = vec4(col, vFade * uOpacity);
}
`;

const POST_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Radial Chromatic Aberration + Soft Bloom Post-Pass (adapted from spite/F*MMXX shaders/chromatic-aberration.js)
const POST_FS = `
precision highp float;
uniform sampler2D uScene;
uniform float uAmount;
uniform float uBloom;
uniform float uVignette;
varying vec2 vUv;

vec2 barrel(vec2 coord, float amt) {
  vec2 cc = coord - 0.5;
  float dist = dot(cc, cc);
  return coord + cc * dist * amt;
}

void main() {
  vec2 uv = vUv;
  vec2 cc = uv - 0.5;
  float r2 = dot(cc, cc);
  float shift = uAmount * (0.38 + r2 * 2.6);

  vec4 cR = texture2D(uScene, barrel(uv, shift * 1.25));
  vec4 cG = texture2D(uScene, barrel(uv, shift * 0.52));
  vec4 cB = texture2D(uScene, barrel(uv, -shift * 0.72));

  // Lightweight 4-tap optical bloom glow around bright LED & rim highlights
  vec2 px = vec2(0.0032, 0.0052);
  vec4 bSum =
    texture2D(uScene, uv + vec2(px.x, px.y)) +
    texture2D(uScene, uv + vec2(-px.x, px.y)) +
    texture2D(uScene, uv + vec2(px.x, -px.y)) +
    texture2D(uScene, uv + vec2(-px.x, -px.y));
  vec3 bloom = (bSum.rgb * 0.25) * uBloom;

  vec3 color = vec3(cR.r, cG.g, cB.b) + bloom;
  float alpha = clamp(max(cR.a, max(cG.a, cB.a)) + bSum.a * 0.1 * uBloom, 0.0, 1.0);

  float vig = smoothstep(1.18, 0.18, length(cc) * uVignette);
  gl_FragColor = vec4(color * (0.86 + 0.14 * vig), alpha * (0.84 + 0.16 * vig));
}
`;

export default function Atmosphere({ loadThree, theme = 'dark', enabled = true }) {
  const canvasRef = useRef(null);
  const themeRef = useRef(theme);
  const enabledRef = useRef(enabled);
  const applyThemeRef = useRef(null);

  themeRef.current = theme;
  enabledRef.current = enabled;

  useEffect(() => {
    applyThemeRef.current?.(theme);
  }, [theme]);

  useEffect(() => {
    if (!loadThree || !canvasRef.current) return;
    let disposed = false;
    let frameId = 0;
    let renderer = null;
    let renderTarget = null;
    const geometries = [];
    const materials = [];
    const textures = [];

    let cameraRef = null;
    let targetPointerX = 0;
    let targetPointerY = 0;
    let targetScroll = typeof window !== 'undefined' ? window.scrollY : 0;

    const onResize = () => {
      if (!renderer || !cameraRef) return;
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 720;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      cameraRef.aspect = w / h;
      cameraRef.updateProjectionMatrix();
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      renderTarget?.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
    };

    const onPointerMove = (e) => {
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 720;
      targetPointerX = (e.clientX / w - 0.5) * 2;
      targetPointerY = (e.clientY / h - 0.5) * 2;
    };
    const onScroll = () => {
      targetScroll = window.scrollY || 0;
    };

    Promise.resolve(loadThree())
      .then((THREE) => {
        if (disposed || !canvasRef.current) return;
        const canvas = canvasRef.current;
        const width = window.innerWidth || 1280;
        const height = window.innerHeight || 720;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

        renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          premultipliedAlpha: false,
          antialias: true,
          powerPreference: 'low-power',
        });
        renderer.setPixelRatio(dpr);
        renderer.setSize(width, height, false);
        renderer.setClearColor(0x000000, 0);

        renderTarget = new THREE.WebGLRenderTarget(
          Math.floor(width * dpr),
          Math.floor(height * dpr),
          {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
          },
        );

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 70);
        camera.position.set(0, 0, 13.0);
        cameraRef = camera;

        // Post-processing pass (radial chromatic aberration + soft bloom glow)
        const postScene = new THREE.Scene();
        const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const postGeo = new THREE.PlaneGeometry(2, 2);
        const postMat = new THREE.ShaderMaterial({
          uniforms: {
            uScene: { value: renderTarget.texture },
            uAmount: { value: 0.024 },
            uBloom: { value: 0.34 },
            uVignette: { value: 1.12 },
          },
          vertexShader: POST_VS,
          fragmentShader: POST_FS,
          transparent: true,
          depthTest: false,
          depthWrite: false,
        });
        geometries.push(postGeo);
        materials.push(postMat);
        postScene.add(new THREE.Mesh(postGeo, postMat));

        // Studio lighting (Sunset Plum + Sunset Gold)
        const ambient = new THREE.AmbientLight(0xe9bcb9, 0.78);
        const keyLight = new THREE.DirectionalLight(0xed9e59, 2.0);
        keyLight.position.set(6, 7, 8);
        const rimLight = new THREE.DirectionalLight(0xa34054, 1.6);
        rimLight.position.set(-7, -4, 5);
        const topGlow = new THREE.PointLight(0xe9bcb9, 1.25, 32);
        topGlow.position.set(0, 6, 4);
        scene.add(ambient, keyLight, rimLight, topGlow);

        const tickerTex1 = createTickerTexture(
          THREE,
          'AUTOSIM  ·  EXECUTIVE STUDIO  ·  CEO  ·  FINANCE  ·  MARKETING  ·  HR  ·  OPERATIONS  ·  ',
          'FOUNDER APPROVED   //   MULTI-AGENT BOARDROOM   //   SIMULATED LEDGER   //   IDEA -> MVP -> LAUNCH -> SCALE   //   ',
        );
        const tickerTex2 = createTickerTexture(
          THREE,
          'BOARDROOM LIVE  ·  DECISIONS RECORDED  ·  ZERO REAL RISK  ·  AI EXECUTIVES  ·  ',
          'CAPITAL SIMULATION   //   HIRING & WORKFORCE   //   CAMPAIGN PACKS   //   OPERATIONS CAPACITY   //   ',
        );
        if (tickerTex1) textures.push(tickerTex1);
        if (tickerTex2) textures.push(tickerTex2);

        // 1. Enclosing Ribbed Reflective Chamber (F*MMXX cylinder-material.js signature)
        const chamberGeo = new THREE.CylinderGeometry(16.2, 16.2, 22, 72, 1, true);
        const chamberMat = new THREE.ShaderMaterial({
          uniforms: {
            uText: { value: tickerTex1 },
            uLightA: { value: new THREE.Color(0xed9e59) },
            uLightB: { value: new THREE.Color(0xc76b98) },
            uBaseColor: { value: new THREE.Color(0x28153d) },
            uTime: { value: 0 },
            uOpacity: { value: 0.36 },
          },
          vertexShader: CHAMBER_VS,
          fragmentShader: CHAMBER_FS,
          transparent: true,
          depthWrite: false,
          side: THREE.BackSide,
        });
        geometries.push(chamberGeo);
        materials.push(chamberMat);
        const chamberMesh = new THREE.Mesh(chamberGeo, chamberMat);
        chamberMesh.position.set(0, 0, -2.5);
        scene.add(chamberMesh);

        // 2. Double Counter-Rotating 360° Curved LED Dot-Matrix Telemetry Rings
        const bannerGeo1 = new THREE.CylinderGeometry(11.4, 11.4, 3.2, 64, 1, true);
        const bannerMat1 = new THREE.ShaderMaterial({
          uniforms: {
            uText: { value: tickerTex1 },
            uColorA: { value: new THREE.Color(0xed9e59) },
            uColorB: { value: new THREE.Color(0xe9bcb9) },
            uTime: { value: 0 },
            uSpeed: { value: 0.018 },
            uOpacity: { value: 0.52 },
          },
          vertexShader: DOT_MATRIX_VS,
          fragmentShader: DOT_MATRIX_FS,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const bannerGeo2 = new THREE.CylinderGeometry(13.2, 13.2, 2.2, 64, 1, true);
        const bannerMat2 = new THREE.ShaderMaterial({
          uniforms: {
            uText: { value: tickerTex2 },
            uColorA: { value: new THREE.Color(0xa34054) },
            uColorB: { value: new THREE.Color(0xed9e59) },
            uTime: { value: 0 },
            uSpeed: { value: -0.014 },
            uOpacity: { value: 0.38 },
          },
          vertexShader: DOT_MATRIX_VS,
          fragmentShader: DOT_MATRIX_FS,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        geometries.push(bannerGeo1, bannerGeo2);
        materials.push(bannerMat1, bannerMat2);

        const bannerMesh1 = new THREE.Mesh(bannerGeo1, bannerMat1);
        bannerMesh1.position.set(0, 0.45, -3.2);
        bannerMesh1.rotation.set(0.08, 0, -0.07);
        scene.add(bannerMesh1);

        const bannerMesh2 = new THREE.Mesh(bannerGeo2, bannerMat2);
        bannerMesh2.position.set(0, -1.65, -3.5);
        bannerMesh2.rotation.set(-0.06, 0, 0.08);
        scene.add(bannerMesh2);

        // 3. Floating 3D Geometric Sculptures
        const plumMat = new THREE.MeshStandardMaterial({
          color: 0x662249,
          emissive: 0x2c0e36,
          emissiveIntensity: 0.52,
          roughness: 0.2,
          metalness: 0.4,
        });
        const roseGoldMat = new THREE.MeshStandardMaterial({
          color: 0xa34054,
          emissive: 0x44174e,
          emissiveIntensity: 0.4,
          roughness: 0.16,
          metalness: 0.48,
        });
        const amberMat = new THREE.MeshStandardMaterial({
          color: 0xed9e59,
          emissive: 0x662249,
          emissiveIntensity: 0.32,
          roughness: 0.18,
          metalness: 0.44,
        });
        const pearlOrbMat = new THREE.MeshStandardMaterial({
          color: 0xe9bcb9,
          emissive: 0x662249,
          emissiveIntensity: 0.38,
          roughness: 0.14,
          metalness: 0.54,
        });
        materials.push(plumMat, roseGoldMat, amberMat, pearlOrbMat);

        const items = [];
        const addShape = (mesh, opts) => {
          mesh.position.set(opts.x, opts.y, opts.z);
          mesh.rotation.set(opts.rx || 0, opts.ry || 0, opts.rz || 0);
          scene.add(mesh);
          items.push({ mesh, ...opts });
        };

        const cubeGeo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
        geometries.push(cubeGeo);
        addShape(new THREE.Mesh(cubeGeo, plumMat), {
          x: -5.4, y: -2.4, z: 0.5, rx: 0.52, ry: 0.72, rz: 0.2,
          spinX: 0.22, spinY: 0.3, floatAmp: 0.28, floatSpeed: 0.75, depth: 1.15, phase: 0.2,
        });

        const torusGeo = new THREE.TorusGeometry(1.05, 0.34, 28, 64);
        geometries.push(torusGeo);
        addShape(new THREE.Mesh(torusGeo, roseGoldMat), {
          x: 5.4, y: 2.1, z: 0.65, rx: 0.75, ry: -0.48, rz: 0.35,
          spinX: 0.18, spinY: 0.26, floatAmp: 0.32, floatSpeed: 0.68, depth: 1.25, phase: 1.4,
        });

        const waveCurve1 = buildWaveCurve(THREE, [
          [-2.0, -0.15, 0], [-1.2, 0.38, 0.22], [-0.4, -0.34, -0.18],
          [0.4, 0.36, 0.2], [1.2, -0.3, -0.16], [2.0, 0.26, 0.12],
        ]);
        const waveGeo1 = new THREE.TubeGeometry(waveCurve1, 48, 0.15, 16, false);
        geometries.push(waveGeo1);
        addShape(new THREE.Mesh(waveGeo1, amberMat), {
          x: -5.5, y: 1.85, z: -0.7, rx: 0.12, ry: 0.28, rz: -0.12,
          spinX: 0.08, spinY: 0.12, floatAmp: 0.22, floatSpeed: 0.85, depth: 0.85, phase: 2.3,
        });

        const waveCurve2 = buildWaveCurve(THREE, [
          [-1.7, 0.24, 0], [-0.95, -0.36, 0.2], [-0.2, 0.34, -0.15],
          [0.55, -0.32, 0.18], [1.35, 0.3, -0.14], [1.9, -0.18, 0.08],
        ]);
        const waveGeo2 = new THREE.TubeGeometry(waveCurve2, 48, 0.14, 16, false);
        geometries.push(waveGeo2);
        addShape(new THREE.Mesh(waveGeo2, plumMat), {
          x: 5.2, y: -2.65, z: -0.45, rx: -0.15, ry: -0.25, rz: 0.1,
          spinX: -0.07, spinY: 0.11, floatAmp: 0.24, floatSpeed: 0.78, depth: 0.95, phase: 3.7,
        });

        // 4. Glossy Floating 3D Orbs
        const orbSpecs = [
          { r: 0.32, x: -2.9, y: 2.95, z: -1.4, mat: pearlOrbMat, depth: 0.7, phase: 0.6 },
          { r: 0.24, x: 2.75, y: -1.35, z: -0.3, mat: amberMat, depth: 1.05, phase: 1.9 },
          { r: 0.22, x: -3.1, y: -0.95, z: 0.9, mat: pearlOrbMat, depth: 1.35, phase: 2.8 },
          { r: 0.38, x: 3.3, y: 0.55, z: -2.2, mat: roseGoldMat, depth: 0.55, phase: 4.1 },
          { r: 0.28, x: 0.3, y: 3.25, z: -2.6, mat: amberMat, depth: 0.5, phase: 5.0 },
          { r: 0.35, x: -0.7, y: -3.25, z: -1.9, mat: roseGoldMat, depth: 0.65, phase: 3.1 },
        ];
        const sphereGeo = new THREE.SphereGeometry(1, 22, 22);
        geometries.push(sphereGeo);
        for (const spec of orbSpecs) {
          const orb = new THREE.Mesh(sphereGeo, spec.mat);
          orb.scale.setScalar(spec.r);
          addShape(orb, {
            x: spec.x, y: spec.y, z: spec.z,
            spinX: 0.15, spinY: 0.22, floatAmp: 0.2, floatSpeed: 0.9, depth: spec.depth, phase: spec.phase,
          });
        }

        // 5. 96 Instanced Swirling 3D Data Shards (adapted from F*MMXX sakura.js)
        const SHARD_COUNT = 96;
        const shardGeo = new THREE.OctahedronGeometry(0.11, 0);
        const shardMat = new THREE.MeshStandardMaterial({
          color: 0xed9e59,
          emissive: 0xa34054,
          emissiveIntensity: 0.5,
          roughness: 0.22,
          metalness: 0.58,
        });
        geometries.push(shardGeo);
        materials.push(shardMat);
        const shards = new THREE.InstancedMesh(shardGeo, shardMat, SHARD_COUNT);
        const shardData = [];
        for (let i = 0; i < SHARD_COUNT; i++) {
          const angle = (i / SHARD_COUNT) * Math.PI * 2;
          const radius = 3.0 + ((i * 37) % 100) * 0.075;
          shardData.push({
            angle,
            radius,
            y: ((i * 53) % 100) * 0.1 - 5.0,
            speed: 0.13 + (i % 7) * 0.032,
            scale: 0.5 + (i % 5) * 0.22,
            phase: i * 0.73,
          });
        }
        scene.add(shards);
        const dummy = new THREE.Object3D();

        const applyTheme = (mode) => {
          const isLight = mode === 'light';
          ambient.intensity = isLight ? 1.05 : 0.78;
          keyLight.intensity = isLight ? 1.85 : 2.0;
          rimLight.intensity = isLight ? 1.55 : 1.6;
          plumMat.color.setHex(isLight ? 0x44174e : 0x662249);
          plumMat.emissive.setHex(isLight ? 0x2a0d38 : 0x2c0e36);
          roseGoldMat.color.setHex(isLight ? 0xa34054 : 0xa34054);
          roseGoldMat.emissive.setHex(isLight ? 0x5c1836 : 0x44174e);
          amberMat.color.setHex(isLight ? 0xd9762f : 0xed9e59);
          amberMat.emissive.setHex(isLight ? 0x7c3416 : 0x662249);
          pearlOrbMat.color.setHex(isLight ? 0x662249 : 0xe9bcb9);
          pearlOrbMat.emissive.setHex(isLight ? 0x44174e : 0x662249);
          shardMat.color.setHex(isLight ? 0x662249 : 0xed9e59);
          shardMat.emissive.setHex(isLight ? 0xa34054 : 0xa34054);
          chamberMat.uniforms.uBaseColor.value.setHex(isLight ? 0xc59ab5 : 0x28153d);
          chamberMat.uniforms.uLightA.value.setHex(isLight ? 0x662249 : 0xed9e59);
          chamberMat.uniforms.uLightB.value.setHex(isLight ? 0xa34054 : 0xc76b98);
          chamberMat.uniforms.uOpacity.value = isLight ? 0.34 : 0.36;
          bannerMat1.uniforms.uColorA.value.setHex(isLight ? 0x44174e : 0xed9e59);
          bannerMat1.uniforms.uColorB.value.setHex(isLight ? 0xa34054 : 0xe9bcb9);
          bannerMat1.uniforms.uOpacity.value = isLight ? 0.68 : 0.52;
          bannerMat2.uniforms.uColorA.value.setHex(isLight ? 0x662249 : 0xa34054);
          bannerMat2.uniforms.uColorB.value.setHex(isLight ? 0xc86a28 : 0xed9e59);
          bannerMat2.uniforms.uOpacity.value = isLight ? 0.54 : 0.38;
          postMat.uniforms.uAmount.value = isLight ? 0.018 : 0.026;
          postMat.uniforms.uBloom.value = isLight ? 0.24 : 0.36;
        };
        applyThemeRef.current = applyTheme;
        applyTheme(themeRef.current);

        window.addEventListener('resize', onResize, { passive: true });
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('scroll', onScroll, { passive: true });

        let smoothPointerX = 0;
        let smoothPointerY = 0;
        let smoothScroll = targetScroll;
        let lastTime = performance.now();
        let elapsed = 0;

        const renderFrame = (now) => {
          if (disposed) return;
          frameId = window.requestAnimationFrame(renderFrame);
          if (document.hidden) {
            lastTime = now;
            return;
          }
          const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
          lastTime = now;

          const active =
            enabledRef.current &&
            !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          if (active) {
            elapsed += dt;
            smoothPointerX += (targetPointerX - smoothPointerX) * 0.05;
            smoothPointerY += (targetPointerY - smoothPointerY) * 0.05;
            smoothScroll += (targetScroll - smoothScroll) * 0.08;
          }

          camera.position.x = smoothPointerX * 0.75;
          camera.position.y = -smoothPointerY * 0.45;
          camera.lookAt(0, 0, 0);
          camera.rotation.z = -smoothPointerX * 0.032;

          // Animate enclosing reflective chamber & dual counter-rotating dot-matrix rings
          chamberMat.uniforms.uTime.value = elapsed;
          chamberMesh.rotation.y = elapsed * 0.025 + smoothScroll * 0.00025;

          bannerMat1.uniforms.uTime.value = elapsed;
          bannerMesh1.rotation.y = -elapsed * 0.055 - smoothScroll * 0.00045;
          bannerMesh1.position.y = 0.45 + Math.sin(elapsed * 0.35) * 0.22;

          bannerMat2.uniforms.uTime.value = elapsed;
          bannerMesh2.rotation.y = elapsed * 0.042 + smoothScroll * 0.00035;
          bannerMesh2.position.y = -1.65 + Math.cos(elapsed * 0.3) * 0.2;

          // Animate floating 3D geometric sculptures with Z-depth scroll parallax
          const scrollShift = (smoothScroll * 0.0022) % 14;
          for (const item of items) {
            const floatY = active
              ? Math.sin(elapsed * item.floatSpeed + item.phase) * item.floatAmp
              : 0;
            const parallaxY = ((scrollShift * item.depth) % 10) - 5;
            item.mesh.position.y = item.y + floatY + parallaxY * 0.35;
            if (active) {
              item.mesh.rotation.x += item.spinX * dt;
              item.mesh.rotation.y += item.spinY * dt;
            }
          }

          // Animate 96 instanced swirling data shards
          for (let i = 0; i < SHARD_COUNT; i++) {
            const s = shardData[i];
            const a = s.angle + elapsed * s.speed + smoothScroll * 0.0005;
            const y = ((s.y + elapsed * 0.32 + smoothScroll * 0.003 + 5.5) % 11.0) - 5.5;
            dummy.position.set(
              Math.cos(a) * s.radius,
              y,
              Math.sin(a) * s.radius * 0.55 - 1.5,
            );
            dummy.rotation.set(elapsed * 0.6 + s.phase, elapsed * 0.9 + s.phase, 0);
            dummy.scale.setScalar(s.scale);
            dummy.updateMatrix();
            shards.setMatrixAt(i, dummy.matrix);
          }
          shards.instanceMatrix.needsUpdate = true;

          // Render scene to offscreen target, then composite with radial chromatic aberration + bloom
          renderer.setRenderTarget(renderTarget);
          renderer.clear();
          renderer.render(scene, camera);
          renderer.setRenderTarget(null);
          renderer.render(postScene, postCam);
        };

        frameId = window.requestAnimationFrame(renderFrame);
      })
      .catch(() => {
        // Fallback silently to the CSS gradient backdrop when WebGL is unavailable.
      });

    return () => {
      disposed = true;
      applyThemeRef.current = null;
      if (frameId) window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      renderTarget?.dispose();
      renderer?.dispose();
    };
  }, [loadThree]);

  return (
    <div
      className="launch-sculpture studio-ambient-backdrop"
      data-ambient-theme={theme === 'light' ? 'light' : 'dark'}
      data-ambient-motion={enabled ? 'on' : 'off'}
      aria-hidden="true"
    >
      {loadThree && <canvas ref={canvasRef} className="studio-ambient-canvas" />}
    </div>
  );
}
