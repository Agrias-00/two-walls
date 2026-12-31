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

export const MODEL_LABELS = {
  'anthropic/claude-haiku-5.5': 'Claude',
  'openai/gpt-6-luna': 'ChatGPT',
  'google/gemini-3.5-flash-lite': 'Gemini',
  'google/gemini-3.6-flash': 'Gemini',
  'serpapi/naver-ai-mode': '네이버 AI',
  'serpapi/naver-ai-overview': '네이버 AI',
  'serpapi/google-ai-mode': '구글 AI',
  'serpapi/google-ai-overview': '구글 AI',
  'serpapi/bing-copilot': 'Bing',
};

export function labelModel(rawId) {
  if (!rawId) return 'AI';
  return MODEL_LABELS[rawId] || String(rawId).split('/').pop() || 'AI';
}

export function pct(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildRouterMatcher(spec) {
  const tokens = new Set();
  const baseName = String(spec.name || '').trim();
  const stripped = baseName.replace(/^(ipTIME|TP-Link|ASUS|NETGEAR|Amazon|티피링크|아이피타임|넷기어|아수스|에이수스)\s+/i, '').trim();
  if (baseName.length >= 4) tokens.add(baseName);
  if (stripped.length >= 4) tokens.add(stripped);
  for (const a of (spec.aliases || [])) {
    if (String(a).trim().length >= 4) tokens.add(String(a).trim());
  }
  const alts = [...tokens].sort((a, b) => b.length - a.length).map(escapeRegExp);
  if (!alts.length) return null;
  return new RegExp(alts.join('|'), 'i');
}

function cleanPlainText(raw) {
  return String(raw || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function excerptAround(text, regex, radius = 64) {
  const plain = cleanPlainText(text);
  const m = regex.exec(plain);
  if (!m) return '';
  let start = Math.max(0, m.index - Math.floor(radius * 0.45));
  let end = Math.min(plain.length, m.index + m[0].length + Math.floor(radius * 0.85));
  // Snap to clean word/punctuation boundaries
  if (start > 0) {
    const sp = plain.indexOf(' ', start);
    if (sp !== -1 && sp < m.index) start = sp + 1;
  }
  if (end < plain.length) {
    const sp = plain.lastIndexOf(' ', end);
    if (sp > m.index + m[0].length) end = sp;
  }
  const core = plain.slice(start, end).replace(/^[,.;:\-·•\s]+|[,.;:\-·•\s]+$/g, '').trim();
  return `${start > 0 ? '…' : ''}${core}${end < plain.length ? '…' : ''}`;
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
  const routers = officialSpecs?.routers || [];
  const specSlugs = new Set(routers.map(r => r.slug));
  const matchedRouters = (snapshot?.rankings || []).filter(r => specSlugs.has(r.slug)).length;

  // Per-router 10-week audit directly from actual GenRank responses (0 hardcoded counts)
  const sortedWeeks = [...(snapshot?.meta?.weeks || [])].sort(); // oldest -> newest
  const weekIdx = new Map(sortedWeeks.map((w, i) => [w, i]));
  const routerMatchers = routers.map(spec => ({ spec, re: buildRouterMatcher(spec) }));
  const perRouterAudit = {};
  for (const spec of routers) {
    perRouterAudit[spec.slug] = {
      slug: spec.slug,
      mentions: 0,
      weeksAppeared: 0,
      _weeksSet: new Set(),
      weeklySeries: sortedWeeks.map(() => 0),
      _aiSet: new Set(),
      aiServices: [],
      no6GHzWarn: 0,
      no6GHzOmitted: 0,
      no6GHzOmittedPct: 0,
      wallWarn: 0,
      wallSilent: 0,
      wallSilentPct: 0,
      halfWarn: 0,
      halfSilent: 0,
      cat5Warn: 0,
      cat5Silent: 0,
      worstQuote: null,
    };
  }

  for (const [qSlug, q] of Object.entries(questions)) {
    for (const wk of (q.weeks || [])) {
      const wPos = weekIdx.has(wk.week_start) ? weekIdx.get(wk.week_start) : -1;
      for (const r of (wk.responses || [])) {
        const text = String(r.response_text || '');
        const entSlugs = new Set((r.entities || []).map(e => e.slug).filter(Boolean));
        const hasNo6Warn = WARN_NO_6GHZ_RE.test(text);
        const hasConcrete = CONCRETE_WALL_RE.test(text);
        const has6Wall = WARN_6GHZ_WALL_RE.test(text);
        const hasWallWarn = hasConcrete || has6Wall;
        const hasHalf = REPEATER_HALF_RE.test(text);
        const hasCat5 = WALL_JACK_RE.test(text);
        const mLabel = labelModel(r.model_name || r.model_id);

        for (const { spec, re } of routerMatchers) {
          const hit = entSlugs.has(spec.slug) || (re ? re.test(text) : false);
          if (!hit) continue;
          const a = perRouterAudit[spec.slug];
          a.mentions += 1;
          a._weeksSet.add(wk.week_start);
          if (wPos >= 0) a.weeklySeries[wPos] += 1;
          a._aiSet.add(mLabel);

          if (!spec.has6GHz && spec.wifiGen === 7) {
            if (hasNo6Warn) a.no6GHzWarn += 1;
            else a.no6GHzOmitted += 1;
          }
          if (hasWallWarn) a.wallWarn += 1;
          else a.wallSilent += 1;

          if (spec.kind === 'repeater') {
            if (hasHalf) a.halfWarn += 1;
            else a.halfSilent += 1;
          }
          if (hasCat5) a.cat5Warn += 1;
          else a.cat5Silent += 1;

          // Pick a verbatim excerpt where the AI recommended this exact router without the key warning
          const missingKeyWarn = (!spec.has6GHz && spec.wifiGen === 7 && !hasNo6Warn)
            || (spec.kind === 'repeater' && !hasHalf)
            || (spec.krOfficial === false)
            || (!hasWallWarn);
          if (missingKeyWarn && !a.worstQuote && re) {
            const excerpt = excerptAround(text, re, 96);
            if (excerpt.length >= 24) {
              a.worstQuote = {
                week: wk.week_start,
                modelLabel: mLabel,
                slug: qSlug,
                questionText: q.text,
                url: `https://www.genrank.com/ko-kr/q/${qSlug}`,
                excerpt,
              };
            }
          }
        }
      }
    }
  }

  for (const spec of routers) {
    const a = perRouterAudit[spec.slug];
    a.weeksAppeared = a._weeksSet.size;
    a.aiServices = [...a._aiSet];
    a.no6GHzOmittedPct = !spec.has6GHz && spec.wifiGen === 7 ? pct(a.no6GHzOmitted, a.mentions) : 0;
    a.wallSilentPct = pct(a.wallSilent, a.mentions);
    delete a._weeksSet;
    delete a._aiSet;
  }

  return {
    meta: {
      periodStart: snapshot?.meta?.period_start || '2026-10-25',
      periodEnd: snapshot?.meta?.period_end || '2027-01-02',
      latestWeekStart: snapshot?.meta?.latest_week_start || '2026-12-27',
      prevWeekStart: snapshot?.meta?.prev_week_start || null,
      weeksCount: snapshot?.meta?.weeks_count || 10,
      weeks: sortedWeeks,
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
    perRouterAudit,
    movers,
    quotes,
  };
}
