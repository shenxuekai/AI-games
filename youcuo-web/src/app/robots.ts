import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/backend';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/search', '/me', '/messages','/account','/players/','/recover'] },
    sitemap: new URL('/sitemap.xml', siteUrl).href,
  };
}
