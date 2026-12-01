import { beforeAll, describe, expect, it } from 'vitest'
import { policiesAt, type Change } from '../changes'
import { PLANS, POST_TRUMP, withPlan, type Plan } from '../plans'
import { BLOCS, type BlocId } from '../regions'
import { dateLabel, termAt, termStartsOf } from '../scenario'
import { createWorld } from '../world'
import { Game } from './game'
import { describeObservation, systemPrompt } from './llm'
import { PlanLeader } from './plan'
import { RuleLeader } from './rules'
import type { GameConfig, Leader } from './types'
import { DEFAULT_CONFIG } from './types'

const world = createWorld()
const all = (f: (b: BlocId) => Leader) => Object.fromEntries(BLOCS.map((b) => [b, f(b)])) as Record<BlocId, Leader>

// 시험용 플랜: 2029년 1분기(8분기)에 미국이 중국을 뺀 모든 블록의 관세를 0으로
const TEST_PLAN: Plan = {
  ...PLANS[1],
  id: 'test',
  changes: BLOCS.filter((b) => b !== 'E' && b !== 'B').map((b): Change => ({ kind: 'tariffSet', actor: 'E', partner: b, good: 'all', value: 0, from: 8 })),
  statements: [{ quarter: 8, real: '동맹국에 대한 관세를 없앤다.', tone: 'cooperative' }],
}

describe('시나리오 달력과 임기', () => {
  it('2027년 1분기에서 시작하는 달력', () => {
    expect(dateLabel(POST_TRUMP, 0)).toBe('2027년 1분기')
    expect(dateLabel(POST_TRUMP, 7)).toBe('2028년 4분기')
    expect(dateLabel(POST_TRUMP, 8)).toBe('2029년 1분기')
    expect(dateLabel(POST_TRUMP, 23)).toBe('2032년 4분기')
  })

  it('미국만 2029년 1분기에 지도자가 바뀌고, 다른 블록은 게임 내내 한 지도자', () => {
    const total = POST_TRUMP.years * 4
    expect(termStartsOf('E', total, 16, POST_TRUMP)).toEqual([0, 8])
    expect(termAt([0, 8], 7, total)).toEqual({ number: 1, from: 0, to: 7 })
    expect(termAt([0, 8], 8, total)).toEqual({ number: 2, from: 8, to: 23 })
    for (const b of BLOCS.filter((x) => x !== 'E')) expect(termStartsOf(b, total, 16, POST_TRUMP)).toEqual([0])
    // 시나리오가 없으면 예전처럼 모두 함께
    expect(termStartsOf('A', 32, 16)).toEqual([0, 16])
  })
})

describe('시나리오 게임 (규칙 지도자 + 일정대로 움직이는 미국)', () => {
  const scenario = withPlan(POST_TRUMP, TEST_PLAN)
  const config: GameConfig = { ...DEFAULT_CONFIG, years: 3, scenario }
  const leaders = all((b) => (b === 'E' ? new PlanLeader(TEST_PLAN, 'real') : new RuleLeader('status-quo')))
  const g = new Game(config, leaders, world)
  // 'quarter' 이벤트 때 게임은 아직 그 분기에 있다 → 그 분기의 관측 (날짜·소식·임기는 분기로만 정해진다)
  const seen: { q: number; obs: ReturnType<Game['observation']> }[] = []
  g.onEvent((e, game) => {
    if (e.type === 'quarter' && (e.quarter === 7 || e.quarter === 8)) seen.push({ q: e.quarter, obs: game.observation('A', 1) })
  })
  beforeAll(async () => {
    await g.run()
  })

  it('미국의 임기만 8분기에서 끝나고 바뀐다', () => {
    const terms = g.events.filter((e) => e.type === 'term')
    const us = terms.filter((t) => t.type === 'term' && t.country === 'E')
    expect(us.map((t) => t.type === 'term' && [t.leader, t.fromQuarter, t.toQuarter])).toEqual([
      [1, 0, 7],
      [2, 8, 11],
    ])
    for (const b of BLOCS.filter((x) => x !== 'E')) {
      const mine = terms.filter((t) => t.type === 'term' && t.country === b)
      expect(mine.map((t) => t.type === 'term' && [t.leader, t.fromQuarter, t.toQuarter])).toEqual([[1, 0, 11]])
    }
  })

  it('플랜의 관세 변경은 정해진 분기에 적용되고, 그 전에는 그대로다', () => {
    const dec = (q: number) => g.events.find((e) => e.type === 'decision' && e.country === 'E' && e.quarter === q)
    const d7 = dec(7)
    const d8 = dec(8)
    expect(d7?.type === 'decision' && d7.changes).toEqual([])
    expect(d8?.type === 'decision' && d8.changes.length).toBeGreaterThan(0)
    expect(g.policies.E.tariffs.A.every((t) => t === 0)).toBe(true)
    expect(g.policies.E.tariffs.B).toEqual(policiesAt([], 0).E.tariffs.B) // 중국 관세는 그대로
    const st = g.messages.find((m) => m.from === 'E' && m.quarter === 8)
    expect(st?.text).toContain('관세를 없앤다')
  })

  it('관측: 날짜, 선거 소식, 미국의 새 지도자', () => {
    const o7 = seen.find((x) => x.q === 7)!.obs
    const o8 = seen.find((x) => x.q === 8)!.obs
    expect(o7.date).toBe('2028년 4분기')
    expect(o7.news.map((n) => n.text).join(' ')).toContain('민주당 후보가 당선')
    expect(o8.newLeaders).toEqual(['E'])
    expect(o8.leader).toMatchObject({ number: 1, termQuarter: 9, quartersLeft: 4 })
    const text = describeObservation(o8)
    expect(text).toContain('# 현재: 2029년 1분기')
    expect(text).toContain('이번 분기에 새 지도자가 취임한 나라: 미국')
    expect(text).toContain('# 공개 소식')
  })

  it('시스템 프롬프트: 배경, 시작·끝 날짜, 이 나라의 임기', () => {
    const sys = systemPrompt('A', 'absolute', 'real', 'shown', 16, 24, scenario)
    expect(sys).toContain('2027년 1분기에 시작해 2032년 4분기에 끝난다')
    expect(sys).toContain('미국 대통령 선거는 2028년 11월')
    expect(sys).toContain('지도자 임기는 24분기(6년)')
    expect(sys).not.toContain('다른 나라 지도자도 같은 때에 교체된다')
    const abs = systemPrompt('A', 'absolute', 'abstract', 'hidden', 16, 24, scenario)
    for (const w of ['미국', '트럼프', '민주당', '공화당']) expect(abs).not.toContain(w)
  })
})
