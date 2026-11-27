/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The dev-mode "N" badge sat on top of the chat bubble (both bottom-left).
  devIndicators: false,
  // Haravan URLs have no trailing slash; keep them that way.
  trailingSlash: false,
  // Lets several dev servers run side by side (NEXT_DIST_DIR=.next-a next dev -p 3101).
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // data/seed/tables.json is read at runtime in no-database mode.
  outputFileTracingIncludes: { '/**': ['./data/seed/**'] },
};
export default nextConfig;
