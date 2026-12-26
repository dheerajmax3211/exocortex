import type { NextConfig } from "next";
import withPWA from 'next-pwa';

// Exocortex ships as a Web App + PWA (with Local-First Offline IndexedDB mode).
// Static export (`output: 'export'`) is intentionally NOT enabled while Next.js API routes
// live in this same application; see NATIVE_BUILD.md for future standalone mobile packaging.
const nextConfig: NextConfig = {
  serverExternalPackages: ['@xenova/transformers', 'onnxruntime-node'],
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), geolocation=()' },
          ...(process.env.NODE_ENV === 'production'
            ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }]
            : []),
        ],
      },
    ];
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false,
        path: false,
        os: false,
      };
    }
    return config;
  }
};

export default withPWA({
  dest: 'public',
  // 32 MB that only someone who keeps memories needs, so it is not fetched ahead for every visitor.
  publicExcludes: ['!meaning/**/*'],
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === 'development',
})(nextConfig);
