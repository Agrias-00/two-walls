// Return-visit storage, 7-day return .ics reminder, share-hash encoding,
// browser-only pasted AI answer parser, and blueprint diagnostic PNG export.

const STORAGE_KEY = 'two-walls-plan-v1';

export function loadSavedPlan() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { baselines: [], shortlist: [], lastLatestWeek: null };
    const d = JSON.parse(raw);
    return {
      baselines: Array.isArray(d.baselines) ? d.baselines : [],
      shortlist: Array.isArray(d.shortlist) ? d.shortlist : [],
      lastLatestWeek: d.lastLatestWeek || null,
    };
  } catch {
    return { baselines: [], shortlist: [], lastLatestWeek: null };
  }
}

export function savePlan(plan) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plan));
    return true;
  } catch {
    return false;
  }
}

export function encodeHouseHash({ walls, material, ispMbps, cat5WallJack, clientGen, routerSlug, livingMbps, bedroomMbps, beforeLivingMbps, beforeBedroomMbps }) {
  const p = new URLSearchParams();
  p.set('w', String(walls));
  p.set('mat', material);
  p.set('isp', String(ispMbps));
  if (cat5WallJack) p.set('cat5', '1');
  p.set('c', String(clientGen));
  if (routerSlug) p.set('m', routerSlug);
  if (livingMbps != null) p.set('a', String(livingMbps));
  if (bedroomMbps != null) p.set('b', String(bedroomMbps));
  if (beforeLivingMbps != null) p.set('bl', String(beforeLivingMbps));
  if (beforeBedroomMbps != null) p.set('bb', String(beforeBedroomMbps));
  return `#${p.toString()}`;
}

export function decodeHouseHash(hash = '') {
  const raw = String(hash).replace(/^#/, '');
  if (!raw) return {};
  const p = new URLSearchParams(raw);
  const out = {};
  if (p.has('w')) out.walls = Math.max(0, Math.min(4, Number(p.get('w')) || 0));
  if (p.has('mat') && ['concrete', 'brick', 'drywall'].includes(p.get('mat'))) out.material = p.get('mat');
  if (p.has('isp')) out.ispMbps = Number(p.get('isp')) || 500;
  if (p.has('cat5')) out.cat5WallJack = p.get('cat5') === '1';
  if (p.has('c')) out.clientGen = Number(p.get('c')) || 7;
  if (p.has('m')) out.routerSlug = p.get('m');
  if (p.has('a')) out.livingMbps = Number(p.get('a')) || null;
  if (p.has('b')) out.bedroomMbps = Number(p.get('b')) || null;
  if (p.has('bl')) out.beforeLivingMbps = Number(p.get('bl')) || null;
  if (p.has('bb')) out.beforeBedroomMbps = Number(p.get('bb')) || null;
  return out;
}

function pad(n) { return String(n).padStart(2, '0'); }
function icsDate(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}
function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return dt;
}
function escapeIcs(text) {
  return String(text || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function buildReturnIcs(installDateStr, routerName, shareUrl = 'https://agrias-00.github.io/two-walls/') {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(installDateStr) ? installDateStr : new Date().toISOString().slice(0, 10);
  const day1 = icsDate(addDays(base, 0));
  const day1End = icsDate(addDays(base, 1));
  const day6 = icsDate(addDays(base, 6));
  const day6End = icsDate(addDays(base, 7));
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const safeName = escapeIcs(routerName || '새 공유기');
  const safeUrl = escapeIcs(shareUrl);

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//two-walls//GenRank//KO',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:two-walls-install-${base}@genrank`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day1}`,
    `DTEND;VALUE=DATE:${day1End}`,
    `SUMMARY:${safeName} 설치 첫날 거실→안방 속도 측정`,
    `DESCRIPTION:설치 직후 안방에서 다시 재고 교체 전 기준값과 비교하세요. ${safeUrl}`,
    'END:VEVENT',
    'BEGIN:VEVENT',
    `UID:two-walls-return-${base}@genrank`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day6}`,
    `DTEND;VALUE=DATE:${day6End}`,
    `SUMMARY:${safeName} 반품 마감 하루 전 재측정`,
    `DESCRIPTION:단순 변심 반품 기한(보통 7일) 하루 전입니다. 안방 속도가 기대에 못 미치면 반품·메시 전환을 결정하세요. ${safeUrl}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function parsePastedAiAnswer(text, routers = []) {
  const hay = String(text || '').toLowerCase();
  if (!hay.trim()) return [];
  const hits = [];
  for (const r of routers) {
    const names = [r.name, ...(r.aliases || [])].filter(Boolean);
    const matched = names.some(n => hay.includes(n.toLowerCase()));
    if (matched) hits.push(r);
  }
  return hits;
}

export function buildInstallCheckText({ routerName, walls, materialLabel, ispMbps, cat5WallJack }) {
  return [
    `[공유기 설치·단자함 확인 메모]`,
    `- 후보 제품: ${routerName}`,
    `- 집 구조: ${materialLabel} 벽 ${walls}개 / 요금제 ${ispMbps}Mbps${cat5WallJack ? ' (Cat.5 100M 단자함 주의)' : ''}`,
    `1. 현관 통신 단자함 스위치가 기가비트(1000Mbps)인지 확인`,
    `2. 벽면 랜선 피복에 Cat.5e 또는 Cat.6 표기가 있는지 확인`,
    `3. 설치 첫날 거실·안방 속도를 측정하고, 기대 이하일 경우 7일 이내 반품 여부 결정`,
  ].join('\n');
}

export function renderBlueprintCardPng(sim, periodText = '2026-10-25 ~ 2027-01-02', { rankEntry = null, audit = null } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#f4f1ea';
  ctx.fillRect(0, 0, 960, 600);

  // Drafting grid
  ctx.strokeStyle = 'rgba(30,36,43,0.06)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 960; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 600); ctx.stroke(); }
  for (let y = 0; y <= 600; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(960, y); ctx.stroke(); }

  // Header
  ctx.fillStyle = '#1e242b';
  ctx.font = 'bold 34px Pretendard, sans-serif';
  ctx.fillText('벽 두 개 건너면 — 우리 집 Wi-Fi 진단표', 56, 76);

  ctx.fillStyle = '#434b54';
  ctx.font = '20px Pretendard, sans-serif';
  const rankTag = rankEntry
    ? ` · GenRank #${rankEntry.genrankRank} → 우리 집 #${rankEntry.houseRank}`
    : '';
  ctx.fillText(`${sim.spec.name} · ${sim.materialLabel} 벽 ${sim.walls}개 · ${sim.ispMbps}Mbps${rankTag}`, 56, 114);

  // Floorplan bar
  ctx.fillStyle = '#fffdf8';
  ctx.strokeStyle = '#1e242b';
  ctx.lineWidth = 2.5;
  ctx.fillRect(56, 156, 848, 220);
  ctx.strokeRect(56, 156, 848, 220);

  // Router box (left)
  ctx.fillStyle = '#0f766e';
  ctx.fillRect(96, 232, 120, 68);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px Pretendard, sans-serif';
  ctx.fillText('거실 공유기', 112, 272);
  ctx.fillStyle = '#0f766e';
  ctx.font = 'bold 28px Pretendard, sans-serif';
  ctx.fillText(`${sim.livingMbps} Mbps`, 92, 344);

  // Walls
  const wallCount = Math.max(1, sim.walls);
  for (let i = 0; i < sim.walls; i++) {
    const wx = 300 + i * (260 / wallCount);
    ctx.fillStyle = '#1e242b';
    ctx.fillRect(wx, 174, 24, 184);
    ctx.fillStyle = '#434b54';
    ctx.font = '15px Pretendard, sans-serif';
    ctx.fillText(`벽 ${i + 1}`, wx - 4, 206);
  }

  // Bedroom box (right)
  const bad = sim.bedroomMbps < 50 || sim.verdict.code === 'cap_100m' || sim.verdict.code === 'overseas';
  ctx.fillStyle = bad ? '#c2410c' : '#0f766e';
  ctx.fillRect(720, 232, 140, 68);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px Pretendard, sans-serif';
  ctx.fillText('안방 침대', 754, 272);
  ctx.fillStyle = bad ? '#c2410c' : '#0f766e';
  ctx.font = 'bold 28px Pretendard, sans-serif';
  ctx.fillText(`${sim.bedroomMbps} Mbps (-${sim.dropPct}%)`, 650, 344);

  // Verdict
  ctx.fillStyle = bad ? '#c2410c' : '#0f766e';
  ctx.font = 'bold 30px Pretendard, sans-serif';
  ctx.fillText(`판정: ${sim.verdict.label}`, 56, 444);

  ctx.fillStyle = '#1e242b';
  ctx.font = '20px Pretendard, sans-serif';
  ctx.fillText(sim.verdict.reason.slice(0, 56), 56, 486);
  if (audit && audit.mentions > 0) {
    const omitLine = !sim.spec.has6GHz && sim.spec.wifiGen === 7
      ? `AI 10주 언급 ${audit.mentions}건 중 6GHz 미지원 미고지 ${audit.no6GHzOmitted}건 (${audit.no6GHzOmittedPct}%)`
      : `AI 10주 언급 ${audit.mentions}건 중 콘크리트 벽 미언급 ${audit.wallSilent}건 (${audit.wallSilentPct}%)`;
    ctx.fillStyle = '#434b54';
    ctx.fillText(omitLine, 56, 518);
  } else if (sim.verdict.reason.length > 56) {
    ctx.fillText(sim.verdict.reason.slice(56, 112), 56, 518);
  }

  // Footer
  ctx.fillStyle = '#434b54';
  ctx.font = '17px Pretendard, sans-serif';
  ctx.fillText(`출처: GenRank.com · 측정 기간 ${periodText} · ITU-R P.2040-3 벽 감쇠 모델`, 56, 562);

  return canvas.toDataURL('image/png');
}
