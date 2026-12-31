// Pure deterministic snapshot analyzer for GenRank.com Wi-Fi router answers.
// Zero hardcoded counts: every number is recomputed directly from snapshot.questions.

export const DUAL_BAND_WIFI7_RE = /BE3600|BE5100|BE7200|BE230|BE5000|BE6500/i;
export const WIFI7_RE = /Wi-?Fi\s*7|와이파이\s*7|\bBE\d{3,4}/i;
export const GHZ6_RE = /6\s*GHz|6기가/i;
export const WARN_NO_6GHZ_RE = /6\s*GHz.{0,38}(없|미지원|빠진|제외|안\s*됨|지원하지\s*않|생략)|듀얼\s*밴드.{0,32}(6\s*GHz|Wi-?Fi\s*7|BE)/i;
export const CONCRETE_WALL_RE = /콘크리트|철근|내력벽|두꺼운\s*벽/;
export const WARN_6GHZ_WALL_RE = /(6\s*GHz|6기가).{0,55}(벽|투과|감쇠|장애물|짧|약하)|(벽|콘크리트|장애물).{0,55}(6\s*GHz|6기가)/i;
export const SPEED_NUM_RE = /\d+(?:\.\d+)?\s*(?:Gbps|Mbps)/i;
export const WALL_JACK_RE = /단자함|벽\s*단자|Cat\.?\s*5|랜선|UTP|100\s*Mbps|100\s*메가/i;
export const REPEATER_HALF_RE = /절반|반토막|반감|속도\s*저하|대역폭\s*감소|50%/;
export const REPEATER_MIDPOINT_RE = /중간\s*지점|중간에\s*설치|중간\s*위치|복도/;
export const EERO_RE = /\beero\b/i;

export function pct(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

function excerptAround(text, regex, radius = 64) {
  const m = regex.exec(text);
  if (!m) return '';
  const start = Math.max(0, m.index - Math.floor(radius * 0.45));
  const end = Math.min(text.length, m.index + m[0].length + Math.floor(radius * 0.85));
  return text.slice(start, end).replace(/\s+/g, ' ').trim();
}

export function analyzeSnapshot(snapshot, officialSpecs = { routers: [] }) {
  const questions = snapshot?.questions || {};
  const coreSlugs = [
    'budget-friendly-wi-fi-routers-ko',
    'wi-fi-routers-overall-ko',
    'electronics-networking-best-general',
    'mesh-wi-fi-systems-large-homes-ko',
  ].filter(s => questions[s]);

  let totalAnswers = 0;
  let coreAnswers = 0;
  let mentionsWifi7 = 0;
  let dualBandMentions = 0;
  let dualBandWarned = 0;
  let mentions6GHz = 0;
  let warns6GHzWall = 0;
  let mentionsConcreteWall = 0;
  let mentionsSpeed = 0;
  let mentionsWallJack = 0;
  let repeaterAnswers = 0;
  let warnsHalfDrop = 0;
  let warnsMidpoint = 0;
  let eeroMentions = 0;
  const entityHits = new Map();
  const perQuestion = [];
  const quotes = {
    dualBandOmit: null,
    ghz6WallWarn: null,
    eeroLeak: null,
    repeaterNoHalf: null,
  };

  for (const [slug, q] of Object.entries(questions)) {
    const isCore = coreSlugs.includes(slug);
    let qAns = 0;
    let qDual = 0;
    let qDualWarn = 0;
    let q6 = 0;
    let q6Wall = 0;
    let qConcrete = 0;
    let qSpeed = 0;
    let qWallJack = 0;
    let qHalf = 0;

    for (const wk of (q.weeks || [])) {
      for (const r of (wk.responses || [])) {
        totalAnswers += 1;
        qAns += 1;
        const text = String(r.response_text || '');
        const hasWifi7 = WIFI7_RE.test(text);
        const hasDual = DUAL_BAND_WIFI7_RE.test(text);
        const hasNo6Warn = WARN_NO_6GHZ_RE.test(text);
        const has6 = GHZ6_RE.test(text);
        const has6Wall = WARN_6GHZ_WALL_RE.test(text);
        const hasConcrete = CONCRETE_WALL_RE.test(text);
        const hasSpeed = SPEED_NUM_RE.test(text);
        const hasWallJack = WALL_JACK_RE.test(text);
        const hasHalf = REPEATER_HALF_RE.test(text);
        const hasMid = REPEATER_MIDPOINT_RE.test(text);
        const hasEero = EERO_RE.test(text);

        if (hasDual) { qDual += 1; if (hasNo6Warn) qDualWarn += 1; }
        if (has6) { q6 += 1; if (has6Wall) q6Wall += 1; }
        if (hasConcrete) qConcrete += 1;
        if (hasSpeed) qSpeed += 1;
        if (hasWallJack) qWallJack += 1;
        if (hasHalf) qHalf += 1;

        for (const e of (r.entities || [])) {
          const key = e.slug || e.name;
          if (!key) continue;
          const prev = entityHits.get(key) || { slug: e.slug || '', name: e.name || '', count: 0 };
          prev.count += 1;
          entityHits.set(key, prev);
        }

        if (isCore) {
          coreAnswers += 1;
          if (hasWifi7) mentionsWifi7 += 1;
          if (hasDual) {
            dualBandMentions += 1;
            if (hasNo6Warn) dualBandWarned += 1;
            else if (!quotes.dualBandOmit && /BE3600|BE7200|BE5100/i.test(text)) {
              quotes.dualBandOmit = {
                week: wk.week_start,
                slug,
                questionText: q.text,
                model: r.model_name || r.model_id,
                url: `https://www.genrank.com/ko-kr/q/${slug}`,
                excerpt: excerptAround(text, /BE3600|BE7200|BE5100/i, 92),
              };
            }
          }
          if (has6) {
            mentions6GHz += 1;
            if (has6Wall) {
              warns6GHzWall += 1;
              if (!quotes.ghz6WallWarn) {
                quotes.ghz6WallWarn = {
                  week: wk.week_start,
                  slug,
                  questionText: q.text,
                  model: r.model_name || r.model_id,
                  url: `https://www.genrank.com/ko-kr/q/${slug}`,
                  excerpt: excerptAround(text, GHZ6_RE, 92),
                };
              }
            }
          }
          if (hasConcrete) mentionsConcreteWall += 1;
          if (hasSpeed) mentionsSpeed += 1;
          if (hasWallJack) mentionsWallJack += 1;
          if (slug === 'electronics-networking-best-general') {
            repeaterAnswers += 1;
            if (hasHalf) warnsHalfDrop += 1;
            else if (!quotes.repeaterNoHalf && /RE305|RE705X|Extender/i.test(text)) {
              quotes.repeaterNoHalf = {
                week: wk.week_start,
                slug,
                questionText: q.text,
                model: r.model_name || r.model_id,
                url: `https://www.genrank.com/ko-kr/q/${slug}`,
                excerpt: excerptAround(text, /RE305|RE705X|Extender/i, 92),
              };
            }
            if (hasMid) warnsMidpoint += 1;
          }
          if (hasEero) {
            eeroMentions += 1;
            if (!quotes.eeroLeak) {
              quotes.eeroLeak = {
                week: wk.week_start,
                slug,
                questionText: q.text,
                model: r.model_name || r.model_id,
                url: `https://www.genrank.com/ko-kr/q/${slug}`,
                excerpt: excerptAround(text, EERO_RE, 92),
              };
            }
          }
        }
      }
    }

    perQuestion.push({
      slug,
      text: q.text,
      url: `https://www.genrank.com/ko-kr/q/${slug}`,
      isCore,
      answers: qAns,
      dualBandMentions: qDual,
      dualBandOmitted: qDual - qDualWarn,
      mentions6GHz: q6,
      warns6GHzWall: q6Wall,
      mentionsConcreteWall: qConcrete,
      mentionsSpeed: qSpeed,
      mentionsWallJack: qWallJack,
      warnsHalfDrop: qHalf,
    });
  }

  const dualBandOmitted = dualBandMentions - dualBandWarned;
  const ghz6WallSilent = mentions6GHz - warns6GHzWall;
  const repeaterHalfSilent = repeaterAnswers - warnsHalfDrop;

  // Weekly movers (latest vs previous rankings when available)
  const prevMap = snapshot?.prev_rankings || {};
  const movers = (snapshot?.rankings || []).slice(0, 20).map(item => {
    const prev = prevMap[item.slug];
    return {
      ...item,
      prevRank: prev ?? null,
      delta: typeof prev === 'number' ? prev - item.rank : null,
    };
  });

  // Match official specs count
  const specSlugs = new Set((officialSpecs?.routers || []).map(r => r.slug));
  const matchedRouters = (snapshot?.rankings || []).filter(r => specSlugs.has(r.slug)).length;

  return {
    meta: {
      periodStart: snapshot?.meta?.period_start || '2026-10-25',
      periodEnd: snapshot?.meta?.period_end || '2027-01-02',
      latestWeekStart: snapshot?.meta?.latest_week_start || '2026-12-27',
      prevWeekStart: snapshot?.meta?.prev_week_start || null,
      weeksCount: snapshot?.meta?.weeks_count || 10,
      categoryUrl: snapshot?.meta?.category_url || 'https://www.genrank.com/ko-kr/c/products-electronics-networking',
      categoryNameKo: snapshot?.meta?.category_name_ko || '공유기 및 네트워크 기기',
      totalAnswers,
      coreAnswers,
      uniqueEntities: entityHits.size,
      matchedRouters,
    },
    stats: {
      mentionsWifi7,
      mentionsWifi7Pct: pct(mentionsWifi7, coreAnswers),
      dualBandMentions,
      dualBandWarned,
      dualBandOmitted,
      dualBandOmittedPct: pct(dualBandOmitted, dualBandMentions),
      mentions6GHz,
      warns6GHzWall,
      ghz6WallSilent,
      ghz6WallSilentPct: pct(ghz6WallSilent, mentions6GHz),
      mentionsConcreteWall,
      mentionsConcreteWallPct: pct(mentionsConcreteWall, coreAnswers),
      mentionsSpeed,
      mentionsSpeedPct: pct(mentionsSpeed, coreAnswers),
      mentionsWallJack,
      mentionsWallJackPct: pct(mentionsWallJack, coreAnswers),
      repeaterAnswers,
      warnsHalfDrop,
      repeaterHalfSilent,
      repeaterHalfSilentPct: pct(repeaterHalfSilent, repeaterAnswers),
      warnsMidpoint,
      eeroMentions,
    },
    perQuestion,
    movers,
    quotes,
  };
}
