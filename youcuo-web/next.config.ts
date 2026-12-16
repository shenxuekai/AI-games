import { resolve } from 'node:path';
import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  outputFileTracingRoot: resolve(process.cwd(), '..'),
  experimental: { externalDir: true },
};

export default config;
