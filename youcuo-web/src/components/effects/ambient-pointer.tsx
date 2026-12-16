'use client';

import { useEffect, useRef } from 'react';

export function AmbientPointer() {
  const halo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = halo.current;
    if (!element) return;
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const desktop = matchMedia('(min-width: 850px) and (pointer: fine)');
    const root = document.documentElement;
    let frame = 0;
    let full = false;

    const configure = () => {
      const still = preference.matches || !desktop.matches;
      full = !still && (navigator.hardwareConcurrency || 4) >= 8;
      root.dataset.motionLevel = still ? 'still' : full ? 'full' : 'balanced';
      element.style.opacity = '0';
    };

    const move = (event: PointerEvent) => {
      if (!full || event.pointerType !== 'mouse') return;
      const { clientX, clientY, target } = event;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        element.style.transform = `translate3d(${clientX}px,${clientY}px,0)`;
        element.style.opacity = target instanceof Element && target.closest('button, a') ? '1' : '0';
      });
    };
    const hide = () => { element.style.opacity = '0'; };

    configure();
    preference.addEventListener('change', configure);
    desktop.addEventListener('change', configure);
    window.addEventListener('pointermove', move);
    document.documentElement.addEventListener('pointerleave', hide);
    return () => {
      preference.removeEventListener('change', configure);
      desktop.removeEventListener('change', configure);
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', hide);
      cancelAnimationFrame(frame);
      delete root.dataset.motionLevel;
    };
  }, []);

  return <div ref={halo} className="ambient-pointer" aria-hidden="true" />;
}
