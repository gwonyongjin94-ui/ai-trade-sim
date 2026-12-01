// 시나리오: 같은 경제(2025년 자료, 2026년 11월 관세)에 달력·소식·블록별 임기를 얹는다 (2026-12-01).
// 여러 실험이 같은 배경을 쓰도록 배경(Scenario)과 갈림(플랜, src/v2/plans.ts)을 나눈다.
//  - 달력: 0분기가 몇 년 몇 분기인지. 지도자 프롬프트에 "2029년 1분기"처럼 보인다
//  - 소식: 정해진 분기에 모든 지도자에게 보이는 공개 정보 (선거 결과, 새 정부 발표 등). 실제 이름·익명 조건에 따라 문장이 다를 수 있다
//  - 임기: 블록마다 새 지도자가 취임하는 분기. 적지 않은 블록은 게임 내내 한 지도자다
// 시나리오가 없으면 예전처럼 모든 블록이 termYears마다 함께 바뀌고 날짜가 없다.

import type { Change } from './changes'
import type { BlocId, RegionNaming } from './regions'

export interface NewsItem {
  quarter: number // 0부터. 이 분기 관측부터 보인다
  real: string
  abstract?: string // 익명 조건 문장. 없으면 익명 조건에서는 보이지 않는다
}

export interface Scenario {
  id: string
  label: string
  startYear: number
  startQuarter: 1 | 2 | 3 | 4
  years: number
  termStarts: Partial<Record<BlocId, number[]>> // 새 지도자가 취임하는 분기 (0 포함, 오름차순)
  briefing: { real: string; abstract?: string } // 시스템 프롬프트에 들어가는 배경 (게임 시작 전에 모두가 아는 것)
  news: NewsItem[]
  rowChanges?: Change[] // 지도자가 고를 수 없는 나머지 세계 관세의 일정 (플랜에서 온다). 게임이 그 분기 결정 뒤, 시장 전에 적용한다
}

export const dateOf = (s: Pick<Scenario, 'startYear' | 'startQuarter'>, q: number) => {
  const idx = s.startQuarter - 1 + q
  return { year: s.startYear + Math.floor(idx / 4), quarter: (idx % 4) + 1 }
}
export const dateLabel = (s: Pick<Scenario, 'startYear' | 'startQuarter'>, q: number) => {
  const d = dateOf(s, q)
  return `${d.year}년 ${d.quarter}분기`
}

// 블록 c의 지도자 취임 분기들. 시나리오가 없으면 termQuarters마다
export function termStartsOf(c: BlocId, totalQuarters: number, termQuarters: number, scenario?: Scenario): number[] {
  if (scenario) return scenario.termStarts[c] ?? [0]
  const out: number[] = []
  for (let q = 0; q < totalQuarters; q += termQuarters) out.push(q)
  return out
}

// q분기의 임기: 몇 번째 지도자인지, 임기 첫 분기와 마지막 분기
export function termAt(starts: number[], q: number, totalQuarters: number) {
  let i = 0
  while (i + 1 < starts.length && starts[i + 1] <= q) i++
  const from = starts[i]
  const to = (i + 1 < starts.length ? starts[i + 1] : totalQuarters) - 1
  return { number: i + 1, from, to }
}

export const newsText = (n: NewsItem, naming: RegionNaming) => (naming === 'abstract' ? n.abstract : n.real)
export const briefingText = (s: Scenario, naming: RegionNaming) => (naming === 'abstract' ? s.briefing.abstract : s.briefing.real)
