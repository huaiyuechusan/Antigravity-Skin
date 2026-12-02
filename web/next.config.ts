import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';
import { galleryTarget } from './lib/gallery-paths.mts';

const target = galleryTarget();
const manifest = `./generated/${target}/gallery.json`;

const config: NextConfig = {
  poweredByHeader: false,
  distDir: target === 'local' ? '.next-local' : '.next',
  turbopack: {
    root: fileURLToPath(new URL('../', import.meta.url)),
    resolveAlias: { '@gallery/manifest': manifest },
  },
  outputFileTracingExcludes: target === 'public'
    ? { '/local-gallery-art/**': ['./generated/local/**/*'] }
    : {},
  webpack(config) {
    config.resolve.alias['@gallery/manifest'] = fileURLToPath(new URL(manifest, import.meta.url));
    return config;
  },
};

export default config;
