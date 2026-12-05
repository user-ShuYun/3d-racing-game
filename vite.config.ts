import { defineConfig, loadEnv } from 'vite'
import edgeoneConfig from './edgeone.json'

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
    }, {
      name: 'static-host-fallback',
      apply: 'build',
      enforce: 'post',
      generateBundle(_options, bundle) {
        const index = bundle['index.html']
        if (index?.type !== 'asset' || typeof index.source !== 'string') {
          this.error('Expected the built game homepage.')
        }
        // A host may serve this document at /play/a/b/. Its assets live at the site root.
        // The regular index stays relative so the same build can also sit in a subdirectory.
        const shell = index.source.replace('<head>', '<head>\n    <base href="/" />')
        this.emitFile({ type: 'asset', fileName: 'spa-shell.html', source: shell })
        this.emitFile({ type: 'asset', fileName: 'edgeone.json', source: JSON.stringify(edgeoneConfig, null, 2) })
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
