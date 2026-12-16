import 'server-only';
import type { Metadata } from 'next';
import { siteUrl } from './backend';
import { siteBrand } from './brand';

export function pageMetadata(title: string, description: string, path: string, image?: string | null): Metadata {
  const canonical = new URL(path, siteUrl).href;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      siteName: siteBrand.name,
      locale: 'zh_CN',
      title,
      description,
      url: canonical,
      images: image ? [{ url: new URL(image, siteUrl).href, alt: title }] : undefined,
    },
  };
}
