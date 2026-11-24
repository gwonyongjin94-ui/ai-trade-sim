// v2 엔진을 맞추는 자료의 연도. 2026-11-24 사용자: "2026년 최신자료로 바꿔라 2023년 말고"
//  - 교역·경제 규모: 가장 최근 1년치 실적 = 2025년 (2026년은 아직 1년치가 없다)
//  - 시작 관세: 2026년 11월 현재 (scripts/lib/tariffs-2026.ts)
// 옛 2023년 자료로 다시 만들려면 스크립트마다 --year 2023
const i = process.argv.indexOf('--year')
export const V2_YEAR = i > 0 ? Number(process.argv[i + 1]) : 2025
