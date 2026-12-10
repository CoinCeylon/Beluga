import type { NextConfig } from 'next';

// One .env at the repo root serves the app, the simulator and the chain CLI.
try {
  process.loadEnvFile('../../.env');
} catch {
  /* no .env: the app runs, Cardano actions are switched off */
}

const nextConfig: NextConfig = {
  // Phones reach the dev server through a Cloudflare quick tunnel (HTTPS, needed for passkeys).
  allowedDevOrigins: ['*.trycloudflare.com'],
  transpilePackages: ['@beluga/core', '@beluga/chain'],
  serverExternalPackages: ['@meshsdk/core', '@meshsdk/core-cst'],
  poweredByHeader: false,
  // Baseline security headers on every response. Camera stays allowed for the QR scanner on phones.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'geolocation=(), microphone=(), payment=()' },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
