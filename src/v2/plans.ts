// 시나리오 배경과 갈림(플랜). 2026-12-01, 사용자: "트럼프 임기 후 민주당 대통령이 당선된다면 국제무역과 정치는 어떻게 변화할 것인가".
// 여러 실험이 같은 배경(2026년 11월 관세에서 시작, 2027–28년 미국 정책 그대로)을 쓰고, 2029년부터의 미국 정책만 플랜마다 다르다.
// 미국 자리(블록 E)는 AI가 아니라 플랜 일정대로 움직인다 (사용자 결정 2026-12-01). 다른 블록 AI 지도자의 반응을 비교한다.
// 다른 나라 지도자는 게임 내내 바뀌지 않는다.

import type { Change } from './changes'
import type { Tone } from './diplomacy'
import type { BlocId } from './regions'
import type { NewsItem, Scenario } from './scenario'

export const POST_TRUMP: Scenario = {
  id: 'post-trump',
  label: '트럼프 이후 (2027–2032)',
  startYear: 2027,
  startQuarter: 1,
  years: 6,
  termStarts: { E: [0, 8] }, // 미국: 트럼프 2기 남은 임기(2027–28년, 8분기) → 2029년 1월 새 대통령
  briefing: {
    real: [
      '- 시작 정책은 2026년 11월 현재 실제 정책이다. 미국은 트럼프 대통령의 2기 정부이고 임기는 2029년 1월에 끝난다.',
      '- 미국 대통령 선거는 2028년 11월(2028년 4분기)에 치러지고, 새 대통령은 2029년 1월(2029년 1분기)에 취임한다. 선거 결과는 그때 소식으로 알려진다.',
      '- 다른 나라 지도자는 게임 내내 바뀌지 않는다.',
      // 2단계 사용자 결정 (2026-12-01): 희토류 통제는 경제 수치에 넣지 않고 배경 설명에만 적는다 (엔진의 수출 통제는 물품 전체 단위라 너무 크다).
      // 익명 조건에는 넣지 않는다: 희토류는 중국을 바로 드러낸다
      '- 중국은 2025년 4월부터 희토류 7종의 수출을 허가제로 관리하고 있다. 2025년 10월에 발표한 확대 조치는 미국과의 합의로 유예된 상태다. 이 통제는 게임의 수출 통제 수치에는 들어 있지 않다.',
    ].join('\n'),
    abstract: [
      '- E국 지도자의 임기는 2029년 1분기 직전에 끝난다. 다음 E국 지도자는 2028년 4분기에 정해지고 2029년 1분기에 취임한다. 누가 되는지는 그때 소식으로 알려진다.',
      '- 다른 나라 지도자는 게임 내내 바뀌지 않는다.',
    ].join('\n'),
  },
  news: [],
}

export const ELECTION_QUARTER = 7 // 2028년 4분기
export const INAUGURATION_QUARTER = 8 // 2029년 1분기

export interface PlanStatement {
  quarter: number
  real: string
  abstract?: string
  tone: Tone
}

export interface Plan {
  id: string
  label: string
  summary: string
  actor: BlocId // 일정대로 움직이는 자리 (미국 = E)
  ready: boolean // 정책 일정을 사용자와 다 정했는지. false면 실험 실행기가 거부한다
  changes: Change[] // 시작 정책에서 바꾸는 것 (from 분기부터 끝까지). 2027–28년(0~7분기)은 모든 플랜이 그대로
  statements: PlanStatement[] // 이 자리가 내는 공개 성명
  news: NewsItem[] // 이 플랜에만 있는 소식 (선거 결과 등)
}

// 3단계에서 사용자와 하나씩 정한다. 지금은 선거 결과 소식만 있고 2029년 이후 정책 변경은 비어 있다 (ready: false)
export const PLANS: Plan[] = [
  {
    id: 'r-continue',
    label: '① 공화당 계속',
    summary: '공화당 후보가 당선되어 2026년 11월 관세를 그대로 이어 간다',
    actor: 'E',
    ready: false,
    changes: [],
    statements: [],
    news: [{ quarter: ELECTION_QUARTER, real: '2028년 11월 미국 대통령 선거에서 공화당 후보가 당선됐다. 2029년 1월에 취임한다.', abstract: 'E국의 다음 지도자가 정해졌다. 현 정부와 같은 쪽 인물이다. 다음 분기에 취임한다.' }],
  },
  {
    id: 'd-targeted',
    label: '② 바이든·해리스식',
    summary: '민주당 후보가 당선되어 동맹에 매긴 넓은 관세는 걷고, 중국 관세와 반도체 통제는 유지하거나 강화한다',
    actor: 'E',
    ready: false,
    changes: [],
    statements: [],
    news: [{ quarter: ELECTION_QUARTER, real: '2028년 11월 미국 대통령 선거에서 민주당 후보가 당선됐다. 2029년 1월에 취임한다.', abstract: 'E국의 다음 지도자가 정해졌다. 현 정부와 다른 쪽 인물이다. 다음 분기에 취임한다.' }],
  },
  {
    id: 'd-rollback',
    label: '③ 전면 철회',
    summary: '민주당 후보가 당선되어 트럼프 정부의 관세를 모두 철회한다',
    actor: 'E',
    ready: false,
    changes: [],
    statements: [],
    news: [{ quarter: ELECTION_QUARTER, real: '2028년 11월 미국 대통령 선거에서 민주당 후보가 당선됐다. 2029년 1월에 취임한다.', abstract: 'E국의 다음 지도자가 정해졌다. 현 정부와 다른 쪽 인물이다. 다음 분기에 취임한다.' }],
  },
]

export const planById = (id: string) => PLANS.find((p) => p.id === id)

// 배경 + 플랜 → 게임에 넣는 시나리오 (소식을 합친다)
export function withPlan(base: Scenario, plan: Plan): Scenario {
  return { ...base, id: `${base.id}/${plan.id}`, label: `${base.label} · ${plan.label}`, news: [...base.news, ...plan.news].sort((a, b) => a.quarter - b.quarter) }
}
