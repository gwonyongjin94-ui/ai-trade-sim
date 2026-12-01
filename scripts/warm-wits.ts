// fetch-v2-tariffs.ts가 부를 WITS 주소를 미리 동시에 받아 캐시(data/raw/wits)에 채운다 (2026-12-01).
// fetch-v2-tariffs.ts는 한 번에 하나씩 불러서 국가 쌍이 많으면(EU를 넣은 뒤 약 400개) 몇 시간 걸린다. 주소·캐시 파일 이름 규칙은 그 스크립트와 같다.
// 파일은 임시 이름으로 쓰고 옮겨서, 반쯤 쓴 파일이 캐시에 남지 않게 한다.
//   npx tsx scripts/warm-wits.ts [동시 호출 수, 기본 4]

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { V2_YEAR as YEAR } from './lib/v2-year'

const ROOT = resolve(import.meta.dirname, '..')
const RAW = resolve(ROOT, 'data/raw/wits')
mkdirSync(RAW, { recursive: true })
const CONCURRENCY = Number(process.argv[2] ?? 4)

const trade = JSON.parse(readFileSync(resolve(ROOT, `data/v2/trade-${YEAR}.json`), 'utf8'))
const blocs: Record<string, { members: { iso: string; optional?: boolean }[] }> = trade.meta.blocs
const blocOfIso = new Map<string, string>()
for (const [b, x] of Object.entries(blocs)) for (const m of x.members) if (!m.optional) blocOfIso.set(m.iso, b)
if (blocs.G) blocOfIso.set('EUN', 'G')

// fetch-v2-tariffs.ts와 같은 목록
// EU 밖 수출이 큰 회원국 4곳. 다른 나라는 EU 회원국에 거의 같은 관세를 매긴다(공동 통상 정책·EU 단위 FTA). WITS가 느려(호출당 20초 이상) 10곳에서 줄였다
const EU_PARTNERS = ['DEU', 'FRA', 'ITA', 'NLD']
const IMPORTERS = ['KOR', 'CHN', 'HKG', 'JPN', 'SAU', 'ARE', 'ISR', 'USA', 'CAN', 'MEX', ...(blocs.G ? ['EUN'] : [])]
const PARTNERS = ['KOR', 'CHN', 'HKG', 'JPN', 'SAU', 'ARE', 'QAT', 'KWT', 'IRQ', 'OMN', 'ISR', 'USA', 'CAN', 'MEX', 'TWN', ...(blocs.G ? EU_PARTNERS : [])]
const ROW_IMPORTERS = ['GBR', 'IND', 'CHE', 'VNM', 'THA', 'MYS', 'IDN', 'SGP', 'AUS', 'BRA', 'TUR']
const YEARS = YEAR >= 2025 ? [2023, 2022, 2021, 2020] : [2022, 2021, 2020, 2023]
const WITS = 'https://wits.worldbank.org/API/V1/SDMX/V21/datasource/tradestats-tariff'

const fileOf = (url: string) => resolve(RAW, createHash('sha1').update(url).digest('hex').slice(0, 16) + '.json')
const urlOf = (rep: string, par: string, year: number, ind: string) => `${WITS}/reporter/${rep.toLowerCase()}/year/${year}/partner/${par.toLowerCase()}/product/all/indicator/${ind}?format=JSON`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function get(url: string): Promise<any> {
  const file = fileOf(url)
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(180_000) })
      if (res.status === 429 || res.status >= 500) throw new Error(String(res.status))
      const text = await res.text()
      const body = res.status === 404 || text.includes('NoRecordsFound') ? { empty: true, note: text.slice(0, 200) } : JSON.parse(text)
      const tmp = `${file}.${process.pid}.tmp`
      writeFileSync(tmp, JSON.stringify(body))
      renameSync(tmp, file)
      return body
    } catch (e) {
      if (attempt >= 5) throw e
      await sleep(3000 * (attempt + 1))
    }
  }
}

// 그 쌍에서 자료가 있는 해까지 차례로 (fetch-v2-tariffs.ts의 ahs와 같다)
async function warm(rep: string, par: string) {
  const [p, ind] = par === 'TWN' ? ['WLD', 'MFN-WGHTD-AVRG'] : [par, 'AHS-WGHTD-AVRG']
  for (const y of YEARS) {
    const body = await get(urlOf(rep, p, y, ind))
    if (body.dataSets?.[0]?.series) return
  }
}

const jobs: [string, string][] = []
for (const imp of IMPORTERS) for (const par of [...PARTNERS, 'WLD']) if (par === 'WLD' || blocOfIso.get(par) !== blocOfIso.get(imp)) jobs.push([imp, par])
for (const imp of blocs.G ? ROW_IMPORTERS : ['EUN']) for (const par of PARTNERS) jobs.push([imp, par])

let done = 0
const t0 = Date.now()
async function worker() {
  while (jobs.length) {
    const [rep, par] = jobs.shift()!
    await warm(rep, par)
    if (++done % 20 === 0) console.log(`  ${done}쌍 (${Math.round((Date.now() - t0) / 1000)}초)`)
  }
}
console.log(`WITS 미리 받기: ${jobs.length}쌍, 동시 ${CONCURRENCY}`)
await Promise.all(Array.from({ length: CONCURRENCY }, worker))
console.log(`끝: ${done}쌍, ${Math.round((Date.now() - t0) / 1000)}초`)
