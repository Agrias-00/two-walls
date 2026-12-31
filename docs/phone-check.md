# 모바일·데스크톱 화면 실측 보고서 (`docs/phone-check.md`)

자동 검증 스크립트(`scripts/phone-check.mjs`)로 6개 뷰포트의 가로 넘침, 최소 터치 영역, 첫 화면 주요 단추 노출, `?state=` 오류·빈 결과·지연 배너를 실측했습니다.

| 뷰포트 | 가로 넘침 | 표 내부 넘침 | `scrollWidth / innerWidth` | `H1` 상단 | 주 버튼 하단 | 첫 화면 안 | 최소 버튼 높이 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 320×568 (소형 폰) | 0px | 0px | 320 / 320 | 94px | 663px | - | 44px |
| 360×780 (안드로이드 기본) | 0px | 0px | 360 / 360 | 94px | 638px | O | 44px |
| 390×844 (iPhone 기본) | 0px | 0px | 390 / 390 | 98px | 662px | O | 44px |
| 430×932 (대형 폰) | 0px | 0px | 430 / 430 | 98px | 661px | O | 44px |
| 844×390 (가로 눕힘) | 0px | 0px | 844 / 844 | 82px | 741px | - | 44px |
| 1440×900 (데스크톱) | 0px | 0px | 1440 / 1440 | 78px | 663px | O | 44px |

## 상태 화면(`src/state.mjs`) 검증

- `?state=error`: 표시 확인 (PASS)
- `?state=empty`: 표시 확인 (PASS)
- `?state=slow`: 표시 확인 (PASS)
- `?state=stale`: 표시 확인 (PASS)

## 캡처 파일

- `docs/screenshots/mobile-home.png` (`390×844` 첫 화면)
- `docs/screenshots/mobile-wall-drop.png` (`390×844` `[벽 2개 건너서 들어 보기]` 실행 직후)
- `docs/screenshots/mobile-measure.png` (`390×844` 32평 아파트 거실→안방 진단)
- `docs/screenshots/desktop-home.png` (`1440×900` 데스크톱 2열)
