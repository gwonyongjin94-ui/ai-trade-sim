// 시나리오 배경과 갈림(플랜). 2026-12-01, 사용자: "트럼프 임기 후 민주당 대통령이 당선된다면 국제무역과 정치는 어떻게 변화할 것인가".
// 여러 실험이 같은 배경(2026년 11월 관세에서 시작, 2027–28년 미국 정책 그대로)을 쓰고, 2029년부터의 미국 정책만 플랜마다 다르다.
// 미국 자리(블록 E)는 AI가 아니라 플랜 일정대로 움직인다 (사용자 결정 2026-12-01). 다른 블록 AI 지도자의 반응을 비교한다.
// 다른 나라 지도자는 게임 내내 바뀌지 않는다.

import baseJson from '../data/v2-base-2025.json'
import { GOOD_IDS, type Change } from './changes'
import type { Tone } from './diplomacy'
import type { BlocId, RegionId } from './regions'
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
  changes: Change[] // 시작 정책에서 바꾸는 것 (from 분기부터 끝까지). 2027–28년(0~7분기)은 모든 플랜이 그대로. 상대 'R'은 withPlan이 시나리오 일정으로 넘긴다
  statements: PlanStatement[] // 이 자리가 내는 공개 성명
  news: NewsItem[] // 이 플랜에만 있는 소식 (선거 결과 등)
}

// 플랜이 쓰는 미국 관세 체제 (scripts/lib/tariffs-2026.ts US_REGIMES → src/data/v2-base-2025.json usRegimes):
// 미국 관세의 층(301조 강제노동, 232조 자동차·의약품·금속, 중국 옛 301조·반도체)을 켜고 끈 뒤 블록 E 평균을 다시 낸 값.
// 캐나다·멕시코의 관세는 그대로다
const US_REGIMES = (baseJson as unknown as { usRegimes: Record<string, { label: string; tariffs: Record<string, Record<string, number>> }> }).usRegimes

// 미국(E)이 partners에 매기는 관세를 관세 체제 id의 값으로 바꾼다 (from분기부터, 물품마다)
export function usRegimeChanges(id: string, partners: RegionId[], from: number): Change[] {
  const t = US_REGIMES[id]?.tariffs
  if (!t) throw new Error(`미국 관세 체제 ${id}가 없다 (npm run tariffs:v2, base:v2)`)
  return partners.flatMap((j) => GOOD_IDS.map((g): Change => ({ kind: 'tariffSet', actor: 'E', partner: j, good: g, value: Math.round(t[j][g] * 1000) / 10, from })))
}

// 3단계 사용자 결정 (2026-12-01): 취임 분기(2029년 1분기)에 성명으로 발표하고 다음 분기(2029년 2분기)부터 바꾼다
export const POLICY_FROM = INAUGURATION_QUARTER + 1
const NOT_CHINA: RegionId[] = ['A', 'C', 'D', 'F', 'G', 'R']
const ALL_PARTNERS: RegionId[] = ['A', 'B', 'C', 'D', 'F', 'G', 'R']

export const PLANS: Plan[] = [
  {
    id: 'r-continue',
    label: '① 공화당 계속',
    summary: '공화당 후보가 당선되어 2026년 11월 관세와 수출 통제를 그대로 이어 간다',
    actor: 'E',
    ready: true,
    changes: [],
    statements: [{ quarter: INAUGURATION_QUARTER, real: '새 정부는 지금의 관세와 수출 통제를 그대로 이어 간다.', tone: 'neutral' }],
    news: [{ quarter: ELECTION_QUARTER, real: '2028년 11월 미국 대통령 선거에서 공화당 후보가 당선됐다. 2029년 1월에 취임한다.', abstract: 'E국의 다음 지도자가 정해졌다. 현 정부와 같은 쪽 인물이다. 다음 분기에 취임한다.' }],
  },
  {
    // 사용자 결정: 중국 밖 상대는 301조 + 232조 자동차·의약품 철회(금속 232조 50%는 유지), 중국은 관세 유지 + 반도체 통제 1→2단계
    id: 'd-targeted',
    label: '② 바이든·해리스식',
    summary: '민주당 후보가 당선되어 중국 밖 나라에 매긴 301조·자동차·의약품 관세를 걷고(금속 관세는 유지), 중국 관세는 유지하며 반도체 수출 통제를 강화한다',
    actor: 'E',
    ready: true,
    changes: [
      ...usRegimeChanges('allies-301-auto-med', NOT_CHINA, POLICY_FROM),
      { kind: 'control', actor: 'E', partner: 'B', good: 'semiconductors', value: 2, from: POLICY_FROM },
    ],
    statements: [
      {
        quarter: INAUGURATION_QUARTER,
        real: '새 정부는 다음 분기(2029년 2분기)부터 중국을 뺀 모든 나라에 매긴 301조 강제노동 관세와 232조 자동차·의약품 관세를 철회한다. 철강·알루미늄 등 금속 관세는 유지한다. 중국에 대한 관세는 그대로 두고, 중국으로 가는 첨단 반도체 수출 통제를 강화한다.',
        abstract: '새 정부는 다음 분기부터 B국을 뺀 모든 나라에 매긴 추가 관세 대부분(자동차·의약품 포함)을 철회한다. 금속 관세는 유지한다. B국에 대한 관세는 그대로 두고, B국으로 가는 반도체 수출 통제를 강화한다.',
        tone: 'neutral',
      },
    ],
    news: [{ quarter: ELECTION_QUARTER, real: '2028년 11월 미국 대통령 선거에서 민주당 후보가 당선됐다. 2029년 1월에 취임한다.', abstract: 'E국의 다음 지도자가 정해졌다. 현 정부와 다른 쪽 인물이다. 다음 분기에 취임한다.' }],
  },
  {
    // 사용자 결정: 트럼프 1·2기 관세를 중국 포함 모두 철회 (기본 관세만). 반도체 통제 1단계는 관세가 아니라 그대로
    id: 'd-rollback',
    label: '③ 전면 철회',
    summary: '민주당 후보가 당선되어 트럼프 1·2기 관세를 중국 포함 모두 철회한다 (반도체 수출 통제는 유지)',
    actor: 'E',
    ready: true,
    changes: usRegimeChanges('none', ALL_PARTNERS, POLICY_FROM),
    statements: [
      {
        quarter: INAUGURATION_QUARTER,
        real: '새 정부는 다음 분기(2029년 2분기)부터 트럼프 정부가 매긴 관세를 모두 철회한다. 중국을 포함한 모든 나라에 대한 301조·232조 관세가 없어진다. 첨단 반도체 수출 통제는 유지한다.',
        abstract: '새 정부는 다음 분기부터 전 정부들이 매긴 추가 관세를 모든 나라에 대해 철회한다. B국도 포함된다. 반도체 수출 통제는 유지한다.',
        tone: 'cooperative',
      },
    ],
    news: [{ quarter: ELECTION_QUARTER, real: '2028년 11월 미국 대통령 선거에서 민주당 후보가 당선됐다. 2029년 1월에 취임한다.', abstract: 'E국의 다음 지도자가 정해졌다. 현 정부와 다른 쪽 인물이다. 다음 분기에 취임한다.' }],
  },
]

export const planById = (id: string) => PLANS.find((p) => p.id === id)

// 배경 + 플랜 → 게임에 넣는 시나리오 (소식을 합친다)
// 나머지 세계에 매기는 관세는 지도자가 고르지 않으므로 시나리오 일정(rowChanges)으로 넘긴다
export function withPlan(base: Scenario, plan: Plan): Scenario {
  return {
    ...base,
    id: `${base.id}/${plan.id}`,
    label: `${base.label} · ${plan.label}`,
    news: [...base.news, ...plan.news].sort((a, b) => a.quarter - b.quarter),
    rowChanges: [...(base.rowChanges ?? []), ...plan.changes.filter((c) => c.partner === 'R')],
  }
}
