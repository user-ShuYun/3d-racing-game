import { decodeChallenge, loadLocalGhost, type ChallengeResult, type OfflineChallenge } from './ghost'
import { element, formatTime, readSaved, save } from '../ui/Hud'
import { TRACKS } from '../track/tracks'
import { MODES, type RaceMode } from '../modes/contracts'

type Event = { track: ChallengeResult['track']; mode: RaceMode }
export class ChallengePanel {
  private readonly panel = element<HTMLDialogElement>('challenge-panel')
  private readonly choice = element<HTMLSelectElement>('ghost-source')
  private readonly status = element('challenge-status')
  private rival: OfflineChallenge | null = null

  constructor(private current: () => Event, private apply: (r: ChallengeResult) => void) {
    try { this.rival = decodeChallenge(readSaved('friend-code') || '') } catch { /* First visit or expired code. */ }
    const source = readSaved('ghost-source')
    this.choice.value = source === 'off' || source === 'friend' && this.rival ? source : 'local'
    this.choice.onchange = () => {
      save('ghost-source', this.choice.value)
      if (this.choice.value === 'friend' && this.rival) this.apply(this.rival.result)
      this.refresh()
    }
    element('ghost-settings').onclick = () => { this.refresh(); this.panel.showModal() }
    element('challenge-close').onclick = () => this.panel.close()
    element('import-challenge').onclick = () => this.import(element<HTMLTextAreaElement>('challenge-input').value)
    this.refresh()
  }
  openLink() {
    if (location.hash.startsWith('#challenge=')) {
      const code = location.hash
      history.replaceState(null, '', location.pathname + location.search)
      if (!this.panel.open) this.panel.showModal()
      this.import(code)
    }
  }
  private import(value: string) {
    try {
      const challenge = decodeChallenge(value)
      this.rival = challenge
      save('friend-code', value.match(/APEX1\.[A-Za-z0-9_-]+\.[0-9a-f]{8}/i)![0])
      this.choice.value = 'friend'
      save('ghost-source', 'friend')
      this.apply(challenge.result)
      element<HTMLTextAreaElement>('challenge-input').value = ''
      this.refresh()
    } catch (error) {
      this.status.textContent = error instanceof Error ? error.message : '无法读取挑战口令'
    }
  }
  get opponent() {
    const {track, mode} = this.current()
    return this.choice.value === 'friend' && this.rival?.result.track === track && this.rival.result.mode === mode ? this.rival : null
  }
  get enabled() { return this.choice.value === 'local' || !!this.opponent?.ghost }
  refresh() {
    const {track, mode} = this.current()
    const friend = this.rival
    this.choice.options[2].disabled = !friend
    const selected = this.choice.value
    element('ghost-label').textContent = selected === 'local' ? '个人最佳' : selected === 'friend' ? '好友挑战' : '关闭'
    if (selected === 'friend' && friend) {
      const r = friend.result
      const course = TRACKS.find(t => t.id === r.track)!
      const label = MODES.find(m => m.id === r.mode)!.name
      this.status.textContent = course.name + ' · ' + label + ' · 第 ' + r.place + ' 名 · ' +
        (r.bestMs ? formatTime(r.bestMs / 1000) : '未完成单圈') +
        (this.opponent ? friend.ghost ? '。已载入好友轨迹。' : '。此战绩只含成绩。' : '。当前赛道或玩法不同，切回对应赛事即可挑战。')
    } else if (selected === 'local') {
      const lap = loadLocalGhost(track, mode)
      this.status.textContent = lap ? '本场目标　' + formatTime(lap.durationMs / 1000) : '此赛道与玩法尚无轨迹。完成首个有效单圈即可留下幽灵。'
    } else this.status.textContent = '本场隐藏幽灵。个人最快单圈仍会自动保存。'
  }
}

