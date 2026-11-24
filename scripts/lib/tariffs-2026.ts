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

export type Region = 'A' | 'B' | 'C' | 'D' | 'F' | 'R'
type Shares = { s232: number; s71: number; sRaw: number }
type Exempt = { machinery: number; electronics: number }

// 301조 일반 세율: cap = 기본 관세를 합친 상한(그보다 기본 관세가 높으면 기본 관세), add = 기본 관세 위에 더함
export const US_2026: Record<Region, { name: string; general: { cap?: number; add?: number }; vehicles: number; medicine: number | null; note: string }> = {
  A: { name: '한국', general: { cap: 0.125 }, vehicles: 0.15, medicine: 0.15, note: '협정 상한 12.5%, 자동차 15%(232조 협정), 의약품 15%' },
  C: { name: '일본', general: { cap: 0.125 }, vehicles: 0.15, medicine: 0.15, note: '협정 상한 12.5%, 자동차 15%, 의약품 15%' },
  F: { name: '대만', general: { cap: 0.10 }, vehicles: 0.25, medicine: 0.15, note: '협정 상한 10%, 자동차 25%(232조 그대로), 의약품 15%' },
  D: { name: '중동', general: { add: 0.10 }, vehicles: 0.25, medicine: null, note: '301조 10% (나라마다 다를 수 있다), 에너지는 빠짐' },
  // 나머지 세계: EU(상한 10%)·스위스(상한 12.5%)·영국·인도(+10%)·베트남·태국·브라질(+12.5%)이 섞여 대략 11%
  R: { name: '나머지 세계', general: { cap: 0.11 }, vehicles: 0.15, medicine: 0.15, note: 'EU·스위스 상한과 영국·인도·아세안 일률 세율이 섞여 약 11%, 자동차 15%(EU 협정), 의약품 15%' },
  B: { name: '중국', general: { add: 0.125 }, vehicles: 0.5, medicine: null, note: '옛 301조(평균 19.3%) 위에 +12.5%p. 자동차 50%(232조 25% + 301조 25%), 반도체 50%(301조), 철강 등 75%(232조 50% + 301조 25%)' },
}
export const US_232_METALS = 0.5
export const CHINA_OLD_301 = 0.193 // PIIE(Bown): 2018–19년 301조 관세의 대중국 평균
export const CHINA_SEMIS = 0.5 // 2025-01-01부터 반도체 301조 50%
export const CHINA_OLD_ON_METALS = 0.25 // 철강·알루미늄은 2018년 목록 1·2(25%)에 들어 있다

export const NOTES_2026 = [
  '미국 관세는 2026년 11월 현재 (IEEPA 무효 판결 뒤 301조 강제노동 관세 + 232조). 2025년 교역액으로 가중',
  '301조 예외 품목은 2025년 4월 IEEPA 전자 제품 예외를 4단위로 넓게 잡았다 (8471·8473·8486·8507·8517·8524·8541). 연방관보 부속서와 맞춰 보지 못했다',
  '반도체: 협정 상대는 0 (ITA + 301조 예외). 232조 첨단 반도체 25%는 대상이 좁아 넣지 않았다. 중국은 301조 50%',
  '의약품: 232조 협정 상대 15%를 전부에 매겼다. 복제약 면제·회사별 유예 때문에 실제 평균은 이보다 낮다',
  '에너지는 301조에서 빠진다고 보았다 (원자재 예외). 확인하지 못했다',
  '중동은 나라마다 301조 세율이 다를 수 있는데 10%로 묶었다',
  '홍콩산은 중국 관세가 아니라 기본 관세 (원산지 기준)',
  '미국·캐나다·멕시코 사이 관세(2026년 8–9월 미국·캐나다 50% 관세 전쟁 포함)는 블록 안이라 모형에 없다',
]

// 미국이 r 지역 물품 g에 매기는 관세. base = WITS 적용 관세, chinaOld = 중국에 더하는 옛 301조 폭(가중 평균이 19.3%가 되게 정한 값)
export function rateUS(r: Region, g: string, base: number, m: Shares, ex: Exempt, chinaOld = 0): number {
  const rule = US_2026[r]
  const general = (b: number) => (rule.general.cap != null ? Math.max(b, rule.general.cap) : b + (rule.general.add ?? 0))
  if (r === 'B') {
    const old = base + chinaOld
    switch (g) {
      case 'energy':
      case 'medicine': // 301조 강제노동 관세에서 빠진다 (원자재·의약품)
        return old
      case 'semiconductors':
        return Math.max(base, CHINA_SEMIS)
      case 'vehicles':
        return Math.max(base, rule.vehicles)
      case 'metals':
        return m.s232 * (US_232_METALS + CHINA_OLD_ON_METALS) + (m.s71 + m.sRaw) * old + (1 - m.s232 - m.s71 - m.sRaw) * (old + rule.general.add!)
      case 'machinery':
      case 'electronics':
        return ex[g] * old + (1 - ex[g]) * (old + rule.general.add!)
      default:
        return old + rule.general.add!
    }
  }
  switch (g) {
    case 'energy':
      return base
    case 'semiconductors':
      return base
    case 'vehicles':
      return Math.max(base, rule.vehicles)
    case 'medicine':
      return rule.medicine == null ? base : Math.max(base, rule.medicine)
    case 'metals':
      return m.s232 * US_232_METALS + (m.s71 + m.sRaw) * base + (1 - m.s232 - m.s71 - m.sRaw) * general(base)
    case 'machinery':
    case 'electronics':
      return ex[g] * base + (1 - ex[g]) * general(base)
    default:
      return general(base)
  }
}
