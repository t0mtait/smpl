import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";

// 'unsafe-inline' stays for scripts: the theme script and Next's own scripts
// are inline. Development also needs eval and the hot-reload socket.
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self'${dev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: CSP },
];

const nextConfig: NextConfig = {
  // The Docker image runs `node .next/standalone/server.js`, which needs the
  // standalone output. Local `npm start` uses plain `next start`, which warns
  // if standalone is enabled — so it is opt-in via the build environment.
  ...(process.env.BUILD_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  experimental: {
    // Reuse a page visited in the last 30 seconds. Changes made in the browser
    // drop these copies: see docs/instant-ui.md before adding a new write.
    staleTimes: { dynamic: 30 },
  },
  async headers() {
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      // Only over HTTPS: self-hosters on plain HTTP must not receive HSTS.
      {
        source: "/:path*",
        has: [{ type: "header", key: "x-forwarded-proto", value: "https" }],
        headers: [{ key: "Strict-Transport-Security", value: "max-age=31536000" }],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/inventory",
        destination: "/items",
        permanent: true,
      },
      {
        source: "/suggestions",
        destination: "/purgatory",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
