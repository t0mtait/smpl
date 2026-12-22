"use client";

import { useEffect, useRef } from "react";

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
  phase: number;
  alpha: number;
}

/**
 * Faint drifting snow behind the app. It never takes a click, takes its colour
 * from the theme, and stays still for people who ask for reduced motion.
 */
export function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const root = document.documentElement;
    let color = "";
    const readColor = () => {
      color = getComputedStyle(root).getPropertyValue("--c-muted").trim();
    };
    readColor();
    const themeWatcher = new MutationObserver(readColor);
    themeWatcher.observe(root, { attributes: true, attributeFilter: ["class"] });

    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    const flake = (y: number): Flake => ({
      x: Math.random() * width,
      y,
      r: 1 + Math.random() * 1.8,
      speed: 10 + Math.random() * 22,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.18 + Math.random() * 0.28,
    });
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const scale = window.devicePixelRatio || 1;
      canvas.width = width * scale;
      canvas.height = height * scale;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const count = Math.min(140, Math.round((width * height) / 11000));
      flakes = Array.from({ length: count }, () => flake(Math.random() * height));
    };
    resize();
    window.addEventListener("resize", resize);

    let frame = 0;
    let last = performance.now();
    const draw = (now: number) => {
      // Capped, so returning to a background tab does not jump.
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        f.y += f.speed * dt;
        f.x += Math.sin(now / 1800 + f.phase) * 8 * dt;
        if (f.y > height + f.r) flakes[i] = flake(-f.r);
        ctx.fillStyle = `rgb(${color} / ${f.alpha})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      themeWatcher.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />;
}
