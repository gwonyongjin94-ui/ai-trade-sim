// 시뮬레이션의 시작 관세 (엔진이 쓰는 값 그대로, src/data/v2-base-2025.json). 지역 단위: 블록 7개 + 나머지 세계.
// 2025년 교역으로 가중하고, 미국 관세는 2026년 11월 현재 규칙(301조 강제노동 관세 + 232조, scripts/lib/tariffs-2026.ts).
// 출처: World Bank WITS TradeStats-Tariff 적용 관세(AHS) + 미중 무역전쟁 추가 관세(PIIE), 대만은 WITS TRAINS 최혜국 세율,
// 나머지 세계가 매기는 관세는 영국·인도·스위스·아세안·호주·브라질·튀르키예 관세를 수입 총액으로 가중 (scripts/fetch-v2-tariffs.ts).

import { BASE, DATA_YEAR, POLICY_LABEL } from '../v2/calibrate'
import { REGIONS, type RegionId } from '../v2/regions'
import { GOODS } from './data'

// importer가 exporter산 good에 매기는 관세 (%). 자기 자신은 null
export function tariffPct(importer: RegionId, exporter: RegionId, good: string): number | null {
  if (importer === exporter) return null
  return Math.round(BASE.tariffs[importer][exporter][good] * 1000) / 10
}

// 기준 연도(2025년) 수입액 (10억 달러, 국경 가격)
export const flowB = (exporter: RegionId, importer: RegionId, good: string) => (exporter === importer ? 0 : BASE.flows[exporter][importer][good] ?? 0)

// 10개 품목 평균. 기준 연도 수입액으로 가중한다 (WITS AHS 가중 평균과 같은 방식). 수입이 없으면 단순 평균
export function avgTariffPct(importer: RegionId, exporter: RegionId): number | null {
  if (importer === exporter) return null
  let w = 0
  let s = 0
  for (const g of GOODS) {
    const f = flowB(exporter, importer, g.id)
    w += f
    s += f * tariffPct(importer, exporter, g.id)!
  }
  if (w > 0) return s / w
  return GOODS.reduce((a, g) => a + tariffPct(importer, exporter, g.id)!, 0) / GOODS.length
}

export const tariffOf = (importer: RegionId, exporter: RegionId, good: string | null) =>
  good ? tariffPct(importer, exporter, good) : avgTariffPct(importer, exporter)

export const EXPORT_CONTROLS = BASE.exportControls // [{from, to, good, level}]

export const CONTROL_REASON: Record<string, string> = {
  'E>B>semiconductors':
    '2022년부터의 미국 첨단 반도체 대중국 수출 통제. 2026년에도 최첨단 칩은 막혀 있고 H200은 허가제(중국이 들여오기를 막아 사실상 멈춤). 반도체 전체가 아니라 첨단 칩 일부만 대상이라 1단계(약한 통제)로 둔다',
}

export const TARIFF_NOTES = [
  `미국이 매기는 관세는 ${POLICY_LABEL} 현재 규칙이다: 301조 강제노동 관세(한국·일본 상한 12.5%, 대만·EU 상한 10%, 중동 +10%, 중국 +12.5%p)와 232조(철강·알루미늄·구리 50%, 자동차 15~25%, 의약품 15%). 컴퓨터·서버·휴대폰·반도체 같은 전자 제품과 에너지·원자재는 301조에서 빠진다.`,
  '중국산에는 2018–19년 301조 관세(평균 19.3%, PIIE)가 더 붙는다. 반도체 50%, 자동차 약 50%, 철강 등 75%.',
  '중국의 대미국 관세는 보복 관세를 더해 평균 31%로 두었다 (미 의회조사국 CRS, 2026년 7월). 물품마다 같은 폭을 더했다.',
  '미국 밖 나라들의 관세는 WITS 적용 관세(AHS, FTA 특혜세율 반영)의 가장 최근 값(대부분 2023년)이다.',
  'WITS는 기계·반도체·전자(HS 84–85)를 나누지 않는다. 반도체는 정보기술협정(ITA)으로 대부분 무관세라 0%로 둔다.',
  '대만은 WITS 통계에 없어서 대만의 관세는 TRAINS 최혜국 세율, 대만에 매기는 관세는 수입국의 최혜국 세율로 대신했다.',
  `블록 사이 관세는 회원국 쌍의 값을 물품별 ${DATA_YEAR}년 수입액으로 가중했다. 블록과 나머지 세계 사이는 회원국의 나머지 세계 교역으로 가중하고, 나머지 세계가 매기는 관세는 나머지 세계의 큰 수입국 11곳(영국·인도·스위스·베트남·태국·말레이시아·인도네시아·싱가포르·호주·브라질·튀르키예)의 관세를 상품 수입 총액으로 가중했다.`,
  '미국·캐나다·멕시코는 한 블록이라 그 사이 관세(2026년 미국·캐나다 관세 분쟁 포함)는 지도에 없다.',
  '미국 블록의 값은 미국·캐나다·멕시코 관세를 수입액으로 가중한 평균이라 미국 혼자보다 낮다. 미국 혼자로는 중국산 평균 약 31.5%, 한국산 12.6%, 일본산 13.2%, 대만산 4.2% (2025년 수입액 가중).',
]

export const REGION_LIST = REGIONS
