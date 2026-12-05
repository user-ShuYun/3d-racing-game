import { encodeChallenge, type ChallengeResult, type GhostLap } from './ghost'
import { previewPoints, TRACKS } from '../track/tracks'
import { MODES } from '../modes/contracts'
import { element, formatTime } from '../ui/Hud'

const difficultyName = { easy: '新手', normal: '竞速', hard: '专业', master: '大师' } as const

function publishedSite(): URL | null {
  const canonical = document.querySelector<HTMLLinkElement>('link[rel=canonical]')?.href
  const site = canonical ? new URL(canonical) : new URL('.', document.baseURI)
  if (!['https:', 'http:'].includes(site.protocol) ||
      ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname)) return null
  return site
}

export class ShareResults {
  private readonly panel = element<HTMLDialogElement>('share-panel')
  private readonly output = element<HTMLTextAreaElement>('share-text')
  private readonly preview = element<HTMLImageElement>('poster-preview')
  private readonly download = element<HTMLAnchorElement>('poster-download')
  private url = ''
  private result?: ChallengeResult
  private ghost: GhostLap | null = null
  private photo?: HTMLCanvasElement
  private model = ''
  private generation = 0
  constructor() {
    element('share-close').onclick = () => this.panel.close()
    this.panel.onclose = () => { if (!this.panel.open) this.release() }
  }
  private release() {
    this.generation++
    if (this.url) URL.revokeObjectURL(this.url)
    this.url = ''
    this.preview.removeAttribute('src')
    this.download.removeAttribute('href')
  }
  clear() {
    if (this.panel.open) this.panel.close()
    this.release()
    this.result = this.photo = undefined
    this.ghost = null
    this.output.value = ''
  }
  set(result: ChallengeResult, ghost: GhostLap | null, model: string) {
    this.clear()
    this.result = result
    this.ghost = ghost?.durationMs === result.bestMs ? ghost : null
    this.model = model
  }
  capture(world: HTMLCanvasElement) {
    const c = document.createElement('canvas')
    const scale = Math.min(1, 1200 / Math.max(world.width, world.height))
    c.width = Math.max(1, Math.round(world.width * scale))
    c.height = Math.max(1, Math.round(world.height * scale))
    c.getContext('2d')!.drawImage(world, 0, 0, c.width, c.height)
    this.photo = c
  }
  private open(title: string) {
    if (!this.panel.open) this.panel.showModal()
    element('share-heading').textContent = title
    this.output.hidden = this.preview.hidden = this.download.hidden = true
    element('share-status').textContent = ''
  }
  async copy() {
    const r = this.result
    if (!r) return
    this.open('分享挑战口令')
    const request = ++this.generation
    const track = TRACKS.find(t => t.id === r.track)!, mode = MODES.find(m => m.id === r.mode)!
    const code = encodeChallenge(r, this.ghost)
    const site = publishedSite()
    const link = site && site.href + '#challenge=' + code
    const invitation = link && link.length <= 1800 ? '打开链接载入挑战，或在「幽灵挑战」粘贴整段文字：\n' + link :
      '打开游戏，在「幽灵挑战」粘贴整段文字。\n' + (site ? site.href + '\n' : '') + code
    const text = 'APEXLINE 挑战 · ' + track.name + ' / ' + mode.name + ' / ' + difficultyName[r.difficulty] + '\n第 ' + r.place + ' 名 · 最快单圈 ' +
      (r.bestMs ? formatTime(r.bestMs / 1000) : '未完成') + ' · 总用时 ' + formatTime(r.totalMs / 1000) +
      '\n' + invitation
    this.output.value = text
    this.output.hidden = false
    try {
      await navigator.clipboard.writeText(text)
      if (request !== this.generation || !this.panel.open) return
      element('share-status').textContent = '已复制，可直接发给好友。'
    } catch {
      if (request !== this.generation || !this.panel.open) return
      this.output.focus(); this.output.select()
      element('share-status').textContent = '请长按或使用 Ctrl/Cmd+C 复制已选中的挑战文本。'
    }
  }
  async poster() {
    const r = this.result
    if (!r) return
    this.open('战绩挑战卡')
    this.release()
    const request = this.generation
    const course = TRACKS.find(t => t.id === r.track)!, mode = MODES.find(m => m.id === r.mode)!
    const canvas = document.createElement('canvas')
    canvas.width = 1080; canvas.height = 1350
    const c = canvas.getContext('2d')!
    const write = (s: string, x: number, y: number, size: number, color = '#f7eddb', weight = 600) => {
      c.fillStyle = color
      c.font = weight + ' ' + size + 'px "Barlow Condensed", "Microsoft YaHei", sans-serif'
      c.fillText(s, x, y)
    }
    c.fillStyle = '#14171a'; c.fillRect(0, 0, 1080, 1350)
    if (this.photo) {
      const p = this.photo, scale = Math.max(1080 / p.width, 610 / p.height)
      c.save(); c.beginPath(); c.rect(0, 95, 1080, 610); c.clip()
      c.drawImage(p, (1080-p.width*scale)/2, 95+(610-p.height*scale)/2, p.width*scale,p.height*scale); c.restore()
    }
    const shade = c.createLinearGradient(0, 515, 0, 715)
    shade.addColorStop(0, 'rgba(20,23,26,0)'); shade.addColorStop(1,'#14171a')
    c.fillStyle = shade; c.fillRect(0, 515, 1080, 205)
    write('APEXLINE', 52, 65, 52, '#ff7545', 800)
    write('ARCADE RACING   /   FINISH LINE', 654, 59, 25)
    write(course.name, 54, 704, 62)
    write(mode.name + '   /   ' + difficultyName[r.difficulty] + '   /   ' + this.model, 57, 758, 30, '#f1a17d')
    c.fillStyle = '#eee5d5'; c.fillRect(0,800,1080,420)
    write('最终名次', 56, 868, 30, '#494943')
    if (r.bestMs > 0 && r.bestMs <= course.gold * 1000) write('金牌单圈', 812, 1050, 21, '#8c6021')
    write('P' + r.place, 48, 1028, 170, '#202326',800)
    write('最快单圈', 347, 870, 29, '#494943')
    write(r.bestMs ? formatTime(r.bestMs/1000) : '尚无单圈', 344, 944, 59,'#202326',700)
    write('总用时   ' + formatTime(r.totalMs/1000), 347, 1002, 32,'#494943')
    const pts = previewPoints(course), xs = pts.map(p=>p.x), zs = pts.map(p=>p.z)
    const x = Math.min(...xs), z = Math.min(...zs), w = Math.max(...xs)-x, h = Math.max(...zs)-z
    const fit = Math.min(195/w, 147/h)
    c.strokeStyle = '#ce4e23'; c.lineWidth = 6; c.lineJoin = 'round'; c.beginPath()
    pts.forEach((p,i) => {const u = 861+(p.x-x-w/2)*fit, v=935+(p.z-z-h/2)*fit; if(i)c.lineTo(u,v);else c.moveTo(u,v)})
    c.closePath(); c.stroke()
    c.fillStyle='#c9beac'; c.fillRect(55,1054,970,2)
    const medals = r.stats ?? {hits:0,blocks:0,crates:0,jumps:0}
    const names = ['命中对手','护盾格挡','撞碎路障','腾空飞跃']
    ;[medals.hits,medals.blocks,medals.crates,medals.jumps].forEach((n,i)=>{
      write(names[i],56+i*245,1111,27,'#595750'); write(String(n),56+i*245,1180,58,'#242729')
    })
    write('CHALLENGE MY LAP', 55, 1302, 53, '#ff7545', 800)
    const site = publishedSite()
    if (!site) {
      write('我的赛道，等你挑战', 733, 1296, 30)
    } else {
      write('加入挑战', 647, 1274, 24)
      c.font = '24px system-ui,sans-serif'
      c.fillText(site.host + site.pathname, 647, 1311, 385)
    }
    const blob = await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'))
    if (request !== this.generation || !this.panel.open) return
    if (!blob) { element('share-status').textContent='图片生成失败，请重试。'; return }
    this.url = URL.createObjectURL(blob)
    this.preview.src = this.download.href = this.url
    this.preview.hidden = this.download.hidden = false
    this.download.download = 'APEXLINE-' + r.track + '-P' + r.place + '.png'
    this.download.click()
    element('share-status').textContent = '已生成 PNG。也可长按图片保存。'
  }
}

