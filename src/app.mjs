// Client hydration & interaction layer for 벽 두 개 건너면.
// Works smoothly on static SSR pages at any depth (/, /w/*, /q/*, /r/*)
// using window.__TWO_WALLS_BOOT__.

import { simulateHouse, diagnoseWalk, rankRoutersForHouse, compareReturnWindow } from './physics.mjs';
import { runSpotMeasurement, SAMPLE_APARTMENT_WALK } from './measure.mjs';
import { readStateParam, renderStateBanner } from './state.mjs';
import {
  loadSavedPlan, savePlan, encodeHouseHash, decodeHouseHash,
  buildReturnIcs, parsePastedAiAnswer, buildInstallCheckText, renderBlueprintCardPng,
} from './plan.mjs';
import { renderBlueprintSvg, renderSparklineSvg, renderVerdictPill, playWallDemoAudio, escapeHtml } from './design.mjs';

const boot = window.__TWO_WALLS_BOOT__ || {};
const basePrefix = boot.basePrefix || '.';
const stateMount = document.getElementById('state-mount');
const toastEl = document.getElementById('toast');

let toastTimer = null;
function showToast(msg) {
  if (!toastEl) return;
  toastEl.textContent = `${msg} (닫기)`;
  toastEl.hidden = false;
  toastEl.onclick = () => { toastEl.hidden = true; };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2200);
}

// Explicit ?state= handling (loading | slow | error | empty | stale)
const forcedState = readStateParam(window.location.search);
if (forcedState && stateMount) {
  stateMount.innerHTML = renderStateBanner(forcedState);
  wireRetry(stateMount);
}

function wireRetry(root) {
  root?.querySelectorAll('[data-action="retry-state"]').forEach(btn => {
    btn.addEventListener('click', () => {
      const url = new URL(window.location.href);
      url.searchParams.delete('state');
      window.location.href = url.toString();
    });
  });
}

let appData = null;
let muted = false;
let walkState = { living: null, bedroom: null };
let latestRanking = null;
let demoTimers = [];

const config = {
  walls: boot.initialConfig?.walls ?? 2,
  material: boot.initialConfig?.material || 'concrete',
  distanceM: boot.initialConfig?.distanceM ?? 11,
  ispMbps: boot.initialConfig?.ispMbps ?? 500,
  cat5WallJack: Boolean(boot.initialConfig?.cat5WallJack),
  clientGen: boot.initialConfig?.clientGen ?? 7,
  routerSlug: boot.initialConfig?.routerSlug || 'iptime-be3600plus',
  repeaterPlacement: 'midpoint',
};

// Apply URL hash overrides when opening a shared link
const fromHash = decodeHouseHash(window.location.hash);
Object.assign(config, {
  ...(fromHash.walls != null ? { walls: fromHash.walls } : {}),
  ...(fromHash.material ? { material: fromHash.material } : {}),
  ...(fromHash.ispMbps ? { ispMbps: fromHash.ispMbps } : {}),
  ...(fromHash.cat5WallJack != null ? { cat5WallJack: fromHash.cat5WallJack } : {}),
  ...(fromHash.clientGen ? { clientGen: fromHash.clientGen } : {}),
  ...(fromHash.routerSlug ? { routerSlug: fromHash.routerSlug } : {}),
});

async function loadData() {
  if (forcedState === 'error') return null;
  if (forcedState === 'empty') return { routers: [], finding: null };
  const res = await fetch(`${basePrefix}/data/app-data.json`, { cache: 'default' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

function currentSpec() {
  const list = appData?.routers || [];
  return list.find(r => r.slug === config.routerSlug) || list[0] || boot.initialSpec;
}

function formatShiftBadge(shift) {
  if (!shift) return '유지';
  return shift > 0 ? `<span class="delta-up">▲${shift} 역전</span>` : `<span class="delta-down">▼${Math.abs(shift)} 추락</span>`;
}

function renderAuditInner(spec, audit) {
  const periodLabel = appData?.finding ? `${appData.finding.meta.periodStart} ~ ${appData.finding.meta.periodEnd}` : '2026-10-25 ~ 2027-01-02';
  if (!audit || !audit.mentions) {
    return `<p style="margin:0;color:var(--muted)">10주(${periodLabel}) 집계에서 이 모델의 직접 언급이 없습니다.</p>`;
  }
  const spark = renderSparklineSvg(audit.weeklySeries, appData?.finding?.meta?.weeks || [], {
    accent: !spec.has6GHz && spec.wifiGen === 7 ? '#c2410c' : '#0f766e',
  });
  const omitHeadline = !spec.has6GHz && spec.wifiGen === 7
    ? `6GHz 미지원 미고지 <strong class="mono">${audit.no6GHzOmitted}/${audit.mentions}건 (${audit.no6GHzOmittedPct}%)</strong>`
    : spec.kind === 'repeater'
      ? `반이중 속도 반감 미고지 <strong class="mono">${audit.halfSilent}/${audit.mentions}건</strong>`
      : `콘크리트 벽 미언급 <strong class="mono">${audit.wallSilent}/${audit.mentions}건 (${audit.wallSilentPct}%)</strong>`;
  const quoteHtml = audit.worstQuote
    ? `<p class="ai-audit-quote">“${escapeHtml(audit.worstQuote.excerpt)}”<br><span class="finding-cite">${escapeHtml(audit.worstQuote.modelLabel)} · ${audit.worstQuote.week} 주 · <a href="${audit.worstQuote.url}" target="_blank" rel="noopener noreferrer">GenRank 답변 원문</a></span></p>`
    : '';
  return `
    <div class="ai-audit-head">
      <span><strong>10주 AI 답변 감사</strong> (${audit.mentions}건 · ${audit.weeksAppeared}주 연속)</span>
      ${spark}
    </div>
    <p style="margin:0">${omitHeadline} · <a href="${spec.genrankUrl}" target="_blank" rel="noopener noreferrer">GenRank 모델 페이지</a></p>
    ${quoteHtml}
  `;
}

function renderReversalCards(rankingResult) {
  const latestWeek = appData?.finding?.meta?.latestWeekStart || '2026-12-27';
  const { biggestDrop, biggestRise, topOmission } = rankingResult;
  const items = [
    biggestDrop ? {
      tag: `가장 크게 추락 · ${latestWeek} 주`,
      entry: biggestDrop,
      cls: 'is-drop',
      stat: `GenRank #${biggestDrop.genrankRank} → 실속 #${biggestDrop.houseRank} (▼${Math.abs(biggestDrop.rankShift)})`,
      detail: `안방 ${biggestDrop.sim.bedroomMbps} Mbps · ${biggestDrop.sim.verdict.label}`,
    } : null,
    biggestRise ? {
      tag: `가장 크게 역전 · ${latestWeek} 주`,
      entry: biggestRise,
      cls: 'is-rise',
      stat: `GenRank #${biggestRise.genrankRank} → 실속 #${biggestRise.houseRank} (▲${biggestRise.rankShift})`,
      detail: `안방 ${biggestRise.sim.bedroomMbps} Mbps · ${biggestRise.sim.verdict.label}`,
    } : null,
    topOmission ? {
      tag: '6GHz 미고지 최다 · 10주 감사',
      entry: topOmission,
      cls: 'is-drop',
      stat: `미고지 ${topOmission.audit.no6GHzOmitted}/${topOmission.audit.mentions}건 (${topOmission.audit.no6GHzOmittedPct}%)`,
      detail: `GenRank #${topOmission.genrankRank} · 안방 ${topOmission.sim.bedroomMbps} Mbps`,
    } : null,
  ].filter(Boolean);

  return items.map(it => `
    <article class="reversal-item">
      <span class="reversal-tag">${escapeHtml(it.tag)}</span>
      <h3 class="reversal-title"><a href="${basePrefix}/r/${encodeURIComponent(it.entry.slug)}/">${escapeHtml(it.entry.name)}</a></h3>
      <p class="reversal-stat ${it.cls}">${escapeHtml(it.stat)}</p>
      <p class="reversal-meta">${escapeHtml(it.detail)} · <a href="${it.entry.genrankUrl}" target="_blank" rel="noopener noreferrer">GenRank 원본</a></p>
    </article>
  `).join('');
}

function renderReturnComparison(cmp, { isSample = false } = {}) {
  const box = document.getElementById('return-compare');
  if (!box) return;
  box.className = `return-compare-box${cmp.code === 'keep' ? '' : ' is-return'}`;
  const badge = isSample ? '<span class="status-pill status-warn">예시 판정</span>' : '<span class="status-pill status-good">내 기준값 비교</span>';
  box.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:6px">
      ${badge}
      <strong>${escapeHtml(cmp.label)}</strong>
    </div>
    <p style="margin:0 0 4px">${escapeHtml(cmp.summary)}</p>
    <p style="margin:0;color:var(--muted)">할 일: ${escapeHtml(cmp.action)}</p>
  `;
  box.hidden = false;
}

function syncHash() {
  const plan = loadSavedPlan();
  const lastBase = plan.baselines[plan.baselines.length - 1];
  const hash = encodeHouseHash({
    ...config,
    livingMbps: walkState.living?.mbps ?? null,
    bedroomMbps: walkState.bedroom?.mbps ?? null,
    beforeLivingMbps: fromHash.beforeLivingMbps ?? lastBase?.livingMbps ?? null,
    beforeBedroomMbps: fromHash.beforeBedroomMbps ?? lastBase?.bedroomMbps ?? null,
  });
  history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
}

function renderSimulator(walkerStep = null) {
  const spec = currentSpec();
  if (!spec) return;
  const routers = appData?.routers || [spec];
  const perRouterAudit = appData?.finding?.perRouterAudit || {};
  latestRanking = rankRoutersForHouse(routers, config, perRouterAudit);
  const entry = latestRanking.bySlug.get(spec.slug) || latestRanking.ranked[0];
  const sim = entry.sim;
  const audit = perRouterAudit[spec.slug];

  const bpEl = document.getElementById('blueprint-canvas');
  if (bpEl) bpEl.innerHTML = renderBlueprintSvg(sim, { step: 2, showDetail: true, walkerStep });

  const capEl = document.getElementById('blueprint-caption');
  if (capEl) {
    capEl.innerHTML = `
      <span><strong>${escapeHtml(sim.spec.name)}</strong> · 거실 <strong class="mono nowrap">${sim.livingMbps} Mbps</strong> → 안방 <strong class="mono nowrap">${sim.bedroomMbps} Mbps (-${sim.dropPct}%)</strong></span>
      ${renderVerdictPill(sim.verdict)}
    `;
  }

  const stripEl = document.getElementById('hero-genrank-strip');
  if (stripEl) {
    const latestWeek = appData?.finding?.meta?.latestWeekStart || '2026-12-27';
    stripEl.innerHTML = `
      <span><strong>GenRank ${entry.genrankRank}위</strong>${spec.genrankScore != null ? ` (${spec.genrankScore}점)` : ''} → <strong>우리 집 실속 ${entry.houseRank}위</strong> ${formatShiftBadge(entry.rankShift)}</span>
      <span class="mono">${latestWeek} 주 · <a href="${spec.genrankUrl}" target="_blank" rel="noopener noreferrer">GenRank 원본</a></span>
    `;
  }

  const bandsEl = document.getElementById('band-strip');
  if (bandsEl) {
    const cell = (label, b) => {
      const cls = !b.supported ? 'is-off' : b.status === '원활' ? 'is-good' : 'is-bad';
      return `<div class="band-cell ${cls}"><span>${label}</span><strong>${b.supported ? `${b.mbps}M · ${b.status}` : '미지원'}</strong></div>`;
    };
    bandsEl.innerHTML = cell('6GHz', sim.bands.b6) + cell('5GHz', sim.bands.b5) + cell('2.4GHz', sim.bands.b24);
  }

  const verdictEl = document.getElementById('verdict-detail');
  if (verdictEl) {
    const alt = routers.find(r => r.slug === sim.altSlug);
    const altLine = alt && alt.slug !== sim.spec.slug
      ? `<p style="margin:6px 0 0">대안 후보: <a href="${basePrefix}/r/${encodeURIComponent(alt.slug)}/"><strong>${escapeHtml(alt.name)}</strong></a> (<a href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(alt.slug)}" target="_blank" rel="noopener noreferrer">GenRank 페이지</a>)</p>`
      : '';
    verdictEl.innerHTML = `
      <p style="margin:0 0 4px"><strong>${escapeHtml(sim.verdict.label)}</strong> — ${escapeHtml(sim.verdict.reason)}</p>
      <p style="margin:0;color:var(--muted)">할 일: ${escapeHtml(sim.verdict.action)}</p>
      ${altLine}
    `;
  }

  const auditEl = document.getElementById('ai-audit-box');
  if (auditEl) auditEl.innerHTML = renderAuditInner(spec, audit);

  const revEl = document.getElementById('reversal-grid');
  if (revEl && appData?.routers?.length) revEl.innerHTML = renderReversalCards(latestRanking);

  // Reorder & update router table live by houseRank
  const tbody = document.querySelector('#catalog tbody');
  if (tbody && latestRanking?.ranked?.length) {
    const rowsBySlug = new Map([...tbody.querySelectorAll('tr[data-router-slug]')].map(tr => [tr.getAttribute('data-router-slug'), tr]));
    for (const re of latestRanking.ranked) {
      const tr = rowsBySlug.get(re.slug);
      if (!tr) continue;
      const cellRank = tr.querySelector('[data-col="rank"]');
      const cellMbps = tr.querySelector('[data-col="bedroom"]');
      const cellVerdict = tr.querySelector('[data-col="verdict"]');
      if (cellRank) cellRank.innerHTML = `#${re.genrankRank} → #${re.houseRank} ${formatShiftBadge(re.rankShift)}`;
      if (cellMbps) cellMbps.textContent = `${re.sim.bedroomMbps} Mbps (-${re.sim.dropPct}%)`;
      if (cellVerdict) cellVerdict.innerHTML = renderVerdictPill(re.sim.verdict);
      tbody.appendChild(tr);
    }
  }

  // Update segmented active states
  document.querySelectorAll('[data-wall]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(Number(btn.getAttribute('data-wall')) === config.walls));
  });
  document.querySelectorAll('[data-mat]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-mat') === config.material));
  });
  const selRouter = document.getElementById('cfg-router');
  if (selRouter && selRouter.value !== config.routerSlug) selRouter.value = config.routerSlug;
  const selIsp = document.getElementById('cfg-isp');
  if (selIsp && Number(selIsp.value) !== config.ispMbps) selIsp.value = String(config.ispMbps);
  const chkCat5 = document.getElementById('cfg-cat5');
  if (chkCat5) chkCat5.checked = config.cat5WallJack;
  const selClient = document.getElementById('cfg-client');
  if (selClient && Number(selClient.value) !== config.clientGen) selClient.value = String(config.clientGen);
}

function renderWalkResult(result, label = '') {
  const el = document.getElementById('walk-result');
  if (!el) return;
  const d = diagnoseWalk({
    livingMbps: result.living.mbps,
    livingRttMs: result.living.rttMs,
    bedroomMbps: result.bedroom.mbps,
    bedroomRttMs: result.bedroom.rttMs,
    bedroomJitterMs: result.bedroom.jitterMs,
  });
  const badge = result.isSample ? '<span class="status-pill status-warn">예시 기록</span>' : '<span class="status-pill status-good">우리 집 실측</span>';
  el.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:6px">
      ${badge}
      <strong>${escapeHtml(d.title)}</strong>
    </div>
    <p style="margin:0 0 6px">${escapeHtml(d.summary)}</p>
    <p style="margin:0;color:var(--muted)">권장 행동: ${escapeHtml(d.nextStep)}</p>
    ${label ? `<p style="margin:6px 0 0;font-size:12px;color:var(--muted)">${escapeHtml(label)}</p>` : ''}
  `;
  el.hidden = false;
}

function renderSavedNotice() {
  const el = document.getElementById('saved-plan-status');
  if (!el || !appData?.finding) return;
  const plan = loadSavedPlan();
  const latest = appData.finding.meta.latestWeekStart;
  const changed = plan.lastLatestWeek && plan.lastLatestWeek !== latest
    ? `새 주 측정(${latest})이 올라와 후보 순위를 확인해 보세요.`
    : '';
  if (plan.baselines.length === 0 && !changed) {
    el.textContent = '아직 저장한 기준값이 없습니다. [기준값 저장]을 눌러 교체 전·후 속도를 비교해 보세요.';
    return;
  }
  const latestBase = plan.baselines[plan.baselines.length - 1];
  const baseLine = latestBase
    ? `저장된 최근 기준: ${latestBase.routerName} · 거실 ${latestBase.livingMbps}M → 안방 ${latestBase.bedroomMbps}M (${latestBase.savedAt.slice(0, 10)})`
    : '';
  el.textContent = [baseLine, changed].filter(Boolean).join(' / ');
}

function wireControls() {
  // Mute toggle
  const muteBtn = document.getElementById('mute-btn');
  if (muteBtn) {
    muteBtn.addEventListener('click', () => {
      muted = !muted;
      muteBtn.setAttribute('aria-pressed', String(muted));
      muteBtn.textContent = muted ? '소리 꺼짐' : '소리 켜짐';
    });
  }

  // Primary 1-tap demo CTA (3-step walk animation + live GenRank fusion!)
  const runWallDemo = () => {
    const demoLog = document.getElementById('demo-log');
    if (!demoLog) return;
    demoTimers.forEach(clearTimeout);
    demoTimers = [];

    const spec = currentSpec();
    const routers = appData?.routers || [spec];
    const audit = appData?.finding?.perRouterAudit?.[spec.slug];
    latestRanking = rankRoutersForHouse(routers, config, appData?.finding?.perRouterAudit || {});
    const entry = latestRanking.bySlug.get(spec.slug) || latestRanking.ranked[0];
    const sim = entry.sim;
    const bpFrame = document.querySelector('.blueprint-frame');
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    bpFrame?.classList.add('is-animating');
    playWallDemoAudio({ walls: config.walls, muted });

    if (reduceMotion) {
      renderSimulator(2);
    } else {
      renderSimulator(0);
      demoTimers.push(setTimeout(() => renderSimulator(1), 650));
      demoTimers.push(setTimeout(() => renderSimulator(2), 1300));
    }

    const omitLine = audit && audit.mentions
      ? (!spec.has6GHz && spec.wifiGen === 7
        ? `GenRank 10주 언급 ${audit.mentions}건 중 ${audit.no6GHzOmitted}건(${audit.no6GHzOmittedPct}%)이 6GHz 미지원을 적지 않았습니다.`
        : `GenRank 10주 언급 ${audit.mentions}건 중 ${audit.wallSilent}건(${audit.wallSilentPct}%)이 철근콘크리트 벽 감쇠를 적지 않았습니다.`)
      : 'AI 답변 다수가 6GHz 미지원과 벽 감쇠를 빠뜨립니다.';
    const quoteLine = audit?.worstQuote
      ? `<p class="ai-audit-quote" style="margin-top:6px">“${escapeHtml(audit.worstQuote.excerpt)}” <span class="finding-cite">(${escapeHtml(audit.worstQuote.modelLabel)}, ${audit.worstQuote.week} 주, <a href="${audit.worstQuote.url}" target="_blank" rel="noopener noreferrer">원문 보기</a>)</span></p>`
      : '';

    demoLog.innerHTML = `
      <p class="demo-log-title">“거실에서는 ${sim.livingMbps} Mbps였는데, 벽 ${sim.walls}개를 지나 안방에서는 ${sim.bedroomMbps} Mbps(-${sim.dropPct}%)입니다.”</p>
      <p><strong>${escapeHtml(sim.spec.name)}</strong> · GenRank <strong>#${entry.genrankRank}</strong> → 우리 집 실속 <strong>#${entry.houseRank}</strong> (${formatShiftBadge(entry.rankShift)}) · ${escapeHtml(sim.verdict.label)}</p>
      <p>${escapeHtml(omitLine)} <a href="${spec.genrankUrl}" target="_blank" rel="noopener noreferrer">GenRank 원본 보기</a></p>
      ${quoteLine}
    `;
    demoLog.hidden = false;
    if (window.innerWidth < 720) {
      demoLog.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    demoTimers.push(setTimeout(() => bpFrame?.classList.remove('is-animating'), 2100));
    showToast(`벽 ${sim.walls}개 통과: 안방 ${sim.bedroomMbps} Mbps (실속 #${entry.houseRank})`);
  };
  document.getElementById('btn-wall-demo')?.addEventListener('click', runWallDemo);
  document.getElementById('dock-wall-demo')?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    runWallDemo();
  });

  // Keep mobile bottom dock active tab in sync with scroll position
  const dockWall = document.getElementById('dock-wall-demo');
  const dockWalk = document.getElementById('dock-walk');
  const dockRev = document.getElementById('dock-reversal');
  const setActiveDock = (activeEl) => {
    [dockWall, dockWalk, dockRev].forEach(el => el?.classList.toggle('dock-accent', el === activeEl));
  };
  if (dockWall && dockWalk && dockRev) {
    let ticking = false;
    const syncDock = () => {
      ticking = false;
      const mid = window.innerHeight * 0.42;
      const walkRect = document.getElementById('walk')?.getBoundingClientRect();
      const revRect = document.getElementById('reversal')?.getBoundingClientRect();
      if (walkRect && walkRect.top <= mid && walkRect.bottom >= 80) setActiveDock(dockWalk);
      else if (revRect && revRect.top <= mid && revRect.bottom >= 80) setActiveDock(dockRev);
      else setActiveDock(dockWall);
    };
    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(syncDock);
      }
    }, { passive: true });
    dockWalk.addEventListener('click', () => setActiveDock(dockWalk));
    dockRev.addEventListener('click', () => setActiveDock(dockRev));
    setTimeout(syncDock, 150);
  }

  // Configurator inputs
  document.querySelectorAll('[data-wall]').forEach(btn => {
    btn.addEventListener('click', () => {
      config.walls = Number(btn.getAttribute('data-wall'));
      renderSimulator();
      syncHash();
    });
  });
  document.querySelectorAll('[data-mat]').forEach(btn => {
    btn.addEventListener('click', () => {
      config.material = btn.getAttribute('data-mat');
      renderSimulator();
      syncHash();
    });
  });
  document.getElementById('cfg-router')?.addEventListener('change', e => {
    config.routerSlug = e.target.value;
    renderSimulator();
    syncHash();
  });
  document.getElementById('cfg-isp')?.addEventListener('change', e => {
    config.ispMbps = Number(e.target.value);
    renderSimulator();
    syncHash();
  });
  document.getElementById('cfg-cat5')?.addEventListener('change', e => {
    config.cat5WallJack = e.target.checked;
    renderSimulator();
    syncHash();
  });
  document.getElementById('cfg-client')?.addEventListener('change', e => {
    config.clientGen = Number(e.target.value);
    renderSimulator();
    syncHash();
  });

  // Walk measurement: sample replay
  document.getElementById('btn-walk-sample')?.addEventListener('click', () => {
    walkState = {
      living: SAMPLE_APARTMENT_WALK.living,
      bedroom: SAMPLE_APARTMENT_WALK.bedroom,
    };
    renderWalkResult(SAMPLE_APARTMENT_WALK, SAMPLE_APARTMENT_WALK.note);
    syncHash();
    showToast('32평 아파트 예시 기록을 불러왔습니다.');
  });

  // Walk measurement: live spots
  const runSpot = async (spotKey, label, btnEl) => {
    const prevText = btnEl.textContent;
    btnEl.disabled = true;
    try {
      const m = await runSpotMeasurement({
        basePrefix,
        onProgress: msg => { btnEl.textContent = msg; },
        onSlow: msg => {
          if (stateMount) {
            stateMount.innerHTML = renderStateBanner('slow', msg);
            wireRetry(stateMount);
          }
        },
      });
      walkState[spotKey] = m;
      if (spotKey === 'living') {
        showToast(`거실 측정 완료: ${m.mbps} Mbps (${m.rttMs}ms). 이제 안방으로 이동해 눌러 주세요.`);
      } else if (walkState.living) {
        renderWalkResult({ isSample: false, living: walkState.living, bedroom: m });
        const plan = loadSavedPlan();
        const base = plan.baselines[plan.baselines.length - 1];
        const bLiv = fromHash.beforeLivingMbps ?? base?.livingMbps ?? null;
        const bBed = fromHash.beforeBedroomMbps ?? base?.bedroomMbps ?? null;
        if (bBed != null) {
          const spec = currentSpec();
          renderReturnComparison(compareReturnWindow({
            beforeLivingMbps: bLiv ?? walkState.living.mbps,
            beforeBedroomMbps: bBed,
            afterLivingMbps: walkState.living.mbps,
            afterBedroomMbps: m.mbps,
            routerName: spec?.name || '새 공유기',
          }), { isSample: false });
        }
        showToast(`안방 측정 완료: ${m.mbps} Mbps (${m.rttMs}ms). 진단 결과가 갱신되었습니다.`);
      } else {
        showToast(`안방 측정 완료: ${m.mbps} Mbps. 거실도 재면 감소율을 계산합니다.`);
      }
      syncHash();
    } catch (err) {
      if (stateMount) {
        stateMount.innerHTML = renderStateBanner('error', err?.message || '측정 실패');
        wireRetry(stateMount);
      }
      showToast('측정에 실패했습니다. 연결을 확인하고 다시 눌러 주세요.');
    } finally {
      btnEl.disabled = false;
      btnEl.textContent = prevText;
    }
  };

  document.getElementById('btn-measure-living')?.addEventListener('click', e => runSpot('living', '거실', e.currentTarget));
  document.getElementById('btn-measure-bedroom')?.addEventListener('click', e => runSpot('bedroom', '안방', e.currentTarget));

  // AI answer paste check (browser-only)
  document.getElementById('btn-parse-paste')?.addEventListener('click', () => {
    const txt = document.getElementById('paste-input')?.value || '';
    const out = document.getElementById('paste-output');
    if (!out) return;
    const hits = parsePastedAiAnswer(txt, appData?.routers || []);
    if (!hits.length) {
      out.innerHTML = renderStateBanner('empty', '붙여 넣은 답변에서 일치하는 공유기 모델명을 찾지 못했습니다.');
      wireRetry(out);
      return;
    }
    const items = hits.map(r => {
      const s = simulateHouse({ ...config, routerSpec: r });
      return `<li><strong><a href="${basePrefix}/r/${encodeURIComponent(r.slug)}/">${escapeHtml(r.name)}</a></strong> — 안방 예상 <strong class="mono">${s.bedroomMbps} Mbps (-${s.dropPct}%)</strong> ${renderVerdictPill(s.verdict)} · <a href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(r.slug)}" target="_blank" rel="noopener noreferrer">GenRank</a></li>`;
    }).join('');
    out.innerHTML = `<p style="margin:0 0 6px"><strong>우리 집(벽 ${config.walls}개 · ${config.ispMbps}M) 기준 판정 결과 ${hits.length}건:</strong></p><ul style="margin:0;padding-left:18px;display:grid;gap:6px">${items}</ul>`;
  });

  // Save baseline
  document.getElementById('btn-save-baseline')?.addEventListener('click', () => {
    const spec = currentSpec();
    const sim = simulateHouse({ ...config, routerSpec: spec });
    const plan = loadSavedPlan();
    plan.baselines.push({
      routerName: spec.name,
      routerSlug: spec.slug,
      livingMbps: walkState.living?.mbps ?? sim.livingMbps,
      bedroomMbps: walkState.bedroom?.mbps ?? sim.bedroomMbps,
      walls: config.walls,
      savedAt: new Date().toISOString(),
    });
    plan.lastLatestWeek = appData?.finding?.meta?.latestWeekStart || null;
    savePlan(plan);
    renderSavedNotice();
    showToast('이 기기에 교체 전 기준값을 저장했습니다.');
  });

  // Download .ics 7-day return reminder
  document.getElementById('btn-download-ics')?.addEventListener('click', () => {
    const dateVal = document.getElementById('install-date')?.value || new Date().toISOString().slice(0, 10);
    const spec = currentSpec();
    const ics = buildReturnIcs(dateVal, spec?.name, window.location.href);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `two-walls-return-${dateVal}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    showToast('설치 첫날·반품 마감 하루 전 캘린더(.ics)를 저장했습니다.');
  });

  // Copy share link
  document.getElementById('btn-copy-link')?.addEventListener('click', async () => {
    syncHash();
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('우리 집 진단 링크를 복사했습니다.');
    } catch {
      showToast('주소창의 링크를 직접 복사해 주세요.');
    }
  });

  // Copy installer / ISP wall-jack checklist
  document.getElementById('btn-copy-check')?.addEventListener('click', async () => {
    const spec = currentSpec();
    const sim = simulateHouse({ ...config, routerSpec: spec });
    const txt = buildInstallCheckText({
      routerName: spec.name,
      walls: config.walls,
      materialLabel: sim.materialLabel,
      ispMbps: config.ispMbps,
      cat5WallJack: config.cat5WallJack,
    });
    try {
      await navigator.clipboard.writeText(txt);
      showToast('단자함·통신사 확인 문구를 복사했습니다.');
    } catch {
      showToast('복사 권한이 없습니다.');
    }
  });

  // Day-6 return-window demo button (Before/After comparison)
  document.getElementById('btn-return-demo')?.addEventListener('click', () => {
    const spec = currentSpec();
    const sim = simulateHouse({ ...config, routerSpec: spec });
    const cmp = compareReturnWindow({
      beforeLivingMbps: 412,
      beforeBedroomMbps: 34,
      afterLivingMbps: sim.livingMbps,
      afterBedroomMbps: sim.bedroomMbps,
      routerName: spec?.name || '선택 공유기',
    });
    renderReturnComparison(cmp, { isSample: true });
    showToast(`6일차 반품 판정 예시: ${cmp.label}`);
  });

  // Download blueprint PNG card
  document.getElementById('btn-download-png')?.addEventListener('click', () => {
    const spec = currentSpec();
    const sim = simulateHouse({ ...config, routerSpec: spec });
    const p = appData?.finding ? `${appData.finding.meta.periodStart} ~ ${appData.finding.meta.periodEnd}` : '2026-10-25 ~ 2027-01-02';
    const rankEntry = latestRanking?.bySlug?.get(spec.slug) || null;
    const audit = appData?.finding?.perRouterAudit?.[spec.slug] || null;
    const dataUrl = renderBlueprintCardPng(sim, p, { rankEntry, audit });
    if (!dataUrl) {
      showToast('이 브라우저에서는 PNG 저장을 지원하지 않습니다.');
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `two-walls-${spec.slug}.png`;
    a.click();
    showToast('진단 도면 PNG 카드를 저장했습니다.');
  });
}

(async () => {
  wireControls();
  try {
    appData = await loadData();
    if (appData?.routers?.length) {
      renderSimulator();
      renderSavedNotice();
      if (fromHash.livingMbps && fromHash.bedroomMbps) {
        walkState = {
          living: { mbps: fromHash.livingMbps, rttMs: 10, jitterMs: 2 },
          bedroom: { mbps: fromHash.bedroomMbps, rttMs: 65, jitterMs: 36 },
        };
        renderWalkResult({ isSample: false, ...walkState }, '공유된 링크의 측정값입니다.');
        if (fromHash.beforeBedroomMbps != null) {
          const spec = currentSpec();
          renderReturnComparison(compareReturnWindow({
            beforeLivingMbps: fromHash.beforeLivingMbps ?? fromHash.livingMbps,
            beforeBedroomMbps: fromHash.beforeBedroomMbps,
            afterLivingMbps: fromHash.livingMbps,
            afterBedroomMbps: fromHash.bedroomMbps,
            routerName: spec?.name || '새 공유기',
          }), { isSample: false });
        }
      }
    }
  } catch (err) {
    if (stateMount) {
      stateMount.innerHTML = renderStateBanner('error', err?.message || '데이터 로드 실패');
      wireRetry(stateMount);
    }
  }
})();
