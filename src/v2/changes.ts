// 정책 변경 목록: 시작 정책(2026년 11월)에서 무엇을 언제 바꾸는지. 정책 실험 화면(src/web/sim/scenario.ts)과
// 일정대로 움직이는 지도자(src/v2/sim/plan.ts)가 같이 쓴다. 규칙은 게임과 같다: q분기에 정한 정책이 그 분기 시장에 들어간다.

import { BLOCS, perRegion, type BlocId, type RegionId } from './regions'
import { TRADED } from './sectors'
import { INVEST_MAX, INVEST_MIN, TARIFF_MAX, type ExportLevel, type Policy } from './types'
import { clonePolicy, statusQuoPolicies } from './world'

export type ChangeKind = 'tariffAdd' | 'tariffSet' | 'control' | 'invest'

// 한 가지 정책 변경. from분기(0부터)부터 끝까지 유지한다.
//  tariffAdd: 시작 관세 + value(%p)   tariffSet: value(%)로   control: value단계로   invest: 투자율 value(%)로
// partner 'R'(나머지 세계)은 지도자가 고를 수 없는 값이라 시나리오 일정으로만 바꾼다 (applyRowChanges). 'all'은 블록만이다
export interface Change {
  kind: ChangeKind
  actor: BlocId
  partner: RegionId | 'all'
  good: string | 'all'
  value: number
  from: number
}

const BASE = statusQuoPolicies()
export const GOOD_IDS = TRADED.map((s) => s.id)
// 0.1%p 단위 (게임의 applyDecision, 시작 정책과 같은 반올림)
const toGrid = (pct: number) => Math.round(pct * 10) / 1000
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))

function apply(p: Record<RegionId, Policy>, c: Change) {
  const own = p[c.actor]
  if (c.kind === 'invest') {
    own.investmentRate = clamp(toGrid(c.value), INVEST_MIN, INVEST_MAX)
    return
  }
  const partners = c.partner === 'all' ? BLOCS.filter((b) => b !== c.actor) : c.partner === c.actor ? [] : [c.partner]
  const goods = c.good === 'all' ? GOOD_IDS.map((_, g) => g) : [GOOD_IDS.indexOf(c.good)].filter((g) => g >= 0)
  for (const j of partners)
    for (const g of goods) {
      if (c.kind === 'control') own.exportControls[j][g] = clamp(Math.round(c.value), 0, 3) as ExportLevel
      else {
        const pct = c.kind === 'tariffSet' ? c.value : BASE[c.actor].tariffs[j][g] * 100 + c.value
        own.tariffs[j][g] = toGrid(clamp(pct, 0, TARIFF_MAX * 100))
      }
    }
}

// 나머지 세계에 매기는 관세 변경 중 from ≤ q인 것을 policies에 덮어쓴다 (게임이 그 분기 결정 뒤, 시장 전에 부른다).
// 지도자는 나머지 세계 관세를 고르지 않으므로 한번 바뀐 값은 그대로 이어진다. 같은 변경을 다시 적용해도 결과가 같다
export function applyRowChanges(p: Record<RegionId, Policy>, changes: Change[], q: number) {
  for (const c of changes) if (c.partner === 'R' && c.kind !== 'invest' && c.from <= q) apply(p, c)
}

// q분기에 쓰는 정책: 시작 정책에 from ≤ q인 변경을 목록 순서대로 덮어쓴다
export function policiesAt(changes: Change[], q: number): Record<RegionId, Policy> {
  const p = perRegion((r) => clonePolicy(BASE[r]))
  for (const c of changes) if (c.from <= q) apply(p, c)
  return p
}
