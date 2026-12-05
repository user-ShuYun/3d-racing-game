import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const result = await build({
  root,
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    cssCodeSplit: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    modulePreload: false,
    rollupOptions: {
      input: path.join(root, 'src/main.ts'),
      output: { format: 'iife', inlineDynamicImports: true },
    },
  },
})

const scripts = result.output.filter(asset => asset.type === 'chunk')
const styles = result.output.filter(asset => asset.type === 'asset' && asset.fileName.endsWith('.css'))
if (scripts.length !== 1 || styles.length + 1 !== result.output.length)
  throw Error('单文件打包中存在未内嵌的资源。')

const template = await readFile(path.join(root, 'index.html'), 'utf8')
const entry = /<script\b[^>]*\bsrc="\/src\/main\.ts"[^>]*><\/script>/
if (!entry.test(template)) throw Error('未在首页找到游戏入口。')
const js = scripts[0].code.replace(/<\/script/gi, '<\\/script')
const css = styles.map(asset => asset.source).join('\n')
const licenseDir = path.join(root, 'public/licenses')
const notices = await Promise.all((await readdir(licenseDir)).sort().map(
  file => readFile(path.join(licenseDir, file), 'utf8'),
))
const html = template
  .replace(/<meta (?:property="og:[^"]+"|name="twitter:[^"]+")[^>]*\/>/g, '')
  .replace('</head>', () => '<style>' + css + '</style>\n</head>')
  .replace(entry, () => '<script>' + js + '</script>')
  .replace('</body>', () => '<script type="text/plain" id="licenses">' +
    notices.join('\n\n').replace(/<\/script/gi, '<\\/script') + '</script>\n</body>')

const destination = path.join(root, 'offline/极线赛车.html')
await mkdir(path.dirname(destination), { recursive: true })
await writeFile(destination, html, 'utf8')
console.log('已生成可直接双击的游戏文件 ' + destination)
