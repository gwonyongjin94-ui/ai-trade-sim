// 일정대로 움직이는 지도자 (2026-12-01): 플랜(src/v2/plans.ts)의 정책 변경을 정해진 분기에 그대로 적용한다. 유료 호출 없음.
// 다른 지도자의 행동에 반응하지 않고, 받은 제안도 수락하지 않는다. 공개 성명은 플랜에 적힌 분기에만 낸다.
// 다른 AI 지도자는 이 자리가 일정대로 움직인다는 것을 모른다 (보통 지도자처럼 보인다).

import { policiesAt } from '../changes'
import type { Plan } from '../plans'
import type { RegionNaming } from '../regions'
import { keepPolicyAction } from './game'
import type { DecisionAction, DiplomacyAction, Leader, Observation } from './types'

export class PlanLeader implements Leader {
  kind = 'rule' as const
  label: string
  private plan: Plan
  private naming: RegionNaming

  constructor(plan: Plan, naming: RegionNaming) {
    this.plan = plan
    this.naming = naming
    this.label = `plan:${plan.id}`
  }

  private statement(q: number) {
    const s = this.plan.statements.find((x) => x.quarter === q)
    const text = s ? (this.naming === 'abstract' ? (s.abstract ?? '') : s.real) : ''
    return { text, tone: s?.tone ?? ('neutral' as const) }
  }

  async diplomacy(obs: Observation): Promise<{ action: DiplomacyAction }> {
    return { action: { statement: this.statement(obs.quarter), messages: [], proposals: [] } }
  }

  async decide(obs: Observation): Promise<{ action: DecisionAction }> {
    const target = policiesAt(this.plan.changes, obs.quarter)[obs.country]
    const action = keepPolicyAction(target, obs.country)
    return { action: { ...action, acceptProposals: [], reasoning: `플랜 ${this.plan.label} 일정` } }
  }
}
