import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const raw = env.VITE_PUBLIC_SITE_URL ||
    (env.VERCEL_PROJECT_PRODUCTION_URL && 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL) ||
    env.CF_PAGES_URL
  const site = raw ? new URL(raw) : null
  if (site) {
    if (!['https:', 'http:'].includes(site.protocol) || site.username || site.password || site.search || site.hash)
      throw Error('VITE_PUBLIC_SITE_URL must be a public HTTP(S) directory URL.')
    if (!site.pathname.endsWith('/')) site.pathname += '/'
  }
  return {
    base: './',
    plugins: [{
      name: 'static-social-metadata',
      transformIndexHtml(html) {
        if (!site) return html
        const image = new URL('og-cover.jpg', site).href
        return {
          html: html.replace('content="./og-cover.jpg"', 'content="' + image.replace(/&/g, '&amp;') + '"'),
          tags: [
            { tag: 'meta', attrs: { property: 'og:url', content: site.href }, injectTo: 'head' },
            { tag: 'link', attrs: { rel: 'canonical', href: site.href }, injectTo: 'head' },
          ],
        }
      },
    }],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.endsWith('/three.core.js')) return 'geometry'
            if (id.includes('/node_modules/three/')) return 'renderer'
          },
        },
      },
    },
  }
})
