import type { NextConfig } from 'next';

// Next.js reads rewrites at build time, so API_URL must be set when building.
const API_URL = process.env.API_URL || 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  /** The browser talks to one origin only, which keeps the session cookie first-party. */
  rewrites: () =>
    Promise.resolve([{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }]),
  headers: () =>
    Promise.resolve([
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]),
};

export default nextConfig;
