// 관세·정책 실험·리플레이 모드의 자료가 엔진·원자료와 맞는지 확인한다
import { describe, expect, it } from 'vitest'
import trade from '../../data/v2/trade-2025.json'
import tariffsJson from '../../data/v2/tariffs-2025.json'
import wdi from '../../data/world/wdi-2023.json'
import bilateralJson from '../../data/world/tariffs-bilateral.json'
import { BLOCS, REGIONS } from '../v2/regions'
import { HOME, josa, MEMBERS, regionOf } from './blocs'
import { COUNTRIES, DATA } from './data'
import type { ReplayFile, ReplayIndexEntry } from './replay/types'
import { decodeChanges, encodeChanges, policiesAt, PRESETS, simulate, type Change } from './sim/scenario'
import { avgTariffPct, tariffPct } from './tariffs'
import { partnerOf, rateOf, tradeOf, weighted, yearOf, type TariffFile } from './bilateral'

const REPLAYS = import.meta.glob<ReplayFile>('/public/replays/*.json', { eager: true, import: 'default' })
const INDEX = REPLAYS['/public/replays/index.json'] as unknown as ReplayIndexEntry[]
const replay = (id: string) => REPLAYS[`/public/replays/${id}.json`]
const TFILES = import.meta.glob<TariffFile>('/public/data/tariffs/{KOR,USA,CHN,JPN,DEU,TWN,VNM}.json', { eager: true, import: 'default' })
const tfile = (iso: string) => TFILES[`/public/data/tariffs/${iso}.json`]
const preset = (id: string) => PRESETS.find((p) => p.id === id)!.changes

describe('블록과 지도', () => {
  it('블록 회원국이 v2 교역 자료의 블록 정의와 같고, 모두 지도 나라다', () => {
    const blocs = (trade as unknown as { meta: { blocs: Record<string, { members: { iso: string; optional?: boolean }[] }> } }).meta.blocs
    for (const b of BLOCS) {
      expect(MEMBERS[b].slice().sort(), b).toEqual(blocs[b].members.filter((m) => !m.optional).map((m) => m.iso).sort())
      for (const iso of MEMBERS[b]) expect(DATA.countries[iso], iso).toBeDefined()
      expect(MEMBERS[b]).toContain(HOME[b])
    }
    expect(regionOf('DEU')).toBe('G') // 2026-12-01부터 EU = 블록 G
    expect(regionOf('GBR')).toBe('R')
    expect(regionOf('TUR')).toBe('R') // v2에서 빠진 선택 회원국
    expect(regionOf('HKG')).toBe('B')
  })

  it('조사', () => {
    expect(josa('대한민국', '이', '가')).toBe('대한민국이')
    expect(josa('나머지 세계', '이', '가')).toBe('나머지 세계가')
    expect(josa('일본', '은', '는')).toBe('일본은')
  })
})

describe('관세', () => {
  it('2026년 11월 미국 관세: 한국·일본 약 10%(상한 12.5%, 블록 평균이라 캐나다·멕시코가 섞임), 대만은 서버·반도체 예외로 낮고, 금속은 232조로 높다', () => {
    for (const j of ['A', 'C'] as const) {
      expect(avgTariffPct('E', j)!).toBeGreaterThan(8)
      expect(avgTariffPct('E', j)!).toBeLessThan(14)
      expect(tariffPct('E', j, 'metals')!).toBeGreaterThan(15)
      expect(tariffPct('E', j, 'semiconductors')).toBe(0)
    }
    expect(avgTariffPct('E', 'F')!).toBeLessThan(avgTariffPct('E', 'A')! / 2)
    expect(tariffPct('E', 'D', 'energy')!).toBeLessThan(3)
  })

  it('엔진의 시작 관세 = 수집한 블록 관세 (0.1%p 반올림)', () => {
    const bloc = (tariffsJson as unknown as { bloc: Record<string, Record<string, Record<string, number>>> }).bloc
    expect(tariffPct('A', 'B', 'food')).toBeCloseTo(bloc.A.B.food * 100, 0)
    expect(tariffPct('E', 'B', 'machinery')).toBeCloseTo(bloc.E.B.machinery * 100, 0)
    expect(tariffPct('A', 'A', 'food')).toBeNull()
  })

  it('미중 관세는 무역전쟁 덧씌우기 수준이고, 평균은 물품 관세 범위 안에 있다', () => {
    // 2026년 11월: 미국의 대중국 평균 약 31% (옛 301조 19.3% + 강제노동 301조 12.5%p + 232조), 중국의 대미국 31% (CRS, 2026년 7월).
    // 블록 평균이라 홍콩·캐나다·멕시코가 섞여 조금 낮다
    expect(avgTariffPct('E', 'B')!).toBeGreaterThan(18)
    expect(avgTariffPct('B', 'E')!).toBeGreaterThan(10)
    for (const i of REGIONS)
      for (const j of REGIONS) {
        if (i === j) continue
        const v = avgTariffPct(i, j)!
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThan(100)
      }
  })
})

describe('나라별 관세 (World Bank WDI)', () => {
  type W = { countries: Record<string, { values: Record<string, { value: number; year: number } | undefined> }> }
  const raw = (wdi as unknown as W).countries

  it('지도 자료의 관세 = 받은 WDI 값 (전 품목·공산품·1차 산품)', () => {
    for (const iso of ['KOR', 'USA', 'CHN', 'DEU', 'IND']) {
      const t = DATA.countries[iso].tariff
      const v = raw[iso].values
      expect(t.all?.value, iso).toBeCloseTo(v.tariffAllPct!.value, 6)
      expect(t.manuf?.value, iso).toBeCloseTo(v.tariffManufPct!.value, 6)
      expect(t.primary?.value, iso).toBeCloseTo(v.tariffPrimaryPct!.value, 6)
      expect(t.all?.year, iso).toBe(v.tariffAllPct!.year)
    }
  })

  it('180곳 넘게 값이 있고, 범위가 그럴듯하며, 대만은 없다', () => {
    const has = COUNTRIES.filter((c) => c.tariff.all)
    expect(has.length).toBeGreaterThan(180)
    for (const c of has) {
      expect(c.tariff.all!.value, c.iso).toBeGreaterThanOrEqual(0)
      expect(c.tariff.all!.value, c.iso).toBeLessThan(60)
      expect(c.tariff.all!.year, c.iso).toBeGreaterThanOrEqual(2015)
    }
    expect(DATA.countries.TWN.tariff.all).toBeNull()
    // 미중 무역전쟁 추가 관세는 WDI 적용 관세에 안 들어 있다 (화면에 알림)
    expect(DATA.countries.USA.tariff.all!.value).toBeLessThan(5)
  })
})

describe('상대국별 관세 (WITS)', () => {
  type B = { reporters: Record<string, { year: number; world: (number | null)[]; partners: Record<string, (number | null)[]> }> }
  const bil = (bilateralJson as unknown as B).reporters
  const row = (file: TariffFile, side: 'imposed' | 'faced', p: string) => file[side].find((r) => partnerOf(r) === p)

  it('수입국이 160곳 넘고, 대부분 2022년 자료다', () => {
    const reps = Object.values(bil)
    expect(reps.length).toBeGreaterThan(160)
    expect(reps.filter((r) => r.year === 2022).length).toBeGreaterThan(reps.length * 0.6)
    expect(DATA.meta.pairTariffs.reporters.KOR).toBe(bil.KOR.year)
  })

  it('A가 B에 매기는 관세 = B 파일의 받는 관세 (같은 값을 두 파일에 나눠 씀)', () => {
    for (const [a, b] of [['KOR', 'USA'], ['USA', 'CHN'], ['CHN', 'JPN'], ['DEU', 'VNM'], ['JPN', 'KOR']]) {
      const imp = row(tfile(a), 'imposed', b)!
      const fac = row(tfile(b), 'faced', a)!
      expect(imp, `${a}>${b}`).toBeDefined()
      expect(partnerOf(fac)).toBe(a)
      expect(fac.slice(1, 7), `${a}>${b}`).toEqual(imp.slice(1))
      expect(yearOf(fac)).toBe(bil[a].year)
    }
  })

  it('FTA가 보인다: 한국이 미국산 공산품에 매기는 관세는 거의 0, 중국산에는 그보다 높다', () => {
    const k = tfile('KOR')
    expect(rateOf(row(k, 'imposed', 'USA')!, 1)!).toBeLessThan(0.5)
    expect(rateOf(row(k, 'imposed', 'CHN')!, 1)!).toBeGreaterThan(rateOf(row(k, 'imposed', 'USA')!, 1)!)
    // 미중 추가 관세는 TRAINS에 없어서, 미국이 중국산에 매기는 관세도 낮게 나온다 (화면에 알림)
    expect(rateOf(row(tfile('USA'), 'imposed', 'CHN')!, 0)!).toBeLessThan(10)
  })

  it('상대국별 값을 수입액으로 가중하면 WITS 대세계 값과 거의 같다', () => {
    for (const iso of ['KOR', 'USA', 'CHN', 'JPN', 'DEU']) {
      const f = tfile(iso)
      for (const gi of [0, 1, 2]) {
        const w = weighted(f.imposed, gi)!
        expect(Math.abs(w.value - (f.world![gi] as number)), `${iso} ${gi}`).toBeLessThan(0.5)
        // 빠지는 몫: 자기 나라에서 되들여온 것(중국 약 13%), 상대 '미상'(독일 1차 산품의 33%, 에너지 등 기밀), 자유무역지대 등
        expect(w.trade / (f.world![3 + gi] as number), `${iso} ${gi}`).toBeGreaterThan(0.6)
      }
    }
  })

  it('대만은 WITS TradeStats에 없어 두 쪽 모두 비어 있고, 다른 파일의 수입액은 모두 양수다', () => {
    const t = tfile('TWN')
    expect(t.year).toBeNull()
    expect(t.imposed).toEqual([])
    expect(t.faced).toEqual([])
    for (const iso of ['KOR', 'USA', 'CHN']) expect(tfile(iso).imposed.every((r) => tradeOf(r, 0) > 0)).toBe(true)
  })
})

describe('정책 실험', () => {
  it('준비된 시나리오의 정책: 도발은 3분기부터 미국→중국 +25%p', () => {
    const before = policiesAt(preset('provoke'), 1)
    const after = policiesAt(preset('provoke'), 2)
    const base = policiesAt([], 2)
    expect(before.E.tariffs.B).toEqual(base.E.tariffs.B)
    after.E.tariffs.B.forEach((t, g) => expect(t).toBeCloseTo(base.E.tariffs.B[g] + 0.25, 9))
    expect(after.E.tariffs.A).toEqual(base.E.tariffs.A)
    const free = policiesAt(preset('free'), 0)
    for (const a of BLOCS) for (const b of BLOCS) if (a !== b) expect(Math.max(...free[a].tariffs[b])).toBe(0)
    expect(free.A.tariffs.R).toEqual(base.A.tariffs.R) // 나머지 세계와의 관세는 그대로
  })

  it('주소에 담은 변경 목록을 그대로 되살린다', () => {
    const cs: Change[] = [
      { kind: 'tariffAdd', actor: 'E', partner: 'B', good: 'all', value: 25, from: 2 },
      { kind: 'control', actor: 'B', partner: 'E', good: 'semiconductors', value: 3, from: 5 },
      { kind: 'invest', actor: 'A', partner: 'all', good: 'all', value: 30.5, from: 0 },
      { kind: 'tariffSet', actor: 'F', partner: 'all', good: 'apparel_household', value: 12.5, from: 15 },
    ]
    expect(decodeChanges(encodeChanges(cs))).toEqual(cs)
    expect(decodeChanges('망가진값')).toEqual([])
  })

  // 브라우저(Web Worker)가 돌리는 simulate()가 게임 엔진의 기록과 같은지: 같은 정책을 낸 규칙 지도자 기록과 맞춘다
  it.each([
    ['rule-provoke-sq', 'provoke'],
    ['rule-provoke-tft', 'tradewar'],
    ['rule-free', 'free'],
  ])('리플레이 %s = 정책 실험 %s', (rid, pid) => {
    const r = replay(rid)
    const sim = simulate(preset(pid))
    expect(sim).toHaveLength(r.quarters.length)
    for (const q of r.quarters)
      for (const reg of REGIONS) {
        expect(sim[q.q].regions[reg].livingStandard, `${reg} q${q.q}`).toBeCloseTo(q.ind[reg].livingStandard, 3)
        expect(sim[q.q].regions[reg].realGdp, `${reg} q${q.q}`).toBeCloseTo(q.ind[reg].realGdp, 3)
        expect(sim[q.q].regions[reg].exports).toBeCloseTo(q.ind[reg].exports, 1)
      }
    for (const b of BLOCS) expect(sim[15].ratio[b]).toBeCloseTo(r.quarters[15].ratio[b], 3)
  }, 20_000)
})

describe('AI 리플레이 파일', () => {
  it('목록의 파일이 모두 있고, 16분기·모든 블록 기록이다', () => {
    expect(INDEX.length).toBeGreaterThan(0)
    for (const e of INDEX) {
      const r = replay(e.id)
      expect(r, e.id).toBeDefined()
      expect(r.kind).toBe(e.kind)
      expect(r.quarters).toHaveLength(e.quarters)
      for (const q of r.quarters) expect(Object.keys(q.blocs).sort()).toEqual([...BLOCS])
    }
  })

  it('도발 + 팃포탯: 미국이 3분기에 중국에 +120, 중국이 4분기에 그대로 보복', () => {
    const r = replay('rule-provoke-tft')
    expect(r.quarters[2].es).toEqual([expect.objectContaining({ from: 'E', to: 'B', score: 120 })])
    expect(r.quarters[3].es).toEqual([expect.objectContaining({ from: 'B', to: 'E', score: 120 })])
    expect(r.totals.actors.B.retaliationRate).toBe(1)
    expect(r.totals.actors.A.given).toBe(0)
  })
})
