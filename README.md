# 벽 두 개 건너면 (`two-walls`)

> **AI가 권한 Wi-Fi 7 공유기, 안방 침대에서 몇 Mbps가 남을까요?**  
> 거실에 놓을 공유기를 고르는 30·40대 아파트 거주자가 결제하기 직전 — 그리고 물건을 받고 반품할 수 있는 7일 동안 — 여는 모바일 우선 웹앱입니다.

| 모바일 첫 화면 (`390×844`) | `[벽 2개 건너서 들어 보기]` 직후 |
| :---: | :---: |
| ![모바일 첫 화면](docs/screenshots/mobile-home.png) | ![벽 통과 시뮬레이션 결과](docs/screenshots/mobile-wall-drop.png) |

| 거실→안방 실측 & 6일차 반품 판정 (`390×844`) | 데스크톱 2열 & AI 순위 역전 (`1440×900`) |
| :---: | :---: |
| ![거실 안방 실측 진단](docs/screenshots/mobile-measure.png) | ![데스크톱 2열 화면](docs/screenshots/desktop-home.png) |

- **라이브 서비스:** https://agrias-00.github.io/two-walls/
- **출처: GenRank.com** (`API v2`, 측정 기간 **`2026-10-25 ~ 2027-01-02`**, 10주 `288건` 실제 AI 답변, `27종` 제조사 공식 사양 매칭)
- **런타임 의존성:** **`0개`** (빌드 도구 없이 브라우저 표준 ES 모듈 + SVG + CSS만 사용)

---

## 핵심 데이터 융합: AI 추천 순위 vs 우리 집 실속 순위

단순 통계 목록을 따로 두지 않고, **GenRank 10주 데이터(`src/finding.mjs`)를 첫 화면 도면·순위·인용 원문에 직접 결합**했습니다.

1. **첫 화면 실시간 순위 변동 (`rankRoutersForHouse`)**: 선택 모델과 27종 표 전체가 집 조건(벽 개수·재질·요금제·Cat.5 100Mbps 단자함)에 따라 **`GenRank #N → 우리 집 실속 #M (▲역전 / ▼추락)`**으로 즉시 재정렬됩니다.
2. **모델별 10주 AI 감사 + 답변 원문 발췌 (`perRouterAudit`)**: 우측 패널과 `[벽 2개 건너서 들어 보기]` 직후 결과에 해당 모델의 **10주 언급 추이 스파크라인(SVG)**, **6GHz 미지원 미고지율**, **실제 AI 답변 원문 인용**과 **GenRank 원본 링크**가 바로 표시됩니다.
3. **7일 반품 Before/After 재방문 루프 (`compareReturnWindow`)**:
   - 설치 전 `[기준값 저장]` → `[반품 알림(.ics)]`을 내려받으면 6일차 알림 링크에 **`#bl=&bb=` 기준값**이 함께 담깁니다.
   - 6일차에 돌아와 다시 재면 `유지 추천 / 반품·메시 전환 권장 / 단자함 먼저 점검` 판정이 즉시 나옵니다(미리보기: `[6일차 반품 판정 예시]`).

## 누가 언제 쓰나요?

- **쓰는 사람:** 32평 안팎 철근콘크리트 아파트에 살면서 "거실은 빠른데 안방에서 영상·화상회의가 끊긴다"는 이유로 AI에게 Wi-Fi 7 공유기·메시·증폭기를 물어본 사람.
- **여는 순간:**
  1. 결제 직전, AI 답변을 붙여 넣거나 추천 1위(`ipTIME BE3600plus`)를 골라 **우리 집 벽 2개 뒤 실속 순위와 속도**를 미리 확인할 때.
  2. 택배를 받은 **설치 첫날**과 **반품 마감(7일) 하루 전** 캘린더(`.ics`) 알림에서 거실→안방 속도를 다시 재고 교체 전 기준값과 비교할 때(`src/plan.mjs`).

## 10주 288건 데이터에서 찾은 것 (`src/finding.mjs`)

모든 수치는 하드코딩하지 않고 `data/genrank-snapshot.json`(`2026-10-25 ~ 2027-01-02`, 완료 10주)에서 `src/finding.mjs`가 매번 다시 계산합니다.

| 발견 | 실측 수치 | 의미 |
| :--- | :---: | :--- |
| **6GHz 없는 Wi-Fi 7 미언급** | **`109 / 131건 (83%)`** | `BE3600plus`·`BE5100M`·`BE7200M`·`Archer BE230`은 6GHz가 없는 듀얼밴드인데, 추천 답 131건 중 22건만 그 사실을 적었습니다. |
| **6GHz 벽 감쇠 경고 부족** | **`13 / 66건 (20%)`** | 6GHz를 언급한 66건 중 벽·장애물 감쇠를 경고한 답은 13건뿐이고, 철근콘크리트 벽 언급은 전체 288건 중 **41건(14%)**입니다. |
| **가성비 공유기 질문의 콘크리트 벽 언급** | **`0 / 72건 (0%)`** | `budget-friendly-wi-fi-routers-ko` 10주 답변 72편 중 철근콘크리트 벽을 언급한 답은 **0편**이었습니다. |
| **증폭기 반이중 속도 반감 경고** | **`27 / 72건 (38%)`** | `티피링크 RE305` 같은 증폭기 추천 72편 중 속도 반감을 경고한 답은 27편, 중간 복도 배치를 적은 답은 42편이었습니다. |
| **속도 수치 vs 단자함·랜선 확인** | **`210건 vs 112건`** | 73%가 `Mbps/Gbps` 숫자를 말하지만, 단자함·Cat.5·100Mbps 제한을 점검하라는 답은 39%입니다. |
| **국내 미정발 해외 모델 유입** | **`18 / 288건`** | 영문 리뷰 번역 영향으로 국내 미정발 모델(`Amazon eero Pro 7`)이 한국 AI 답변에 섞였습니다. |

- **엮은 외부 데이터:** GenRank.com API v2 (`288`편 답변 + `100`위 랭킹) + **ITU-R P.2040-3** 벽 감쇠 계수(`src/physics.mjs`) + **제조사 공식 사양 27종**(`data/official-routers.json`) + **동일 출처 브라우저 실측(`src/measure.mjs`)** + **반품 마감 `.ics` 알림(`src/plan.mjs`)**.

## 개별 SEO 정적 페이지 (총 36개, [`docs/seo-routes.md`](docs/seo-routes.md))

홈 `/`, 집 구조 프리셋 `/w/*`, 질문 감사 `/q/*`, 공유기별 `/r/*` 총 **36개 정적 HTML 페이지**마다 고유 `<title>`, `<meta description>`, `canonical`, `og:image`(`1200×630` PNG), `twitter:card`, `JSON-LD`를 자동 생성합니다.

| 구분 | live 주소 예시 | 고유 OG 이미지 |
| :--- | :--- | :--- |
| 홈 | [https://agrias-00.github.io/two-walls/](https://agrias-00.github.io/two-walls/) | `og/home.png` |
| 모델 상세 | [https://agrias-00.github.io/two-walls/r/iptime-be3600plus/](https://agrias-00.github.io/two-walls/r/iptime-be3600plus/) | `og/r-iptime-be3600plus.png` |
| 질문 감사 | [https://agrias-00.github.io/two-walls/q/budget-friendly-wi-fi-routers-ko/](https://agrias-00.github.io/two-walls/q/budget-friendly-wi-fi-routers-ko/) | `og/q-budget-friendly-wi-fi-routers-ko.png` |
| 집 구조 프리셋 | [https://agrias-00.github.io/two-walls/w/cat5-100m/](https://agrias-00.github.io/two-walls/w/cat5-100m/) | `og/w-cat5-100m.png` |

## 디자인·모바일 실측·안정성

- **모바일 우선 설계(`src/first.css`, [`docs/phone-check.md`](docs/phone-check.md)):**
  - `320×568` ~ `1440×900` 6개 뷰포트 전체 가로 넘침 **`0px`** 및 모바일 표 카드 변환으로 **표 내부 가로 스크롤 `0px`**
  - 2×2 프리셋 그리드(외톨이 버튼 제거), 하단 엄지 도크(`.mobile-dock`), 최소 터치 높이 **`44px` 이상**, `390×844` 첫 화면 안에 주 버튼 배치
- **디자인:** 제도용지(`#f4f1ea`), 먹색(`#1e242b`), 전파 청록(`#0f766e`), 음영 주홍(`#c2410c`), 대비 강화 보조색(`#434b54`). 보라/파랑 그라데이션·이모지·유리 상자·빈말(`AI 기반`, `한눈에`, `인사이트`, `스마트한`) **0건**.
- **상태·오류 처리(`src/state.mjs`):** `?state=error`, `?state=empty`, `?state=slow`, `?state=stale`, `?state=loading` 배너 + `[다시 불러오기]` 단추. 측정 한계는 [`docs/measure-check.md`](docs/measure-check.md) 참고.

## GenRank.com API v2 연결 (`scripts/fetch.mjs`)

- API 키(`GENRANK_API_KEY`)는 로컬 환경변수 또는 `~/.config/basecamp/genrank.env`에서만 읽으며 저장소·브라우저·빌드 산출물에 넣지 않습니다(`npm run check:keys` 0 leaks).
- `ETag` / `If-None-Match` 캐시(`data/etag-cache.json`, `.gitignore` 제외), `X-GenRank-Stale`, `429 Retry-After` 백오프를 처리하고 매주 월요일 03:00 KST GitHub Actions가 갱신·배포합니다.

| 경로 | 용도 |
| :--- | :--- |
| `GET /api/v2/runs?language=ko&weeks=15` | 완료 주차(`completed`) 확인 및 최신 10주 선정 |
| `GET /api/v2/categories/products-electronics-networking?language=ko` | 카테고리 메타데이터 |
| `GET /api/v2/categories/products-electronics-networking/rankings?language=ko&limit=100` | 상위 100종 순위 및 전주 대비 변동 |
| `GET /api/v2/categories/products-electronics-networking/questions?language=ko` | 질문 슬러그·원문 목록 |
| `GET /api/v2/categories/products-electronics-networking/citations?language=ko` | 출처 유형 요약 |
| `GET /api/v2/questions/{slug}/results?language=ko&week=YYYY-MM-DD` | 10주치 AI 답변 원문·엔티티·인용 수집 |

## 로컬 실행 및 검증

```bash
export GENRANK_API_KEY=grk_your_key   # 저장소 커밋 금지
node scripts/fetch.mjs                # 10주 실데이터 수집
node scripts/build.mjs --prod         # 정적 사이트 36개 + OG PNG 36장 + docs/seo-routes.md
node scripts/check-keys.mjs           # 키 누출 검사 (0 leaks)
node --test tests/app.test.mjs        # 단위 테스트
node scripts/phone-check.mjs          # 6개 뷰포트 + 표 내부 스크롤 0px 실측
```

## AI 도구 사용 내역 (Disclosure)

- 기획·코드·테스트·문서 작성에 AI 코딩 에이전트(Antigravity)를 사용했으며, 실제 GenRank API v2 10주 수집, 단위 테스트, 키 누출 검사, 6개 폭 Playwright 실측(`docs/phone-check.md`), `page-check`, 독립 시각 검수를 거쳐 검증했습니다.
- **런타임에는 생성형 AI 호출이 없습니다.** 모든 수치는 저장된 `data/genrank-snapshot.json`과 `src/physics.mjs` 물리식에서만 계산합니다.
