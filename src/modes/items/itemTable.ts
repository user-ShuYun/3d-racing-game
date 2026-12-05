export const ITEM_KINDS = ['missile', 'shield', 'mine', 'oil', 'emp', 'star', 'lightning'] as const
export type ItemKind = (typeof ITEM_KINDS)[number]
export interface ItemSlot {
  kind: ItemKind
  /** Seconds remaining on this slot's independent roulette. */
  rolling: number
}

export const itemName: Record<ItemKind, string> = {
  missile: '追踪导弹',
  shield: '能量护盾',
  mine: '震荡地雷',
  oil: '油污陷阱',
  emp: 'EMP 脉冲',
  star: '无敌冲刺',
  lightning: '天雷干扰',
}

// Rows progress from race leader to tail. The middle bands keep attack and defence viable.
const weights = [
  [6, 32, 30, 26, 4, 2, 0],
  [10, 26, 24, 25, 10, 5, 0],
  [30, 12, 8, 7, 24, 17, 2],
  [32, 6, 2, 3, 14, 27, 16],
]
export function drawItem(place: number, entrants: number, random = Math.random()): ItemKind {
  const back = place === entrants || (entrants >= 5 && place >= entrants - 1)
  const band = place === 1 ? 0 : back ? 3 : place <= 2 ? 1 : 2
  const distribution = weights[band]
  let roll = random * distribution.reduce((a, b) => a + b, 0)
  for (let i = 0; i < distribution.length; i++) {
    roll -= distribution[i]
    if (roll < 0) return ITEM_KINDS[i]
  }
  return ITEM_KINDS[ITEM_KINDS.length - 1]
}
