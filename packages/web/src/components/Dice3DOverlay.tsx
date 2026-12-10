import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface Dice3DOverlayProps {
  roll: [number, number] | null;
  rollCount: number;
}

// Module-level texture cache: generated once per session, zero GC stutter per roll
let cachedFaceTextures: Record<number, THREE.CanvasTexture> | null = null;

function getFaceTextures(): Record<number, THREE.CanvasTexture> {
  if (cachedFaceTextures) return cachedFaceTextures;
  const map: Record<number, THREE.CanvasTexture> = {};
  const pips: Record<number, Array<[number, number]>> = {
    1: [[0.5, 0.5]],
    2: [[0.27, 0.27], [0.73, 0.73]],
    3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
    4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
    5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
    6: [[0.27, 0.24], [0.73, 0.24], [0.27, 0.5], [0.73, 0.5], [0.27, 0.76], [0.73, 0.76]],
  };

  for (let value = 1; value <= 6; value++) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const grad = ctx.createRadialGradient(size * 0.4, size * 0.35, 18, size * 0.5, size * 0.5, size * 0.72);
    grad.addColorStop(0, '#fffcf5');
    grad.addColorStop(1, '#e6d8be');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(120, 95, 60, 0.25)';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, size - 16, size - 16);

    for (const [px, py] of pips[value]) {
      const cx = px * size;
      const cy = py * size;
      const r = value === 1 ? 28 : 21;
      ctx.beginPath();
      ctx.arc(cx, cy + 2, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = value === 1 ? '#c82828' : '#1e293b';
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    map[value] = tex;
  }

  cachedFaceTextures = map;
  return map;
}

function targetRotationForValue(value: number, spinZ: number): THREE.Euler {
  // Face order: +X=3, -X=4, +Y=1, -Y=6, +Z=2, -Z=5; camera looks from +Z
  switch (value) {
    case 1:
      return new THREE.Euler(Math.PI / 2, 0, spinZ);
    case 6:
      return new THREE.Euler(-Math.PI / 2, 0, spinZ);
    case 2:
      return new THREE.Euler(0, 0, spinZ);
    case 5:
      return new THREE.Euler(0, Math.PI, spinZ);
    case 3:
      return new THREE.Euler(0, -Math.PI / 2, spinZ);
    case 4:
      return new THREE.Euler(0, Math.PI / 2, spinZ);
    default:
      return new THREE.Euler(0, 0, spinZ);
  }
}

export const Dice3DOverlay: React.FC<Dice3DOverlayProps> = ({ roll, rollCount }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rollRef = useRef(roll);
  rollRef.current = roll;

  // Track last animated rollCount so identical WS updates NEVER re-trigger animation
  const lastAnimatedCountRef = useRef<number>(rollCount);
  const [phase, setPhase] = useState<'hidden' | 'showing' | 'fading'>('hidden');

  useEffect(() => {
    const currentRoll = rollRef.current;
    if (!currentRoll || rollCount <= 0 || rollCount === lastAnimatedCountRef.current) {
      return;
    }
    lastAnimatedCountRef.current = rollCount;
    setPhase('showing');

    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let geo: THREE.BoxGeometry | null = null;
    let shadowGeo: THREE.CircleGeometry | null = null;
    let materials: THREE.MeshStandardMaterial[] = [];
    let shadowMats: THREE.MeshBasicMaterial[] = [];

    // Wait 1 frame so mountRef container is rendered when phase switches to 'showing'
    const initTimer = setTimeout(() => {
      const container = mountRef.current;
      if (!container) return;

      const width = container.clientWidth || 360;
      const height = container.clientHeight || 220;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 100);
      camera.position.set(0, 0, 9.5);
      camera.lookAt(0, 0, 0);

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      scene.add(new THREE.AmbientLight(0xfff4e0, 0.88));
      const dir = new THREE.DirectionalLight(0xffffff, 1.0);
      dir.position.set(3, 5, 10);
      scene.add(dir);

      const textures = getFaceTextures();
      const faceValues = [3, 4, 1, 6, 2, 5];
      materials = faceValues.map(
        (v) =>
          new THREE.MeshStandardMaterial({
            map: textures[v],
            roughness: 0.32,
            metalness: 0.04,
          }),
      );

      geo = new THREE.BoxGeometry(1.36, 1.36, 1.36);
      const die1 = new THREE.Mesh(geo, materials);
      const die2 = new THREE.Mesh(geo, materials);
      scene.add(die1, die2);

      shadowGeo = new THREE.CircleGeometry(0.92, 24);
      const sm1 = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34 });
      const sm2 = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34 });
      shadowMats = [sm1, sm2];
      const sh1 = new THREE.Mesh(shadowGeo, sm1);
      const sh2 = new THREE.Mesh(shadowGeo, sm2);
      scene.add(sh1, sh2);

      const targetQ1 = new THREE.Quaternion().setFromEuler(
        targetRotationForValue(currentRoll[0], (Math.random() - 0.5) * 0.35),
      );
      const targetQ2 = new THREE.Quaternion().setFromEuler(
        targetRotationForValue(currentRoll[1], (Math.random() - 0.5) * 0.35),
      );

      const startX1 = -3.7;
      const startX2 = -4.5;
      const endX1 = -0.95;
      const endX2 = 0.95;
      const endY1 = (Math.random() - 0.5) * 0.4;
      const endY2 = (Math.random() - 0.5) * 0.4;

      const spinAxis1 = new THREE.Vector3(1.1, 1.6, 0.7).normalize();
      const spinAxis2 = new THREE.Vector3(-1.3, 1.0, 1.4).normalize();

      const duration = 760;
      const startTime = performance.now();

      const animate = (now: number) => {
        const t = Math.min(1, (now - startTime) / duration);
        const easeOut = 1 - Math.pow(1 - t, 3);

        const bounce1 =
          t < 0.52
            ? Math.sin((t / 0.52) * Math.PI) * 2.2
            : t < 0.82
              ? Math.sin(((t - 0.52) / 0.3) * Math.PI) * 0.7
              : Math.sin(((t - 0.82) / 0.18) * Math.PI) * 0.18;
        const bounce2 =
          t < 0.56
            ? Math.sin((t / 0.56) * Math.PI) * 2.5
            : t < 0.85
              ? Math.sin(((t - 0.56) / 0.29) * Math.PI) * 0.8
              : Math.sin(((t - 0.85) / 0.15) * Math.PI) * 0.2;

        die1.position.set(startX1 + (endX1 - startX1) * easeOut, endY1 * easeOut - (1 - easeOut) * 0.6, bounce1);
        die2.position.set(startX2 + (endX2 - startX2) * easeOut, endY2 * easeOut + (1 - easeOut) * 0.6, bounce2);

        sh1.position.set(die1.position.x + 0.14, die1.position.y - 0.18, -0.8);
        sh2.position.set(die2.position.x + 0.14, die2.position.y - 0.18, -0.8);
        const sc1 = Math.max(0.55, 1 - bounce1 * 0.13);
        const sc2 = Math.max(0.55, 1 - bounce2 * 0.13);
        sh1.scale.set(sc1, sc1, 1);
        sh2.scale.set(sc2, sc2, 1);
        sm1.opacity = 0.34 * sc1;
        sm2.opacity = 0.34 * sc2;

        const remainingSpin = Math.pow(1 - t, 2.3) * Math.PI * 5;
        die1.quaternion.copy(targetQ1).premultiply(new THREE.Quaternion().setFromAxisAngle(spinAxis1, remainingSpin));
        die2.quaternion.copy(targetQ2).premultiply(new THREE.Quaternion().setFromAxisAngle(spinAxis2, remainingSpin * 1.1));

        renderer?.render(scene, camera);

        if (t < 1) {
          rafId = requestAnimationFrame(animate);
        }
      };

      rafId = requestAnimationFrame(animate);
    }, 16);

    const fadeTimer = setTimeout(() => setPhase('fading'), 1550);
    const hideTimer = setTimeout(() => setPhase('hidden'), 1850);

    return () => {
      clearTimeout(initTimer);
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
      cancelAnimationFrame(rafId);
      geo?.dispose();
      shadowGeo?.dispose();
      materials.forEach((m) => m.dispose());
      shadowMats.forEach((m) => m.dispose());
      renderer?.dispose();
    };
  }, [rollCount]);

  if (phase === 'hidden') return null;

  return (
    <div
      className={`pointer-events-none fixed inset-0 z-40 flex items-center justify-center transition-opacity duration-300 ${
        phase === 'fading' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div ref={mountRef} className="w-[380px] h-[230px] max-w-[92vw]" />
    </div>
  );
};
