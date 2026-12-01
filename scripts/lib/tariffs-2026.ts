// 2026년 11월 현재 미국이 매기는 관세 = 시뮬레이션의 출발점 (트럼프 2기 남은 임기 2027–2028년이 여기서 시작한다).
// 2026-11-24 조사해 사용자에게 1단계 표로 보여 준 값. 확인되지 않은 부분은 notes에 적는다.
//
// 지금 미국 관세의 층 (2026년 11월):
//  - IEEPA 상호·펜타닐 관세: 2026-02-20 대법원 판결로 무효. 그 뒤 122조 10%(2026-02-24 ~ 07-24)도 끝났다
//  - 301조 강제노동 관세 (2026-07-24부터, 60개 나라): 10%(강제노동 수입 금지 법이 있는 나라) 또는 12.5%. 협정 상대는 기본 관세를 합친 상한
//    (EU·대만 10%, 일본·한국·스위스 12.5%). 중국은 옛 301조 위에 12.5%를 더한다
//    빠지는 품목: 232조 대상, 컴퓨터·서버·반도체·통신 장비·휴대폰·디스플레이·축전지·반도체 장비, 원자재·광물, 의약품
//  - 232조: 철강·알루미늄·구리 50%, 자동차·부품 25%(한국·일본·EU 15%), 특허 의약품 100%(협정 상대 15%, 복제약 면제)
//  - 중국 옛 301조: 2018–19년 목록(평균 19.3%, PIIE)과 2024–25년 인상(반도체 50%, 전기차 100%)
//
// 출처:
//  - 연방관보 301조 조치 공고 (2026-07-28): https://www.federalregister.gov/documents/2026/07/28/2026-15181/notice-of-actions-in-section-301-investigations-of-acts-policies-and-practices-of-various-economies
//  - USTR 301조 강제노동 최종 조치: https://ustr.gov/sites/default/files/files/Press/Releases/2026/FLIP%20301%20Investigation%20Final%20Action%20FRN%207-23-26%20FINAL.pdf
//  - 60개 나라 세율 정리 (Thomson Reuters): https://www.thomsonreuters.com/en-us/help/onesource-global-trade/regulatory-insights/2026/july-24th/us-imposes-section-301-forced-labor-tariffs-60.html
//  - IEEPA 뒤 남은 관세 권한: https://tax.thomsonreuters.com/blog/after-ieepa-which-tariff-authorities-does-the-u-s-government-still-have-and-what-global-manufacturers-need-to-know/
//  - 중국 옛 301조 평균 (PIIE): https://www.piie.com/research/piie-charts/2019/us-china-trade-war-tariffs-date-chart
//
// 엔진의 물품 10개에 맞추는 방법 (rateUS): 물품마다 [기본 관세(WITS AHS)] 위에 아래 규칙. 금속·기계·전자는 미국 수입의 장·4단위 구성으로 나눈다
//  (data/v2/trade-{연도}.json의 usMetals, usExempt): 232조 대상 몫은 50%, 금·원자재 몫은 기본 관세, 나머지는 301조 일반 세율

export type Region = 'A' | 'B' | 'C' | 'D' | 'F' | 'G' | 'R'
type Shares = { s232: number; s71: number; sRaw: number }
type Exempt = { machinery: number; electronics: number }

// 301조 일반 세율: cap = 기본 관세를 합친 상한(그보다 기본 관세가 높으면 기본 관세), add = 기본 관세 위에 더함
export const US_2026: Record<Region, { name: string; general: { cap?: number; add?: number }; vehicles: number; medicine: number | null; note: string }> = {
  A: { name: '한국', general: { cap: 0.125 }, vehicles: 0.15, medicine: 0.15, note: '협정 상한 12.5%, 자동차 15%(232조 협정), 의약품 15%' },
  C: { name: '일본', general: { cap: 0.125 }, vehicles: 0.15, medicine: 0.15, note: '협정 상한 12.5%, 자동차 15%, 의약품 15%' },
  F: { name: '대만', general: { cap: 0.10 }, vehicles: 0.25, medicine: 0.15, note: '협정 상한 10%, 자동차 25%(232조 그대로), 의약품 15%' },
  D: { name: '중동', general: { add: 0.10 }, vehicles: 0.25, medicine: null, note: '301조 10% (나라마다 다를 수 있다), 에너지는 빠짐' },
  G: { name: '유럽연합', general: { cap: 0.10 }, vehicles: 0.15, medicine: 0.15, note: '협정 상한 10%, 자동차 15%(232조 협정), 의약품 15%' },
  // 나머지 세계 (2026-12-01 EU를 블록 G로 뺀 뒤): 영국·인도 등 17곳 +10%, 베트남·태국·브라질 등 38곳 +12.5%, 스위스 상한 12.5%,
  // 60곳 밖의 나라 0%가 섞여 기본 관세 위에 대략 +11%. 자동차는 영국(쿼터 안 10%)과 나머지(25%)가 섞여 약 20%,
  // 의약품은 스위스 15%와 영국(0%)·인도 복제약(면제)이 섞여 약 10%
  R: { name: '나머지 세계', general: { add: 0.11 }, vehicles: 0.2, medicine: 0.1, note: '영국·인도 +10%, 아세안·브라질 +12.5%, 스위스 상한 12.5%가 섞여 약 +11%, 자동차 약 20%, 의약품 약 10%' },
  B: { name: '중국', general: { add: 0.125 }, vehicles: 0.5, medicine: null, note: '옛 301조(평균 19.3%) 위에 +12.5%p. 자동차 50%(232조 25% + 301조 25%), 반도체 50%(301조), 철강 등 75%(232조 50% + 301조 25%)' },
}
export const US_232_METALS = 0.5
export const CHINA_OLD_301 = 0.193 // PIIE(Bown): 2018–19년 301조 관세의 대중국 평균
export const CHINA_SEMIS = 0.5 // 2025-01-01부터 반도체 301조 50%
export const CHINA_OLD_ON_METALS = 0.25 // 철강·알루미늄은 2018년 목록 1·2(25%)에 들어 있다

// ── 미국 밖 나라의 2026년 조치 (2단계, 나라마다 사용자와 정한다) ──
// EU 철강 (사용자 결정 2026-12-01 "철강 쿼터 밖 50%"): 규정 2026/1384, 2026-07-01부터 연 1,830만 톤 쿼터, 쿼터 밖 50%.
// 쿼터 안은 0%라 평균 관세로 바꿀 때 근사가 필요하다. Comtrade 무료판에 톤 단위가 없어 쿼터 밖 몫을 직접 잴 수 없으므로,
// 엔진의 금속 대체 탄력성(σ = 4)으로 대상 수입이 절반이 되는 관세 2^(1/4) − 1 ≈ 19%를 철강(72장)에 매긴다.
// 근거: 네덜란드 통계청(CBS, 2026년 38주) "EU 밖 철강 수입이 보호 조치로 절반이 됐다". 강관(7304–7306) 등 73장 일부도 대상이지만 장 단위라 뺐다
//  - https://trade.ec.europa.eu/access-to-markets/en/news/new-eu-safeguards-steel-imports-third-countries
//  - https://www.cbs.nl/en-gb/news/2026/38/steel-imports-from-outside-the-eu-halved-due-to-protective-measures/the-most-recent-eu-safeguard-measures
export const EU_STEEL_2026 = { outOfQuota: 0.5, quotaMt: 18.3, ave: 0.19 }

// 멕시코 (사용자 결정 2026-12-01 "넣기 (물품별 근사)"): 2026-01-01부터 FTA가 없는 나라(중국·한국·대만·홍콩 등)의 1,463개 품목에 5~50%.
// 품목(8단위) 목록과 이전 세율을 다 맞춰 보지 못해서 장(HS 2단위) 단위로 근사한다:
//  - 장마다 대상 비율 w(그 장 수입 중 인상 품목의 몫)와 인상 폭 d를 둔다. 세율은 업계 정리(TradeWay)의 대략 값: 자동차·부품 25~50%(완성차 15~20 → 50),
//    섬유·의류·신발·가죽 25~35%, 철강 최대 35%, 플라스틱·종이·알루미늄 최대 35%, 장난감 25~35%. 이전 세율을 대개 15% 안팎으로 보고 d를 잡았다
//  - w는 중국산 대상 수입이 실제 규모가 되게 한꺼번에 줄인다: 2025년 1~5월 대상 품목 수입 153.8억 달러 중 중국산 101억 달러
//    (El Financiero 2026-07-21, Ecommex 인용) → 1년이면 약 242억 달러
//  - 멕시코 정부의 세수 전망(2026년 약 28억 달러)은 이보다 훨씬 작다. 수출 가공(IMMEX)·산업 육성(PROSEC) 제도로 관세를 내지 않는 수입이 많아서로 보인다.
//    여기서는 국내에 팔리는 물건(자동차·의류 등)에 붙는 법정 인상 폭을 쓴다
//  - https://tradeway.mx/en/blog/tariffs-imports-china-non-fta-countries/ , https://ecommex.com.mx/en/blog/mexico-china-tariffs-august-2026
export const MEXICO_2026 = {
  partners: ['CHN', 'HKG', 'KOR', 'TWN'], // 멕시코와 FTA가 없는 블록 회원국. 일본·EU·중동의 이스라엘은 FTA가 있다. 나머지 세계(인도·태국 등)는 FTA가 섞여 있어 넣지 않았다
  chinaCoveredUsdMn: 24200,
  chapters: [
    { chs: [50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63], w: 1.0, d: 0.2, what: '섬유·의류' },
    { chs: [42, 64], w: 1.0, d: 0.15, what: '가죽 제품·신발' },
    { chs: [72, 73], w: 0.6, d: 0.2, what: '철강' },
    { chs: [76], w: 0.5, d: 0.15, what: '알루미늄' },
    { chs: [39, 48], w: 0.3, d: 0.15, what: '플라스틱·종이' },
    { chs: [87], w: 0.8, d: 0.3, what: '자동차·부품·이륜차' },
    { chs: [94, 95], w: 0.8, d: 0.15, what: '가구·장난감' },
    { chs: [69, 70], w: 0.5, d: 0.15, what: '도자기·유리' },
    { chs: [85], w: 0.05, d: 0.15, what: '전기 제품 일부(라디오 수신기 등)' },
  ],
}

export const NOTES_2026 = [
  '미국 관세는 2026년 11월 현재 (IEEPA 무효 판결 뒤 301조 강제노동 관세 + 232조). 2025년 교역액으로 가중',
  '301조 예외 품목은 2025년 4월 IEEPA 전자 제품 예외를 4단위로 넓게 잡았다 (8471·8473·8486·8507·8517·8524·8541). 연방관보 부속서와 맞춰 보지 못했다',
  '반도체: 협정 상대는 0 (ITA + 301조 예외). 232조 첨단 반도체 25%는 대상이 좁아 넣지 않았다. 중국은 301조 50%',
  '의약품: 232조 협정 상대 15%를 전부에 매겼다. 복제약 면제·회사별 유예 때문에 실제 평균은 이보다 낮다',
  '에너지는 301조에서 빠진다고 보았다 (원자재 예외). 확인하지 못했다',
  '중동은 나라마다 301조 세율이 다를 수 있는데 10%로 묶었다',
  '홍콩산은 중국 관세가 아니라 기본 관세 (원산지 기준)',
  '미국·캐나다·멕시코 사이 관세(2026년 8–9월 미국·캐나다 50% 관세 전쟁 포함)는 블록 안이라 모형에 없다',
  '멕시코의 2026년 관세 인상(FTA가 없는 나라 1,463개 품목, 5~50%)은 장 단위로 근사: 장마다 대상 비율과 인상 폭을 두고, 중국산 대상 수입이 연 약 242억 달러(El Financiero 2025년 1~5월 값을 1년으로)가 되게 대상 비율을 맞췄다. 법정 인상 폭이라 IMMEX 등 면세 제도로 들어오는 수입에는 실제보다 크다',
  'EU 철강 조치(2026-07, 쿼터 밖 50%)는 철강(72장)에 평균 19%로 근사 (금속 대체 탄력성 4에서 대상 수입이 절반이 되는 관세). 상대마다 EU 금속 수입 중 72장 몫만큼 금속 관세에 더한다',
]

// ── 미국 관세의 층 (3단계 플랜에서 켜고 끈다, 2026-12-01) ──
// 지금(2026년 11월)은 모두 켜져 있다. 끄면 그 층이 없는 관세가 된다 (기본 관세 = WITS 적용 관세)
export interface UsLayers {
  general: boolean // 301조 강제노동 관세 (2026-07, 트럼프 2기). 중국은 옛 301조 위에 +12.5%p
  vehicles: boolean // 232조 자동차·부품 (2025, 트럼프 2기)
  medicine: boolean // 232조 의약품 (2025, 트럼프 2기)
  metals: number // 232조 금속 세율: 50%(2025년 6월부터), 25%(2018–25년 철강), 0(없음)
  chinaOld: boolean // 중국 옛 301조 (2018–19, 트럼프 1기. 2024년 바이든 정부가 금속 25% 등으로 일부 올림)
  chinaSemis: boolean // 중국 반도체 301조 50% (2025-01부터, 2024년 바이든 정부 결정)
}
export const LAYERS_NOW: UsLayers = { general: true, vehicles: true, medicine: true, metals: US_232_METALS, chinaOld: true, chinaSemis: true }
export const LAYERS_NONE: UsLayers = { general: false, vehicles: false, medicine: false, metals: 0, chinaOld: false, chinaSemis: false }

// 2029년부터 플랜이 쓸 수 있는 미국 관세 체제. china = 중국(블록 B)에, others = 나머지 모든 상대에
export interface UsRegime {
  id: string
  label: string
  china: UsLayers
  others: UsLayers
}
export const US_REGIMES: UsRegime[] = [
  { id: 'now', label: '지금 그대로 (2026년 11월)', china: LAYERS_NOW, others: LAYERS_NOW },
  { id: 'allies-301', label: '중국 밖 301조 강제노동 관세만 철회', china: LAYERS_NOW, others: { ...LAYERS_NOW, general: false } },
  { id: 'allies-301-auto-med', label: '중국 밖 301조 + 자동차·의약품 232조 철회 (금속 232조는 유지)', china: LAYERS_NOW, others: { ...LAYERS_NOW, general: false, vehicles: false, medicine: false } },
  { id: 'allies-all', label: '중국 밖 특별 관세 모두 철회', china: LAYERS_NOW, others: LAYERS_NONE },
  // 트럼프 2기 전 (2024년 말): 중국 옛 301조 + 반도체 50%, 232조 철강 25%. 알루미늄 10%·구리 0과 EU·일본·영국 쿼터 협정은 넣지 않아 금속은 실제보다 높다
  { id: 'pre-2025', label: '트럼프 2기 관세 모두 철회 (2024년 말 수준)', china: { ...LAYERS_NONE, chinaOld: true, chinaSemis: true, metals: 0.25 }, others: { ...LAYERS_NONE, metals: 0.25 } },
  { id: 'none', label: '트럼프 1·2기 관세 모두 철회 (중국 포함, 기본 관세만)', china: LAYERS_NONE, others: LAYERS_NONE },
]

// 미국이 r 지역 물품 g에 매기는 관세. base = WITS 적용 관세, chinaOld = 중국에 더하는 옛 301조 폭(가중 평균이 19.3%가 되게 정한 값),
// L = 켜진 층 (기본: 지금)
export function rateUS(r: Region, g: string, base: number, m: Shares, ex: Exempt, chinaOld = 0, L: UsLayers = LAYERS_NOW): number {
  const rule = US_2026[r]
  const general = (b: number) => (!L.general ? b : rule.general.cap != null ? Math.max(b, rule.general.cap) : b + (rule.general.add ?? 0))
  // 232조 금속 대상 몫: 세율이 없으면 기본 관세
  const on232 = (x: number) => (x > 0 ? x : base)
  if (r === 'B') {
    const old = base + (L.chinaOld ? chinaOld : 0)
    const add = L.general ? rule.general.add! : 0
    switch (g) {
      case 'energy':
      case 'medicine': // 301조 강제노동 관세에서 빠진다 (원자재·의약품)
        return old
      case 'semiconductors':
        return L.chinaSemis ? Math.max(base, CHINA_SEMIS) : old
      case 'vehicles':
        return L.vehicles ? Math.max(base, rule.vehicles) : old
      case 'metals':
        return m.s232 * on232(L.metals + (L.chinaOld ? CHINA_OLD_ON_METALS : 0)) + (m.s71 + m.sRaw) * old + (1 - m.s232 - m.s71 - m.sRaw) * (old + add)
      case 'machinery':
      case 'electronics':
        return ex[g] * old + (1 - ex[g]) * (old + add)
      default:
        return old + add
    }
  }
  switch (g) {
    case 'energy':
      return base
    case 'semiconductors':
      return base
    case 'vehicles':
      return L.vehicles ? Math.max(base, rule.vehicles) : base
    case 'medicine':
      return !L.medicine || rule.medicine == null ? base : Math.max(base, rule.medicine)
    case 'metals':
      return m.s232 * on232(L.metals) + (m.s71 + m.sRaw) * base + (1 - m.s232 - m.s71 - m.sRaw) * general(base)
    case 'machinery':
    case 'electronics':
      return ex[g] * base + (1 - ex[g]) * general(base)
    default:
      return general(base)
  }
}
