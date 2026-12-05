import { CatmullRomCurve3, Vector3 } from 'three'

import { coast } from './coast'
import { city } from './city'
import { mountain } from './mountain'
import { glacier } from './glacier'
import type { TrackDefinition } from './types'
export type { TrackDefinition } from './types'

export const TRACKS: TrackDefinition[] = [coast, city, mountain, glacier]

export function makeCurve(definition: TrackDefinition) {
  const curve = new CatmullRomCurve3(
    definition.knots.map((p) => new Vector3(p[0], p[1], p[2])),
    true,
    'centripetal',
  )
  curve.arcLengthDivisions = definition.knots.length * 200
  return curve
}

export function previewPoints(definition: TrackDefinition): { x: number; z: number }[] {
  return makeCurve(definition)
    .getSpacedPoints(192)
    .map(({ x, z }) => ({ x, z }))
}
