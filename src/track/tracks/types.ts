export interface TrackDefinition {
  id: 'coast' | 'city' | 'mountain' | 'glacier'
  name: string
  english: string
  description: string
  stars: number
  /** Gold-medal lap time in seconds. Surface intervals use normalized lap distance. */
  gold: number
  width: number
  knots: number[][]
  boosts: number[]
  ramps: number[]
  ice: [number, number][]
  bridge?: [number, number]
  shortcut?: { fromKnot: number; toKnot: number }
}
