// v2 시작 관세와 시작 수출 통제 (2026-11-05, 사용자 승인). 키가 필요 없는 World Bank WITS API를 쓴다.
//   npm run tariffs:v2            # 캐시가 있으면 캐시
//   npm run tariffs:v2 -- --fresh
// 기준 연도는 scripts/lib/v2-year.ts (--year 2023 으로 옛 연도). 먼저 npm run data:v2 로 data/v2/trade-{연도}.json 이 있어야 한다 (블록 평균의 수입액 가중치).
// 결과: data/v2/tariffs-{연도}.json
// 2025년 기준(2026-11-24)부터 미국 관세는 2026년 11월 현재 규칙으로 바꾼다 (scripts/lib/tariffs-2026.ts): 301조 강제노동 관세 + 232조.
// 2023년 기준은 예전 그대로 (미국 301조 대중국 19.3%만 덧씌움)
//  - 적용 관세: WITS TradeStats-Tariff, AHS 수입액 가중 평균 (FTA 특혜세율 포함). 2025년 기준은 2023년부터 거슬러, 2023년 기준은 2022년, 없으면 2021·2020·2023
//  - 미중 무역전쟁 관세(미국 301조, 중국 보복)는 WITS에 없어서 PIIE(Bown) 평균으로 덧씌운다:
//    미국의 대중국 19.3% (2023년 내내), 중국의 대미국 21% (2020년 2월 이후 거의 그대로. 2025–26년 보복의 변화는 2단계에서 정한다)
//  - 반도체(8542)는 정보기술협정(ITA)으로 대부분 무관세라 0에서 시작하고, 위 덧씌우기만 받는다
//  - 나머지 세계가 매기는 관세는 EU(EUN)의 관세로 대신한다
//  - 블록 ↔ 나머지 세계 관세는 회원국의 나머지 세계 교역(trade 파일의 rowFlows.byReporter)으로 가중한다. 없으면(2023년 파일) 단순 평균
//  - 대만은 TradeStats에 수입국으로도 상대국으로도 없다. 대만에 매기는 관세는 그 수입국의 최혜국 세율(MFN, 대세계 수입액
//    가중)로 대신한다. 우리 나라 누구도 대만과 FTA가 없어서다 (중국의 ECFA 조기 수확 품목은 넣지 않음). 대만의 관세는 TRAINS(코드 158)의
//    HS 6단위 최혜국 세율을 장(HS 2단위)마다 평균하고, 대만의 장별 수입액(Comtrade, data:v2 캐시. 그해가 없으면 2023)으로 가중한다.
//    대만은 우리 상대국 누구와도 FTA가 없어 모든 상대에게 같은 세율이다 (중국과의 ECFA 조기 수확 품목은 넣지 않음)

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { V2_YEAR as YEAR } from './lib/v2-year'
import { CHINA_OLD_301, NOTES_2026, US_2026, rateUS, type Region } from './lib/tariffs-2026'

const ROOT = resolve(import.meta.dirname, '..')
const RAW = resolve(ROOT, 'data/raw/wits')
const OUT = resolve(ROOT, 'data/v2')
const fresh = process.argv.includes('--fresh')
mkdirSync(RAW, { recursive: true })

const trade = JSON.parse(readFileSync(resolve(OUT, `trade-${YEAR}.json`), 'utf8'))
const REGIME_2026 = YEAR >= 2025
const GOODS: string[] = trade.meta.goods
type Member = { code: number; iso: string; name: string; optional?: boolean }
const blocs: Record<string, { name: string; members: Member[] }> = trade.meta.blocs
const blocOfIso = new Map<string, string>()
const codeOfIso = new Map<string, number>()
for (const [b, x] of Object.entries(blocs)) for (const m of x.members) if (!m.optional) (blocOfIso.set(m.iso, b), codeOfIso.set(m.iso, m.code))

// 관세를 받을 나라: 블록마다 교역이 큰 나라
const IMPORTERS = ['KOR', 'CHN', 'HKG', 'JPN', 'SAU', 'ARE', 'ISR', 'USA', 'CAN', 'MEX']
const PARTNERS = ['KOR', 'CHN', 'HKG', 'JPN', 'SAU', 'ARE', 'QAT', 'KWT', 'IRQ', 'OMN', 'ISR', 'USA', 'CAN', 'MEX', 'TWN']
// 2025년 기준부터는 가장 최근 해를 먼저 찾는다 (2026년 11월 현재 WITS TradeStats는 2023년까지, 2024년은 비어 있다)
const YEARS = YEAR >= 2025 ? [2023, 2022, 2021, 2020] : [2022, 2021, 2020, 2023]

// WITS 품목군 → 우리 물품. 여러 품목군이면 단순 평균 (품목군별 수입액이 없어서)
const GROUPS: Record<string, string[]> = {
  food: ['Food'],
  energy: ['27-27_Fuels'],
  medicine: ['28-38_Chemicals'],
  chemicals: ['Chemical'],
  apparel_household: ['50-63_TextCloth', '64-67_Footwear', '41-43_HidesSkin', '44-49_Wood', '90-99_Miscellan'],
  vehicles: ['86-89_Transport'],
  metals: ['25-26_Minerals', '68-71_StoneGlas', '72-83_Metals'],
  machinery: ['84-85_MachElec'],
  semiconductors: [], // ITA: 0에서 시작
  electronics: ['84-85_MachElec'],
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let calls = 0
async function getJson(url: string): Promise<any> {
  const file = resolve(RAW, createHash('sha1').update(url).digest('hex').slice(0, 16) + '.json')
  if (!fresh && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
  for (let attempt = 0; ; attempt++) {
    await sleep(600)
    calls++
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) })
      if (res.status === 429 || res.status >= 500) throw new Error(String(res.status))
      const text = await res.text()
      // 자료가 없으면 404와 함께 JSON이 아닌 안내문이 온다 ("{}Not Found - NoRecordsFound")
      const body = res.status === 404 || text.includes('NoRecordsFound') ? { empty: true, note: text.slice(0, 200) } : JSON.parse(text)
      writeFileSync(file, JSON.stringify(body))
      return body
    } catch (e) {
      if (attempt >= 5) throw e
      await sleep(3000 * (attempt + 1))
    }
  }
}

const WITS = 'https://wits.worldbank.org/API/V1/SDMX/V21/datasource/tradestats-tariff'
// 시리즈 키("0:0:0:3:0")에서 품목 번호의 자리. TRAINS 응답은 keyPosition(3)과 달리 2번째 자리에 품목이 있어서,
// 선언을 믿지 않고 값이 가장 많이 바뀌는 자리를 쓴다
const productPos = (keys: string[]) => {
  const parts = keys.map((k) => k.split(':'))
  let best = 0
  for (let i = 1; i < parts[0].length; i++) if (new Set(parts.map((x) => x[i])).size > new Set(parts.map((x) => x[best])).size) best = i
  return best
}
async function ahs(reporter: string, partner: string, indicator = 'AHS-WGHTD-AVRG'): Promise<{ year: number; groups: Record<string, number> } | null> {
  for (const year of YEARS) {
    const body = await getJson(`${WITS}/reporter/${reporter.toLowerCase()}/year/${year}/partner/${partner.toLowerCase()}/product/all/indicator/${indicator}?format=JSON`)
    const series = body.dataSets?.[0]?.series
    if (!series) continue
    const prods: string[] = body.structure.dimensions.series.find((d: any) => d.id === 'PRODUCTCODE').values.map((v: any) => v.id)
    const pIdx = productPos(Object.keys(series))
    const groups: Record<string, number> = {}
    for (const [k, v] of Object.entries<any>(series)) groups[prods[Number(k.split(':')[pIdx])]] = v.observations['0'][0]
    if (Object.keys(groups).length) return { year, groups }
  }
  return null
}
const toGoods = (groups: Record<string, number>) =>
  Object.fromEntries(
    GOODS.map((g) => {
      const vs = GROUPS[g].map((x) => groups[x]).filter((x) => x != null)
      return [g, GROUPS[g].length === 0 ? 0 : vs.length ? vs.reduce((s, x) => s + x, 0) / vs.length / 100 : (groups.Total ?? 0) / 100]
    }),
  ) as Record<string, number>

// 대만에 매기는 관세: 최혜국 세율 (위 설명)
const tariffOn = (imp: string, par: string) => (par === 'TWN' ? ahs(imp, 'WLD', 'MFN-WGHTD-AVRG') : ahs(imp, par))

// ── 나라 쌍 관세 ──
const pair: Record<string, Record<string, { year: number; rates: Record<string, number> }>> = {}
const missing: string[] = []
console.log(`WITS 적용 관세: 수입국 ${IMPORTERS.length}곳`)
for (const imp of IMPORTERS) {
  for (const par of [...PARTNERS, 'WLD']) {
    if (par !== 'WLD' && blocOfIso.get(par) === blocOfIso.get(imp)) continue
    const r = await tariffOn(imp, par)
    if (!r) {
      missing.push(`${imp}←${par}`)
      continue
    }
    ;(pair[imp] ??= {})[par] = { year: r.year, rates: toGoods(r.groups) }
  }
  console.log(`  ${imp} 완료 (호출 ${calls}회)`)
}
// 대만: TRAINS HS 6단위 → 장 평균 → 장별 수입액 가중 (반도체 8542는 따로, 전자는 85장에서 8542를 뺀다)
// 장 → 물품은 fetch-v2-data.ts의 goodOfChapter와 같다
function goodOfChapter(ch: number) {
  if (ch <= 24) return 'food'
  if (ch === 27) return 'energy'
  if (ch === 30) return 'medicine'
  if (ch >= 28 && ch <= 40) return 'chemicals'
  if (ch >= 86 && ch <= 89) return 'vehicles'
  if ((ch >= 72 && ch <= 83) || [25, 26, 68, 69, 70, 71].includes(ch)) return 'metals'
  if (ch === 84) return 'machinery'
  if (ch === 85 || (ch >= 90 && ch <= 92)) return 'electronics'
  return 'apparel_household'
}
const comtradeCache = (q: Record<string, string>) => {
  const url = `https://comtradeapi.un.org/public/v1/preview/C/A/HS?${new URLSearchParams(q)}`
  const file = resolve(ROOT, 'data/raw', createHash('sha1').update(url).digest('hex').slice(0, 16) + '.json')
  if (!existsSync(file)) return null
  const rows = (JSON.parse(readFileSync(file, 'utf8')).data ?? []) as any[]
  return rows.length ? rows.filter((r) => r.customsCode === 'C00' && r.motCode === 0 && r.partner2Code === 0) : null
}
// 대만의 장별 수입액: 그해 자료가 없으면(2025년) 2023년
const twYear = [YEAR, 2023].find((y) => comtradeCache({ reporterCode: '490', period: String(y), flowCode: 'M', partnerCode: '0', cmdCode: 'AG2' }))!
let trnYear = 0 // 대만 TRAINS 세율의 해
{
  let trn: any = null
  for (const y of YEAR >= 2025 ? [2023, 2022] : [2022]) {
    trn = await getJson(`https://wits.worldbank.org/API/V1/SDMX/V21/datasource/TRN/reporter/158/partner/000/product/all/year/${y}/datatype/reported?format=JSON`)
    trnYear = y
    if (trn.dataSets?.[0]?.series) break
  }
  const prods: string[] = trn.structure.dimensions.series.find((d: any) => d.id === 'PRODUCTCODE').values.map((v: any) => v.id)
  const pIdx = productPos(Object.keys(trn.dataSets[0].series))
  const lines = new Map<string, number[]>() // '85' 같은 장, 또는 '8542'
  for (const [k, v] of Object.entries<any>(trn.dataSets[0].series)) {
    const hs = prods[Number(k.split(':')[pIdx])]
    const rate = v.observations['0'][0]
    if (rate == null) continue
    const key = hs.startsWith('8542') ? '8542' : hs.slice(0, 2)
    lines.set(key, [...(lines.get(key) ?? []), rate])
  }
  const imp = new Map<string, number>()
  for (const r of comtradeCache({ reporterCode: '490', period: String(twYear), flowCode: 'M', partnerCode: '0', cmdCode: 'AG2' })!) imp.set(String(r.cmdCode).padStart(2, '0'), r.primaryValue)
  const semi = comtradeCache({ reporterCode: '490', period: String(twYear), flowCode: 'M', partnerCode: '0', cmdCode: '8542' })!.reduce((s, r) => s + r.primaryValue, 0)
  imp.set('8542', semi)
  imp.set('85', (imp.get('85') ?? 0) - semi)
  const num: Record<string, number> = {}
  const den: Record<string, number> = {}
  for (const [key, rates] of lines) {
    const g = key === '8542' ? 'semiconductors' : goodOfChapter(Number(key))
    const w = imp.get(key) ?? 0
    num[g] = (num[g] ?? 0) + (w * rates.reduce((s, x) => s + x, 0)) / rates.length
    den[g] = (den[g] ?? 0) + w
  }
  const rates = Object.fromEntries(GOODS.map((g) => [g, den[g] > 0 ? num[g] / den[g] / 100 : 0])) as Record<string, number>
  pair.TWN = Object.fromEntries([...PARTNERS.filter((x) => x !== 'TWN'), 'WLD'].map((x) => [x, { year: trnYear, rates: { ...rates } }]))
  console.log(`  TWN 완료 (TRAINS ${trnYear}년 ${prods.length}개 품목, ${twYear}년 수입액으로 가중)`)
}

// 나머지 세계(EU로 대신)가 각 나라에 매기는 관세
console.log('WITS: EU (나머지 세계 대신)')
for (const par of PARTNERS) {
  const r = await tariffOn('EUN', par)
  if (r) (pair.EUN ??= {})[par] = { year: r.year, rates: toGoods(r.groups) }
  else missing.push(`EUN←${par}`)
}

// ── 미중 무역전쟁 관세 덧씌우기: 그 나라 쌍의 수입액 가중 평균이 목표값이 되도록 물품마다 같은 폭을 더한다 ──
const pairImports = (imp: string, exp: string) => {
  const f = trade.pairFlows.find((x: any) => x.from === codeOfIso.get(exp) && x.to === codeOfIso.get(imp))
  return (f?.values ?? {}) as Record<string, number>
}
const OVERLAYS = [
  // 홍콩산은 301조 관세 대상이 아니다 (원산지 기준)
  { importer: 'USA', exporters: ['CHN'], target: CHINA_OLD_301, source: 'PIIE (Bown), US-China Trade War Tariffs: 미국의 대중국 평균 관세 19.3% (2023년)' },
  { importer: 'CHN', exporters: ['USA'], target: 0.21, source: 'PIIE (Bown): 중국의 대미국 평균 관세 21% (2020년 2월 이후 거의 그대로)' },
]
const weightedAvg = (imp: string, exp: string, rates: Record<string, number>) => {
  const w = pairImports(imp, exp)
  const tot = GOODS.reduce((s, g) => s + (w[g] ?? 0), 0)
  return GOODS.reduce((s, g) => s + (w[g] ?? 0) * rates[g], 0) / tot
}
const overlayLog: any[] = []
const chinaOld: Record<string, number> = {} // 2026년 규칙: 옛 301조 폭은 물품마다 같게 더한다 (가중 평균이 19.3%가 되게)
for (const o of OVERLAYS) {
  for (const exp of o.exporters) {
    const p = pair[o.importer]?.[exp]
    if (!p) continue
    const before = weightedAvg(o.importer, exp, p.rates)
    const add = Math.max(0, o.target - before)
    if (REGIME_2026 && o.importer === 'USA') chinaOld[exp] = add
    else for (const g of GOODS) p.rates[g] += add
    overlayLog.push({ importer: o.importer, exporter: exp, before: Number(before.toFixed(4)), add: Number(add.toFixed(4)), target: o.target, source: o.source })
  }
}

// ── 2026년 11월 미국 관세 (scripts/lib/tariffs-2026.ts). 나라 단위로 매긴 뒤 아래에서 블록 평균한다 ──
// 미국 수입의 금속·기계·전자 구성(232조 대상, 301조 예외 몫)은 trade 파일의 usMetals·usExempt (상대 블록별)
const us2026: any[] = []
if (REGIME_2026) {
  if (trade.usMetals?.A?.sRaw == null || !trade.usExempt || !Object.keys(trade.usExempt).length) throw new Error(`trade-${YEAR}.json에 미국 수입 구성(usMetals.sRaw, usExempt)이 없다: npm run data:v2 를 다시 돌린다`)
  const regionOf = (par: string): Region | null => (par === 'WLD' ? 'R' : par === 'HKG' ? null : ((blocOfIso.get(par) as Region) ?? null))
  for (const [par, p] of Object.entries(pair.USA ?? {})) {
    const r = regionOf(par)
    if (!r) continue // 홍콩산: 기본 관세 그대로
    const before = par === 'WLD' ? null : weightedAvg('USA', par, p.rates)
    const m = trade.usMetals[r]
    const ex = trade.usExempt[r]
    p.rates = Object.fromEntries(GOODS.map((g) => [g, rateUS(r, g, p.rates[g], m, ex, chinaOld[par] ?? 0)]))
    us2026.push({ partner: par, region: r, before: before == null ? null : Number(before.toFixed(4)), after: par === 'WLD' ? null : Number(weightedAvg('USA', par, p.rates).toFixed(4)), rule: US_2026[r].note })
  }
  console.log('미국 2026년 관세 (2025년 수입액 가중 평균):', us2026.filter((x) => x.after != null).map((x) => `${x.partner} ${(100 * x.before).toFixed(1)}→${(100 * x.after).toFixed(1)}%`).join(' · '))
}

// ── 블록 평균: 수입국 회원 × 수출국 회원, 물품별 수입액 가중 ──
const B = Object.keys(blocs)
const bloc: Record<string, Record<string, Record<string, number>>> = {}
for (const I of B)
  for (const J of B) {
    if (I === J) continue
    const out: Record<string, number> = {}
    for (const g of GOODS) {
      let num = 0
      let den = 0
      const plain: number[] = []
      for (const imp of [...IMPORTERS, 'TWN'].filter((x) => blocOfIso.get(x) === I))
        for (const exp of PARTNERS.filter((x) => blocOfIso.get(x) === J)) {
          const r = pair[imp]?.[exp]?.rates[g]
          if (r == null) continue
          const w = pairImports(imp, exp)[g] ?? 0
          num += w * r
          den += w
          plain.push(r)
        }
      out[g] = den > 0 ? num / den : plain.length ? plain.reduce((s, x) => s + x, 0) / plain.length : 0
    }
    ;(bloc[I] ??= {})[J] = out
  }
// 블록이 나머지 세계에 매기는 관세: 회원국의 대세계(WLD) 관세를 회원국의 나머지 세계 수입으로 가중 평균.
// 나머지 세계가 블록에 매기는 관세: EU 관세를 회원국의 나머지 세계 수출로 가중 평균.
// 가중치는 trade 파일의 rowFlows.byReporter (보고국만 있다. 홍콩은 블록의 나머지 세계 교역에 들어 있지 않아 빠진다).
// 보고국이 하나도 없는 블록(중동)은 World Bank 상품 수입·수출 총액으로 가중. 가중치가 없으면(2023년 파일) 단순 평균
const macro = JSON.parse(readFileSync(resolve(OUT, `macro-${YEAR}.json`), 'utf8'))
const byReporter: Record<string, { X: Record<string, number>; M: Record<string, number> }> | undefined = trade.rowFlows.byReporter
const rowWeight = (iso: string, flow: 'X' | 'M', g: string): number | null => {
  if (!byReporter) return null
  const own = byReporter[String(codeOfIso.get(iso))]
  if (own) return own[flow][g] ?? 0
  const bloc = blocOfIso.get(iso)!
  const hasReporter = blocs[bloc].members.some((m) => !m.optional && byReporter[String(m.code)])
  return hasReporter ? 0 : (macro.countries[iso]?.[flow === 'M' ? 'merchImportsUsd' : 'merchExportsUsd']?.value ?? 0) / 1e6
}
const wavg = (xs: { r: number; w: number | null }[]) => {
  if (!xs.length) return 0
  const den = xs.reduce((s, x) => s + (x.w ?? 0), 0)
  return den > 0 ? xs.reduce((s, x) => s + x.r * (x.w ?? 0), 0) / den : xs.reduce((s, x) => s + x.r, 0) / xs.length
}
const onRow: Record<string, Record<string, number>> = {}
const byRow: Record<string, Record<string, number>> = {}
for (const I of B) {
  onRow[I] = Object.fromEntries(
    GOODS.map((g) => [g, wavg([...IMPORTERS, 'TWN'].filter((x) => blocOfIso.get(x) === I && pair[x]?.WLD).map((x) => ({ r: pair[x].WLD.rates[g], w: rowWeight(x, 'M', g) })))]),
  )
  byRow[I] = Object.fromEntries(
    GOODS.map((g) => [g, wavg(PARTNERS.filter((x) => blocOfIso.get(x) === I && pair.EUN?.[x]).map((x) => ({ r: pair.EUN[x].rates[g], w: rowWeight(x, 'X', g) })))]),
  )
}

// ── 시작 수출 통제 (사용자 승인): 미국 → 중국 반도체 1단계 ──
const exportControls = [
  REGIME_2026
    ? { from: 'E', to: 'B', good: 'semiconductors', level: 1, reason: '2022년부터의 미국 첨단 반도체 대중 수출 통제. 2026년에도 최첨단 칩은 막혀 있고 H200은 허가제(중국이 들여오기를 막아 사실상 멈춤). 반도체 전체가 아니라 첨단 칩 일부라 1단계(약한 통제)' }
    : { from: 'E', to: 'B', good: 'semiconductors', level: 1, reason: '2022·2023년 미국의 첨단 반도체 대중 수출 통제. 반도체 전체가 아니라 첨단 칩 일부만 대상이라 1단계(약한 통제)' },
]

writeFileSync(
  resolve(OUT, `tariffs-${YEAR}.json`),
  JSON.stringify(
    {
      meta: {
        source: `World Bank WITS TradeStats-Tariff, AHS weighted average (%), latest year (${YEARS.join(', ')}); Taiwan from WITS TRAINS (reporter 158, MFN HS6, ${trnYear}) weighted by Comtrade ${twYear} chapter imports; overlays from PIIE (Bown)${REGIME_2026 ? '; US tariffs as of November 2026 (scripts/lib/tariffs-2026.ts)' : ''}`,
        year: YEAR,
        regime: REGIME_2026 ? '2026-11' : '2023',
        fetched: new Date().toISOString().slice(0, 10),
        unit: 'rate (0.05 = 5%)',
        groupMapping: GROUPS,
        notes: [
          'WITS 품목군은 기계·반도체·전기·전자(HS 84–85)를 나누지 않는다. 반도체는 ITA로 0에서 시작',
          '의약품은 화학(HS 28–38) 품목군 관세를 쓴다',
          '여러 품목군을 묶은 물품은 단순 평균',
          ...(REGIME_2026 ? NOTES_2026 : ['미국 232조(철강·알루미늄) 등 다른 추가 관세는 넣지 않았다']),
          '나머지 세계가 매기는 관세는 EU 관세로 대신한다',
          '대만의 관세는 TRAINS 최혜국 세율 (장 안은 단순 평균, 장끼리는 수입액 가중). 중국과의 ECFA 조기 수확 품목은 넣지 않았다',
          '대만에 매기는 관세는 수입국의 최혜국 세율 (WITS MFN-WGHTD-AVRG, 대세계). WITS에 대만이 상대국으로 없어서',
          byReporter ? '블록 ↔ 나머지 세계 관세는 회원국의 나머지 세계 교역으로 가중 평균 (중동은 World Bank 상품 교역 총액)' : '블록이 나머지 세계에 매기는 관세는 회원국의 대세계 관세를 단순 평균',
          '중국의 대미 보복 관세는 2020년 수준(21%) 그대로. 2025–26년 변화는 2단계에서 정한다',
        ],
        missing,
      },
      overlays: overlayLog,
      ...(REGIME_2026 ? { us2026 } : {}),
      bloc,
      row: { blocOnRow: onRow, rowOnBloc: byRow },
      exportControls,
      pair,
    },
    null,
    1,
  ),
)
console.log(`\n끝: 호출 ${calls}회 (나머지는 캐시). 빈 쌍 ${missing.length}개: ${missing.join(', ')}`)
console.log(`data/v2/tariffs-${YEAR}.json`)
