// Client hydration & interaction layer for 벽 두 개 건너면.
// Works smoothly on static SSR pages at any depth (/, /w/*, /q/*, /r/*)
// using window.__TWO_WALLS_BOOT__.

import { simulateHouse, diagnoseWalk } from './physics.mjs';
import { runSpotMeasurement, SAMPLE_APARTMENT_WALK } from './measure.mjs';
import { readStateParam, renderStateBanner } from './state.mjs';
import {
  loadSavedPlan, savePlan, encodeHouseHash, decodeHouseHash,
  buildReturnIcs, parsePastedAiAnswer, buildInstallCheckText, renderBlueprintCardPng,
} from './plan.mjs';
import { renderBlueprintSvg, renderVerdictPill, playWallDemoAudio, escapeHtml } from './design.mjs';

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

function syncHash() {
  const hash = encodeHouseHash({
    ...config,
    livingMbps: walkState.living?.mbps ?? null,
    bedroomMbps: walkState.bedroom?.mbps ?? null,
  });
  history.replaceState(null, '', `${window.location.pathname}${window.location.search}${hash}`);
}

function renderSimulator() {
  const spec = currentSpec();
  if (!spec) return;
  const sim = simulateHouse({ ...config, routerSpec: spec });

  const bpEl = document.getElementById('blueprint-canvas');
  if (bpEl) bpEl.innerHTML = renderBlueprintSvg(sim, { step: 2, showDetail: true });

  const capEl = document.getElementById('blueprint-caption');
  if (capEl) {
    capEl.innerHTML = `
      <span><strong>${escapeHtml(sim.spec.name)}</strong> · 거실 <strong class="mono">${sim.livingMbps} Mbps</strong> → 안방 <strong class="mono">${sim.bedroomMbps} Mbps</strong> (-${sim.dropPct}%)</span>
      ${renderVerdictPill(sim.verdict)}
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
    const alt = (appData?.routers || []).find(r => r.slug === sim.altSlug);
    const altLine = alt && alt.slug !== sim.spec.slug
      ? `<p style="margin:6px 0 0">대안 후보: <a href="${basePrefix}/r/${encodeURIComponent(alt.slug)}/"><strong>${escapeHtml(alt.name)}</strong></a> (<a href="https://www.genrank.com/ko-kr/e/${encodeURIComponent(alt.slug)}" target="_blank" rel="noopener noreferrer">GenRank 페이지</a>)</p>`
      : '';
    verdictEl.innerHTML = `
      <p style="margin:0 0 4px"><strong>${escapeHtml(sim.verdict.label)}</strong> — ${escapeHtml(sim.verdict.reason)}</p>
      <p style="margin:0;color:var(--muted)">할 일: ${escapeHtml(sim.verdict.action)}</p>
      ${altLine}
    `;
  }

  // Update table bedroom Mbps column live if present
  document.querySelectorAll('tr[data-router-slug]').forEach(row => {
    const slug = row.getAttribute('data-router-slug');
    const r = (appData?.routers || []).find(x => x.slug === slug);
    if (!r) return;
    const rs = simulateHouse({ ...config, routerSpec: r });
    const cellMbps = row.querySelector('[data-col="bedroom"]');
    const cellVerdict = row.querySelector('[data-col="verdict"]');
    if (cellMbps) cellMbps.textContent = `${rs.bedroomMbps} Mbps (-${rs.dropPct}%)`;
    if (cellVerdict) cellVerdict.innerHTML = renderVerdictPill(rs.verdict);
  });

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

  // Primary 1-tap demo CTA
  const demoBtn = document.getElementById('btn-wall-demo');
  const demoLog = document.getElementById('demo-log');
  if (demoBtn && demoLog) {
    demoBtn.addEventListener('click', () => {
      const spec = currentSpec();
      const sim = simulateHouse({ ...config, routerSpec: spec });
      const bpFrame = document.querySelector('.blueprint-frame');
      bpFrame?.classList.add('is-animating');
      playWallDemoAudio({ walls: config.walls, muted });

      const f = appData?.finding;
      const dualLine = f
        ? `10주 GenRank AI 답변 ${f.meta.coreAnswers}건 중 듀얼밴드 Wi-Fi 7 추천 ${f.stats.dualBandMentions}건 가운데 ${f.stats.dualBandOmitted}건(${f.stats.dualBandOmittedPct}%)이 6GHz 미지원을 적지 않았습니다.`
        : 'AI 답변 다수가 6GHz 미지원과 벽 감쇠를 빠뜨립니다.';
      const wallLine = f
        ? `6GHz를 언급한 ${f.stats.mentions6GHz}건 중 벽 감쇠를 경고한 답은 ${f.stats.warns6GHzWall}건뿐입니다.`
        : '';

      demoLog.innerHTML = `
        <p class="demo-log-title">“거실에서는 ${sim.livingMbps} Mbps였는데, 벽 ${sim.walls}개를 지나 안방에서는 ${sim.bedroomMbps} Mbps(-${sim.dropPct}%)입니다.”</p>
        <p><strong>${escapeHtml(sim.spec.name)}</strong> 판정: ${escapeHtml(sim.verdict.label)} — ${escapeHtml(sim.verdict.reason)}</p>
        <p>${escapeHtml(dualLine)} ${escapeHtml(wallLine)} <a href="https://www.genrank.com/ko-kr/c/products-electronics-networking" target="_blank" rel="noopener noreferrer">GenRank 원본 보기</a></p>
      `;
      demoLog.hidden = false;
      setTimeout(() => bpFrame?.classList.remove('is-animating'), 2200);
      showToast(`벽 ${sim.walls}개 통과 시뮬레이션 완료: 안방 ${sim.bedroomMbps} Mbps`);
    });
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

  // Download blueprint PNG card
  document.getElementById('btn-download-png')?.addEventListener('click', () => {
    const spec = currentSpec();
    const sim = simulateHouse({ ...config, routerSpec: spec });
    const p = appData?.finding ? `${appData.finding.meta.periodStart} ~ ${appData.finding.meta.periodEnd}` : '2026-10-25 ~ 2027-01-02';
    const dataUrl = renderBlueprintCardPng(sim, p);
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
      }
    }
  } catch (err) {
    if (stateMount) {
      stateMount.innerHTML = renderStateBanner('error', err?.message || '데이터 로드 실패');
      wireRetry(stateMount);
    }
  }
})();
