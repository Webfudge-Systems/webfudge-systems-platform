/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@webfudge/ui', '@webfudge/auth', '@webfudge/utils'],
  // Chat widget (C11): embedded on customer sites, so it is cacheable by CDNs/browsers; the install snippet carries ?v=N to bust it.
  async headers() {
    return [{ source: '/widget.js', headers: [{ key: 'Cache-Control', value: 'public, max-age=3600, stale-while-revalidate=86400' }, { key: 'Access-Control-Allow-Origin', value: '*' }, { key: 'Content-Type', value: 'application/javascript; charset=utf-8' }] }]
  },
}

module.exports = nextConfig
