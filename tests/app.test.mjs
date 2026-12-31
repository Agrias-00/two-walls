import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { WALL_LOSS_DB, simulateHouse, diagnoseWalk } from '../src/physics.mjs';
import { analyzeSnapshot } from '../src/finding.mjs';
import { buildReturnIcs, encodeHouseHash, decodeHouseHash, parsePastedAiAnswer } from '../src/plan.mjs';
import { readStateParam, renderStateBanner } from '../src/state.mjs';
import { getHomeMeta, getRouterMeta, getQuestionMeta, getWallPresetMeta } from '../src/meta.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const snapshot = JSON.parse(readFileSync(join(ROOT, 'data', 'genrank-snapshot.json'), 'utf8'));
const official = JSON.parse(readFileSync(join(ROOT, 'data', 'official-routers.json'), 'utf8'));

test('ITU-R P.2040-3 loss ordering: 6GHz > 5GHz > 2.4GHz across materials', () => {
  for (const mat of Object.values(WALL_LOSS_DB)) {
    assert.ok(mat.b6 > mat.b5 && mat.b5 > mat.b24, `${mat.label} loss ordering invalid`);
  }
});

test('2 concrete walls severely attenuate 6GHz on tri-band router', () => {
  const be550 = official.routers.find(r => r.slug === 'tp-link-be550');
  const sim = simulateHouse({ walls: 2, material: 'concrete', ispMbps: 1000, clientGen: 7, routerSpec: be550 });
  assert.equal(sim.bands.b6.supported, true);
  assert.equal(sim.bands.b6.status, '끊김');
  assert.equal(sim.verdict.code, 'wall_kills_6ghz');
});

test('Cat.5 100Mbps wall jack caps BE7200M living room & bedroom <= 94 Mbps', () => {
  const be7200 = official.routers.find(r => r.slug === 'be7200m');
  const sim = simulateHouse({ walls: 2, material: 'concrete', ispMbps: 1000, cat5WallJack: true, routerSpec: be7200 });
  assert.ok(sim.livingMbps <= 94, `livingMbps=${sim.livingMbps}`);
  assert.ok(sim.bedroomMbps <= 94, `bedroomMbps=${sim.bedroomMbps}`);
  assert.equal(sim.verdict.code, 'cap_100m');
});

test('RE305 triggers 100Mbps cap and mesh BE63 reduces traversed walls', () => {
  const re305 = official.routers.find(r => r.slug === '티피링크-re305');
  const be63 = official.routers.find(r => r.slug === 'tp-link-deco-be63');
  const simRep = simulateHouse({ walls: 2, material: 'concrete', ispMbps: 500, routerSpec: re305 });
  assert.equal(simRep.verdict.code, 'cap_100m');
  const simMesh = simulateHouse({ walls: 2, material: 'concrete', ispMbps: 500, routerSpec: be63 });
  assert.ok(simMesh.effectiveWalls < 2);
  assert.ok(simMesh.bedroomMbps > simRep.bedroomMbps);
});

test('overseas eero Pro 7 flagged as krOfficial === false', () => {
  const eero = official.routers.find(r => r.slug === 'amazon-eero-pro-7');
  const sim = simulateHouse({ walls: 2, material: 'concrete', routerSpec: eero });
  assert.equal(sim.verdict.code, 'overseas');
});

test('walk diagnosis distinguishes 100Mbps cap, concrete wall loss, and healthy home', () => {
  assert.equal(diagnoseWalk({ livingMbps: 88, livingRttMs: 12, bedroomMbps: 75, bedroomRttMs: 18, bedroomJitterMs: 3 }).code, 'isp_100m_cap');
  assert.equal(diagnoseWalk({ livingMbps: 412, livingRttMs: 9, bedroomMbps: 34, bedroomRttMs: 68, bedroomJitterMs: 41 }).code, 'wall_loss');
  assert.equal(diagnoseWalk({ livingMbps: 400, livingRttMs: 8, bedroomMbps: 260, bedroomRttMs: 12, bedroomJitterMs: 4 }).code, 'healthy');
});

test('finding invariants on real 10-week GenRank snapshot (0 hardcoded counts)', () => {
  const f = analyzeSnapshot(snapshot, official);
  assert.ok(f.meta.coreAnswers >= 280, `coreAnswers=${f.meta.coreAnswers}`);
  assert.ok(f.stats.dualBandOmitted > 0, 'expected omitted 6GHz warnings');
  assert.ok(f.stats.mentions6GHz > f.stats.warns6GHzWall, 'expected 6GHz wall silence');
  assert.ok(f.stats.repeaterAnswers >= 60, `repeaterAnswers=${f.stats.repeaterAnswers}`);
  assert.ok(f.perQuestion.length >= 4);
});

test('plan helpers: .ics RFC 5545 validity, hash round-trip, AI paste parser', () => {
  const ics = buildReturnIcs('2027-01-05', 'ipTIME BE3600plus', 'https://agrias-00.github.io/two-walls/');
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270105'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270111')); // day before 7-day return deadline
  assert.ok(ics.includes('END:VCALENDAR'));

  const hash = encodeHouseHash({ walls: 3, material: 'brick', ispMbps: 1000, cat5WallJack: true, clientGen: 6.5, routerSlug: 'be7200m', livingMbps: 92, bedroomMbps: 28 });
  const dec = decodeHouseHash(hash);
  assert.equal(dec.walls, 3);
  assert.equal(dec.material, 'brick');
  assert.equal(dec.cat5WallJack, true);
  assert.equal(dec.routerSlug, 'be7200m');
  assert.equal(dec.livingMbps, 92);

  const hits = parsePastedAiAnswer('가성비는 ipTIME BE3600plus, 넓은 집은 Deco BE63 추천합니다.', official.routers);
  assert.ok(hits.some(r => r.slug === 'iptime-be3600plus'));
  assert.ok(hits.some(r => r.slug === 'tp-link-deco-be63'));
});

test('state banners cover loading, slow, error, empty, stale with retry button', () => {
  assert.equal(readStateParam('?state=error'), 'error');
  assert.equal(readStateParam('?state=invalid'), null);
  for (const code of ['loading', 'slow', 'error', 'empty', 'stale']) {
    const html = renderStateBanner(code);
    assert.ok(html.includes(`data-state-view="${code}"`), `missing ${code}`);
  }
  assert.ok(renderStateBanner('error').includes('다시 불러오기'));
  assert.ok(renderStateBanner('empty').includes('다시 불러오기'));
  assert.ok(renderStateBanner('slow').includes('다시 불러오기'));
});

test('meta resolver produces unique title, description, and ogImage per route', () => {
  const f = analyzeSnapshot(snapshot, official);
  const home = getHomeMeta(f);
  const preset = getWallPresetMeta({ id: 'wall-2', label: '벽 2개', summary: '요약' }, f);
  const q = getQuestionMeta(f.perQuestion[0], f);
  const r = official.routers[0];
  const sim = simulateHouse({ walls: 2, routerSpec: r });
  const router = getRouterMeta(r, sim, f);
  const titles = new Set([home.title, preset.title, q.title, router.title]);
  const ogs = new Set([home.ogImage, preset.ogImage, q.ogImage, router.ogImage]);
  assert.equal(titles.size, 4);
  assert.equal(ogs.size, 4);
});
