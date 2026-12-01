// v2 보정용 실제 데이터를 내려받는다 (2026-11-05 사용자 승인). 키가 필요 없는 공개 API만 쓴다.
// 2026-12-01 EU(27개국)를 7번째 블록 G로 넣었다 (사용자: "EU도 넣어서 진행해"). 교역은 Comtrade의 EU 전체 보고국(97, 역외 교역)
// 하나로 받는다: 회원국 27곳을 하나씩 받으면 호출이 약 800번이라 공개 API의 호출 한도(403 "Out of call volume quota")에 걸린다.
// EU 안의 교역은 블록 안이라 모형에 필요 없다. GDP 등 거시 자료는 회원국 27곳을 받아 더한다.
// 2026-11-24 기준 연도를 2023 → 2025로 (사용자: "2026년 최신자료로 바꿔라 2023년 말고"). 2025년이 1년치가 다 나온 가장 최근 해다.
//   npm run data:v2                  # 기준 연도(scripts/lib/v2-year.ts), 캐시가 있으면 캐시
//   npm run data:v2 -- --year 2023   # 옛 기준 연도
//   npm run data:v2 -- --fresh       # 캐시를 무시하고 다시 받는다
// 원자료 캐시: data/raw/ (git 제외). 결과: data/v2/trade-{연도}.json, data/v2/macro-{연도}.json
//  - 양자 교역: UN Comtrade 공개 preview API. 보고국 8곳(EU 전체 97 포함)의 상대국별 HS 2단위 수출입 + 반도체(8542)
//    수입국이 보고하면 수입 보고값, 아니면 수출국 보고값을 쓴다 (거울 자료). 같은 블록 안의 교역은 국내로 본다
//  - 그해를 아직 보고하지 않은 보고국(2025년: 대만)은 2023년 자료에서 늘려 잡는다 (아래 "대만" 부분)
//  - GDP·인구·노동력·소비·투자: World Bank API. 그해 GDP가 없는 나라는 IMF WEO. 대만은 IMF WEO와 data/v2/manual-{연도}.json
// 호출은 Korea Trade Map(scripts/fetch-trade.mjs)처럼 하나씩, 쉬어 가며, 429면 기다렸다 다시 한다.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { GOODS_V2, goodOfChapter, type GoodV2 } from './lib/hs'
import { V2_YEAR } from './lib/v2-year'

const ROOT = resolve(import.meta.dirname, '..')
const RAW = resolve(ROOT, 'data/raw')
const OUT = resolve(ROOT, 'data/v2')
const YEAR = V2_YEAR
const PREV = 2023 // 그해를 보고하지 않은 보고국을 메울 때 쓰는 앞 해 (data/v2/trade-2023.json과 원자료 캐시)
const fresh = process.argv.includes('--fresh')
mkdirSync(RAW, { recursive: true })
mkdirSync(OUT, { recursive: true })

// ── 나라 묶음 (docs/V2_DESIGN.md). code = Comtrade 코드, iso = World Bank 코드 ──
type Member = { code: number; iso: string; name: string; optional?: boolean }
export const BLOCS: Record<string, { name: string; members: Member[] }> = {
  A: { name: '대한민국', members: [{ code: 410, iso: 'KOR', name: '대한민국' }] },
  B: {
    name: '중국·북한',
    members: [
      { code: 156, iso: 'CHN', name: '중국' },
      { code: 408, iso: 'PRK', name: '북한' },
      { code: 344, iso: 'HKG', name: '홍콩' },
      { code: 446, iso: 'MAC', name: '마카오' },
    ],
  },
  C: { name: '일본', members: [{ code: 392, iso: 'JPN', name: '일본' }] },
  D: {
    name: '중동',
    members: [
      { code: 682, iso: 'SAU', name: '사우디아라비아' },
      { code: 784, iso: 'ARE', name: '아랍에미리트' },
      { code: 634, iso: 'QAT', name: '카타르' },
      { code: 414, iso: 'KWT', name: '쿠웨이트' },
      { code: 512, iso: 'OMN', name: '오만' },
      { code: 48, iso: 'BHR', name: '바레인' },
      { code: 364, iso: 'IRN', name: '이란' },
      { code: 368, iso: 'IRQ', name: '이라크' },
      { code: 376, iso: 'ISR', name: '이스라엘' },
      { code: 400, iso: 'JOR', name: '요르단' },
      { code: 422, iso: 'LBN', name: '레바논' },
      { code: 760, iso: 'SYR', name: '시리아' },
      { code: 887, iso: 'YEM', name: '예멘' },
      // 넣을지 나중에 정한다. 데이터만 받아 둔다
      { code: 792, iso: 'TUR', name: '튀르키예', optional: true },
      { code: 818, iso: 'EGY', name: '이집트', optional: true },
    ],
  },
  E: {
    name: '미국·캐나다·멕시코',
    members: [
      { code: 842, iso: 'USA', name: '미국' },
      { code: 124, iso: 'CAN', name: '캐나다' },
      { code: 484, iso: 'MEX', name: '멕시코' },
    ],
  },
  // Comtrade는 대만을 "Other Asia, nes"(490)로 싣는다
  F: { name: '대만', members: [{ code: 490, iso: 'TWN', name: '대만' }] },
  // EU 27개국 (2026년). Comtrade는 프랑스를 251(모나코 포함)로 싣는다. EU 안 교역은 국내로 본다
  G: {
    name: '유럽연합',
    members: [
      { code: 276, iso: 'DEU', name: '독일' },
      { code: 251, iso: 'FRA', name: '프랑스' },
      { code: 380, iso: 'ITA', name: '이탈리아' },
      { code: 528, iso: 'NLD', name: '네덜란드' },
      { code: 724, iso: 'ESP', name: '스페인' },
      { code: 56, iso: 'BEL', name: '벨기에' },
      { code: 616, iso: 'POL', name: '폴란드' },
      { code: 372, iso: 'IRL', name: '아일랜드' },
      { code: 40, iso: 'AUT', name: '오스트리아' },
      { code: 752, iso: 'SWE', name: '스웨덴' },
      { code: 203, iso: 'CZE', name: '체코' },
      { code: 208, iso: 'DNK', name: '덴마크' },
      { code: 348, iso: 'HUN', name: '헝가리' },
      { code: 642, iso: 'ROU', name: '루마니아' },
      { code: 620, iso: 'PRT', name: '포르투갈' },
      { code: 703, iso: 'SVK', name: '슬로바키아' },
      { code: 246, iso: 'FIN', name: '핀란드' },
      { code: 300, iso: 'GRC', name: '그리스' },
      { code: 705, iso: 'SVN', name: '슬로베니아' },
      { code: 100, iso: 'BGR', name: '불가리아' },
      { code: 440, iso: 'LTU', name: '리투아니아' },
      { code: 442, iso: 'LUX', name: '룩셈부르크' },
      { code: 191, iso: 'HRV', name: '크로아티아' },
      { code: 428, iso: 'LVA', name: '라트비아' },
      { code: 233, iso: 'EST', name: '에스토니아' },
      { code: 196, iso: 'CYP', name: '키프로스' },
      { code: 470, iso: 'MLT', name: '몰타' },
    ],
  },
}
// EU 전체(Comtrade 97). 블록 G의 교역 단위: 나라 쌍 자료에서는 회원국 27곳 대신 이 하나를 쓴다
const EU_UNIT = { code: 97, iso: 'EUN', name: '유럽연합 (역외 교역)', bloc: 'G' as const }
const ALL_REPORTERS = [410, 156, 392, 842, 124, 484, 490, EU_UNIT.code]
const TAIWAN = 490
const USA = 842
const MEXICO = 484

// 물품 10개와 HS 장 → 물품 대응은 scripts/lib/hs.ts (지도 자료 만들기와 같이 쓴다)

// ── 내려받기 (캐시, 쉬어 가기, 재시도) ──
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let calls = 0
const cacheFile = (url: string) => resolve(RAW, createHash('sha1').update(url).digest('hex').slice(0, 16) + '.json')
async function getJson(url: string): Promise<any> {
  const file = cacheFile(url)
  if (!fresh && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
  for (let attempt = 0; ; attempt++) {
    await sleep(1200)
    calls++
    let res: Response
    let body: any
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(90_000) })
      if (res.status !== 429 && res.ok) body = await res.json()
    } catch (e) {
      if (attempt >= 6) throw e
      console.warn(`  ${(e as Error).name}, 다시 시도`)
      await sleep(5000 * (attempt + 1))
      continue
    }
    if (res.status === 429 && attempt < 6) {
      const wait = 3000 * 2 ** attempt
      console.warn(`  429, ${wait / 1000}초 기다림`)
      await sleep(wait)
      continue
    }
    if (!res.ok) throw new Error(`${res.status} ${url}`)
    if (body?.error) throw new Error(`${body.error} ${url}`)
    writeFileSync(file, JSON.stringify(body))
    return body
  }
}

// ── Comtrade ──
const COMTRADE = 'https://comtradeapi.un.org/public/v1/preview/C/A/HS'
const ROW_CAP = 500
type Row = { reporterCode: number; partnerCode: number; flowCode: string; cmdCode: string; primaryValue: number; customsCode: string; motCode: number; partner2Code: number }
async function comtrade(reporter: number, flow: 'M' | 'X', partners: number[], cmd: string, year = YEAR): Promise<Row[]> {
  const q = new URLSearchParams({ reporterCode: String(reporter), period: String(year), flowCode: flow, partnerCode: partners.join(','), cmdCode: cmd })
  const body = await getJson(`${COMTRADE}?${q}`)
  const data: Row[] = body.data ?? []
  if (data.length >= ROW_CAP) {
    if (partners.length < 2) throw new Error(`행 상한에 걸림: ${q}`)
    const mid = Math.ceil(partners.length / 2)
    return [...(await comtrade(reporter, flow, partners.slice(0, mid), cmd, year)), ...(await comtrade(reporter, flow, partners.slice(mid), cmd, year))]
  }
  return data.filter((r) => r.customsCode === 'C00' && r.motCode === 0 && r.partner2Code === 0)
}
// 그해 자료를 낸 보고국인가. "없다"는 응답은 캐시하지 않는다 (나중에 나오면 다시 확인하도록)
async function hasYear(rep: number, year: number) {
  const url = `${COMTRADE}?${new URLSearchParams({ reporterCode: String(rep), period: String(year), flowCode: 'X', partnerCode: '0', cmdCode: 'TOTAL' })}`
  const ok = ((await getJson(url)).data ?? []).length > 0
  if (!ok && existsSync(cacheFile(url))) unlinkSync(cacheFile(url))
  return ok
}

const allMembers = Object.entries(BLOCS).flatMap(([bloc, b]) => b.members.map((m) => ({ ...m, bloc })))
const blocOfCode = new Map(allMembers.map((m) => [m.code, m.bloc]))
blocOfCode.set(EU_UNIT.code, EU_UNIT.bloc)
// 교역 단위: EU 회원국 대신 EU 전체 하나
const units = [...allMembers.filter((m) => m.bloc !== EU_UNIT.bloc), EU_UNIT]
const euCodes = new Set(allMembers.filter((m) => m.bloc === EU_UNIT.bloc).map((m) => m.code))
const included = (code: number) => !allMembers.find((m) => m.code === code)?.optional
const chunks = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))
const zero = () => Object.fromEntries(GOODS_V2.map((g) => [g, 0])) as Record<GoodV2, number>
const sumG = (x?: Partial<Record<GoodV2, number>>) => GOODS_V2.reduce((s, g) => s + (x?.[g] ?? 0), 0)

// reported[flow][reporter][partner][good] = 백만 달러. world[flow][reporter][good] = 대세계 총액
// usChapters[partner][HS 장] = 미국 수입 (백만 달러). 금속 물품 안에서 232조 관세 대상의 몫을 재려고 장 단위로도 적는다
type Goods = Partial<Record<GoodV2, number>>
type Table = Record<number, Record<number, Goods>>
type Gathered = { reported: Record<'M' | 'X', Table>; world: Record<'M' | 'X', Record<number, Goods>>; usChapters: Record<number, Record<number, number>>; euChapters: Record<number, Record<number, number>>; mxChapters: Record<number, Record<number, number>> }
async function gather(year: number, reporters: number[]): Promise<Gathered> {
  const reported: Record<'M' | 'X', Table> = { M: {}, X: {} }
  const world: Record<'M' | 'X', Record<number, Goods>> = { M: {}, X: {} }
  const usChapters: Record<number, Record<number, number>> = {}
  const euChapters: Record<number, Record<number, number>> = {} // EU 전체(97)의 수입, 장 단위 (2026년 EU 철강 조치용)
  const mxChapters: Record<number, Record<number, number>> = {} // 멕시코의 수입, 장 단위 (2026년 멕시코 관세 인상용)
  const add = (flow: 'M' | 'X', rep: number, par: number, good: GoodV2, v: number) => {
    const t = ((reported[flow][rep] ??= {})[par] ??= {})
    t[good] = (t[good] ?? 0) + v / 1e6
  }
  const addTo = (t: Goods, g: GoodV2, v: number) => (t[g] = (t[g] ?? 0) + v / 1e6)
  const chapter = (rep: number, flow: 'M' | 'X', r: Row) => {
    if (flow !== 'M' || (rep !== USA && rep !== EU_UNIT.code && rep !== MEXICO)) return
    const c = ((rep === USA ? usChapters : rep === MEXICO ? mxChapters : euChapters)[r.partnerCode] ??= {})
    c[Number(r.cmdCode)] = (c[Number(r.cmdCode)] ?? 0) + r.primaryValue / 1e6
  }

  console.log(`UN Comtrade ${year}: 보고국 ${reporters.length}곳`)
  for (const rep of reporters) {
    const own = blocOfCode.get(rep)
    const partners = allMembers.filter((m) => m.bloc !== own).map((m) => m.code)
    for (const flow of ['M', 'X'] as const) {
      for (const group of chunks(partners, 5)) {
        for (const r of await comtrade(rep, flow, group, 'AG2', year)) {
          add(flow, rep, r.partnerCode, goodOfChapter(Number(r.cmdCode)), r.primaryValue)
          chapter(rep, flow, r)
        }
      }
      // 반도체는 전기·전자(85)에서 옮긴다
      for (const r of await comtrade(rep, flow, partners, '8542', year)) {
        add(flow, rep, r.partnerCode, 'semiconductors', r.primaryValue)
        add(flow, rep, r.partnerCode, 'electronics', -r.primaryValue)
      }
      console.log(`  보고국 ${rep} ${flow === 'M' ? '수입' : '수출'} 완료 (호출 ${calls}회)`)
    }
  }
  // 나머지 세계 계산용: 대세계 총액, 같은 블록 안 교역
  console.log(`UN Comtrade ${year}: 대세계 총액, 같은 블록 안 교역`)
  for (const rep of reporters) {
    const own = blocOfCode.get(rep)
    // EU 전체는 역외 교역만 보고한다 (EU 안의 교역 없음)
    const sameBloc = rep === EU_UNIT.code ? [] : allMembers.filter((m) => m.bloc === own && m.code !== rep).map((m) => m.code)
    for (const flow of ['M', 'X'] as const) {
      const w = (world[flow][rep] ??= {})
      for (const r of await comtrade(rep, flow, [0], 'AG2', year)) {
        addTo(w, goodOfChapter(Number(r.cmdCode)), r.primaryValue)
        chapter(rep, flow, r)
      }
      for (const r of await comtrade(rep, flow, [0], '8542', year)) {
        addTo(w, 'semiconductors', r.primaryValue)
        addTo(w, 'electronics', -r.primaryValue)
      }
      if (sameBloc.length) {
        // 상대 5곳씩 (5 × 97장 < 행 상한 500). 한꺼번에 부르면 상한에 걸려 반씩 나눠 다시 부르느라 호출이 2배가 된다 (EU 26곳)
        for (const group of chunks(sameBloc, 5))
          for (const r of await comtrade(rep, flow, group, 'AG2', year)) {
            add(flow, rep, r.partnerCode, goodOfChapter(Number(r.cmdCode)), r.primaryValue)
            chapter(rep, flow, r)
          }
        for (const r of await comtrade(rep, flow, sameBloc, '8542', year)) {
          add(flow, rep, r.partnerCode, 'semiconductors', r.primaryValue)
          add(flow, rep, r.partnerCode, 'electronics', -r.primaryValue)
        }
      }
    }
    console.log(`  보고국 ${rep} 완료 (호출 ${calls}회)`)
  }
  return { reported, world, usChapters, euChapters, mxChapters }
}

const reportersThisYear: number[] = []
for (const rep of ALL_REPORTERS) if (await hasYear(rep, YEAR)) reportersThisYear.push(rep)
const late = ALL_REPORTERS.filter((r) => !reportersThisYear.includes(r))
if (late.some((r) => r !== TAIWAN)) throw new Error(`${YEAR}년 자료가 없는 보고국: ${late.join(', ')} (대만만 앞 해 자료로 메울 수 있다)`)
if (late.length) console.log(`${YEAR}년 자료가 아직 없는 보고국: ${late.join(', ')} → ${PREV}년 자료에서 늘려 잡는다`)
const REPORTERS = reportersThisYear
// 다른 보고국이 EU 회원국별로 보고한 값을 EU 전체(97)로도 더해 둔다. 회원국별 값은 미국 관세 구성(usMetals 등)과 관세 가중치(memberFlows)에 쓴다
function addEuUnit(t: Gathered) {
  for (const flow of ['M', 'X'] as const)
    for (const [rep, byPartner] of Object.entries(t.reported[flow])) {
      if (Number(rep) === EU_UNIT.code) continue
      const sum: Goods = {}
      let any = false
      for (const [par, goods] of Object.entries(byPartner)) {
        if (!euCodes.has(Number(par))) continue
        any = true
        for (const [g, v] of Object.entries(goods)) sum[g as GoodV2] = (sum[g as GoodV2] ?? 0) + (v ?? 0)
      }
      if (any) byPartner[EU_UNIT.code] = sum
    }
}
const { reported, world, usChapters, euChapters, mxChapters } = await gather(YEAR, REPORTERS)
addEuUnit({ reported, world, usChapters, euChapters, mxChapters })

// ── World Bank (교역 추정에 상품 수출입 증가율이 필요해서 먼저 받는다) ──
const WB = 'https://api.worldbank.org/v2/country'
const WB_INDICATORS: Record<string, string> = {
  population: 'SP.POP.TOTL',
  laborForce: 'SL.TLF.TOTL.IN',
  gdpUsd: 'NY.GDP.MKTP.CD',
  householdConsumptionUsd: 'NE.CON.PRVT.CD',
  grossCapitalFormationPctGdp: 'NE.GDI.TOTL.ZS',
  exportsPctGdp: 'NE.EXP.GNFS.ZS',
  importsPctGdp: 'NE.IMP.GNFS.ZS',
  merchExportsUsd: 'TX.VAL.MRCH.CD.WT',
  merchImportsUsd: 'TM.VAL.MRCH.CD.WT',
}
type Obs = { value: number; year: number; source?: string } | null
const isoList = allMembers.filter((m) => m.iso !== 'TWN').map((m) => m.iso)
const macro: Record<string, Record<string, Obs>> = {}
const series: Record<string, Record<string, Record<number, number>>> = {} // 나라 → 지표 → 연도 → 값
console.log('World Bank')
for (const [key, ind] of Object.entries(WB_INDICATORS)) {
  // 그해가 비어 있는 나라(시리아·예멘 등)는 2018년부터 그해까지 중 가장 최근 값
  const body = await getJson(`${WB}/${isoList.join(';')}/indicator/${ind}?date=2018:${YEAR}&format=json&per_page=1000`)
  for (const iso of isoList) (macro[iso] ??= {})[key] = null
  for (const r of body[1] ?? []) {
    const iso = r.countryiso3code
    if (!macro[iso] || r.value == null) continue
    ;((series[iso] ??= {})[key] ??= {})[Number(r.date)] = r.value
    const cur = macro[iso][key]
    if (!cur || Number(r.date) > cur.year) macro[iso][key] = { value: r.value, year: Number(r.date) }
  }
}
// 상품 수출입의 PREV → YEAR 증가율 (World Bank). 두 해 값이 다 있어야 한다
const growthOf = (iso: string, key: 'merchExportsUsd' | 'merchImportsUsd') => {
  const s = series[iso]?.[key]
  return s?.[YEAR] && s?.[PREV] ? s[YEAR] / s[PREV] : null
}

// ── IMF WEO: 대만, 그리고 World Bank에 그해 GDP가 없는 나라 ──
const IMF = 'https://www.imf.org/external/datamapper/api/v1'
const lateGdp = isoList.filter((iso) => (macro[iso].gdpUsd?.year ?? 0) < YEAR)
if (lateGdp.length) {
  console.log(`IMF WEO: ${YEAR}년 GDP가 World Bank에 없는 나라 ${lateGdp.join(' ')}`)
  const body = await getJson(`${IMF}/NGDPD/${lateGdp.join('/')}`)
  for (const iso of lateGdp) {
    const v = body.values?.NGDPD?.[iso]?.[YEAR]
    if (v != null) macro[iso].gdpUsd = { value: v * 1e9, year: YEAR, source: 'IMF WEO NGDPD' }
  }
}
console.log('IMF WEO (대만)')
const imf: Record<string, Record<string, number>> = {}
for (const [key, ind] of Object.entries({ gdpUsdBn: 'NGDPD', populationMn: 'LP', investmentPctGdp: 'NID_NGDP' })) {
  const body = await getJson(`${IMF}/${ind}/TWN`)
  imf[key] = body.values?.[ind]?.TWN ?? {}
}
const manual = JSON.parse(readFileSync(resolve(OUT, `manual-${YEAR}.json`), 'utf8'))
const fromManual = (v: number | undefined): Obs => (v ? { value: v, year: YEAR, source: `data/v2/manual-${YEAR}.json` } : null)
macro.TWN = {
  population: imf.populationMn[YEAR] ? { value: imf.populationMn[YEAR] * 1e6, year: YEAR } : null,
  laborForce: null, // World Bank·IMF에 없다. 대만 통계청(DGBAS) 값을 manual에 따로 넣는다
  gdpUsd: imf.gdpUsdBn[YEAR] ? { value: imf.gdpUsdBn[YEAR] * 1e9, year: YEAR } : null,
  householdConsumptionUsd: null,
  grossCapitalFormationPctGdp: imf.investmentPctGdp[YEAR] ? { value: imf.investmentPctGdp[YEAR], year: YEAR } : null,
  exportsPctGdp: null,
  importsPctGdp: null,
  merchExportsUsd: fromManual(manual.TWN.merchExportsUsd),
  merchImportsUsd: fromManual(manual.TWN.merchImportsUsd),
}

// ── 나라 쌍(수출국 e → 수입국 m) 값: 수입국 보고 우선, 없으면 수출국 보고 ──
// 둘 다 없는데 한쪽이 그해를 보고하지 않은 보고국(대만)이면: 앞 해 값(대만 자신의 보고) × 상대국 상품 수입(대만 수출일 때)·수출(대만 수입일 때)의
// PREV → YEAR 증가율 (World Bank). 중동·홍콩·마카오·북한이 여기에 든다 (북한은 증가율이 없어 1)
const prevTrade = late.length ? JSON.parse(readFileSync(resolve(OUT, `trade-${PREV}.json`), 'utf8')) : null
const prevPair = new Map<string, { source: string; values: Goods }>((prevTrade?.pairFlows ?? []).map((f: any) => [`${f.from}>${f.to}`, f]))
type Pair = { from: number; to: number; source: 'importer' | 'exporter' | 'estimated' | 'none'; growth?: number; values: Goods }
const pairFlows: Pair[] = []
for (const e of units)
  for (const m of units) {
    if (e.bloc === m.bloc) continue
    const imp = reported.M[m.code]?.[e.code]
    const exp = reported.X[e.code]?.[m.code]
    if (imp || exp) {
      pairFlows.push({ from: e.code, to: m.code, source: imp ? 'importer' : 'exporter', values: (imp ?? exp)! })
      continue
    }
    const lateSide = late.includes(e.code) ? e : late.includes(m.code) ? m : null
    const prev = lateSide ? prevPair.get(`${e.code}>${m.code}`) : undefined
    if (lateSide && prev && prev.source !== 'none') {
      const other = lateSide === e ? m : e
      const g = growthOf(other.iso, other === m ? 'merchImportsUsd' : 'merchExportsUsd') ?? 1
      const values = Object.fromEntries(Object.entries(prev.values).map(([k, v]) => [k, (v as number) * g])) as Goods
      pairFlows.push({ from: e.code, to: m.code, source: 'estimated', growth: Number(g.toFixed(4)), values })
      continue
    }
    pairFlows.push({ from: e.code, to: m.code, source: 'none', values: {} })
  }

// 블록 쌍 합계 (선택 회원국 제외)
const blocFlows: Record<string, Record<string, Record<GoodV2, number>>> = {}
for (const f of pairFlows) {
  if (!included(f.from) || !included(f.to)) continue
  const a = blocOfCode.get(f.from)!
  const b = blocOfCode.get(f.to)!
  const cell = ((blocFlows[a] ??= {})[b] ??= zero())
  for (const g of GOODS_V2) cell[g] += f.values[g] ?? 0
}
const missing = pairFlows.filter((f) => f.source === 'none' && included(f.from) && included(f.to)).map((f) => `${f.from}→${f.to}`)

// ── 나머지 세계 (7개 블록 밖: 영국, 아세안, 인도 등) ──
// 보고국마다 대세계 총액 − 7개 블록 회원국(같은 블록 포함, 선택국 제외)과의 교역. 모두 보고국 자신의 보고값이다
// byReporter: 보고국별 값 (관세를 블록 평균할 때 가중치로 쓴다)
const toRow: Record<string, Record<GoodV2, number>> = {}
const fromRow: Record<string, Record<GoodV2, number>> = {}
const byReporter: Record<number, { X: Record<GoodV2, number>; M: Record<GoodV2, number> }> = {}
let clampedCells = 0
for (const rep of REPORTERS) {
  const bloc = blocOfCode.get(rep)!
  const others = units.filter((m) => m.code !== rep && included(m.code)).map((m) => m.code)
  for (const [flow, target] of [['X', toRow], ['M', fromRow]] as const) {
    const cell = (target[bloc] ??= zero())
    const mine = ((byReporter[rep] ??= { X: zero(), M: zero() })[flow] = zero())
    for (const g of GOODS_V2) {
      let v = world[flow][rep]?.[g] ?? 0
      for (const p of others) v -= reported[flow][rep]?.[p]?.[g] ?? 0
      if (v < 0) {
        clampedCells++
        v = 0
      }
      cell[g] += v
      mine[g] = v
    }
  }
}

// ── 대만이 그해를 보고하지 않았을 때: 대만 ↔ 나머지 세계 ──
// 재정부 총액(대만 시각) − 7개 블록 회원국과의 교역(대만 시각). 대만 시각의 블록 교역은 앞 해 대만 보고값 × 상대 보고값의 증가율
// (대만 수출 = 상대의 수입 보고, 대만 수입 = 상대의 수출 보고). 보고국이 아닌 상대는 위의 추정값. 재정부가 지역별로 발표한 수출
// (미국, 중국·홍콩)은 그 값을 그대로 쓴다. 블록 교역에는 원래 규칙대로 상대 보고값이 들어가서, 수입국 보고(원산지 기준)가 큰 만큼 대만의
// 모형 속 총수출은 재정부 총액보다 크다 (2023년도 같았다). 물품 구성은 앞 해 나머지 세계 교역의 구성
let taiwanRow: any = null
if (late.includes(TAIWAN)) {
  // 앞 해: 대만 자신의 보고(상대국별·대세계)와, 각 보고국이 앞 해에 보고한 대만과의 교역 총액(증가율용)만 받는다
  const prev = await gather(PREV, [TAIWAN])
  addEuUnit(prev)
  const prevWithTaiwan = async (rep: number, flow: 'M' | 'X') => (await comtrade(rep, flow, [TAIWAN], 'AG2', PREV)).reduce((s, r) => s + r.primaryValue / 1e6, 0)
  const groups: Record<string, number> = manual.TWN.ownExportsByPartner?.groups ?? {}
  const grouped = new Map<number, string>()
  for (const k of Object.keys(groups)) for (const c of k.split(',')) grouped.set(Number(c), k)
  const own: Record<'X' | 'M', number> = { X: 0, M: 0 }
  const detail: Record<string, Record<string, number>> = { X: {}, M: {} }
  for (const p of units) {
    if (p.code === TAIWAN || !included(p.code)) continue
    for (const flow of ['X', 'M'] as const) {
      if (flow === 'X' && grouped.has(p.code)) continue // 재정부 지역별 값으로 따로 더한다
      const before = sumG(prev.reported[flow][TAIWAN]?.[p.code])
      if (!before) continue
      let g: number
      if (REPORTERS.includes(p.code)) {
        const back = flow === 'X' ? 'M' : 'X'
        const a = await prevWithTaiwan(p.code, back)
        g = a > 0 ? sumG(reported[back][p.code]?.[TAIWAN]) / a : 1
      } else g = growthOf(p.iso, flow === 'X' ? 'merchImportsUsd' : 'merchExportsUsd') ?? 1
      own[flow] += before * g
      detail[flow][p.iso] = Math.round(before * g)
    }
  }
  for (const [k, v] of Object.entries(groups)) {
    own.X += v
    detail.X[k] = v
  }
  const mof = { X: manual.TWN.merchExportsUsd / 1e6, M: manual.TWN.merchImportsUsd / 1e6 }
  // 앞 해 대만 ↔ 나머지 세계의 물품 구성: 지금 블록 정의(EU 포함)로 다시 잰다 (대세계 − 모든 블록 회원국)
  const prevRow = { X: zero(), M: zero() }
  for (const flow of ['X', 'M'] as const)
    for (const g of GOODS_V2) {
      let v = prev.world[flow][TAIWAN]?.[g] ?? 0
      for (const p of units) if (p.code !== TAIWAN && included(p.code)) v -= prev.reported[flow][TAIWAN]?.[p.code]?.[g] ?? 0
      prevRow[flow][g] = Math.max(0, v)
    }
  const scale: Record<string, number> = {}
  for (const [flow, target] of [['X', toRow], ['M', fromRow]] as const) {
    const rest = mof[flow] - own[flow]
    scale[flow] = Math.max(0, rest) / sumG(prevRow[flow])
    target.F = Object.fromEntries(GOODS_V2.map((g) => [g, (prevRow[flow][g] ?? 0) * scale[flow]])) as Record<GoodV2, number>
  }
  // 확인: 재정부 아세안 + 유럽 수출만으로도 나머지 세계 수출의 하한이 된다
  // EU가 블록 G가 된 뒤(2026-12-01) 재정부의 '유럽' 수출은 대부분 블록 G로 가서 나머지 세계의 하한이 아니다 → 아세안만 본다
  const check = Object.fromEntries(Object.entries<number>(manual.TWN.ownExportsByPartner?.check ?? {}).filter(([k]) => !(BLOCS.G && k === 'Europe')))
  const floor = Object.values<number>(check).reduce((s, x) => s + x, 0)
  taiwanRow = {
    method: '재정부 총액 − 대만 시각의 블록 교역. 물품 구성은 앞 해 나머지 세계 교역',
    prevYear: PREV,
    mof: { X: Math.round(mof.X), M: Math.round(mof.M) },
    ownToBlocs: { X: Math.round(own.X), M: Math.round(own.M) },
    row: { X: Math.round(sumG(toRow.F)), M: Math.round(sumG(fromRow.F)) },
    scaleFromPrev: { X: Number(scale.X.toFixed(4)), M: Number(scale.M.toFixed(4)) },
    detail,
    floorCheck: { ...check, sum: floor, ok: sumG(toRow.F) >= floor },
  }
  console.log(`대만 ↔ 나머지 세계: 수출 ${taiwanRow.row.X} (앞 해의 ${scale.X.toFixed(2)}배, 하한 ${Object.keys(check).join('+')} ${floor}), 수입 ${taiwanRow.row.M} (${scale.M.toFixed(2)}배) 백만 달러`)
  byReporter[TAIWAN] = { X: toRow.F, M: fromRow.F }
}

// 중동은 Comtrade 보고국이 없다: World Bank 상품 수출입 총액 − 다른 블록과의 교역(거울 자료). 물품 구성은 다른 블록과의 교역 비율로 나눈다
const dMembers = BLOCS.D.members.filter((m) => !m.optional)
const dTotal = (key: 'merchExportsUsd' | 'merchImportsUsd') => dMembers.reduce((s, m) => s + (macro[m.iso]?.[key]?.value ?? 0), 0) / 1e6
const spread = (total: number, shape: Record<GoodV2, number>) => {
  const sum = sumG(shape)
  return Object.fromEntries(GOODS_V2.map((g) => [g, sum > 0 ? (Math.max(0, total) * shape[g]) / sum : 0])) as Record<GoodV2, number>
}
const dExportsToBlocs = zero()
const dImportsFromBlocs = zero()
for (const b of Object.keys(BLOCS)) {
  if (b === 'D') continue
  for (const g of GOODS_V2) {
    dExportsToBlocs[g] += blocFlows.D?.[b]?.[g] ?? 0
    dImportsFromBlocs[g] += blocFlows[b]?.D?.[g] ?? 0
  }
}
toRow.D = spread(dTotal('merchExportsUsd') - sumG(dExportsToBlocs), dExportsToBlocs)
fromRow.D = spread(dTotal('merchImportsUsd') - sumG(dImportsFromBlocs), dImportsFromBlocs)

// ── 미국 수입의 금속 물품 안 구성 (2026년 232조 관세용) ──
// 232조 50%: 철강(72·73), 알루미늄(76), 구리(74, 단 정련 구리·광석·스크랩 7401–7405는 빠짐). 금·귀금속(71)은 관세 면제
// 상대 블록별 몫. 나머지 세계 = 대세계 − 7개 블록 회원국(선택국 제외)
const METAL_CHAPTERS = [25, 26, 68, 69, 70, 71, 72, 73, 74, 75, 76, 78, 79, 80, 81, 82, 83]
const usMetals: Record<string, { metals: number; s232: number; s71: number; sRaw: number }> = {}
const usExempt: Record<string, { machinery: number; electronics: number }> = {}
if (REPORTERS.includes(USA)) {
  const partners = allMembers.filter((m) => m.bloc !== 'E').map((m) => m.code)
  // 캐나다·멕시코도 받는다: 나머지 세계 = 대세계 − 모든 회원국이라, 두 나라를 빼지 않으면 나머지 세계의 몫이 틀린다
  // (2026-12-01 발견: 멕시코의 컴퓨터 수출이 빠져 나머지 세계의 기계 예외 몫이 1을 넘었다). 캐시를 살리려고 따로 부른다
  const neighbours = allMembers.filter((m) => m.bloc === 'E' && m.code !== USA).map((m) => m.code)
  const usHs4 = async (codes: string) => [...(await comtrade(USA, 'M', [...partners, 0], codes)), ...(await comtrade(USA, 'M', neighbours, codes))]
  const copperRaw = new Map<number, number>()
  for (const r of await usHs4('7401,7402,7403,7404,7405')) copperRaw.set(r.partnerCode, (copperRaw.get(r.partnerCode) ?? 0) + r.primaryValue / 1e6)
  const agg: Record<string, Record<number, number> & { raw?: number }> = {}
  const addCh = (key: string, code: number, sign: number) => {
    const a = (agg[key] ??= {})
    for (const ch of METAL_CHAPTERS) a[ch] = (a[ch] ?? 0) + sign * (usChapters[code]?.[ch] ?? 0)
    a.raw = (a.raw ?? 0) + sign * (copperRaw.get(code) ?? 0)
  }
  for (const m of allMembers) {
    if (!included(m.code) || m.code === USA) continue
    if (m.bloc !== 'E') addCh(m.bloc, m.code, 1)
    addCh('R', m.code, -1)
  }
  addCh('R', 0, 1)
  for (const [k, a] of Object.entries(agg)) {
    const metals = METAL_CHAPTERS.reduce((s, ch) => s + a[ch], 0)
    const s232 = (a[72] + a[73] + a[76] + Math.max(0, a[74] - (a.raw ?? 0))) / metals
    // 원자재(광물 25, 광석 26, 정련 구리·스크랩)도 301조에서 빠진다
    const sRaw = (a[25] + a[26] + Math.min(a[74], a.raw ?? 0)) / metals
    usMetals[k] = { metals: Math.round(metals), s232: Number(s232.toFixed(4)), s71: Number((a[71] / metals).toFixed(4)), sRaw: Number(sRaw.toFixed(4)) }
  }
  console.log('미국 수입 금속 물품: 232조 대상 / 금·귀금속 / 원자재 몫', Object.entries(usMetals).map(([k, v]) => `${k} ${v.s232.toFixed(2)}/${v.s71.toFixed(2)}/${v.sRaw.toFixed(2)}`).join(' · '))

  // ── 미국 수입의 기계·전자 안에서 2026년 301조(강제노동) 관세가 빠지는 전자 제품의 몫 ──
  // 컴퓨터·서버(8471)와 그 부품(8473), 반도체 장비(8486), 휴대폰·통신 장비(8517), 디스플레이 모듈(8524), 다이오드·태양전지(8541),
  // 축전지(8507). 2025년 4월 IEEPA 전자 제품 예외 목록을 4단위로 넓게 잡았다
  const EXEMPT: Record<string, string[]> = { machinery: ['8471', '8473', '8486'], electronics: ['8507', '8517', '8524', '8541'] }
  const hs4 = new Map<number, Record<string, number>>()
  for (const r of await usHs4(Object.values(EXEMPT).flat().join(','))) {
    const t = hs4.get(r.partnerCode) ?? {}
    t[r.cmdCode] = (t[r.cmdCode] ?? 0) + r.primaryValue / 1e6
    hs4.set(r.partnerCode, t)
  }
  const sh: Record<string, { machinery: number[]; electronics: number[] }> = {} // [예외 금액, 물품 금액]
  const addEx = (key: string, code: number, sign: number) => {
    const a = (sh[key] ??= { machinery: [0, 0], electronics: [0, 0] })
    const t = hs4.get(code) ?? {}
    const ch = usChapters[code] ?? {}
    const semi = code === 0 ? (world.M[USA]?.semiconductors ?? 0) : (reported.M[USA]?.[code]?.semiconductors ?? 0)
    a.machinery[0] += sign * EXEMPT.machinery.reduce((s, c) => s + (t[c] ?? 0), 0)
    a.machinery[1] += sign * (ch[84] ?? 0)
    a.electronics[0] += sign * EXEMPT.electronics.reduce((s, c) => s + (t[c] ?? 0), 0)
    a.electronics[1] += sign * ((ch[85] ?? 0) - semi + (ch[90] ?? 0) + (ch[91] ?? 0) + (ch[92] ?? 0))
  }
  for (const m of allMembers) {
    if (!included(m.code) || m.code === USA) continue
    if (m.bloc !== 'E') addEx(m.bloc, m.code, 1)
    addEx('R', m.code, -1)
  }
  addEx('R', 0, 1)
  for (const [k, a] of Object.entries(sh))
    usExempt[k] = { machinery: Number((a.machinery[0] / a.machinery[1]).toFixed(4)), electronics: Number((a.electronics[0] / a.electronics[1]).toFixed(4)) }
  console.log('미국 수입 기계/전자 중 301조 예외 전자 제품 몫', Object.entries(usExempt).map(([k, v]) => `${k} ${v.machinery.toFixed(2)}/${v.electronics.toFixed(2)}`).join(' · '))
}

// ── EU 수입의 금속 물품 안 철강(72장) 몫 (2026년 EU 철강 조치: 쿼터 밖 50%) ──
// 상대 나라별 (EU 밖 회원국 코드) + 나머지 세계(R = 대세계 − 블록 회원국)
const euMetals: Record<string, { metals: number; s72: number }> = {}
if (REPORTERS.includes(EU_UNIT.code)) {
  const metalsOf = (c?: Record<number, number>) => METAL_CHAPTERS.reduce((s, ch) => s + (c?.[ch] ?? 0), 0)
  const put = (key: string, metals: number, steel: number) => (euMetals[key] = { metals: Math.round(metals), s72: metals > 0 ? Number((steel / metals).toFixed(4)) : 0 })
  let rm = metalsOf(euChapters[0])
  let rs = euChapters[0]?.[72] ?? 0
  for (const m of units) {
    if (m.bloc === EU_UNIT.bloc || !included(m.code)) continue
    put(String(m.code), metalsOf(euChapters[m.code]), euChapters[m.code]?.[72] ?? 0)
    rm -= metalsOf(euChapters[m.code])
    rs -= euChapters[m.code]?.[72] ?? 0
  }
  put('R', rm, rs)
  console.log('EU 수입 금속 물품 중 철강(72장) 몫', Object.entries(euMetals).filter(([, v]) => v.metals > 1000).map(([k, v]) => `${k} ${v.s72.toFixed(2)}`).join(' · '))
}

writeFileSync(
  resolve(OUT, `macro-${YEAR}.json`),
  JSON.stringify(
    {
      meta: {
        source: `World Bank WDI API (${Object.values(WB_INDICATORS).join(', ')}); GDP from IMF WEO (NGDPD) where World Bank has no ${YEAR} value; Taiwan from IMF WEO datamapper (NGDPD, LP, NID_NGDP) and data/v2/manual-${YEAR}.json`,
        year: YEAR,
        fetched: new Date().toISOString().slice(0, 10),
      },
      countries: Object.fromEntries(allMembers.map((m) => [m.iso, { bloc: m.bloc, name: m.name, optional: !!m.optional, ...macro[m.iso] }])),
    },
    null,
    1,
  ),
)

writeFileSync(
  resolve(OUT, `trade-${YEAR}.json`),
  JSON.stringify(
    {
      meta: {
        source: `UN Comtrade public preview API, HS, annual ${YEAR}, primaryValue (USD), importer-reported preferred, exporter-reported as mirror`,
        year: YEAR,
        unit: 'USD million',
        fetched: new Date().toISOString().slice(0, 10),
        reporters: REPORTERS,
        lateReporters: late,
        goods: GOODS_V2,
        hsMapping: 'food 01–24 · energy 27 · medicine 30 · chemicals 28–29,31–40 · vehicles 86–89 · metals 25–26,68–83 · machinery 84 · semiconductors 8542 · electronics 85(−8542),90–92 · apparel_household 41–67,93–97',
        blocs: Object.fromEntries(Object.entries(BLOCS).map(([k, b]) => [k, { name: b.name, members: b.members }])),
        tradeUnits: { [EU_UNIT.code]: { bloc: EU_UNIT.bloc, note: 'EU 전체(역외 교역). 나라 쌍 자료에서 EU 회원국 대신 쓴다' } },
        missingPairs: missing.length,
        estimatedPairs: pairFlows.filter((f) => f.source === 'estimated').length,
      },
      blocFlows,
      rowFlows: {
        method:
          '보고국: 대세계 총액 − 7개 블록 회원국과의 교역 (자기 보고값). 중동: World Bank 상품 수출입 총액 − 다른 블록과의 교역(거울), 물품 구성은 다른 블록과의 교역 비율. 홍콩·마카오·북한의 나머지 세계 교역은 빠짐 (보고하지 않음)' +
          (late.includes(TAIWAN) ? `. 대만(${YEAR}년 미보고): 재정부 총액 − 대만 시각의 블록 교역, 물품 구성은 ${PREV}년` : ''),
        clampedCells,
        toRow,
        fromRow,
        byReporter,
        ...(taiwanRow ? { taiwan: taiwanRow } : {}),
      },
      usMetals,
      usExempt,
      euMetals,
      // 멕시코의 장 단위 수입 (백만 달러): FTA가 없는 블록 회원국(중국·홍콩·한국·대만)만. 2026년 멕시코 관세 인상(scripts/lib/tariffs-2026.ts)용
      mxChapters: Object.fromEntries([156, 344, 410, 490].map((c) => [c, Object.fromEntries(Object.entries(mxChapters[c] ?? {}).map(([ch, v]) => [ch, Math.round(v)]))])),
      pairFlows,
      // EU 회원국 ↔ 보고국 (보고국 쪽 보고값). 블록 합계에는 쓰지 않고, 관세를 회원국별로 가중할 때만 쓴다
      memberFlows: REPORTERS.filter((r) => r !== EU_UNIT.code).flatMap((rep) =>
        [...euCodes].flatMap((m) => [
          ...(reported.M[rep]?.[m] ? [{ from: m, to: rep, values: reported.M[rep][m] }] : []),
          ...(reported.X[rep]?.[m] ? [{ from: rep, to: m, values: reported.X[rep][m] }] : []),
        ]),
      ),
    },
    null,
    1,
  ),
)

console.log(`\n끝: 호출 ${calls}회 (나머지는 캐시). 빈 나라 쌍 ${missing.length}개, 추정한 나라 쌍 ${pairFlows.filter((f) => f.source === 'estimated').length}개`)
console.log(`data/v2/trade-${YEAR}.json, data/v2/macro-${YEAR}.json`)
