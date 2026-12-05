import './ui/style.css'
import './ui/championship.css'
import './ui/publicBeta.css'

const progress = document.querySelector<HTMLProgressElement>('#boot-progress')!
const label = document.querySelector<HTMLElement>('#boot-label')!
async function stage(value: number, message: string) {
  progress.value = value
  label.textContent = message
  await new Promise<void>(done => requestAnimationFrame(() => setTimeout(done, 0)))
}
async function launch() {
  try {
    await stage(12, '正在载入 3D 引擎…')
    const {Game} = await import('./core/Game')
    await Game.create(stage)
    await stage(100, '赛道已就绪')
    document.getElementById('boot')!.hidden = true
  } catch (error) {
    console.error(error)
    label.textContent = '载入失败。请确认网络可用，并在支持 WebGL 2 的浏览器中开启硬件加速。'
    const retry = document.getElementById('boot-retry')!
    retry.hidden = false
    retry.onclick = () => location.reload()
  }
}
void launch()
