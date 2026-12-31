// Per-route SEO metadata resolver shared between static build (scripts/build.mjs)
// and client navigation. Ensures unique <title>, <meta description>, canonical, and og:image.

export const DEFAULT_BASE_URL = 'https://agrias-00.github.io/two-walls';

export function buildRouteMeta({
  path = '/',
  title,
  description,
  ogImage = 'og/home.png',
  baseUrl = DEFAULT_BASE_URL,
}) {
  const cleanBase = String(baseUrl).replace(/\/$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const canonical = `${cleanBase}${cleanPath === '/' ? '/' : cleanPath}`;
  const ogUrl = `${cleanBase}/${String(ogImage).replace(/^\//, '')}`;
  return {
    path: cleanPath,
    canonical,
    title,
    description,
    ogTitle: title,
    ogDescription: description,
    ogImage: ogUrl,
    twitterCard: 'summary_large_image',
  };
}

export function buildJsonLd(meta, extra = {}) {
  return {
    '@context': 'https://schema.org',
    '@type': extra.type || 'WebPage',
    name: meta.title,
    description: meta.description,
    url: meta.canonical,
    image: meta.ogImage,
    inLanguage: 'ko-KR',
    isBasedOn: 'https://www.genrank.com/ko-kr/c/products-electronics-networking',
    ...(extra.breadcrumb ? { breadcrumb: extra.breadcrumb } : {}),
  };
}

export function getHomeMeta(finding, baseUrl = DEFAULT_BASE_URL) {
  const { totalAnswers, weeksCount } = finding.meta;
  const { dualBandOmitted, dualBandMentions } = finding.stats;
  return buildRouteMeta({
    path: '/',
    baseUrl,
    ogImage: 'og/home.png',
    title: '벽 두 개 건너면 — AI가 권한 Wi-Fi 7, 안방에서 몇 Mbps 남을까',
    description: `GenRank.com ${weeksCount}주 AI 답변 ${totalAnswers}건 분석: 듀얼밴드 Wi-Fi 7 추천 ${dualBandMentions}건 중 ${dualBandOmitted}건이 6GHz 미지원을 말하지 않았습니다. 철근콘크리트 벽 2개 뒤 속도를 재 보세요.`,
  });
}

export function getWallPresetMeta(preset, finding, baseUrl = DEFAULT_BASE_URL) {
  return buildRouteMeta({
    path: `/w/${preset.id}/`,
    baseUrl,
    ogImage: `og/w-${preset.id}.png`,
    title: `${preset.label} | 벽 두 개 건너면 — Wi-Fi 실측 진단`,
    description: `${preset.summary} (출처: GenRank.com, 측정 기간 ${finding.meta.periodStart} ~ ${finding.meta.periodEnd})`,
  });
}

export function getQuestionMeta(q, finding, baseUrl = DEFAULT_BASE_URL) {
  return buildRouteMeta({
    path: `/q/${q.slug}/`,
    baseUrl,
    ogImage: `og/q-${q.slug}.png`,
    title: `“${q.text}” AI 답변 ${q.answers}건 벽 통과 감사 | 벽 두 개 건너면`,
    description: `AI 답변 ${q.answers}건 중 콘크리트 벽 언급 ${q.mentionsConcreteWall}건, 6GHz 벽 감쇠 경고 ${q.warns6GHzWall}건, 단자함·Cat.5 확인 ${q.mentionsWallJack}건. (출처: GenRank.com)`,
  });
}

export function getRouterMeta(router, sim, finding, baseUrl = DEFAULT_BASE_URL) {
  return buildRouteMeta({
    path: `/r/${router.slug}/`,
    baseUrl,
    ogImage: `og/r-${router.slug}.png`,
    title: `${router.name} — 벽 2개 뒤 ${sim.bedroomMbps} Mbps (${sim.verdict.label}) | 벽 두 개 건너면`,
    description: `${router.name} (${router.specNote}). 철근콘크리트 벽 2개 뒤 예상 속도 ${sim.bedroomMbps} Mbps, 거실 대비 -${sim.dropPct}%. (출처: GenRank.com, ${finding.meta.periodStart} ~ ${finding.meta.periodEnd})`,
  });
}

export function applyMeta(meta) {
  if (typeof document === 'undefined' || !meta) return;
  document.title = meta.title;
  const setMeta = (selector, attr, val) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute(attr, val);
  };
  setMeta('meta[name="description"]', 'content', meta.description);
  setMeta('meta[property="og:title"]', 'content', meta.ogTitle);
  setMeta('meta[property="og:description"]', 'content', meta.ogDescription);
  setMeta('meta[property="og:image"]', 'content', meta.ogImage);
  setMeta('link[rel="canonical"]', 'href', meta.canonical);
}
