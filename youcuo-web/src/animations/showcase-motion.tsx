'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export function ShowcaseMotion({ children }: { children: ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = scope.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let active = true;
    let revert: (() => void) | undefined;

    void Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(([{ gsap }, { ScrollTrigger }]) => {
      if (!active) return;
      gsap.registerPlugin(ScrollTrigger);
      const media = gsap.matchMedia(root);
      media.add('(min-width: 850px) and (pointer: fine) and (prefers-reduced-motion: no-preference)', () => {
        const hero = root.querySelector('[data-scroll-hero]');
        const depth = root.querySelector('[data-hero-depth]');
        const headline = root.querySelector('.hero-region');
        if (headline) gsap.fromTo(headline, { opacity: 0.82, y: 10 }, {
          opacity: 1, y: 0, duration: 0.48, ease: 'power2.out', clearProps: 'opacity,transform',
        });
        if (hero && depth) {
          gsap.to(depth, {
            yPercent: 11, ease: 'none',
            scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: 0.45 },
          });
        }
        for (const section of root.querySelectorAll('[data-scroll-reveal]')) {
          if (section.getBoundingClientRect().top < innerHeight * 0.9) continue;
          gsap.fromTo(section, { opacity: 0.6, y: 22 }, {
            y: 0, opacity: 1, duration: 0.55, ease: 'power2.out',
            scrollTrigger: { trigger: section, start: 'top 93%', once: true },
          });
        }
      });
      revert = () => media.revert();
    });
    return () => {
      active = false;
      revert?.();
    };
  }, []);

  return <div ref={scope}>{children}</div>;
}
