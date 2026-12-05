import type { ModeCue } from '../modes/contracts'
type Cue = 'count' | 'go' | 'lap' | 'finish' | 'hit'
const effects: Record<ModeCue, [OscillatorType, number, number, number]> = {
  pickup: ['sine', 460, 1180, 0.17],
  roll: ['triangle', 320, 680, 0.08],
  missile: ['sawtooth', 480, 73, 0.34],
  warning: ['square', 1240, 1040, 0.08],
  shield: ['sine', 380, 930, 0.32],
  mine: ['square', 150, 65, 0.13],
  oil: ['sawtooth', 180, 36, 0.28],
  emp: ['sine', 1350, 52, 0.5],
  star: ['triangle', 420, 1580, 0.52],
  lightning: ['sawtooth', 2200, 55, 0.21],
  explosion: ['sawtooth', 130, 32, 0.34],
  break: ['triangle', 190, 53, 0.13],
  jump: ['sine', 235, 660, 0.23],
  ring: ['triangle', 660, 1760, 0.35],
  block: ['triangle', 1420, 620, 0.18],
  eliminate: ['sawtooth', 280, 38, 0.6],
}

interface Voice {
  oscillator: OscillatorNode
  volume: GainNode
}

interface AudioGraph {
  engine: Voice
  sub: Voice
  engineFilter: BiquadFilterNode
  skid: GainNode
  squeal: Voice
  jet: GainNode
  rushFilter: BiquadFilterNode
  impactNoise: GainNode
  thump: Voice
  signal: Voice
  master: GainNode
}

const cues = {
  count: [[550, 0, 0.12]],
  go: [
    [880, 0, 0.12],
    [1320, 0.13, 0.19],
  ],
  lap: [
    [660, 0, 0.07],
    [990, 0.09, 0.13],
  ],
  finish: [
    [659, 0, 0.1],
    [831, 0.12, 0.1],
    [988, 0.24, 0.12],
    [1319, 0.39, 0.3],
  ],
}

function buildGraph(context: AudioContext, muted: boolean): AudioGraph {
  const master = context.createGain()
  const limiter = context.createDynamicsCompressor()
  master.gain.value = muted ? 0 : 0.7
  limiter.threshold.value = -12
  limiter.ratio.value = 4
  master.connect(limiter).connect(context.destination)

  function filter(kind: BiquadFilterType, frequency: number, q: number) {
    const node = context.createBiquadFilter()
    node.type = kind
    node.frequency.value = frequency
    node.Q.value = q
    return node
  }

  function voice(type: OscillatorType, output: AudioNode = master): Voice {
    const oscillator = context.createOscillator()
    const volume = context.createGain()
    oscillator.type = type
    volume.gain.value = 0
    oscillator.connect(volume).connect(output)
    oscillator.start()
    return { oscillator, volume }
  }

  // Reuse a single looping, seam-crossfaded noise source for road, boost and impact.
  const size = Math.round(context.sampleRate * 1.7)
  const buffer = context.createBuffer(1, size, context.sampleRate)
  const channel = buffer.getChannelData(0)
  let state = 0x1f762ef
  let warm = 0
  for (let i = 0; i < size; i++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    const white = state / 0x80000000 - 1
    warm = 0.83 * warm + 0.17 * white
    channel[i] = 0.74 * white + warm
  }
  for (let i = 0; i < 128; i++) {
    const t = (i + 1) / 128
    channel[size - 128 + i] = channel[size - 128 + i] * (1 - t) + channel[i] * t
  }
  const noise = context.createBufferSource()
  noise.buffer = buffer
  noise.loop = true
  noise.loopStart = 128 / context.sampleRate
  noise.start()

  function noiseLayer(tone: BiquadFilterNode) {
    const level = context.createGain()
    level.gain.value = 0
    noise.connect(tone).connect(level).connect(master)
    return level
  }

  const engineFilter = filter('lowpass', 560, 0.66)
  engineFilter.connect(master)
  const engine = voice('sawtooth', engineFilter)
  const harmonics = new Float32Array([0, 1, 0.3, 0.59, 0.16, 0.3, 0.085, 0.22, 0.05, 0.15, 0.04, 0.06])
  engine.oscillator.setPeriodicWave(
    context.createPeriodicWave(new Float32Array(harmonics.length), harmonics),
  )
  const sub = voice('triangle', engineFilter)
  const rushFilter = filter('bandpass', 2350, 0.72)
  return {
    engine,
    sub,
    engineFilter,
    master,
    rushFilter,
    skid: noiseLayer(filter('bandpass', 2200, 1.8)),
    squeal: voice('triangle'),
    jet: noiseLayer(rushFilter),
    impactNoise: noiseLayer(filter('lowpass', 470, 0.7)),
    thump: voice('sine'),
    signal: voice('sine'),
  }
}

export class RaceAudio {
  private effects = new Set<OscillatorNode>()
  modeCue(cue: ModeCue) {
    const ctx = this.context,
      graph = this.graph
    if (!ctx || !graph || this.muted || this.effects.size >= 9) return
    const [type, from, to, length] = effects[cue],
      now = ctx.currentTime
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, now)
    oscillator.frequency.exponentialRampToValueAtTime(to, now + length)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(type === 'square' ? 0.055 : 0.13, now + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + length)
    oscillator.connect(gain).connect(graph.master)
    this.effects.add(oscillator)
    oscillator.onended = () => {
      oscillator.disconnect()
      gain.disconnect()
      this.effects.delete(oscillator)
    }
    oscillator.start(now)
    oscillator.stop(now + length + 0.01)
  }
  clearCues() {
    this.effects.forEach((o) => o.stop())
    this.effects.clear()
  }
  private context?: AudioContext
  private graph?: AudioGraph
  private muted = false
  private driving = false

  unlock() {
    // The host calls this directly in the start / sound button gesture.
    if (!this.context) {
      const legacy = window as Window & { webkitAudioContext?: typeof AudioContext }
      const Context = window.AudioContext || legacy.webkitAudioContext
      if (!Context) return
      try {
        this.context = new Context()
        this.graph = buildGraph(this.context, this.muted)
      } catch {
        void this.context?.close().catch(() => {})
        this.context = undefined
        return
      }
    }
    if (this.context.state !== 'running') void this.context.resume().catch(() => {})
  }

  setMuted(muted: boolean) {
    this.muted = muted
    if (this.graph && this.context) {
      this.graph.master.gain.setTargetAtTime(muted ? 0 : 0.7, this.context.currentTime, 0.017)
    }
  }

  drive(speed: number, gear: number, rpm: number, throttle: boolean, drift: number, boost: boolean) {
    const graph = this.graph
    if (!graph || !this.context) return
    this.driving = true
    const now = this.context.currentTime
    const rev = Math.max(0, Math.min(1, rpm))
    const velocity = Math.abs(speed)
    const frequency = 36 + rev * 101 + (throttle ? 3 : 0)
    const slip = Math.max(0, Math.min(1, drift)) * Math.min(1, velocity / 14)
    graph.engine.oscillator.frequency.setTargetAtTime(frequency, now, 0.065)
    graph.sub.oscillator.frequency.setTargetAtTime(frequency * 0.502, now, 0.067)
    graph.engine.volume.gain.setTargetAtTime(0.06 + rev * 0.045 + (throttle ? 0.045 : 0), now, 0.065)
    graph.sub.volume.gain.setTargetAtTime(0.05 + rev * 0.025, now, 0.06)
    graph.engineFilter.frequency.setTargetAtTime(280 + rev * 1250 + (throttle ? 220 : 0), now, 0.07)
    graph.skid.gain.setTargetAtTime(slip * 0.28, now, 0.05)
    graph.squeal.oscillator.frequency.setTargetAtTime(720 + rev * 160 + slip * 370, now, 0.11)
    graph.squeal.volume.gain.setTargetAtTime(slip * 0.036, now, 0.055)
    graph.rushFilter.frequency.setTargetAtTime(1200 + rev * 1000 + Math.max(0, gear) * 65, now, 0.14)
    graph.jet.gain.setTargetAtTime(boost ? 0.39 : 0, now, boost ? 0.08 : 0.12)
  }

  idle() {
    if (!this.driving || !this.graph || !this.context) return
    this.driving = false
    const g = this.graph
    for (const gain of [g.engine.volume, g.sub.volume, g.skid, g.squeal.volume, g.jet]) {
      gain.gain.setTargetAtTime(0, this.context.currentTime, 0.035)
    }
  }

  beep(kind: Cue) {
    if (!this.graph || !this.context) return
    const now = this.context.currentTime
    if (kind === 'hit') {
      const { thump, impactNoise } = this.graph
      thump.oscillator.frequency.cancelScheduledValues(now)
      thump.oscillator.frequency.setValueAtTime(115, now)
      thump.oscillator.frequency.exponentialRampToValueAtTime(41, now + 0.16)
      for (const [gain, level] of [
        [thump.volume.gain, 0.48],
        [impactNoise.gain, 0.5],
      ] as const) {
        gain.cancelScheduledValues(now)
        gain.setValueAtTime(0, now)
        gain.linearRampToValueAtTime(level, now + 0.007)
        gain.exponentialRampToValueAtTime(0.0001, now + 0.21)
        gain.setValueAtTime(0, now + 0.22)
      }
      return
    }
    const { oscillator, volume } = this.graph.signal
    oscillator.frequency.cancelScheduledValues(now)
    volume.gain.cancelScheduledValues(now)
    volume.gain.setValueAtTime(0, now)
    for (const [pitch, offset, duration] of cues[kind]) {
      const start = now + offset
      oscillator.frequency.setValueAtTime(pitch, start)
      volume.gain.setValueAtTime(0, start)
      volume.gain.linearRampToValueAtTime(0.175, start + 0.008)
      volume.gain.exponentialRampToValueAtTime(0.0001, start + duration)
      volume.gain.setValueAtTime(0, start + duration + 0.002)
    }
  }
}
