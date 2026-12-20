import React, { useEffect, useRef } from 'react';
import { ACCENT_PALETTES, hexToRgba, type AccentPresetId } from '../lib/theme.ts';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  life: number;
  maxLife: number;
  hue: string;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

/**
 * Silky-smooth 3D claymorphic cursor follower ring, trailing pearl particles,
 * and click burst ripples. Auto-disables on touch devices and reduced motion.
 */
export function CursorEffects({
  enabled = true,
  dark = false,
  accent = 'violet',
  glass = true,
}: {
  enabled?: boolean;
  dark?: boolean;
  accent?: AccentPresetId;
  glass?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);
  const darkRef = useRef(dark);
  const accentRef = useRef<AccentPresetId>(accent);

  useEffect(() => {
    darkRef.current = dark;
  }, [dark]);

  useEffect(() => {
    accentRef.current = accent;
  }, [accent]);

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === 'undefined') return;
    const isFinePointer = window.matchMedia?.('(pointer: fine)').matches;
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!isFinePointer || prefersReduced) return;

    const canvas = canvasRef.current;
    const ring = ringRef.current;
    const dot = dotRef.current;
    if (!canvas || !ring || !dot) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    let mx = -200;
    let my = -200;
    let rx = -200;
    let ry = -200;
    let lastSpawnX = -200;
    let lastSpawnY = -200;
    let hovering = false;
    let pressing = false;
    let visible = false;
    let ringScale = 1;

    const particles: Particle[] = [];
    const ripples: Ripple[] = [];

    const spawnParticle = (x: number, y: number, speed = 1, boost = false) => {
      if (particles.length > 70) particles.shift();
      const active = ACCENT_PALETTES[accentRef.current] || ACCENT_PALETTES.violet;
      const palette = darkRef.current ? active.cursorPaletteDark : active.cursorPaletteLight;
      const angle = Math.random() * Math.PI * 2;
      const mag = (boost ? 1.4 + Math.random() * 2.2 : 0.35 + Math.random() * 0.9) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag - (boost ? 0.6 : 0.45),
        radius: boost ? 3 + Math.random() * 3.5 : 2 + Math.random() * 3.2,
        alpha: 0.9,
        life: 0,
        maxLife: boost ? 42 + Math.random() * 20 : 32 + Math.random() * 18,
        hue: palette[Math.floor(Math.random() * palette.length)],
      });
    };

    const isInteractive = (el: EventTarget | null): boolean => {
      if (!(el instanceof Element)) return false;
      return Boolean(el.closest('button, a, input, select, textarea, [role="button"], [role="switch"]'));
    };

    const onMove = (e: PointerEvent) => {
      mx = e.clientX;
      my = e.clientY;
      visible = true;
      hovering = isInteractive(e.target);

      const dist = Math.hypot(mx - lastSpawnX, my - lastSpawnY);
      if (dist > 14) {
        spawnParticle(mx, my, Math.min(dist / 24, 1.5), false);
        lastSpawnX = mx;
        lastSpawnY = my;
      }
    };

    const onDown = (e: PointerEvent) => {
      pressing = true;
      mx = e.clientX;
      my = e.clientY;
      visible = true;
      ripples.push({
        x: mx,
        y: my,
        radius: 6,
        maxRadius: 56,
        alpha: 0.65,
      });
      for (let i = 0; i < 8; i++) {
        spawnParticle(mx, my, 1.25, true);
      }
    };

    const onUp = () => {
      pressing = false;
    };

    const onLeave = () => {
      visible = false;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    window.addEventListener('resize', resize);

    let raf = 0;
    const render = () => {
      // Smooth spring lerp for outer ring
      rx += (mx - rx) * 0.16;
      ry += (my - ry) * 0.16;

      const targetScale = pressing ? 0.72 : hovering ? 1.55 : 1;
      ringScale += (targetScale - ringScale) * 0.18;

      const active = ACCENT_PALETTES[accentRef.current] || ACCENT_PALETTES.violet;
      const opacity = visible ? '1' : '0';
      ring.style.opacity = opacity;
      ring.style.transform = `translate3d(${rx - 20}px, ${ry - 20}px, 0) scale(${ringScale.toFixed(3)})`;
      ring.style.borderColor = hovering
        ? hexToRgba(darkRef.current ? active.light : active.main, darkRef.current ? 0.92 : 0.78)
        : hexToRgba(darkRef.current ? active.light : active.main, darkRef.current ? 0.56 : 0.44);
      ring.style.background = hovering
        ? hexToRgba(active.main, darkRef.current ? 0.2 : 0.12)
        : hexToRgba(active.light, 0.05);
      ring.style.boxShadow = `0 4px 16px -4px ${hexToRgba(active.main, 0.36)}, inset 0 1px 2px rgba(255,255,255,0.68)`;

      dot.style.opacity = opacity;
      dot.style.transform = `translate3d(${mx - 4}px, ${my - 4}px, 0) scale(${pressing ? 1.45 : hovering ? 0.7 : 1})`;
      dot.style.background = `radial-gradient(circle at 30% 30%, #ffffff 0%, ${active.light} 45%, ${active.dark} 100%)`;
      dot.style.boxShadow = `0 0 10px ${hexToRgba(active.main, 0.72)}`;

      // Draw 3D clay particles & expanding click ripples
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.radius += (r.maxRadius - r.radius) * 0.14;
        r.alpha *= 0.9;
        if (r.alpha < 0.02) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = hexToRgba(darkRef.current ? active.light : active.main, r.alpha);
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += 1;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.97;
        p.vy *= 0.97;
        const progress = p.life / p.maxLife;
        const currentAlpha = (1 - progress) * p.alpha;
        const currentRadius = Math.max(0.4, p.radius * (1 - progress * 0.65));

        // Radial specular shading so every trail dot looks like a tiny glossy 3D clay pearl
        const grad = ctx.createRadialGradient(
          p.x - currentRadius * 0.35,
          p.y - currentRadius * 0.35,
          currentRadius * 0.1,
          p.x,
          p.y,
          currentRadius,
        );
        grad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(1, currentAlpha * 1.1).toFixed(3)})`);
        grad.addColorStop(0.55, p.hue);
        grad.addColorStop(1, p.hue);

        ctx.globalAlpha = currentAlpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, currentRadius, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      document.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('resize', resize);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-[9997]"
      />
      <div
        ref={ringRef}
        aria-hidden="true"
        className="fixed top-0 left-0 w-10 h-10 rounded-full border-2 pointer-events-none z-[9998] opacity-0 transition-opacity duration-200 will-change-transform"
        style={{
          backdropFilter: glass ? 'blur(4px)' : undefined,
          WebkitBackdropFilter: glass ? 'blur(4px)' : undefined,
        }}
      />
      <div
        ref={dotRef}
        aria-hidden="true"
        className="fixed top-0 left-0 w-2 h-2 rounded-full pointer-events-none z-[9999] opacity-0 will-change-transform"
      />
    </>
  );
}
