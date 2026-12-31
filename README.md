# 벽 두 개 건너면 (`two-walls`)

> **AI가 권한 Wi-Fi 7 공유기, 안방 침대에서 몇 Mbps가 남을까요?**  
> 거실에 놓을 공유기를 고르는 30·40대 아파트 거주자가 결제하기 직전 — 그리고 물건을 받고 반품할 수 있는 7일 동안 — 여는 웹앱입니다.

| 모바일 첫 화면 (`390×844`) | `[벽 2개 건너서 들어 보기]` 직후 | 거실→안방 실측 진단 | 데스크톱 (`1440×900`) |
| :---: | :---: | :---: | :---: |
| ![모바일 첫 화면](docs/screenshots/mobile-home.png) | ![벽 통과 시뮬레이션 결과](docs/screenshots/mobile-wall-drop.png) | ![거실 안방 실측 진단](docs/screenshots/mobile-measure.png) | ![데스크톱 2열 화면](docs/screenshots/desktop-home.png) |

- **라이브 서비스:** https://agrias-00.github.io/two-walls/
- **출처: GenRank.com** (`API v2`, 측정 기간 **`2026-10-25 ~ 2027-01-02`**, 10주 `288건` 실제 AI 답변, `27종` 제조사 공식 사양 매칭)
- **런타임 의존성:** **`0개`** (빌드 도구 없이 브라우저 표준 ES 모듈 + SVG + CSS만 사용, 누구나 코드를 그대로 열어 검증할 수 있습니다)

---

## 누가 언제 쓰나요?

- **쓰는 사람:** 32평 안팎 철근콘크리트 아파트에 살면서 "거실은 빠른데 안방에서 영상·화상회의가 끊긴다"는 이유로 AI에게 Wi-Fi 7 공유기·메시·증폭기를 물어본 사람.
- **여는 순간:**
  1. 결제 직전, AI 답변을 붙여 넣거나 추천 1위(`ipTIME BE3600plus`)를 골라 **우리 집 벽 2개 뒤 속도**를 미리 확인할 때.
  2. 택배를 받은 **설치 첫날**과 **반품 마감(7일) 하루 전** 캘린더(`.ics`) 알림에서 거실→안방 속도를 다시 재고 교체 전 기준값과 비교할 때(`src/plan.mjs`).

## 처음 보는 것 & 써 보는 순서

1. **첫 화면 `[벽 2개 건너서 들어 보기]`**: 넣을 것 없이 빨간 단추 하나만 누릅니다. 18cm 철근콘크리트 벽 2개를 지나는 6GHz / 5GHz / 2.4GHz 전파가 꺾이는 도면과 소리(음소거 가능·자막 항상 표시), 그리고 GenRank 10주 실측 빈틈이 바로 나옵니다.
2. **우리 집 조건 맞추기**: 공유기·증폭기(27종), 벽 개수(`0~3개`), 벽 재질(`콘크리트 / 벽돌 / 석고벽`), 인터넷 요금제(`100M~2.5G`), **구축 벽 단자함·Cat.5(`100Mbps` 제한)**, 내 폰 규격을 바꾸면 도면과 하단 27종 표가 즉시 갱신됩니다.
3. **우리 집 거실→안방 직접 재 보기(`src/measure.mjs`)**: 같은 출처 정적 파일(`probe-1k.bin`, `probe-256k.bin`)을 거실 2m 앞과 안방 침대에서 차례로 내려받아 속도 유지율과 지터를 계산합니다. 컴퓨터에서는 `[32평 아파트 실측 보기]` 예시 기록으로 즉시 진단 흐름을 볼 수 있습니다.
4. **AI 답변 붙여 넣어 판독**: ChatGPT·Gemini·네이버 AI 답변 원문을 붙여 넣으면 브라우저 안에서만 모델명을 찾아 내 집 벽 기준으로 판정합니다(서버 전송 없음).
5. **바로 이어 할 일(`src/plan.mjs`)**: 교체 전 기준값 저장(`localStorage`), 설치 첫날·반품 마감 하루 전 `.ics` 알림, 도면 PNG 카드 저장(`960×600`), 가족 공유 링크(`#w=2&mat=concrete&...`), 단자함·통신사 확인 문구 복사.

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

- **엮은 외부 데이터:** GenRank.com API v2 (`288`편 답변 + `100`위 랭킹) + **ITU-R P.2040-3** 벽 감쇠 계수(`src/physics.mjs`: 철근콘크리트 `12 / 19 / 22 dB`) + **제조사 공식 사양 27종**(`data/official-routers.json`, `iptime.com`·`tp-link.com`·`netgear.com`·`eero.com`) + **브라우저 동일 출처 측정(`src/measure.mjs`)** + **반품 마감 캘린더 `.ics`(`src/plan.mjs`)**.

## GenRank.com API v2 연결 (`scripts/fetch.mjs`)

- API 키(`GENRANK_API_KEY`)는 로컬 환경변수 또는 `~/.config/basecamp/genrank.env`에서만 읽으며 저장소·브라우저·빌드 산출물에 넣지 않습니다(`npm run check:keys` 0 leaks).
- `ETag` / `If-None-Match` 캐시(`data/etag-cache.json`, `.gitignore` 제외), `X-GenRank-Stale`, `429 Retry-After` 백오프를 처리하고, 매주 월요일 03:00 KST GitHub Actions 워크플로가 새 주를 확인해 자동 갱신·배포합니다.

| 경로 | 용도 |
| :--- | :--- |
| `GET /api/v2/runs?language=ko&weeks=15` | 완료 주차(`completed`) 확인 및 최신 10주 선정 |
| `GET /api/v2/categories/products-electronics-networking?language=ko` | 카테고리 메타데이터 |
| `GET /api/v2/categories/products-electronics-networking/rankings?language=ko&limit=100` | 상위 100종 순위 및 전주 대비 변동 |
| `GET /api/v2/categories/products-electronics-networking/questions?language=ko` | 질문 슬러그·원문 목록 |
| `GET /api/v2/categories/products-electronics-networking/citations?language=ko` | 출처 유형 요약 |
| `GET /api/v2/questions/{slug}/results?language=ko&week=YYYY-MM-DD` | 10주치 AI 답변 원문·엔티티·인용 수집 |

## 디자인·모바일·검색 노출·안정성

- **디자인(`src/first.css`, `src/design.mjs`):** 건축 도면지(`#f4f1ea`) + 먹색(`#1e242b`) + 전파 청록(`#0f766e`) + 음영 주홍(`#c2410c`). 보라/파랑 그라데이션·이모지·유리 상자·빈말(`AI 기반`, `한눈에`, `인사이트`, `스마트한`) **0건**.
- **모바일 실측([`docs/phone-check.md`](docs/phone-check.md)):** `320×568`, `360×780`, `390×844`, `430×932`, `844×390`, `1440×900` 6개 폭 모두 가로 넘침 **`0px`**, 최소 터치 높이 **`44px` 이상**, `390×844` 첫 화면 안에 주 버튼 배치.
- **검색 노출(`src/meta.mjs`, `scripts/build.mjs`):** 홈 `/`, 집 구조 프리셋 `/w/*`, 질문 감사 `/q/*`, 공유기별 `/r/*` 총 **36개 정적 HTML 페이지**마다 고유 `<title>`, `<meta description>`, `canonical`, `og:image`(`scripts/make-og.py` 생성 1200×630 PNG)를 넣고 `noindex` 차단 없이 `sitemap.xml`을 생성합니다.
- **상태·오류 처리(`src/state.mjs`):** `?state=error`, `?state=empty`, `?state=slow`, `?state=stale`, `?state=loading` 화면을 각각 분리하고 `[다시 불러오기]` 단추를 제공합니다. 측정 검증·한계는 [`docs/measure-check.md`](docs/measure-check.md)에 정리했습니다.

## 로컬 실행 및 검증

```bash
# 1. API 키 설정 (저장소 커밋 금지)
export GENRANK_API_KEY=grk_your_key

# 2. 10주 실데이터 수집 (키가 없어도 저장된 스냅샷으로 빌드 가능)
node scripts/fetch.mjs

# 3. 정적 사이트 + 36종 OG PNG 생성
node scripts/build.mjs --prod

# 4. 키 누출 검사 + 단위 테스트 + 6개 뷰포트 모바일 실측
node scripts/check-keys.mjs
node --test tests/app.test.mjs
node scripts/phone-check.mjs
```

## AI 도구 사용 내역 (Disclosure)

- 기획·코드·테스트·문서 작성에 AI 코딩 에이전트(Antigravity)를 사용했으며, 실제 GenRank API v2 10주 수집, 단위 테스트 10건, 키 누출 검사, 6개 폭 Playwright 실측(`docs/phone-check.md`), `page-check`, 독립 시각 검수를 거쳐 검증했습니다.
- **런타임에는 생성형 AI 호출이 없습니다.** 모든 수치는 저장된 `data/genrank-snapshot.json`과 `src/physics.mjs` 물리식에서만 계산합니다.
