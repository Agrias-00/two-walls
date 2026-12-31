#!/usr/bin/env node
// Build-time GenRank.com API v2 fetcher for two-walls (벽 두 개 건너면).
// Keeps GENRANK_API_KEY strictly on the server/local build machine.
// Respects ETag / If-None-Match (gitignored data/etag-cache.json), X-GenRank-Stale,
// polite rate pacing, and 429 Retry-After backoff.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DATA_DIR = join(ROOT, 'data');
const SNAPSHOT_PATH = join(DATA_DIR, 'genrank-snapshot.json');
const CACHE_PATH = join(DATA_DIR, 'etag-cache.json');
const CATEGORY = 'products-electronics-networking';
const BASE = 'https://www.genrank.com/api/v2';

const TARGET_SLUGS = [
  'budget-friendly-wi-fi-routers-ko',
  'wi-fi-routers-overall-ko',
  'electronics-networking-best-general',
  'mesh-wi-fi-systems-large-homes-ko',
  'gaming-routers',
];

const TARGET_WEEKS = [
  '2026-12-27',
  '2026-12-20',
  '2026-12-13',
  '2026-12-06',
  '2026-11-29',
  '2026-11-22',
  '2026-11-15',
  '2026-11-08',
  '2026-11-01',
  '2026-10-25',
];

function readApiKey() {
  if (process.env.GENRANK_API_KEY) return process.env.GENRANK_API_KEY.trim();
  const candidates = [
    join(ROOT, '.env'),
    join(homedir(), '.config', 'basecamp', 'genrank.env'),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, 'utf8');
    const m = raw.match(/GENRANK_API_KEY\s*=\s*(\S+)/);
    if (m?.[1]) return m[1].replace(/^["']|["']$/g, '').trim();
  }
  return '';
}

const force = process.argv.includes('--force');
const key = readApiKey();
if (!key) {
  if (existsSync(SNAPSHOT_PATH)) {
    console.log('No GENRANK_API_KEY found; keeping existing data/genrank-snapshot.json');
    process.exit(0);
  }
  console.error('GENRANK_API_KEY missing (set env var or ~/.config/basecamp/genrank.env)');
  process.exit(1);
}

mkdirSync(DATA_DIR, { recursive: true });
let cache = {};
if (!force && existsSync(CACHE_PATH)) {
  try { cache = JSON.parse(readFileSync(CACHE_PATH, 'utf8')); } catch { cache = {}; }
}

const sleep = ms => new Promise(ok => setTimeout(ok, ms));
let callsUsed = 0;
let rateLimitHits = 0;
let staleSeen = false;

async function apiGet(path) {
  const url = BASE + path;
  const headers = { Authorization: `Bearer ${key}`, Accept: 'application/json' };
  const cached = cache[path];
  if (cached?.etag && !force) headers['If-None-Match'] = cached.etag;

  for (let attempt = 0; attempt < 6; attempt++) {
    callsUsed += 1;
    const res = await fetch(url, { headers });
    if (res.headers.get('x-genrank-stale') === 'true') staleSeen = true;
    if (res.status === 304 && cached?.body) {
      await sleep(2050);
      return cached.body;
    }
    if (res.status === 404) {
      await sleep(2050);
      return null;
    }
    if (res.status === 429) {
      rateLimitHits += 1;
      const retry = Number(res.headers.get('retry-after') || 6);
      console.warn(`429 on ${path}, retrying in ${retry + 1}s...`);
      await sleep((retry + 1) * 1000);
      continue;
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} on ${path}`);
    }
    const body = await res.json();
    const etag = res.headers.get('etag');
    if (etag) cache[path] = { etag, body };
    await sleep(2050);
    return body;
  }
  throw new Error(`Exhausted retries on ${path}`);
}

const runsRes = await apiGet('/runs?language=ko&weeks=15');
const completedWeeks = [...new Set(
  (runsRes?.runs || [])
    .filter(r => r.status === 'completed')
    .map(r => r.week_start)
    .filter(Boolean)
)].sort().reverse();

const weeksToFetch = TARGET_WEEKS.filter(w => completedWeeks.includes(w));
const finalWeeks = weeksToFetch.length >= 6 ? weeksToFetch : completedWeeks.slice(0, 10);

console.log(`Completed weeks available: ${completedWeeks.length}; fetching: ${finalWeeks.join(', ')}`);

const categoryRes = await apiGet(`/categories/${CATEGORY}?language=ko`);
const rankingsRes = await apiGet(`/categories/${CATEGORY}/rankings?language=ko&limit=100`);
const questionsRes = await apiGet(`/categories/${CATEGORY}/questions?language=ko`);
const citationsRes = await apiGet(`/categories/${CATEGORY}/citations?language=ko`);

// Also fetch previous completed week rankings for week-over-week movers if supported
let prevWeekRankings = null;
const latestWeek = finalWeeks[0];
const prevWeek = finalWeeks[1];
if (prevWeek) {
  const pw = await apiGet(`/categories/${CATEGORY}/rankings?language=ko&limit=50&week=${prevWeek}`);
  if (pw?.rankings?.length || pw?.brands?.length) prevWeekRankings = pw;
}

const questionMetaMap = new Map();
for (const q of (questionsRes?.questions || [])) {
  questionMetaMap.set(q.slug, {
    slug: q.slug,
    text: q.text || '',
    url: `https://www.genrank.com/ko-kr/q/${q.slug}`,
  });
}

const slugList = TARGET_SLUGS.filter(s => questionMetaMap.has(s));
if (!slugList.length) {
  for (const q of (questionsRes?.questions || []).slice(0, 5)) slugList.push(q.slug);
}

const resultsByQuestion = {};
const modelsSeen = {};
let totalAnswers = 0;

for (const slug of slugList) {
  const qEntries = [];
  for (const week of finalWeeks) {
    // Only probe gaming-routers for latest 3 weeks to keep calls crisp
    if (slug === 'gaming-routers' && finalWeeks.indexOf(week) >= 3) continue;
    const d = await apiGet(`/questions/${slug}/results?language=ko&week=${week}`);
    const rs = d?.responses || [];
    if (!rs.length) continue;
    const weekStart = d?.meta?.week_start || d?.week_start || week;
    const weekEnd = d?.meta?.week_end || d?.week_end || '';
    const compactResponses = rs.map(r => {
      const modelId = r.model_id || r.model?.id || r.model || r.surface || r.provider || 'unknown';
      const modelName = r.model?.name || r.model_name || r.surface_name || String(modelId);
      const modelWeight = Number(r.model?.weight ?? r.weight ?? 1);
      modelsSeen[modelName] = (modelsSeen[modelName] || 0) + 1;
      totalAnswers += 1;
      return {
        model_id: String(modelId),
        model_name: modelName,
        weight: Number.isFinite(modelWeight) ? modelWeight : 1,
        response_text: String(r.response_text || r.text || ''),
        entities: (r.entities || []).map(e => ({
          name: e.name || '',
          slug: e.slug || '',
          position: e.position ?? e.rank ?? null,
        })),
        citations: (r.citations || []).slice(0, 12).map(c => ({
          domain: c.domain || '',
          type: c.type || 'other',
          url: c.url || '',
          title: (c.title || '').slice(0, 120),
        })),
      };
    });
    qEntries.push({
      week_start: weekStart,
      week_end: weekEnd,
      responses: compactResponses,
    });
    console.log(`  fetched ${slug} @ ${weekStart}: ${compactResponses.length} answers`);
  }
  resultsByQuestion[slug] = {
    ...(questionMetaMap.get(slug) || { slug, text: slug, url: `https://www.genrank.com/ko-kr/q/${slug}` }),
    weeks: qEntries,
  };
}

// Extract top rankings cleanly
const rawRanks = rankingsRes?.rankings || rankingsRes?.brands || [];
const prevRanks = prevWeekRankings?.rankings || prevWeekRankings?.brands || [];
const rankings = rawRanks.map((b, i) => ({
  rank: b.rank ?? i + 1,
  id: b.id || '',
  name: b.name || '',
  slug: b.slug || '',
  score: b.score ?? null,
  mentions: b.mentions ?? b.count ?? null,
  genrank_url: b.slug ? `https://www.genrank.com/ko-kr/e/${encodeURIComponent(b.slug)}` : `https://www.genrank.com/ko-kr/c/${CATEGORY}`,
}));

const prevRankMap = {};
prevRanks.forEach((b, i) => {
  if (b.slug) prevRankMap[b.slug] = b.rank ?? i + 1;
});

const oldestWeek = [...finalWeeks].sort()[0];
const weekEndOfLatest = Object.values(resultsByQuestion)
  .flatMap(q => q.weeks)
  .find(w => w.week_start === latestWeek)?.week_end || '2027-01-02';

const snapshot = {
  meta: {
    version: 1,
    source: 'genrank-api-v2',
    category: CATEGORY,
    category_name_ko: categoryRes?.category?.name_ko || '공유기 및 네트워크 기기',
    category_url: `https://www.genrank.com/ko-kr/c/${CATEGORY}`,
    language: 'ko',
    period_start: oldestWeek,
    period_end: weekEndOfLatest,
    latest_week_start: latestWeek,
    prev_week_start: prevWeek || null,
    weeks_count: finalWeeks.length,
    weeks: finalWeeks,
    total_answers: totalAnswers,
    fetched_at: new Date().toISOString(),
    stale: staleSeen,
    calls_used: callsUsed,
    rate_limit_hits: rateLimitHits,
    models_seen: modelsSeen,
    endpoints: [
      'GET /api/v2/runs?language=ko&weeks=15',
      `GET /api/v2/categories/${CATEGORY}?language=ko`,
      `GET /api/v2/categories/${CATEGORY}/rankings?language=ko&limit=100`,
      `GET /api/v2/categories/${CATEGORY}/questions?language=ko`,
      `GET /api/v2/categories/${CATEGORY}/citations?language=ko`,
      'GET /api/v2/questions/{slug}/results?language=ko&week=YYYY-MM-DD',
    ],
  },
  rankings,
  prev_rankings: prevRankMap,
  citations_summary: citationsRes?.citations || citationsRes?.types || citationsRes?.by_type || null,
  questions: resultsByQuestion,
};

writeFileSync(CACHE_PATH, JSON.stringify(cache));
const serialized = JSON.stringify(snapshot);
writeFileSync(SNAPSHOT_PATH, serialized);

console.log(`Saved ${SNAPSHOT_PATH} (${(serialized.length / 1024 / 1024).toFixed(2)} MB)`);
console.log(`Total answers: ${totalAnswers}, Rankings: ${rankings.length}, Calls: ${callsUsed}, 429s: ${rateLimitHits}`);
