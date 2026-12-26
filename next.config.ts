import type { NextConfig } from "next";
import withPWA from 'next-pwa';

// Exocortex ships as a Web App + PWA (with Local-First Offline IndexedDB mode).
// Static export (`output: 'export'`) is intentionally NOT enabled while Next.js API routes
// live in this same application; see NATIVE_BUILD.md for future standalone mobile packaging.
const nextConfig: NextConfig = {
  serverExternalPackages: ['@xenova/transformers', 'onnxruntime-node'],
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
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === 'development',
})(nextConfig);
