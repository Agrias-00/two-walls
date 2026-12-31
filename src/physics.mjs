// Pure ITU-R P.2040-3 building material wall-attenuation & throughput model.
// Models Korean apartment concrete walls, 100Mbps Cat.5 wall jacks, dual-band Wi-Fi 7
// without 6GHz, repeater half-duplex halving, and 2-node mesh wall bypass.

export const TX_POWER_DBM = 20; // Korea KC indoor EIRP reference (100 mW)
export const NOISE_FLOOR_DBM = -92;

// One-way penetration loss (dB) per wall, rounded mid-range from ITU-R P.2040-3
export const WALL_LOSS_DB = {
  concrete: { label: '철근콘크리트(18cm)', b24: 12, b5: 19, b6: 22 },
  brick: { label: '벽돌·조적(12cm)', b24: 8, b5: 13, b6: 16 },
  drywall: { label: '석고보드 가벽', b24: 3, b5: 5, b6: 7 },
};

// Free-space path loss (dB) at distance d (meters) and frequency f (MHz)
export function fsplDb(distanceM, freqMHz) {
  const d = Math.max(1, Number(distanceM) || 1);
  return 20 * Math.log10(d) + 20 * Math.log10(freqMHz) - 27.55;
}

// Convert SNR (dB) to realistic single-client throughput fraction of PHY rate
function snrEfficiency(snrDb) {
  if (snrDb <= 4) return 0; // disconnected / unusable
  if (snrDb <= 10) return 0.06;
  if (snrDb <= 16) return 0.16;
  if (snrDb <= 22) return 0.30;
  if (snrDb <= 30) return 0.44;
  if (snrDb <= 38) return 0.54;
  return 0.60; // real-world TCP overhead ceiling (~60% of PHY link)
}

function bandStatus(rssiDbm, supported, mbps) {
  if (!supported) return '미지원';
  if (rssiDbm < -84 || mbps < 8) return '끊김';
  if (rssiDbm < -74 || mbps < 55) return '느림';
  return '원활';
}

function clientMaxBandMbps(band, clientGen) {
  if (band === 6) {
    if (clientGen >= 7) return 2400;
    if (clientGen >= 6.5) return 1200;
    return 0; // Wi-Fi 6 / older phones cannot connect to 6GHz at all
  }
  if (band === 5) {
    if (clientGen >= 7) return 1600;
    if (clientGen >= 6) return 1200;
    return 433;
  }
  return clientGen >= 6 ? 286 : 144;
}

export function simulateHouse({
  walls = 2,
  material = 'concrete',
  distanceM = 11,
  ispMbps = 500,
  cat5WallJack = false,
  clientGen = 7,
  routerSpec,
  repeaterPlacement = 'midpoint', // 'midpoint' | 'bedroom'
} = {}) {
  const mat = WALL_LOSS_DB[material] || WALL_LOSS_DB.concrete;
  const wCount = Math.max(0, Math.min(4, Number(walls) || 0));
  const dist = Math.max(2, Math.min(25, Number(distanceM) || 11));
  const spec = routerSpec || {
    slug: 'iptime-be3600plus',
    name: 'ipTIME BE3600plus',
    kind: 'router',
    wifiGen: 7,
    has6GHz: false,
    max6Mbps: 0,
    max5Mbps: 2882,
    max24Mbps: 688,
    wanMbps: 1000,
    lanMbps: 1000,
    meshNodes: 1,
    krOfficial: true,
  };

  // Effective wired ceiling: min(ISP plan, wall jack Cat.5 100Mbps, router WAN port)
  const effectiveWanCap = Math.min(
    Number(ispMbps) || 500,
    cat5WallJack ? 94 : Number(ispMbps) || 500,
    spec.wanMbps ? Math.round(spec.wanMbps * 0.94) : 940,
  );

  // Mesh second node sits near the hallway/bedroom (reduces walls traversed from w to max(0, w-1))
  const effectiveWalls = spec.kind === 'mesh' && spec.meshNodes >= 2
    ? Math.max(0, Math.floor(wCount / 2))
    : spec.kind === 'repeater'
      ? (repeaterPlacement === 'midpoint' ? Math.max(1, Math.ceil(wCount / 2)) : wCount)
      : wCount;

  const effectiveDist = spec.kind === 'mesh' && spec.meshNodes >= 2
    ? Math.max(3, dist * 0.55)
    : dist;

  // Living room (1 wall-free 2m check)
  const living5 = Math.min(
    effectiveWanCap,
    Math.round(Math.min(spec.max5Mbps || 1200, clientMaxBandMbps(5, clientGen)) * snrEfficiency(TX_POWER_DBM - fsplDb(2, 5200) - NOISE_FLOOR_DBM)),
  );
  const living6 = spec.has6GHz && clientGen >= 6.5
    ? Math.min(
      effectiveWanCap,
      Math.round(Math.min(spec.max6Mbps || 2400, clientMaxBandMbps(6, clientGen)) * snrEfficiency(TX_POWER_DBM - fsplDb(2, 6200) - NOISE_FLOOR_DBM)),
    )
    : 0;
  const livingMbps = Math.max(10, Math.max(living5, living6));

  // Band-by-band bedroom calculation
  const calcBand = (band, freqMHz, lossPerWall, supported, specMax) => {
    if (!supported) {
      return { band, supported: false, lossDb: 0, rssiDbm: null, snrDb: null, mbps: 0, status: '미지원' };
    }
    const totalLoss = fsplDb(effectiveDist, freqMHz) + effectiveWalls * lossPerWall;
    const rssiDbm = Math.round(TX_POWER_DBM - totalLoss);
    const snrDb = rssiDbm - NOISE_FLOOR_DBM;
    let rawMbps = Math.round(Math.min(specMax, clientMaxBandMbps(band, clientGen)) * snrEfficiency(snrDb));
    // Half-duplex penalty for wireless repeaters
    if (spec.kind === 'repeater') {
      rawMbps = Math.round(rawMbps * 0.48);
    }
    const mbps = Math.min(effectiveWanCap, Math.max(0, rawMbps));
    return {
      band,
      supported: true,
      lossDb: Math.round(effectiveWalls * lossPerWall),
      rssiDbm,
      snrDb,
      mbps,
      status: bandStatus(rssiDbm, true, mbps),
    };
  };

  const b6 = calcBand(6, 6200, mat.b6, Boolean(spec.has6GHz && clientGen >= 6.5), spec.max6Mbps || 0);
  const b5 = calcBand(5, 5200, mat.b5, true, spec.max5Mbps || 1200);
  const b24 = calcBand(2.4, 2437, mat.b24, true, spec.max24Mbps || 300);

  const bedroomMbps = Math.max(b6.mbps, b5.mbps, b24.mbps);
  const activeBand = b6.mbps >= b5.mbps && b6.mbps >= b24.mbps && b6.supported && b6.mbps > 0
    ? '6GHz'
    : b5.mbps >= b24.mbps && b5.mbps > 0
      ? '5GHz'
      : '2.4GHz';

  const dropPct = livingMbps > 0 ? Math.max(0, Math.round((1 - bedroomMbps / livingMbps) * 100)) : 0;

  // Compute plain Korean verdict & root bottleneck
  let code = 'ok';
  let label = '안방에서도 원활';
  let reason = `${wCount}개 벽(${mat.label}) 너머에서 ${activeBand}로 약 ${bedroomMbps} Mbps가 남습니다.`;
  let action = '현재 집 구조에 잘 맞습니다. 설치 뒤 거실→안방 실측으로 확인하세요.';

  if (spec.krOfficial === false) {
    code = 'overseas';
    label = '국내 미정발 해외 모델';
    reason = '영문 리뷰 번역으로 한국 AI 답변에 섞인 모델입니다. 전원 규격·KC 인증·국내 A/S 확인이 어렵습니다.';
    action = '국내 정발 메시(TP-Link Deco BE63·XE75 또는 ipTIME Easy Mesh)로 바꾸는 편이 안전합니다.';
  } else if (cat5WallJack || spec.wanMbps <= 100) {
    code = 'cap_100m';
    label = '100Mbps 병목';
    reason = cat5WallJack
      ? `벽 단자함(Cat.5)이 100Mbps에 막혀 ${spec.name}를 사도 거실부터 ${effectiveWanCap} Mbps 이상 안 나옵니다.`
      : `${spec.name} 유선 포트가 100Mbps 규격이라 기가 요금제 속도를 쓰지 못합니다.`;
    action = '공유기 교체 전에 현관 단자함의 선·스위치(Cat.5e/6·기가 포트)부터 확인하세요.';
  } else if (spec.kind === 'repeater' && repeaterPlacement === 'bedroom') {
    code = 'repeater_bad';
    label = '증폭기 오배치';
    reason = '신호가 이미 끊긴 안방에 증폭기를 꽂으면 느린 신호를 그대로 반이중(절반) 재전송합니다.';
    action = '증폭기는 거실과 안방 사이의 복도 중간 지점으로 옮기거나 유선 메시를 쓰세요.';
  } else if (spec.kind === 'repeater') {
    code = 'repeater_half';
    label = '속도 반감 주의';
    reason = `단독 무선 증폭기는 반이중 구조라 같은 대역에서 속도가 약 절반으로 줄어 안방에 ${bedroomMbps} Mbps가 남습니다.`;
    action = '속도 손실이 싫다면 유선 백홀 Easy Mesh나 2노드 메시 세트를 검토하세요.';
  } else if (!spec.has6GHz && spec.wifiGen === 7 && wCount <= 1) {
    code = 'no_6ghz';
    label = '6GHz 빠진 Wi-Fi 7';
    reason = '이름은 Wi-Fi 7(BE)이지만 6GHz가 없는 듀얼밴드 모델입니다. 벽이 적은 거실에서도 6GHz는 쓰지 못합니다.';
    action = '6GHz를 쓰려면 트라이밴드(BE9400QCA·BE550·Deco BE63)로 올려야 합니다.';
  } else if (spec.has6GHz && wCount >= 2 && b6.status !== '원활') {
    code = 'wall_kills_6ghz';
    label = '벽에 6GHz 끊김';
    reason = `${mat.label} 벽 ${wCount}개가 6GHz 신호를 ${b6.lossDb}dB 깎아 안방에서는 ${b6.status}(${b6.mbps} Mbps)입니다.`;
    action = '비싼 트라이밴드 1대보다 2노드 메시(유선 백홀·중간 배치)로 벽을 우회하세요.';
  } else if (bedroomMbps < 50) {
    code = 'dead_zone';
    label = '안방 끊김 위험';
    reason = `${mat.label} 벽 ${wCount}개 뒤에서 ${activeBand}만 겨우 남아(${bedroomMbps} Mbps) 영상 통화·OTT가 버벅거립니다.`;
    action = '공유기 1대 스펙을 올리기보다 2노드 메시(Deco X50·XE75·BE63)로 나누세요.';
  } else if (spec.kind === 'mesh' && spec.meshNodes >= 2) {
    code = 'mesh_ok';
    label = '메시로 벽 우회';
    reason = `노드 2개를 나누면 안방까지 거치는 벽이 ${effectiveWalls}개로 줄어 ${bedroomMbps} Mbps를 유지합니다.`;
    action = '보조 노드를 복도 중간에 두고 설치 직후 안방에서 다시 측정하세요.';
  }

  // Pick a better-fit alternative slug from official catalog
  let altSlug = 'deco-x50';
  if (cat5WallJack) altSlug = 'iptime-ax3000se';
  else if (wCount >= 2 && ispMbps >= 1000) altSlug = 'tp-link-deco-be63';
  else if (wCount >= 2) altSlug = 'deco-x50';
  else if (ispMbps >= 1000 && clientGen >= 7) altSlug = 'tp-link-be550';

  return {
    spec,
    walls: wCount,
    material,
    materialLabel: mat.label,
    distanceM: dist,
    ispMbps,
    cat5WallJack,
    clientGen,
    effectiveWanCap,
    effectiveWalls,
    livingMbps,
    bedroomMbps,
    dropPct,
    activeBand,
    bands: { b6, b5, b24 },
    verdict: { code, label, reason, action },
    altSlug,
  };
}

export function diagnoseWalk({ livingMbps, livingRttMs, bedroomMbps, bedroomRttMs, bedroomJitterMs }) {
  const retention = livingMbps > 0 ? bedroomMbps / livingMbps : 0;
  const dropPct = livingMbps > 0 ? Math.max(0, Math.round((1 - retention) * 100)) : 0;

  if (livingMbps <= 95) {
    return {
      code: 'isp_100m_cap',
      title: '거실부터 100Mbps에 막혀 있습니다',
      dropPct,
      retentionPct: Math.round(retention * 100),
      summary: `거실 속도가 ${livingMbps} Mbps라 공유기보다 단자함·랜선(Cat.5)·100M 요금제가 먼저 병목입니다.`,
      nextStep: '현관 통신 단자함 스위치가 기가비트인지 확인하고, 공유기를 사기 전에 회선 점검을 먼저 요청하세요.',
    };
  }
  if (retention < 0.45 || bedroomJitterMs > 30 || bedroomRttMs > 45) {
    return {
      code: 'wall_loss',
      title: `안방에서 속도가 ${dropPct}% 떨어졌습니다`,
      dropPct,
      retentionPct: Math.round(retention * 100),
      summary: `거실 ${livingMbps} Mbps(${livingRttMs}ms) → 안방 ${bedroomMbps} Mbps(${bedroomRttMs}ms, 흔들림 ${bedroomJitterMs}ms). 전형적인 콘크리트 벽 감쇠 구간입니다.`,
      nextStep: 'Wi-Fi 7 1대 교체보다 2노드 메시(유선 백홀·복도 배치)를 추천합니다.',
    };
  }
  return {
    code: 'healthy',
    title: `벽 너머에서도 ${Math.round(retention * 100)}%가 살아 있습니다`,
    dropPct,
    retentionPct: Math.round(retention * 100),
    summary: `거실 ${livingMbps} Mbps → 안방 ${bedroomMbps} Mbps(${bedroomRttMs}ms). 현재 환경으로 4K 스트리밍과 화상 통화에 충분합니다.`,
    nextStep: '굳이 고가 공유기로 바꿀 필요는 없으며, 기존 기준값을 저장해 두고 필요할 때 다시 재 보세요.',
  };
}

// Fuse real GenRank AI rankings with house-specific wall physics to show rank reversals.
export function rankRoutersForHouse(routers = [], houseConfig = {}, perRouterAudit = {}) {
  const evaluated = routers.map((r, idx) => {
    const sim = simulateHouse({ ...houseConfig, routerSpec: r });
    const audit = perRouterAudit[r.slug] || null;
    const baseGenRank = r.genrankRank ?? (idx + 1);
    const retention = sim.livingMbps > 0 ? sim.bedroomMbps / sim.livingMbps : 0;

    // Fitness score rewards real bedroom throughput, low drop, domestic support, and mesh bypass
    let fitness = sim.bedroomMbps * 1.2 + retention * 90;
    if (r.kind === 'mesh' && r.meshNodes >= 2 && (houseConfig.walls ?? 2) >= 2) fitness += 35;
    if (r.has6GHz && (houseConfig.walls ?? 2) <= 1 && (houseConfig.clientGen ?? 7) >= 6.5) fitness += 22;
    if (sim.verdict.code === 'cap_100m') fitness -= 240;
    if (sim.verdict.code === 'overseas') fitness -= 320;
    if (sim.verdict.code === 'dead_zone') fitness -= 120;
    if (sim.verdict.code === 'repeater_half') fitness -= 65;
    if (sim.verdict.code === 'repeater_bad') fitness -= 140;
    if (sim.verdict.code === 'wall_kills_6ghz') fitness -= 20;
    // Gentle tie-breaker from GenRank rank order
    fitness += Math.max(0, 30 - baseGenRank) * 0.15;

    return {
      slug: r.slug,
      name: r.name,
      genrankRank: baseGenRank,
      genrankUrl: r.genrankUrl || `https://www.genrank.com/ko-kr/e/${encodeURIComponent(r.slug)}`,
      sim,
      audit,
      fitness: Math.round(fitness * 10) / 10,
      houseRank: 0,
      rankShift: 0,
    };
  });

  const sorted = [...evaluated].sort((a, b) => b.fitness - a.fitness || a.genrankRank - b.genrankRank);
  sorted.forEach((entry, i) => {
    entry.houseRank = i + 1;
    entry.rankShift = entry.genrankRank - entry.houseRank; // + = 역전(상승), - = 추락(하락)
  });

  const bySlug = new Map(sorted.map(e => [e.slug, e]));
  const biggestDrop = [...sorted]
    .filter(e => e.genrankRank <= 12)
    .sort((a, b) => a.rankShift - b.rankShift || a.sim.bedroomMbps - b.sim.bedroomMbps)[0] || sorted[sorted.length - 1] || null;
  const biggestRise = [...sorted]
    .filter(e => e.rankShift > 0 && e.sim.spec.krOfficial !== false)
    .sort((a, b) => b.rankShift - a.rankShift || a.houseRank - b.houseRank)[0] || sorted[0] || null;
  const topOmission = [...sorted]
    .filter(e => e.audit && e.audit.mentions >= 10 && !e.sim.spec.has6GHz && e.sim.spec.wifiGen === 7)
    .sort((a, b) => b.audit.no6GHzOmitted - a.audit.no6GHzOmitted || b.audit.mentions - a.audit.mentions)[0]
    || [...sorted].sort((a, b) => (b.audit?.wallSilent || 0) - (a.audit?.wallSilent || 0))[0]
    || null;

  return {
    ranked: sorted,
    bySlug,
    biggestDrop,
    biggestRise,
    topOmission,
  };
}

// Day-6 return-window Before/After verdict using saved baseline vs post-install walk.
export function compareReturnWindow({
  beforeLivingMbps = 0,
  beforeBedroomMbps = 0,
  afterLivingMbps = 0,
  afterBedroomMbps = 0,
  routerName = '새 공유기',
} = {}) {
  const bBed = Math.max(0, Number(beforeBedroomMbps) || 0);
  const aBed = Math.max(0, Number(afterBedroomMbps) || 0);
  const aLiv = Math.max(0, Number(afterLivingMbps) || 0);
  const gainMbps = Math.round(aBed - bBed);
  const gainPct = bBed > 0 ? Math.round(((aBed - bBed) / bBed) * 100) : 0;

  if (aLiv > 0 && aLiv <= 95) {
    return {
      code: 'check_line',
      label: '단자함·회선 먼저 점검',
      gainMbps,
      gainPct,
      summary: `거실부터 ${aLiv} Mbps에 막혀 있어 ${routerName} 성능 문제가 아니라 Cat.5 단자함·100M 회선 병목일 가능성이 큽니다.`,
      action: '반품 전에 현관 단자함 스위치와 벽면 랜선(Cat.5e/6)을 확인하고 통신사 회선 점검을 요청하세요.',
    };
  }
  if (aBed >= 110 || (bBed > 0 && aBed >= bBed * 2 && aBed >= 80)) {
    return {
      code: 'keep',
      label: '유지 추천 (교체 효과 확실)',
      gainMbps,
      gainPct,
      summary: `안방 속도가 ${bBed} Mbps → ${aBed} Mbps(${gainMbps >= 0 ? `+${gainMbps}` : gainMbps} Mbps, ${gainPct >= 0 ? `+${gainPct}` : gainPct}%)로 4K·화상 통화에 충분한 수준까지 올라왔습니다.`,
      action: `${routerName}는 그대로 두고, 이 기록을 기준값으로 남겨 두세요.`,
    };
  }
  return {
    code: 'return_now',
    label: '반품·메시 전환 권장',
    gainMbps,
    gainPct,
    summary: `안방 속도가 ${bBed} Mbps → ${aBed} Mbps(${gainMbps >= 0 ? `+${gainMbps}` : gainMbps} Mbps, ${gainPct >= 0 ? `+${gainPct}` : gainPct}%)에 그쳐 벽 2개 감쇠를 넘지 못했습니다.`,
    action: '7일 반품 마감 전에 단품 교체를 접고 2노드 메시(복도 중간 배치·유선 백홀)로 바꾸는 편이 낫습니다.',
  };
}
