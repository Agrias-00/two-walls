#!/usr/bin/env node
// Static site generator for 벽 두 개 건너면 (two-walls).
// Emits full semantic Korean SSR HTML for /, /w/{preset}/, /q/{slug}/, /r/{slug}/,
// unique <title>, <meta description>, canonical, per-route og:image PNGs,
// probe-1k.bin + probe-256k.bin for live Wi-Fi walk measurement, robots.txt, and sitemap.xml.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { analyzeSnapshot } from '../src/finding.mjs';
import { simulateHouse } from '../src/physics.mjs';
import { renderBlueprintSvg, renderVerdictPill, escapeHtml } from '../src/design.mjs';
import {
  DEFAULT_BASE_URL,
  getHomeMeta,
  getWallPresetMeta,
  getQuestionMeta,
  getRouterMeta,
} from '../src/meta.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DIST = join(ROOT, 'dist');
const SNAPSHOT_PATH = join(ROOT, 'data', 'genrank-snapshot.json');
const OFFICIAL_PATH = join(ROOT, 'data', 'official-routers.json');
const BASE_URL = (process.env.SITE_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, '');
const isProd = !process.argv.includes('--dev');

if (!existsSync(SNAPSHOT_PATH)) {
  if (isProd) {
    console.error('Missing data/genrank-snapshot.json — run npm run fetch first.');
    process.exit(1);
  }
}

const snapshot = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8'));
const officialData = JSON.parse(readFileSync(OFFICIAL_PATH, 'utf8'));
const finding = analyzeSnapshot(snapshot, officialData);
const periodLabel = `${finding.meta.periodStart} ~ ${finding.meta.periodEnd}`;

const WALL_PRESETS = [
  {
    id: 'wall-1',
    label: '벽 1개 (원룸·오픈형)',
    walls: 1,
    material: 'concrete',
    ispMbps: 500,
    cat5WallJack: false,
    clientGen: 7,
    routerSlug: 'iptime-be3600plus',
    summary: '벽 1개 구조에서 듀얼밴드 Wi-Fi 7(6GHz 미지원)과 트라이밴드 모델의 차이를 비교합니다.',
  },
  {
    id: 'wall-2',
    label: '벽 2개 (32평 아파트)',
    walls: 2,
    material: 'concrete',
    ispMbps: 500,
    cat5WallJack: false,
    clientGen: 7,
    routerSlug: 'iptime-be3600plus',
    summary: '18cm 철근콘크리트 벽 2개 뒤 안방에서 AI 추천 공유기·증폭기가 몇 Mbps를 남기는지 확인합니다.',
  },
  {
    id: 'wall-3',
    label: '벽 3개 (구축 확장·끝방)',
    walls: 3,
    material: 'concrete',
    ispMbps: 500,
    cat5WallJack: false,
    clientGen: 7,
    routerSlug: 'tp-link-be550',
    summary: '끝방까지 벽 3개를 통과하면 6GHz가 끊어집니다. 1대 교체 vs 2노드 메시 차이를 봅니다.',
  },
  {
    id: 'cat5-100m',
    label: 'Cat.5 단자함 (100Mbps 병목)',
    walls: 2,
    material: 'concrete',
    ispMbps: 500,
    cat5WallJack: true,
    clientGen: 7,
    routerSlug: 'be7200m',
    summary: '벽 단자함이 100Mbps면 18만 원대 BE7200M을 사도 거실부터 94 Mbps에 막힙니다.',
  },
];

// Merge official specs with GenRank rankings (preserve GenRank slugs & rank!)
const rankBySlug = new Map((snapshot.rankings || []).map(r => [r.slug, r]));
const routers = officialData.routers.map(spec => {
  const ranked = rankBySlug.get(spec.slug);
  const prevRank = snapshot.prev_rankings?.[spec.slug] ?? null;
  return {
    ...spec,
    genrankRank: ranked?.rank ?? null,
    prevRank,
    delta: ranked?.rank != null && typeof prevRank === 'number' ? prevRank - ranked.rank : null,
    genrankUrl: ranked?.genrank_url || `https://www.genrank.com/ko-kr/e/${encodeURIComponent(spec.slug)}`,
  };
}).sort((a, b) => (a.genrankRank ?? 999) - (b.genrankRank ?? 999));

// Rebuild dist cleanly
rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(DIST, 'src'), { recursive: true });
mkdirSync(join(DIST, 'data'), { recursive: true });
mkdirSync(join(DIST, 'og'), { recursive: true });

// Copy runtime ES modules + CSS (0 bundler, directly auditable!)
for (const file of ['app.mjs', 'design.mjs', 'finding.mjs', 'measure.mjs', 'meta.mjs', 'physics.mjs', 'plan.mjs', 'state.mjs', 'first.css']) {
  copyFileSync(join(ROOT, 'src', file), join(DIST, 'src', file));
}

// Write compact client app-data.json (keeps browser payload lean while preserving every finding & router)
writeFileSync(join(DIST, 'data', 'app-data.json'), JSON.stringify({
  finding,
  routers,
  wallPresets: WALL_PRESETS,
  specSources: officialData.sources,
}));

// Deterministic same-origin probe files for live Wi-Fi walk tests (never external CORS!)
const probe1k = Buffer.alloc(1024, 0x57);
const probe256k = Buffer.alloc(262144);
for (let i = 0; i < probe256k.length; i += 1) probe256k[i] = (i * 31 + 17) & 0xff;
writeFileSync(join(DIST, 'probe-1k.bin'), probe1k);
writeFileSync(join(DIST, 'probe-256k.bin'), probe256k);

// Shared HTML fragments
function renderFindingsHtml(basePrefix) {
  const { meta, stats, quotes, perQuestion } = finding;
  const qRows = perQuestion.filter(q => q.answers > 0).map(q => `
    <tr>
      <td><a href="${basePrefix}/q/${encodeURIComponent(q.slug)}/" class="router-name-link">${escapeHtml(q.text)}</a>
        <span class="router-sub"><a href="${q.url}" target="_blank" rel="noopener noreferrer">GenRank 질문 원문</a> · ${periodLabel}</span>
      </td>
      <td class="mono">${q.answers}건</td>
      <td class="mono">${q.mentionsConcreteWall}건</td>
      <td class="mono">${q.warns6GHzWall}건</td>
      <td class="mono">${q.mentionsWallJack}건</td>
    </tr>
  `).join('');

  return `
    <section class="section" id="findings">
      <div class="section-head">
        <h2>${meta.weeksCount}주 AI 답변 ${meta.coreAnswers}건에서 드러난 빈틈</h2>
        <span class="period-tag">측정 기간 ${periodLabel} · <a href="${meta.categoryUrl}" target="_blank" rel="noopener noreferrer">출처: GenRank.com</a></span>
      </div>
      <div class="sheet">
        <ul class="finding-list">
          <li class="finding-row">
            <span class="finding-metric">${stats.dualBandOmitted} / ${stats.dualBandMentions}건 (${stats.dualBandOmittedPct}%)</span>
            <p class="finding-copy"><strong>6GHz 없는 Wi-Fi 7을 권하면서 그 사실을 말하지 않음.</strong> BE3600plus·BE5100M·BE7200M·Archer BE230은 듀얼밴드(2.4+5GHz) 모델입니다.</p>
            ${quotes.dualBandOmit ? `<p class="quote-box">“${escapeHtml(quotes.dualBandOmit.excerpt)}” <span class="finding-cite">(${quotes.dualBandOmit.week}, <a href="${quotes.dualBandOmit.url}" target="_blank" rel="noopener noreferrer">GenRank 질문 보기</a>)</span></p>` : ''}
          </li>
          <li class="finding-row">
            <span class="finding-metric">${stats.warns6GHzWall} / ${stats.mentions6GHz}건 (${100 - stats.ghz6WallSilentPct}%)</span>
            <p class="finding-copy"><strong>6GHz를 꺼낸 답변 중 벽 감쇠를 경고한 비율.</strong> 철근콘크리트 벽 언급은 전체 ${meta.coreAnswers}건 중 ${stats.mentionsConcreteWall}건(${stats.mentionsConcreteWallPct}%)뿐입니다.</p>
            ${quotes.ghz6WallWarn ? `<p class="quote-box">“${escapeHtml(quotes.ghz6WallWarn.excerpt)}” <span class="finding-cite">(${quotes.ghz6WallWarn.week}, <a href="${quotes.ghz6WallWarn.url}" target="_blank" rel="noopener noreferrer">GenRank 질문 보기</a>)</span></p>` : ''}
          </li>
          <li class="finding-row">
            <span class="finding-metric">${stats.warnsHalfDrop} / ${stats.repeaterAnswers}건 (${100 - stats.repeaterHalfSilentPct}%)</span>
            <p class="finding-copy"><strong>증폭기 추천 답변 중 반이중 속도 반감을 경고한 비율.</strong> 중간 복도 배치를 언급한 답변은 ${stats.warnsMidpoint}건이었습니다.</p>
            ${quotes.repeaterNoHalf ? `<p class="quote-box">“${escapeHtml(quotes.repeaterNoHalf.excerpt)}” <span class="finding-cite">(${quotes.repeaterNoHalf.week}, <a href="${quotes.repeaterNoHalf.url}" target="_blank" rel="noopener noreferrer">GenRank 질문 보기</a>)</span></p>` : ''}
          </li>
          <li class="finding-row">
            <span class="finding-metric teal">${stats.mentionsWallJack} / ${meta.coreAnswers}건 (${stats.mentionsWallJackPct}%)</span>
            <p class="finding-copy"><strong>속도 숫자(${stats.mentionsSpeed}건)는 자주 말하지만 단자함·Cat.5(100Mbps 병목) 확인은 드묾.</strong> 국내 미정발 해외 모델(eero) 추천도 ${stats.eeroMentions}건 섞였습니다.</p>
            ${quotes.eeroLeak ? `<p class="quote-box">“${escapeHtml(quotes.eeroLeak.excerpt)}” <span class="finding-cite">(${quotes.eeroLeak.week}, <a href="${quotes.eeroLeak.url}" target="_blank" rel="noopener noreferrer">GenRank 질문 보기</a>)</span></p>` : ''}
          </li>
        </ul>
        <div class="router-table-wrap" style="margin-top:12px">
          <table class="router-table">
            <thead>
              <tr>
                <th>질문별 감사 (${periodLabel})</th>
                <th>답변</th>
                <th>콘크리트</th>
                <th>6GHz 벽경고</th>
                <th>단자함·선</th>
              </tr>
            </thead>
            <tbody>${qRows}</tbody>
          </table>
        </div>
      </div>
    </section>
  `;
}

function renderRouterTableHtml(basePrefix, config) {
  const rows = routers.map(r => {
    const sim = simulateHouse({ ...config, routerSpec: r });
    const deltaText = typeof r.delta === 'number' && r.delta !== 0
      ? (r.delta > 0 ? `<span class="delta-up">▲${r.delta}</span>` : `<span class="delta-down">▼${Math.abs(r.delta)}</span>`)
      : '';
    return `
      <tr data-router-slug="${escapeHtml(r.slug)}">
        <td>
          <a href="${basePrefix}/r/${encodeURIComponent(r.slug)}/" class="router-name-link">${r.genrankRank ? `${r.genrankRank}. ` : ''}${escapeHtml(r.name)}</a> ${deltaText}
          <span class="router-sub">${escapeHtml(r.specNote)} · <a href="${r.genrankUrl}" target="_blank" rel="noopener noreferrer">GenRank</a> · <a href="${r.specUrl}" target="_blank" rel="noopener noreferrer">제조사</a></span>
        </td>
        <td class="mono" data-col="bedroom">${sim.bedroomMbps} Mbps (-${sim.dropPct}%)</td>
        <td data-col="verdict">${renderVerdictPill(sim.verdict)}</td>
      </tr>
    `;
  }).join('');

  return `
    <section class="section" id="catalog">
      <div class="section-head">
        <h2>GenRank 추천 공유기·증폭기 ${routers.length}종 벽 통과 비교</h2>
        <span class="period-tag">최신 주 ${finding.meta.latestWeekStart} · <a href="${finding.meta.categoryUrl}" target="_blank" rel="noopener noreferrer">출처: GenRank.com</a></span>
      </div>
      <div class="sheet router-table-wrap">
        <table class="router-table">
          <thead>
            <tr>
              <th>모델 (순위·제조사 공식 스펙·원본 링크)</th>
              <th>안방 예상 속도</th>
              <th>집 구조 판정</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </section>
  `;
}

function renderShell({ meta, basePrefix, initialConfig, heading, hookHtml, bodyExtra = '', activePresetId = null }) {
  const spec = routers.find(r => r.slug === initialConfig.routerSlug) || routers[0];
  const sim = simulateHouse({ ...initialConfig, routerSpec: spec });
  const presetsHtml = WALL_PRESETS.map(p => `
    <a href="${basePrefix}/w/${p.id}/" class="preset-link"${activePresetId === p.id ? ' aria-current="page"' : ''}>${escapeHtml(p.label)}</a>
  `).join('');

  const bootPayload = JSON.stringify({
    basePrefix,
    initialConfig,
    initialSpec: spec,
  }).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(meta.title)}</title>
  <meta name="description" content="${escapeHtml(meta.description)}" />
  <link rel="canonical" href="${escapeHtml(meta.canonical)}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(meta.ogTitle)}" />
  <meta property="og:description" content="${escapeHtml(meta.ogDescription)}" />
  <meta property="og:image" content="${escapeHtml(meta.ogImage)}" />
  <link rel="stylesheet" href="${basePrefix}/src/first.css" />
</head>
<body>
  <header class="topbar">
    <div class="wrap topbar-inner">
      <a href="${basePrefix}/" class="brand"><span class="brand-mark" aria-hidden="true"></span>벽 두 개 건너면</a>
      <div class="topbar-meta">
        <span>출처: GenRank.com</span>
        <button type="button" id="mute-btn" class="mute-btn" aria-pressed="false">소리 켜짐</button>
      </div>
    </div>
  </header>

  <main class="wrap">
    <div id="state-mount"></div>

    <div class="hero-grid">
      <div>
        <div class="hero-head">
          <p class="eyebrow">측정 기간 ${periodLabel} · ITU-R P.2040-3 벽 감쇠 모델</p>
          <h1>${escapeHtml(heading)}</h1>
          <p class="hook">${hookHtml}</p>
        </div>

        <div class="sheet" style="margin-top:10px">
          <div class="blueprint-frame">
            <div id="blueprint-canvas">${renderBlueprintSvg(sim, { step: 2, showDetail: true })}</div>
            <div class="blueprint-caption" id="blueprint-caption">
              <span><strong>${escapeHtml(sim.spec.name)}</strong> · 거실 <strong class="mono">${sim.livingMbps} Mbps</strong> → 안방 <strong class="mono">${sim.bedroomMbps} Mbps</strong> (-${sim.dropPct}%)</span>
              ${renderVerdictPill(sim.verdict)}
            </div>
          </div>

          <div class="band-strip" id="band-strip">
            <div class="band-cell ${!sim.bands.b6.supported ? 'is-off' : sim.bands.b6.status === '원활' ? 'is-good' : 'is-bad'}"><span>6GHz</span><strong>${sim.bands.b6.supported ? `${sim.bands.b6.mbps}M · ${sim.bands.b6.status}` : '미지원'}</strong></div>
            <div class="band-cell ${sim.bands.b5.status === '원활' ? 'is-good' : 'is-bad'}"><span>5GHz</span><strong>${sim.bands.b5.mbps}M · ${sim.bands.b5.status}</strong></div>
            <div class="band-cell ${sim.bands.b24.status === '원활' ? 'is-good' : 'is-bad'}"><span>2.4GHz</span><strong>${sim.bands.b24.mbps}M · ${sim.bands.b24.status}</strong></div>
          </div>

          <div class="cta-row">
            <button type="button" id="btn-wall-demo" class="btn-primary">벽 ${sim.walls}개 건너서 들어 보기</button>
            <button type="button" id="btn-walk-sample" class="btn-teal">32평 아파트 실측 보기</button>
          </div>

          <div id="demo-log" class="demo-log" hidden></div>

          <div class="preset-nav" aria-label="집 구조 프리셋">${presetsHtml}</div>
        </div>
      </div>

      <aside class="sheet" aria-label="우리 집 조건 바꾸기">
        <div class="section-head" style="margin-bottom:10px">
          <h2 style="font-size:17px">우리 집 조건 맞추기</h2>
          <span class="period-tag"><a href="${spec.genrankUrl}" target="_blank" rel="noopener noreferrer">GenRank 원본</a></span>
        </div>

        <div class="control-grid">
          <div class="field" style="grid-column:1 / -1">
            <label for="cfg-router">공유기·증폭기 선택</label>
            <select id="cfg-router">
              ${routers.map(r => `<option value="${escapeHtml(r.slug)}"${r.slug === spec.slug ? ' selected' : ''}>${r.genrankRank ? `${r.genrankRank}위 · ` : ''}${escapeHtml(r.name)} (${r.has6GHz ? '6GHz' : '6GHz 없음'}${r.krOfficial ? '' : ' · 미정발'})</option>`).join('')}
            </select>
          </div>

          <div class="field">
            <span class="field-label">거실→안방 벽 개수</span>
            <div class="seg-group" role="group" aria-label="벽 개수">
              ${[0, 1, 2, 3].map(n => `<button type="button" class="seg-btn" data-wall="${n}" aria-pressed="${initialConfig.walls === n}">${n}개</button>`).join('')}
            </div>
          </div>

          <div class="field">
            <span class="field-label">벽 재질</span>
            <div class="seg-group" role="group" aria-label="벽 재질">
              <button type="button" class="seg-btn" data-mat="concrete" aria-pressed="${initialConfig.material === 'concrete'}">콘크리트</button>
              <button type="button" class="seg-btn" data-mat="brick" aria-pressed="${initialConfig.material === 'brick'}">벽돌</button>
              <button type="button" class="seg-btn" data-mat="drywall" aria-pressed="${initialConfig.material === 'drywall'}">석고벽</button>
            </div>
          </div>

          <div class="field">
            <label for="cfg-isp">인터넷 요금제</label>
            <select id="cfg-isp">
              ${[100, 500, 1000, 2500].map(v => `<option value="${v}"${initialConfig.ispMbps === v ? ' selected' : ''}>${v >= 1000 ? `${v / 1000}Gbps` : `${v}Mbps`}</option>`).join('')}
            </select>
          </div>

          <div class="field">
            <label for="cfg-client">내 폰·노트북 규격</label>
            <select id="cfg-client">
              <option value="7"${initialConfig.clientGen === 7 ? ' selected' : ''}>Wi-Fi 7 (최신폰)</option>
              <option value="6.5"${initialConfig.clientGen === 6.5 ? ' selected' : ''}>Wi-Fi 6E (6GHz 지원)</option>
              <option value="6"${initialConfig.clientGen === 6 ? ' selected' : ''}>Wi-Fi 6 (6GHz 없음)</option>
            </select>
          </div>
        </div>

        <label class="check-row" style="margin-top:8px">
          <input type="checkbox" id="cfg-cat5"${initialConfig.cat5WallJack ? ' checked' : ''} />
          <span>구축 벽 단자함·Cat.5 (100Mbps 제한 있음)</span>
        </label>

        <div id="verdict-detail" style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--line);font-size:14px">
          <p style="margin:0 0 4px"><strong>${escapeHtml(sim.verdict.label)}</strong> — ${escapeHtml(sim.verdict.reason)}</p>
          <p style="margin:0;color:var(--muted)">할 일: ${escapeHtml(sim.verdict.action)}</p>
        </div>
      </aside>
    </div>

    ${bodyExtra}

    <section class="section" id="walk">
      <div class="section-head">
        <h2>우리 집 거실 → 안방 직접 재 보기</h2>
        <span class="period-tag">외부 전송 없음 · 같은 출처 측정 파일 사용</span>
      </div>
      <div class="sheet">
        <p style="margin:0 0 10px;font-size:14px;color:var(--muted)">휴대폰을 들고 거실 공유기 2m 앞에서 1번, 안방 침대 위에서 1번 누르세요. 두 지점의 속도 감소율로 단자함 100Mbps 병목인지 콘크리트 벽 감쇠인지 구분합니다.</p>
        <div class="walk-steps">
          <button type="button" id="btn-measure-living" class="btn-teal">1단계 · 거실(2m 앞) 재기</button>
          <button type="button" id="btn-measure-bedroom" class="btn-outline-teal">2단계 · 안방 침대 재기</button>
        </div>
        <div id="walk-result" class="walk-result" hidden></div>

        <div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--line)">
          <div class="field">
            <label for="install-date">새 공유기 받는 날 (7일 반품 마감 하루 전 알림 .ics)</label>
            <input type="date" id="install-date" value="2027-01-05" />
          </div>
          <div class="action-bar">
            <button type="button" id="btn-save-baseline" class="btn-secondary">기준값 저장</button>
            <button type="button" id="btn-download-ics" class="btn-secondary">반품 알림(.ics)</button>
            <button type="button" id="btn-download-png" class="btn-secondary">도면 PNG 저장</button>
            <button type="button" id="btn-copy-link" class="btn-secondary">링크 복사</button>
            <button type="button" id="btn-copy-check" class="btn-secondary">단자함 확인 문구</button>
          </div>
          <p id="saved-plan-status" style="margin:8px 0 0;font-size:12px;color:var(--muted)"></p>
        </div>
      </div>
    </section>

    <section class="section" id="paste">
      <div class="section-head">
        <h2>AI에게 받은 공유기 답변 붙여 넣어 판독</h2>
        <span class="period-tag">브라우저 안에서만 처리 · 서버 전송 없음</span>
      </div>
      <div class="sheet">
        <div class="field">
          <label for="paste-input">ChatGPT·Gemini·네이버 AI 답변 원문을 붙여 넣으세요</label>
          <textarea id="paste-input" placeholder="예: 가성비 Wi-Fi 7 공유기로 ipTIME BE3600plus, 넓은 집은 TP-Link Deco BE63, 안방 확장에는 RE305를 추천합니다."></textarea>
        </div>
        <div style="margin-top:8px">
          <button type="button" id="btn-parse-paste" class="btn-secondary">내 집 벽 기준으로 판정</button>
        </div>
        <div id="paste-output" style="margin-top:10px;font-size:14px"></div>
      </div>
    </section>

    ${renderFindingsHtml(basePrefix)}
    ${renderRouterTableHtml(basePrefix, initialConfig)}
  </main>

  <footer>
    <div class="wrap">
      <p><strong>출처: GenRank.com</strong> (API v2 · 측정 기간 ${periodLabel} · ${finding.meta.weeksCount}주 ${finding.meta.totalAnswers}건 응답) · <a href="${finding.meta.categoryUrl}" target="_blank" rel="noopener noreferrer">카테고리 원본</a></p>
      <p>벽 감쇠 수치는 ITU-R P.2040-3(철근콘크리트·벽돌·석고벽) 근사치이며 실제 아파트 구조·이웃 간섭에 따라 달라질 수 있습니다. 제품 6GHz·유선 포트·정발 여부는 각 제조사 공식 사양 기준입니다.</p>
      <p>오류·빈 결과·지연 화면 확인: <a href="${basePrefix}/?state=error">오류 상태</a> · <a href="${basePrefix}/?state=empty">빈 결과</a> · <a href="${basePrefix}/?state=slow">응답 지연</a> · <a href="${basePrefix}/?state=stale">이전 주 자료</a></p>
    </div>
  </footer>

  <div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
  <script>window.__TWO_WALLS_BOOT__ = ${bootPayload};</script>
  <script type="module" src="${basePrefix}/src/app.mjs"></script>
</body>
</html>
`;
}

const sitemapUrls = [];
const ogManifest = [];

// 1. Home page (/)
const homeMeta = getHomeMeta(finding, BASE_URL);
const homeConfig = { walls: 2, material: 'concrete', distanceM: 11, ispMbps: 500, cat5WallJack: false, clientGen: 7, routerSlug: 'iptime-be3600plus' };
const homeHtml = renderShell({
  meta: homeMeta,
  basePrefix: '.',
  initialConfig: homeConfig,
  activePresetId: 'wall-2',
  heading: '벽 두 개 건너면',
  hookHtml: `AI가 권한 <strong>Wi-Fi 7 공유기</strong>, 안방 침대에서 몇 Mbps가 남을까요? 10주 답변 ${finding.meta.coreAnswers}건 중 듀얼밴드 추천 ${finding.stats.dualBandOmitted}건(${finding.stats.dualBandOmittedPct}%)이 <strong>6GHz 없음</strong>을 말하지 않았습니다.`,
});
writeFileSync(join(DIST, 'index.html'), homeHtml);
sitemapUrls.push(homeMeta.canonical);
ogManifest.push({
  out: join(DIST, 'og', 'home.png'),
  eyebrow: `벽 두 개 건너면 · ${periodLabel}`,
  title: 'AI가 권한 Wi-Fi 7, 안방 침대에서 몇 Mbps 남을까',
  stat: `6GHz 없음 미언급 ${finding.stats.dualBandOmitted}/${finding.stats.dualBandMentions}건 · 출처: GenRank.com`,
  walls: 2,
  accent: '#c2410c',
});

// 2. Wall preset pages (/w/{id}/)
for (const p of WALL_PRESETS) {
  const dir = join(DIST, 'w', p.id);
  mkdirSync(dir, { recursive: true });
  const meta = getWallPresetMeta(p, finding, BASE_URL);
  const cfg = { walls: p.walls, material: p.material, distanceM: 11, ispMbps: p.ispMbps, cat5WallJack: p.cat5WallJack, clientGen: p.clientGen, routerSlug: p.routerSlug };
  const sim = simulateHouse({ ...cfg, routerSpec: routers.find(r => r.slug === p.routerSlug) || routers[0] });
  writeFileSync(join(dir, 'index.html'), renderShell({
    meta,
    basePrefix: '../..',
    initialConfig: cfg,
    activePresetId: p.id,
    heading: p.label,
    hookHtml: `${escapeHtml(p.summary)} (현재 기준 예상 안방 속도 <strong>${sim.bedroomMbps} Mbps</strong>)`,
  }));
  sitemapUrls.push(meta.canonical);
  ogManifest.push({
    out: join(DIST, 'og', `w-${p.id}.png`),
    eyebrow: `집 구조 프리셋 · ${periodLabel}`,
    title: p.label,
    stat: `안방 예상 ${sim.bedroomMbps} Mbps (-${sim.dropPct}%) · ${sim.verdict.label}`,
    walls: p.walls,
    accent: p.cat5WallJack || p.walls >= 2 ? '#c2410c' : '#0f766e',
  });
}

// 3. Question audit pages (/q/{slug}/) — only questions with real answers
for (const q of finding.perQuestion.filter(x => x.answers > 0)) {
  const dir = join(DIST, 'q', q.slug);
  mkdirSync(dir, { recursive: true });
  const meta = getQuestionMeta(q, finding, BASE_URL);
  const bodyExtra = `
    <section class="section">
      <div class="section-head">
        <h2>이 질문에서 AI가 빠뜨린 조건</h2>
        <span class="period-tag"><a href="${q.url}" target="_blank" rel="noopener noreferrer">GenRank 질문 원문 보기</a></span>
      </div>
      <div class="sheet">
        <p style="margin:0;font-size:15px">측정 기간 <strong>${periodLabel}</strong> 동안 <strong>${q.answers}건</strong>의 답변 중 철근콘크리트 벽 언급은 <strong>${q.mentionsConcreteWall}건</strong>, 6GHz 벽 감쇠 경고는 <strong>${q.warns6GHzWall}건</strong>, 단자함·Cat.5 확인 언급은 <strong>${q.mentionsWallJack}건</strong>이었습니다.</p>
      </div>
    </section>
  `;
  writeFileSync(join(dir, 'index.html'), renderShell({
    meta,
    basePrefix: '../..',
    initialConfig: homeConfig,
    heading: `“${q.text}”`,
    hookHtml: `GenRank.com 답변 <strong>${q.answers}건</strong>을 벽 감쇠 기준으로 다시 읽었습니다. <a href="${q.url}" target="_blank" rel="noopener noreferrer">원본 질문 열기</a>`,
    bodyExtra,
  }));
  sitemapUrls.push(meta.canonical);
  ogManifest.push({
    out: join(DIST, 'og', `q-${q.slug}.png`),
    eyebrow: `질문 감사 (${q.answers}건) · ${periodLabel}`,
    title: q.text,
    stat: `콘크리트 ${q.mentionsConcreteWall}건 · 6GHz 경고 ${q.warns6GHzWall}건 · 단자함 ${q.mentionsWallJack}건`,
    walls: 2,
    accent: '#0f766e',
  });
}

// 4. Router pages (/r/{slug}/)
for (const r of routers) {
  const dir = join(DIST, 'r', r.slug);
  mkdirSync(dir, { recursive: true });
  const cfg = { ...homeConfig, routerSlug: r.slug };
  const sim = simulateHouse({ ...cfg, routerSpec: r });
  const meta = getRouterMeta(r, sim, finding, BASE_URL);
  const bodyExtra = `
    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(r.name)} 공식 사양 & 벽 통과 요약</h2>
        <span class="period-tag"><a href="${r.genrankUrl}" target="_blank" rel="noopener noreferrer">GenRank 페이지</a> · <a href="${r.specUrl}" target="_blank" rel="noopener noreferrer">제조사 공식</a></span>
      </div>
      <div class="sheet">
        <p style="margin:0 0 6px"><strong>사양:</strong> ${escapeHtml(r.specNote)} (유선 WAN 최대 ${r.wanMbps}Mbps, 6GHz ${r.has6GHz ? '지원' : '미지원'}, 국내 정발 ${r.krOfficial ? 'O' : '미정발'})</p>
        <p style="margin:0"><strong>벽 2개 판정:</strong> ${renderVerdictPill(sim.verdict)} ${escapeHtml(sim.verdict.reason)}</p>
      </div>
    </section>
  `;
  writeFileSync(join(dir, 'index.html'), renderShell({
    meta,
    basePrefix: '../..',
    initialConfig: cfg,
    heading: r.name,
    hookHtml: `${escapeHtml(r.specNote)} · 철근콘크리트 벽 2개 뒤 예상 <strong>${sim.bedroomMbps} Mbps (-${sim.dropPct}%)</strong> · <a href="${r.genrankUrl}" target="_blank" rel="noopener noreferrer">GenRank 원본 보기</a>`,
    bodyExtra,
  }));
  sitemapUrls.push(meta.canonical);
  const bad = sim.bedroomMbps < 50 || sim.verdict.code === 'cap_100m' || sim.verdict.code === 'overseas';
  ogManifest.push({
    out: join(DIST, 'og', `r-${r.slug}.png`),
    eyebrow: `${r.genrankRank ? `GenRank ${r.genrankRank}위 · ` : ''}${periodLabel}`,
    title: r.name,
    stat: `벽 2개 뒤 ${sim.bedroomMbps} Mbps (-${sim.dropPct}%) · ${sim.verdict.label}`,
    walls: 2,
    accent: bad ? '#c2410c' : '#0f766e',
  });
}

// 5. 404.html, robots.txt, sitemap.xml
writeFileSync(join(DIST, '404.html'), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>페이지를 찾을 수 없습니다 | 벽 두 개 건너면</title><link rel="stylesheet" href="${BASE_URL}/src/first.css"></head><body><main class="wrap" style="padding:48px 16px"><h1>페이지를 찾을 수 없습니다</h1><p>요청한 공유기나 벽 구조 주소가 없습니다.</p><p><a href="${BASE_URL}/" class="btn-primary">첫 화면으로 돌아가기</a></p></main></body></html>`);
writeFileSync(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${BASE_URL}/sitemap.xml\n`);
writeFileSync(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls.map(u => `  <url><loc>${escapeHtml(u)}</loc></url>`).join('\n')}\n</urlset>\n`);

// 6. Generate per-route OG PNGs via Python Pillow
const manifestPath = join(DIST, 'og-manifest.json');
writeFileSync(manifestPath, JSON.stringify(ogManifest));
execFileSync('python3', [join(ROOT, 'scripts', 'make-og.py'), manifestPath], { stdio: 'inherit' });
rmSync(manifestPath, { force: true });

// 7. Quick anti-slop & SEO self-gate
const banned = ['AI 기반', '한눈에', '인사이트', '스마트한'];
const homeCheck = readFileSync(join(DIST, 'index.html'), 'utf8');
for (const w of banned) {
  if (homeCheck.includes(w)) {
    console.error(`BANNED COPY FOUND in dist/index.html: ${w}`);
    process.exit(1);
  }
}
if (!homeCheck.includes('출처: GenRank.com') || /noindex/i.test(homeCheck)) {
  console.error('Attribution or indexing gate failed.');
  process.exit(1);
}
if (/\bundefined\b|\bNaN\b/.test(homeCheck.replace(/<script[\s\S]*?<\/script>/g, ''))) {
  console.error('FOUND literal undefined or NaN in rendered dist/index.html!');
  process.exit(1);
}

console.log(`Built ${sitemapUrls.length} unique static pages into ${DIST}`);
