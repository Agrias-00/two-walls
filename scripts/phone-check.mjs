#!/usr/bin/env node
// Automated multi-viewport mobile geometry check & screenshot capture for two-walls.
// Generates docs/phone-check.md and 4 screenshots under docs/screenshots/.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DIST = join(ROOT, 'dist');
const SHOTS = join(ROOT, 'docs', 'screenshots');
mkdirSync(SHOTS, { recursive: true });

// Resolve Playwright from local install or basecamp node_modules/playwright-core
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  try {
    ({ chromium } = await import('playwright-core'));
  } catch {
    const pwUrl = new URL('../../../../../node_modules/playwright-core/index.mjs', import.meta.url).href;
    ({ chromium } = await import(pwUrl));
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.bin': 'application/octet-stream',
};

const server = createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = join(DIST, urlPath);
  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    filePath = join(filePath, 'index.html');
  }
  if (!existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
  res.end(readFileSync(filePath));
});

await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ headless: true });
const viewports = [
  { name: '320×568 (소형 폰)', width: 320, height: 568 },
  { name: '360×780 (안드로이드 기본)', width: 360, height: 780 },
  { name: '390×844 (iPhone 기본)', width: 390, height: 844 },
  { name: '430×932 (대형 폰)', width: 430, height: 932 },
  { name: '844×390 (가로 눕힘)', width: 844, height: 390 },
  { name: '1440×900 (데스크톱)', width: 1440, height: 900 },
];

const rows = [];
let failed = false;

try {
  for (const vp of viewports) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(250);

    const m = await page.evaluate(() => {
      const overflow = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
      const tableWraps = Array.from(document.querySelectorAll('.router-table-wrap'));
      const maxInnerOverflow = tableWraps.length
        ? Math.max(...tableWraps.map(w => Math.max(0, w.scrollWidth - w.clientWidth)))
        : 0;
      const h1 = document.querySelector('h1');
      const cta = document.getElementById('btn-wall-demo');
      const btns = Array.from(document.querySelectorAll('button, .preset-link')).filter(el => el.offsetParent !== null);
      const minBtnH = Math.min(...btns.map(b => b.getBoundingClientRect().height));
      const ctaRect = cta ? cta.getBoundingClientRect() : null;
      const h1Rect = h1 ? h1.getBoundingClientRect() : null;
      return {
        overflow,
        maxInnerOverflow,
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        h1Top: h1Rect ? Math.round(h1Rect.top) : -1,
        ctaBottom: ctaRect ? Math.round(ctaRect.bottom) : -1,
        ctaInFold: ctaRect ? ctaRect.bottom <= window.innerHeight : false,
        minBtnH: Math.round(minBtnH),
      };
    });

    if (m.overflow > 0 || m.minBtnH < 44) failed = true;
    if (vp.width <= 430 && m.maxInnerOverflow > 0) failed = true;
    if (vp.width === 390 && !m.ctaInFold) failed = true;

    rows.push({ ...vp, ...m });

    if (vp.width === 390 && vp.height === 844) {
      await page.screenshot({ path: join(SHOTS, 'mobile-home.png'), fullPage: false });
      await page.click('#btn-wall-demo');
      await page.waitForTimeout(1450);
      const logVisible = await page.isVisible('#demo-log');
      if (!logVisible) failed = true;
      await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
      await page.screenshot({ path: join(SHOTS, 'mobile-wall-drop.png'), fullPage: false });

      await page.click('#btn-walk-sample');
      await page.click('#btn-return-demo');
      await page.waitForTimeout(250);
      await page.evaluate(() => {
        document.getElementById('walk-result')?.scrollIntoView({ behavior: 'instant', block: 'start' });
        window.scrollBy({ top: -64, behavior: 'instant' });
        const t = document.getElementById('toast');
        if (t) t.hidden = true;
      });
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(SHOTS, 'mobile-measure.png'), fullPage: false });
    }

    if (vp.width === 1440) {
      await page.screenshot({ path: join(SHOTS, 'desktop-home.png'), fullPage: false });
    }

    await ctx.close();
  }

  // Verify explicit ?state=error, empty, slow banners
  const stateCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const sp = await stateCtx.newPage();
  const stateResults = {};
  for (const s of ['error', 'empty', 'slow', 'stale']) {
    await sp.goto(`${baseUrl}/?state=${s}`, { waitUntil: 'networkidle' });
    await sp.locator(`[data-state-view="${s}"]`).waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    stateResults[s] = await sp.isVisible(`[data-state-view="${s}"]`);
    if (!stateResults[s]) failed = true;
  }
  await stateCtx.close();

  const md = [
    '# 모바일·데스크톱 화면 실측 보고서 (`docs/phone-check.md`)',
    '',
    '자동 검증 스크립트(`scripts/phone-check.mjs`)로 6개 뷰포트의 가로 넘침, 최소 터치 영역, 첫 화면 주요 단추 노출, `?state=` 오류·빈 결과·지연 배너를 실측했습니다.',
    '',
    '| 뷰포트 | 가로 넘침 | 표 내부 넘침 | `scrollWidth / innerWidth` | `H1` 상단 | 주 버튼 하단 | 첫 화면 안 | 최소 버튼 높이 |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
    ...rows.map(r => `| ${r.name} | ${r.overflow}px | ${r.maxInnerOverflow}px | ${r.scrollWidth} / ${r.innerWidth} | ${r.h1Top}px | ${r.ctaBottom}px | ${r.ctaInFold ? 'O' : '-'} | ${r.minBtnH}px |`),
    '',
    '## 상태 화면(`src/state.mjs`) 검증',
    '',
    ...Object.entries(stateResults).map(([k, ok]) => `- \`?state=${k}\`: ${ok ? '표시 확인 (PASS)' : '누락 (FAIL)'}`),
    '',
    '## 캡처 파일',
    '',
    '- `docs/screenshots/mobile-home.png` (`390×844` 첫 화면)',
    '- `docs/screenshots/mobile-wall-drop.png` (`390×844` `[벽 2개 건너서 들어 보기]` 실행 직후)',
    '- `docs/screenshots/mobile-measure.png` (`390×844` 32평 아파트 거실→안방 진단)',
    '- `docs/screenshots/desktop-home.png` (`1440×900` 데스크톱 2열)',
    '',
  ].join('\n');

  writeFileSync(join(ROOT, 'docs', 'phone-check.md'), md);
  console.log(md);

  if (failed) {
    console.error('phone-check FAILED one or more assertions');
    process.exit(1);
  }
} finally {
  await browser.close();
  server.close();
}
