import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

interface Dice3DOverlayProps {
  roll: [number, number] | null;
  rollCount: number;
}

// Create a crisp canvas texture for a single die face (1..6)
function createFaceTexture(value: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm ivory wood-bone background
  const grad = ctx.createRadialGradient(size * 0.4, size * 0.35, 20, size * 0.5, size * 0.5, size * 0.72);
  grad.addColorStop(0, '#fffcf5');
  grad.addColorStop(1, '#e8dcc4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle recessed border
  ctx.strokeStyle = 'rgba(120, 95, 60, 0.25)';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, size - 16, size - 16);

  const pips: Record<number, Array<[number, number]>> = {
    1: [[0.5, 0.5]],
    2: [[0.27, 0.27], [0.73, 0.73]],
    3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
    4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
    5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
    6: [[0.27, 0.24], [0.73, 0.24], [0.27, 0.5], [0.73, 0.5], [0.27, 0.76], [0.73, 0.76]],
  };

  for (const [px, py] of pips[value] ?? []) {
    const cx = px * size;
    const cy = py * size;
    const r = value === 1 ? 28 : 21;

    // Recessed pip shadow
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
  return tex;
}

/**
 * BoxGeometry face order: +X (0), -X (1), +Y (2), -Y (3), +Z (4), -Z (5)
 * Map faces: +X=3, -X=4, +Y=1, -Y=6, +Z=2, -Z=5 (standard opposite-sides sum to 7)
 * Returns target Euler (rx, ry, rz) that puts `value` facing +Z (towards overhead camera).
 */
function targetRotationForValue(value: number, spinY: number): THREE.Euler {
  // Camera looks from +Z toward origin, so the "top" visible face is +Z
  switch (value) {
    case 1: // +Y -> +Z: rotate X by +PI/2
      return new THREE.Euler(Math.PI / 2, 0, spinY);
    case 6: // -Y -> +Z: rotate X by -PI/2
      return new THREE.Euler(-Math.PI / 2, 0, spinY);
    case 2: // +Z -> +Z
      return new THREE.Euler(0, 0, spinY);
    case 5: // -Z -> +Z
      return new THREE.Euler(0, Math.PI, spinY);
    case 3: // +X -> +Z: rotate Y by -PI/2
      return new THREE.Euler(0, -Math.PI / 2, spinY);
    case 4: // -X -> +Z: rotate Y by +PI/2
      return new THREE.Euler(0, Math.PI / 2, spinY);
    default:
      return new THREE.Euler(0, 0, spinY);
  }
}

export const Dice3DOverlay: React.FC<Dice3DOverlayProps> = ({ roll, rollCount }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!roll || rollCount === 0) return;
    setVisible(true);

    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 360;
    const height = container.clientHeight || 220;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0, 9.5);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Warm tabletop lighting
    const ambient = new THREE.AmbientLight(0xfff4e0, 0.85);
    scene.add(ambient);

    const dir = new THREE.DirectionalLight(0xffffff, 1.05);
    dir.position.set(3, 5, 10);
    scene.add(dir);

    const rim = new THREE.DirectionalLight(0xfbbf24, 0.35);
    rim.position.set(-4, -3, 6);
    scene.add(rim);

    // Face order: +X=3, -X=4, +Y=1, -Y=6, +Z=2, -Z=5
    const faceValues = [3, 4, 1, 6, 2, 5];
    const materials = faceValues.map(
      (v) =>
        new THREE.MeshStandardMaterial({
          map: createFaceTexture(v),
          roughness: 0.35,
          metalness: 0.05,
        }),
    );

    const geo = new THREE.BoxGeometry(1.38, 1.38, 1.38);
    const die1 = new THREE.Mesh(geo, materials);
    const die2 = new THREE.Mesh(geo, materials);
    scene.add(die1, die2);

    // Shadow discs beneath dice
    const shadowGeo = new THREE.CircleGeometry(0.95, 24);
    const shadowMat1 = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 });
    const shadowMat2 = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 });
    const sh1 = new THREE.Mesh(shadowGeo, shadowMat1);
    const sh2 = new THREE.Mesh(shadowGeo, shadowMat2);
    sh1.position.z = -0.8;
    sh2.position.z = -0.8;
    scene.add(sh1, sh2);

    const targetQ1 = new THREE.Quaternion().setFromEuler(targetRotationForValue(roll[0], (Math.random() - 0.5) * 0.4));
    const targetQ2 = new THREE.Quaternion().setFromEuler(targetRotationForValue(roll[1], (Math.random() - 0.5) * 0.4));

    // Random start orientations & parabolic bounce physics
    const startX1 = -3.8;
    const startX2 = -4.6;
    const endX1 = -0.95;
    const endX2 = 0.95;
    const endY1 = (Math.random() - 0.5) * 0.45;
    const endY2 = (Math.random() - 0.5) * 0.45;

    const spinAxis1 = new THREE.Vector3(1.2, 1.7, 0.8).normalize();
    const spinAxis2 = new THREE.Vector3(-1.4, 1.1, 1.5).normalize();

    const duration = 920; // ms for crisp tactile roll
    const startTime = performance.now();
    let rafId = 0;

    const animate = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Fast ease-out cubic for horizontal slide
      const easeOut = 1 - Math.pow(1 - t, 3);

      // 3 diminishing bounces in Z height
      const bounce1 = t < 0.5 ? Math.sin((t / 0.5) * Math.PI) * 2.4 : t < 0.8 ? Math.sin(((t - 0.5) / 0.3) * Math.PI) * 0.85 : Math.sin(((t - 0.8) / 0.2) * Math.PI) * 0.22;
      const bounce2 = t < 0.55 ? Math.sin((t / 0.55) * Math.PI) * 2.7 : t < 0.84 ? Math.sin(((t - 0.55) / 0.29) * Math.PI) * 0.95 : Math.sin(((t - 0.84) / 0.16) * Math.PI) * 0.25;

      die1.position.set(startX1 + (endX1 - startX1) * easeOut, endY1 * easeOut - (1 - easeOut) * 0.8, bounce1);
      die2.position.set(startX2 + (endX2 - startX2) * easeOut, endY2 * easeOut + (1 - easeOut) * 0.7, bounce2);

      sh1.position.set(die1.position.x + 0.15, die1.position.y - 0.2, -0.8);
      sh2.position.set(die2.position.x + 0.15, die2.position.y - 0.2, -0.8);
      const sc1 = Math.max(0.5, 1 - bounce1 * 0.14);
      const sc2 = Math.max(0.5, 1 - bounce2 * 0.14);
      sh1.scale.set(sc1, sc1, 1);
      sh2.scale.set(sc2, sc2, 1);
      shadowMat1.opacity = 0.36 * sc1;
      shadowMat2.opacity = 0.36 * sc2;

      // Spin rapidly then lock smoothly into server-authoritative target face
      const remainingSpin = Math.pow(1 - t, 2.2) * Math.PI * 6;
      const spinQ1 = new THREE.Quaternion().setFromAxisAngle(spinAxis1, remainingSpin);
      const spinQ2 = new THREE.Quaternion().setFromAxisAngle(spinAxis2, remainingSpin * 1.15);
      die1.quaternion.copy(targetQ1).premultiply(spinQ1);
      die2.quaternion.copy(targetQ2).premultiply(spinQ2);

      renderer.render(scene, camera);

      if (t < 1) {
        rafId = requestAnimationFrame(animate);
      }
    };

    rafId = requestAnimationFrame(animate);

    const hideTimer = setTimeout(() => setVisible(false), 2100);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(hideTimer);
      geo.dispose();
      shadowGeo.dispose();
      materials.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      shadowMat1.dispose();
      shadowMat2.dispose();
      renderer.dispose();
    };
  }, [roll, rollCount]);

  if (!visible || !roll) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center"
      style={{ transition: 'opacity 300ms ease' }}
    >
      <div ref={mountRef} className="w-[380px] h-[230px] max-w-[92vw]" />
    </div>
  );
};
