import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { RouteMotion, TransitionLink } from '@/animations/route-motion';
import { AmbientPointer } from '@/components/effects/ambient-pointer';
import { SiteHeader } from '@/components/navigation/site-header';
import { FavoritesProvider } from '@/components/ui/favorites';
import { siteUrl } from '@/lib/backend';
import { siteBrand } from '@/lib/brand';
import './globals.css';
import './community.css';
import './discovery.css';
import './quality.css';
import './ratings.css';
import './social.css';
import './studio.css';
import './moderation.css';
import './mail.css';
import './festival.css';
import './traits.css';
import './saves.css';

export const metadata: Metadata = {
  metadataBase: siteUrl,
  applicationName: siteBrand.name,
  title: { default: siteBrand.title, template: `%s · ${siteBrand.name}` },
  description: siteBrand.description,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <a className="skip" href="#main-content">跳到主要内容</a>
        <div className="atmosphere" aria-hidden="true" />
        <AmbientPointer />
        <FavoritesProvider>
          <RouteMotion>
            <SiteHeader />
            <main id="main-content">{children}</main>
            <footer className="site-footer wrap">
              <span><strong>{siteBrand.name}</strong><small>{siteBrand.subtitle}</small></span>
              <nav className="footer-links"><TransitionLink href="/news">公告与更新</TransitionLink>
                {process.env.AIGAMES_LAN_MODE!=='1' && <TransitionLink href="/admin" prefetch={false}>管理后台</TransitionLink>}</nav>
            </footer>
          </RouteMotion>
        </FavoritesProvider>
      </body>
    </html>
  );
}
