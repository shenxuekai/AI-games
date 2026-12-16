'use client';

import Link, { type LinkProps } from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  createContext, useCallback, useContext, useEffect, useRef,
  type ComponentProps, type ReactNode,
} from 'react';

const Navigate = createContext<((href: string, shared?: HTMLElement | null) => void) | null>(null);

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function RouteMotion({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const content = useRef<HTMLDivElement>(null);
  const pending = useRef<(() => void) | null>(null);
  const boot = useRef(true);

  useEffect(() => {
    const complete = pending.current;
    if (complete) {
      pending.current = null;
      complete();
      return;
    }
    if (boot.current) {
      boot.current = false;
      return;
    }
    const element = content.current?.querySelector<HTMLElement>('#main-content');
    if (!element || reducedMotion()) return;
    let disposed = false;
    let animation: { kill(): void } | undefined;
    void import('gsap').then(({ gsap }) => {
      if (disposed) return;
      animation = gsap.fromTo(element, { opacity: 0.55, y: 8 }, {
        opacity: 1, y: 0, duration: 0.36, ease: 'power2.out', clearProps: 'opacity,transform',
      });
    });
    return () => {
      disposed = true;
      animation?.kill();
      element.style.removeProperty('opacity');
      element.style.removeProperty('transform');
    };
  }, [pathname]);

  const navigate = useCallback((href: string, shared?: HTMLElement | null) => {
    const next = new URL(href, location.href);
    if (reducedMotion() || !document.startViewTransition || next.pathname === pathname || pending.current) {
      router.push(href);
      return;
    }

    if (shared) shared.style.viewTransitionName = 'featured-game';
    const currentCover = document.querySelector<HTMLElement>('[data-game-cover]');
    if (currentCover) currentCover.style.viewTransitionName = 'featured-game';
    const transition = document.startViewTransition(() => new Promise<void>((resolve) => {
      const timer = window.setTimeout(() => {
        pending.current = null;
        resolve();
      }, 900);
      pending.current = () => {
        window.clearTimeout(timer);
        resolve();
      };
      router.push(href);
    }));
    const clean = () => {
      shared?.style.removeProperty('view-transition-name');
      currentCover?.style.removeProperty('view-transition-name');
    };
    void transition.finished.then(clean, clean);
  }, [pathname, router]);

  return (
    <Navigate.Provider value={navigate}>
      <div ref={content} className="route-body">{children}</div>
    </Navigate.Provider>
  );
}

type TransitionLinkProps = Omit<ComponentProps<typeof Link>, 'href' | 'onNavigate'> & LinkProps & {
  href: string;
  shared?: boolean;
};

export function TransitionLink({ href, shared, ...props }: TransitionLinkProps) {
  const navigate = useContext(Navigate);
  const anchor = useRef<HTMLAnchorElement>(null);
  return (
    <Link
      {...props}
      ref={anchor}
      href={href}
      onNavigate={(event) => {
        if (!navigate) return;
        event.preventDefault();
        navigate(href, shared ? anchor.current?.querySelector<HTMLElement>('[data-shared-art]') : null);
      }}
    />
  );
}
