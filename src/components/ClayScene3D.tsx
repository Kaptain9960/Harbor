import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ACCENT_PALETTES, type AccentPresetId } from '../lib/theme.ts';

interface Props {
  dark: boolean;
  accent?: AccentPresetId;
  /** Subtle ambient intensity for workspace ('ambient') vs richer showcase on auth ('hero'). */
  variant?: 'ambient' | 'hero';
  enabled?: boolean;
}

interface FloatingActor {
  group: THREE.Group;
  baseX: number;
  baseY: number;
  baseZ: number;
  speed: number;
  ampY: number;
  ampX: number;
  rotSpeedY: number;
  rotSpeedZ: number;
  phase: number;
}

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _color = new THREE.Color();

function createSpeechBubbleGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const w = 1.05;
  const h = 0.78;
  const r = 0.34;
  s.moveTo(-w + r, -h);
  // Speech tail on bottom-left
  s.lineTo(-w + r + 0.12, -h);
  s.quadraticCurveTo(-w + r - 0.1, -h - 0.34, -w + r - 0.24, -h - 0.42);
  s.quadraticCurveTo(-w + r + 0.28, -h - 0.24, -w + r + 0.46, -h);
  s.lineTo(w - r, -h);
  s.quadraticCurveTo(w, -h, w, -h + r);
  s.lineTo(w, h - r);
  s.quadraticCurveTo(w, h, w - r, h);
  s.lineTo(-w + r, h);
  s.quadraticCurveTo(-w, h, -w, h - r);
  s.lineTo(-w, -h + r);
  s.quadraticCurveTo(-w, -h, -w + r, -h);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.18,
    bevelSize: 0.14,
    bevelSegments: 10,
    curveSegments: 20,
  });
  geo.center();
  return geo;
}

/** Composite 5-part glossy 3D clay speech bubble (hull + 3 floating pill dots + rim ring). */
function buildBubbleGroup(
  bubbleGeo: THREE.BufferGeometry,
  dotGeo: THREE.BufferGeometry,
  rimGeo: THREE.BufferGeometry,
  hullMat: THREE.Material,
  dotMat: THREE.Material,
  rimMat: THREE.Material,
  scale: number,
): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(bubbleGeo, hullMat);
  g.add(hull);

  // Three floating white ceramic pill dots inside front face
  for (let i = -1; i <= 1; i++) {
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.position.set(i * 0.44, 0.08, 0.36);
    dot.scale.set(1, 1.35, 0.8);
    g.add(dot);
  }

  // Subtle metallic collar halo orbiting behind
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.set(0, 0, -0.22);
  rim.rotation.set(0.35, 0.25, 0);
  g.add(rim);

  g.scale.setScalar(scale);
  return g;
}

/** Composite 3-part orbiting ceramic planetoid (ring + central orb + satellite). */
function buildOrbCluster(
  orbGeo: THREE.BufferGeometry,
  ringGeo: THREE.BufferGeometry,
  matMain: THREE.Material,
  matAccent: THREE.Material,
  scale: number,
): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(orbGeo, matMain);
  g.add(core);

  const ring = new THREE.Mesh(ringGeo, matAccent);
  ring.rotation.x = Math.PI * 0.38;
  ring.rotation.y = Math.PI * 0.14;
  g.add(ring);

  const sat = new THREE.Mesh(orbGeo, matAccent);
  sat.scale.setScalar(0.28);
  sat.position.set(1.25, 0.22, 0.2);
  g.add(sat);

  g.scale.setScalar(scale);
  return g;
}

export function ClayScene3D({ dark, accent = 'violet', variant = 'ambient', enabled = true }: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const darkRef = useRef(dark);
  const accentRef = useRef<AccentPresetId>(accent);
  const enabledRef = useRef(enabled);

  useEffect(() => {
    darkRef.current = dark;
  }, [dark]);

  useEffect(() => {
    accentRef.current = accent;
  }, [accent]);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = mount.clientWidth || window.innerWidth;
    const height = mount.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    const bgHex = darkRef.current ? 0x100d18 : 0xf6f2fa;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, variant === 'hero' ? 0.04 : 0.048);

    const camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.1, 60);
    camera.position.set(0, 0, 11.5);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    // Studio environment map for rich glossy clay & ceramic reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Warm key / cool hemisphere / violet rim rig
    const hemi = new THREE.HemisphereLight(0xf6eeff, 0xcab4ee, 1.35);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff5ec, 1.65);
    key.position.set(6, 8, 9);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0xb26bff, 1.2);
    rim.position.set(-7, -4, 4);
    scene.add(rim);

    // Shared geometries
    const bubbleGeo = createSpeechBubbleGeometry();
    const dotGeo = new THREE.CapsuleGeometry(0.11, 0.08, 6, 12);
    const bubbleRimGeo = new THREE.TorusGeometry(1.22, 0.045, 12, 48);
    const orbGeo = new THREE.SphereGeometry(0.75, 28, 28);
    const ringGeo = new THREE.TorusGeometry(1.12, 0.09, 14, 44);
    const sparkGeo = new THREE.IcosahedronGeometry(0.14, 1);
    const glassOrbGeo = new THREE.SphereGeometry(1.05, 32, 32);

    // Shared PBR clay materials (distinct roughness contrast across parts)
    const purpleClayMat = new THREE.MeshPhysicalMaterial({
      color: 0x8b2cf5,
      roughness: 0.22,
      metalness: 0.08,
      clearcoat: 0.9,
      clearcoatRoughness: 0.16,
    });
    const lilacClayMat = new THREE.MeshPhysicalMaterial({
      color: 0xc59bff,
      roughness: 0.36,
      metalness: 0.04,
      clearcoat: 0.55,
      clearcoatRoughness: 0.28,
    });
    const glassOrbMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.06,
      metalness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      iridescence: 0.85,
      iridescenceIOR: 1.32,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const whiteCeramicMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.18,
      metalness: 0.05,
    });
    const accentMetalMat = new THREE.MeshStandardMaterial({
      color: 0xd8b4fe,
      roughness: 0.25,
      metalness: 0.72,
    });
    const sparkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.1,
    });

    const actors: FloatingActor[] = [];
    const registerActor = (
      group: THREE.Group,
      baseX: number,
      baseY: number,
      baseZ: number,
      speed: number,
      ampY: number,
      ampX: number,
      rotSpeedY: number,
      rotSpeedZ: number,
      phase: number,
    ) => {
      group.position.set(baseX, baseY, baseZ);
      scene.add(group);
      actors.push({ group, baseX, baseY, baseZ, speed, ampY, ampX, rotSpeedY, rotSpeedZ, phase });
    };

    const spreadX = variant === 'hero' ? 4.4 : 6.2;
    const bubbleScale = variant === 'hero' ? 0.9 : 0.78;

    registerActor(
      buildBubbleGroup(bubbleGeo, dotGeo, bubbleRimGeo, purpleClayMat, whiteCeramicMat, accentMetalMat, bubbleScale),
      -spreadX,
      variant === 'hero' ? 1.85 : 2.55,
      -1.6,
      0.85,
      0.34,
      0.16,
      0.28,
      0.08,
      0.2,
    );
    registerActor(
      buildBubbleGroup(bubbleGeo, dotGeo, bubbleRimGeo, lilacClayMat, whiteCeramicMat, accentMetalMat, bubbleScale * 0.8),
      spreadX,
      variant === 'hero' ? -1.45 : -2.2,
      -2.4,
      0.72,
      0.3,
      0.14,
      -0.24,
      0.07,
      1.9,
    );
    registerActor(
      buildOrbCluster(orbGeo, ringGeo, purpleClayMat, accentMetalMat, variant === 'hero' ? 0.78 : 0.68),
      spreadX - 0.6,
      variant === 'hero' ? 2.1 : 2.9,
      -3.4,
      0.62,
      0.26,
      0.18,
      0.35,
      0.12,
      3.4,
    );
    registerActor(
      buildOrbCluster(orbGeo, ringGeo, lilacClayMat, whiteCeramicMat, variant === 'hero' ? 0.62 : 0.56),
      -spreadX + 0.8,
      variant === 'hero' ? -2.0 : -2.8,
      -3.0,
      0.92,
      0.28,
      0.15,
      -0.3,
      -0.1,
      4.7,
    );

    // Translucent prismatic glass spheres behind frosted UI panels
    const glassOrbA = new THREE.Mesh(glassOrbGeo, glassOrbMat);
    const glassGroupA = new THREE.Group();
    glassGroupA.add(glassOrbA);
    glassGroupA.scale.setScalar(variant === 'hero' ? 1.15 : 1.0);
    registerActor(glassGroupA, -2.6, 2.2, -3.6, 0.5, 0.38, 0.2, 0.15, 0.06, 0.8);

    const glassOrbB = new THREE.Mesh(glassOrbGeo, glassOrbMat);
    const glassGroupB = new THREE.Group();
    glassGroupB.add(glassOrbB);
    glassGroupB.scale.setScalar(variant === 'hero' ? 0.95 : 0.85);
    registerActor(glassGroupB, 2.9, -2.1, -3.8, 0.45, 0.32, 0.22, -0.18, -0.05, 2.6);

    // Instanced floating lavender micro-pearls for atmospheric depth
    const count = 28;
    const instanced = new THREE.InstancedMesh(sparkGeo, sparkMat, count);
    instanced.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const seeds: Array<{ x: number; y: number; z: number; s: number; p: number }> = [];
    for (let i = 0; i < count; i++) {
      const x = ((i * 73) % 100) / 100 * 18 - 9;
      const y = ((i * 41) % 100) / 100 * 10 - 5;
      const z = -2 - ((i * 29) % 100) / 100 * 8;
      const s = 0.55 + ((i * 19) % 100) / 100 * 1.15;
      seeds.push({ x, y, z, s, p: i * 0.71 });
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);
      _color.setHSL(0.75 + (i % 5) * 0.018, 0.75, i % 2 === 0 ? 0.74 : 0.9);
      instanced.setColorAt(i, _color);
    }
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    instanced.computeBoundingSphere();
    scene.add(instanced);

    // Pointer parallax state
    const pointer = { targetX: 0, targetY: 0, x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      pointer.targetX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointer.targetY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();

      // Theme & accent sync smoothly
      const palette = ACCENT_PALETTES[accentRef.current] || ACCENT_PALETTES.violet;
      const targetBg = darkRef.current ? 0x100d18 : 0xf6f2fa;
      _color.setHex(targetBg);
      (scene.background as THREE.Color).lerp(_color, Math.min(1, delta * 5));
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(scene.background as THREE.Color);
      }
      hemi.intensity = darkRef.current ? 0.72 : 1.35;
      key.intensity = darkRef.current ? 1.2 : 1.65;
      _color.setHex(palette.threePrimary);
      purpleClayMat.color.lerp(_color, Math.min(1, delta * 6));
      rim.color.lerp(_color, Math.min(1, delta * 6));
      _color.setHex(palette.threeSecondary);
      lilacClayMat.color.lerp(_color, Math.min(1, delta * 6));
      accentMetalMat.color.lerp(_color, Math.min(1, delta * 6));
      glassOrbMat.opacity = darkRef.current ? 0.24 : 0.36;

      // Smooth pointer parallax
      pointer.x = THREE.MathUtils.damp(pointer.x, pointer.targetX, 3.2, delta);
      pointer.y = THREE.MathUtils.damp(pointer.y, pointer.targetY, 3.2, delta);
      camera.position.x = pointer.x * 0.9;
      camera.position.y = -pointer.y * 0.55;
      camera.lookAt(0, 0, -2);

      // Animate composite 3D clay actors
      const activeMotion = !prefersReduced && enabledRef.current;
      for (let i = 0; i < actors.length; i++) {
        const a = actors[i];
        const t = activeMotion ? elapsed * a.speed + a.phase : a.phase;
        a.group.position.x = a.baseX + Math.cos(t * 0.8) * a.ampX + pointer.x * (i % 2 === 0 ? 0.35 : -0.25);
        a.group.position.y = a.baseY + Math.sin(t) * a.ampY - pointer.y * 0.25;
        a.group.rotation.y = Math.sin(t * 0.65) * 0.42 + pointer.x * 0.25;
        a.group.rotation.x = Math.cos(t * 0.55) * 0.16 + pointer.y * 0.15;
        a.group.rotation.z = Math.sin(t * 0.4) * 0.12 + t * a.rotSpeedZ * 0.1;
      }

      if (activeMotion) {
        for (let i = 0; i < count; i++) {
          const sd = seeds[i];
          dummy.position.set(
            sd.x + Math.sin(elapsed * 0.35 + sd.p) * 0.25,
            sd.y + Math.cos(elapsed * 0.45 + sd.p) * 0.35,
            sd.z,
          );
          dummy.rotation.set(elapsed * 0.3 + sd.p, elapsed * 0.2 + sd.p, 0);
          dummy.scale.setScalar(sd.s * (0.88 + 0.15 * Math.sin(elapsed * 1.4 + sd.p)));
          dummy.updateMatrix();
          instanced.setMatrixAt(i, dummy.matrix);
        }
        instanced.instanceMatrix.needsUpdate = true;
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      bubbleGeo.dispose();
      dotGeo.dispose();
      bubbleRimGeo.dispose();
      orbGeo.dispose();
      ringGeo.dispose();
      sparkGeo.dispose();
      glassOrbGeo.dispose();
      purpleClayMat.dispose();
      lilacClayMat.dispose();
      glassOrbMat.dispose();
      whiteCeramicMat.dispose();
      accentMetalMat.dispose();
      sparkMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, [variant]);

  if (!enabled) return null;

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
    />
  );
}
