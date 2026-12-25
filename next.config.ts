import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Every screen is behind staff auth, so no page is statically prerendered.
  cacheComponents: false,
  turbopack: {
    root: process.cwd(),
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
