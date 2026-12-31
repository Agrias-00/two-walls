// Architectural floorplan SVG renderer & subtle Web Audio buffering demo
// for 벽 두 개 건너면. Zero emojis, zero external image assets.

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

export function renderBlueprintSvg(sim, { step = 2, showDetail = true, walkerStep = null } = {}) {
  const w = sim.walls;
  const isBad = sim.bedroomMbps < 50 || sim.verdict.code === 'cap_100m' || sim.verdict.code === 'overseas';
  const bedColor = isBad ? '#c2410c' : '#0f766e';
  const isMesh = sim.spec.kind === 'mesh' && sim.spec.meshNodes >= 2;
  const isRepeater = sim.spec.kind === 'repeater';

  // Wall positions inside x=[120..360]
  const wallXs = [];
  if (w === 1) wallXs.push(250);
  else if (w === 2) wallXs.push(198, 294);
  else if (w >= 3) wallXs.push(174, 246, 318);

  const wallRects = wallXs.map((wx, i) => `
    <rect x="${wx}" y="26" width="14" height="128" fill="#1e242b" />
    <text x="${wx + 7}" y="20" text-anchor="middle" font-size="10" fill="#434b54" font-family="ui-monospace, monospace">벽${i + 1}</text>
  `).join('');

  // Signal wave arcs shrinking as they pass each wall
  const waveOpacity = (band) => {
    if (band === 6) return sim.bands.b6.status === '원활' ? 0.92 : sim.bands.b6.status === '느림' ? 0.72 : sim.bands.b6.supported ? 0.62 : 0;
    if (band === 5) return sim.bands.b5.status === '원활' ? 0.92 : sim.bands.b5.status === '느림' ? 0.75 : 0.68;
    return 0.85;
  };
  const b5Color = sim.bands.b5.status === '원활' ? '#0f766e' : sim.bands.b5.status === '느림' ? '#92400e' : '#c2410c';
  const b5Dash = sim.bands.b5.status === '끊김' ? '5 4' : 'none';

  const b6End = step === 0 ? 115 : w === 0 ? 402 : w === 1 ? 258 : 204;
  const b5End = step === 0 ? 115 : w === 0 ? 402 : w === 1 ? 330 : 298;
  const b24End = step === 0 ? 115 : 390;

  const secondNode = isMesh
    ? `<g transform="translate(246,96)">
         <rect x="-18" y="-13" width="36" height="26" rx="2" fill="#0f766e" />
         <text x="0" y="4" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">메시2</text>
       </g>`
    : isRepeater
      ? `<g transform="translate(246,96)">
           <rect x="-20" y="-13" width="40" height="26" rx="2" fill="#92400e" />
           <text x="0" y="4" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">증폭기</text>
         </g>`
      : '';

  const walkerX = walkerStep === 0 ? 112 : walkerStep === 1 ? 246 : walkerStep === 2 ? 410 : null;
  const walkerLabel = walkerStep === 0 ? '4K·화상 원활' : walkerStep === 1 ? '화질 저하' : sim.bedroomMbps >= 80 ? '안방 양호' : '버퍼링·끊김';
  const walkerColor = walkerStep === 0 ? '#0f766e' : walkerStep === 1 ? '#92400e' : bedColor;
  const walkerMarker = walkerX !== null ? `
    <g class="walker-marker" transform="translate(${walkerX}, 54)">
      <circle cx="0" cy="0" r="6" fill="${walkerColor}" stroke="#fffdf8" stroke-width="2" />
      <rect x="-40" y="-24" width="80" height="17" rx="2" fill="${walkerColor}" />
      <text x="0" y="-12" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fff">${walkerLabel}</text>
    </g>
  ` : '';

  const bedLabel = step === 0 ? '측정 대기' : `${sim.bedroomMbps} Mbps`;
  const lossTag = showDetail && w > 0
    ? `<text x="246" y="173" text-anchor="middle" font-size="11" fill="#434b54" font-family="ui-monospace, monospace">${escapeHtml(sim.materialLabel)} × ${w}개 · ${sim.bands.b6.supported ? `6GHz -${sim.bands.b6.lossDb}dB` : '6GHz 미지원'} / 5GHz -${sim.bands.b5.lossDb}dB</text>`
    : `<text x="246" y="173" text-anchor="middle" font-size="11" fill="#434b54" font-family="ui-monospace, monospace">요금제 ${sim.ispMbps} Mbps${sim.cat5WallJack ? ' · Cat.5 단자함 100M 제한' : ''}</text>`;

  return `
    <svg viewBox="0 0 480 184" class="blueprint-svg" role="img" aria-label="거실 공유기에서 ${escapeHtml(sim.materialLabel)} 벽 ${w}개를 지나 안방까지 도달하는 속도 도면: 거실 ${sim.livingMbps} Mbps, 안방 ${sim.bedroomMbps} Mbps">
      <rect x="12" y="26" width="456" height="128" fill="#fffdf8" stroke="#1e242b" stroke-width="2" />
      <!-- Zone labels -->
      <text x="64" y="46" text-anchor="middle" font-size="11.5" font-weight="700" fill="#1e242b">거실</text>
      <text x="246" y="46" text-anchor="middle" font-size="10.5" fill="#434b54">복도·중간 공간</text>
      <text x="412" y="46" text-anchor="middle" font-size="11.5" font-weight="700" fill="${bedColor}">안방</text>

      <!-- Signal tracks (6GHz / 5GHz / 2.4GHz) -->
      ${sim.bands.b6.supported ? `
        <line class="wave-arc" x1="88" y1="74" x2="${b6End}" y2="74" stroke="#c2410c" stroke-width="3" stroke-dasharray="${w >= 2 ? '5 4' : 'none'}" opacity="${waveOpacity(6)}" />
        <text x="92" y="68" font-size="10.5" font-weight="600" fill="#c2410c" font-family="ui-monospace, monospace">6GHz ${sim.bands.b6.status}</text>
      ` : `
        <line x1="88" y1="74" x2="152" y2="74" stroke="#7c858e" stroke-width="1.5" stroke-dasharray="3 3" />
        <text x="92" y="68" font-size="10.5" font-weight="600" fill="#434b54" font-family="ui-monospace, monospace">6GHz 미지원</text>
      `}

      <line class="wave-arc" x1="88" y1="98" x2="${b5End}" y2="98" stroke="${b5Color}" stroke-width="3" stroke-dasharray="${b5Dash}" opacity="${waveOpacity(5)}" />
      <text x="92" y="92" font-size="10.5" font-weight="600" fill="${b5Color}" font-family="ui-monospace, monospace">5GHz ${sim.bands.b5.status}</text>

      <line class="wave-arc" x1="88" y1="122" x2="${b24End}" y2="122" stroke="#1e242b" stroke-width="2.2" opacity="${waveOpacity(2.4)}" />
      <text x="92" y="116" font-size="10.5" font-weight="600" fill="#1e242b" font-family="ui-monospace, monospace">2.4GHz ${sim.bands.b24.status}</text>

      <!-- Structural walls -->
      ${wallRects}

      <!-- Living room router -->
      <rect x="28" y="68" width="58" height="44" rx="2" fill="#0f766e" />
      <text x="57" y="88" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">공유기</text>
      <text x="57" y="103" text-anchor="middle" font-size="10" font-weight="700" fill="#ffffff" font-family="ui-monospace, monospace">${sim.livingMbps}M</text>

      ${secondNode}
      ${walkerMarker}

      <!-- Bedroom phone / bed -->
      <rect x="366" y="66" width="88" height="50" rx="2" fill="${bedColor}" />
      <text x="410" y="87" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">안방 침대</text>
      <text x="410" y="105" text-anchor="middle" font-size="11.5" font-weight="700" fill="#fff" font-family="ui-monospace, monospace">${bedLabel}</text>

      <!-- Dimension baseline -->
      <text x="64" y="143" text-anchor="middle" font-size="10.5" fill="#434b54" font-family="ui-monospace, monospace">거실 ${sim.livingMbps} Mbps</text>
      <text x="410" y="143" text-anchor="middle" font-size="10.5" font-weight="700" fill="${bedColor}" font-family="ui-monospace, monospace">-${sim.dropPct}% 손실</text>
      ${lossTag}
    </svg>
  `;
}

export function renderSparklineSvg(weeklySeries = [], weeks = [], { accent = '#0f766e' } = {}) {
  const vals = Array.isArray(weeklySeries) && weeklySeries.length ? weeklySeries : [0];
  const W = 136;
  const H = 38;
  const padX = 6;
  const padTop = 6;
  const padBot = 14;
  const maxV = Math.max(1, ...vals);
  const lastV = vals[vals.length - 1];
  const pts = vals.map((v, i) => {
    const x = vals.length === 1 ? W / 2 : padX + (i / (vals.length - 1)) * (W - padX * 2);
    const y = (H - padBot) - (v / maxV) * (H - padTop - padBot);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const lastPt = pts[pts.length - 1].split(',');
  const labelStart = weeks[0] ? weeks[0].slice(5) : '';
  const labelEnd = weeks[weeks.length - 1] ? weeks[weeks.length - 1].slice(5) : '';
  return `
    <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="sparkline-svg" role="img" aria-label="10주(${labelStart}~${labelEnd}) AI 답변 언급 추이: 최고 ${maxV}건, 최근 ${lastV}건">
      <line x1="${padX}" y1="${H - padBot}" x2="${W - padX}" y2="${H - padBot}" stroke="#c8c0b0" stroke-width="1" />
      <polyline fill="none" stroke="${accent}" stroke-width="1.8" points="${pts.join(' ')}" />
      <circle cx="${lastPt[0]}" cy="${lastPt[1]}" r="2.6" fill="${accent}" />
      <text x="${padX}" y="${H - 3}" font-size="8.5" fill="#434b54" font-family="ui-monospace, monospace">0~${maxV}건</text>
      <text x="${W - padX}" y="${H - 3}" text-anchor="end" font-size="8.5" font-weight="700" fill="${accent}" font-family="ui-monospace, monospace">최근 ${lastV}건</text>
    </svg>
  `;
}

export function renderVerdictPill(verdict) {
  const cls = ['cap_100m', 'overseas', 'dead_zone', 'repeater_bad'].includes(verdict.code)
    ? 'status-bad'
    : ['wall_kills_6ghz', 'repeater_half', 'no_6ghz'].includes(verdict.code)
      ? 'status-warn'
      : 'status-good';
  return `<span class="status-pill ${cls}">${escapeHtml(verdict.label)}</span>`;
}

export function playWallDemoAudio({ walls = 2, muted = false } = {}) {
  if (muted || typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    // Play 3 short clicks simulating a voice call / video cutting out behind concrete walls
    const scheduleTone = (start, dur, freq, gainPeak) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    // Living room clear chime
    scheduleTone(now, 0.22, 660, 0.08);
    // Wall 1 muffled
    if (walls >= 1) scheduleTone(now + 0.38, 0.16, 440, 0.055);
    // Wall 2+ choppy stutter representing buffering
    if (walls >= 2) {
      scheduleTone(now + 0.72, 0.07, 290, 0.045);
      scheduleTone(now + 0.90, 0.06, 260, 0.035);
      scheduleTone(now + 1.12, 0.08, 220, 0.03);
    }
    setTimeout(() => { ctx.close().catch(() => {}); }, 1600);
  } catch {
    // Audio playback is strictly optional; captions always display.
  }
}
