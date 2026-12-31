// Architectural floorplan SVG renderer & subtle Web Audio buffering demo
// for 벽 두 개 건너면. Zero emojis, zero external image assets.

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

export function renderBlueprintSvg(sim, { step = 2, showDetail = true } = {}) {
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
    <text x="${wx + 7}" y="20" text-anchor="middle" font-size="10" fill="#59626b" font-family="ui-monospace, monospace">벽${i + 1}</text>
  `).join('');

  // Signal wave arcs shrinking as they pass each wall
  const waveOpacity = (band) => {
    if (band === 6) return sim.bands.b6.status === '원활' ? 0.9 : sim.bands.b6.status === '느림' ? 0.45 : sim.bands.b6.supported ? 0.14 : 0;
    if (band === 5) return sim.bands.b5.status === '원활' ? 0.85 : sim.bands.b5.status === '느림' ? 0.45 : 0.14;
    return 0.72;
  };

  const b6End = step === 0 ? 115 : w === 0 ? 402 : w === 1 ? 258 : 204;
  const b5End = step === 0 ? 115 : w === 0 ? 402 : w === 1 ? 330 : 298;
  const b24End = step === 0 ? 115 : 390;

  const secondNode = isMesh
    ? `<g transform="translate(246,96)">
         <rect x="-15" y="-12" width="30" height="24" rx="2" fill="#0f766e" />
         <text x="0" y="4" text-anchor="middle" font-size="9" font-weight="700" fill="#fff">메시2</text>
       </g>`
    : isRepeater
      ? `<g transform="translate(246,96)">
           <rect x="-17" y="-12" width="34" height="24" rx="2" fill="#92400e" />
           <text x="0" y="4" text-anchor="middle" font-size="9" font-weight="700" fill="#fff">증폭기</text>
         </g>`
      : '';

  const bedLabel = step === 0 ? '측정 대기' : `${sim.bedroomMbps} Mbps`;
  const lossTag = showDetail && w > 0
    ? `<text x="246" y="172" text-anchor="middle" font-size="10.5" fill="#59626b" font-family="ui-monospace, monospace">${escapeHtml(sim.materialLabel)} × ${w}개 · ${sim.bands.b6.supported ? `6GHz -${sim.bands.b6.lossDb}dB` : '6GHz 미지원'} / 5GHz -${sim.bands.b5.lossDb}dB</text>`
    : `<text x="246" y="172" text-anchor="middle" font-size="10.5" fill="#59626b" font-family="ui-monospace, monospace">요금제 ${sim.ispMbps} Mbps${sim.cat5WallJack ? ' · Cat.5 단자함 100M 제한' : ''}</text>`;

  return `
    <svg viewBox="0 0 480 184" class="blueprint-svg" role="img" aria-label="거실 공유기에서 ${escapeHtml(sim.materialLabel)} 벽 ${w}개를 지나 안방까지 도달하는 속도 도면: 거실 ${sim.livingMbps} Mbps, 안방 ${sim.bedroomMbps} Mbps">
      <rect x="12" y="26" width="456" height="128" fill="#fffdf8" stroke="#1e242b" stroke-width="2" />
      <!-- Zone labels -->
      <text x="64" y="46" text-anchor="middle" font-size="11" font-weight="700" fill="#1e242b">거실</text>
      <text x="246" y="46" text-anchor="middle" font-size="10" fill="#59626b">복도·중간 공간</text>
      <text x="412" y="46" text-anchor="middle" font-size="11" font-weight="700" fill="${bedColor}">안방</text>

      <!-- Signal tracks (6GHz / 5GHz / 2.4GHz) -->
      ${sim.bands.b6.supported ? `
        <line class="wave-arc" x1="88" y1="74" x2="${b6End}" y2="74" stroke="#c2410c" stroke-width="3" stroke-dasharray="${w >= 2 ? '5 4' : 'none'}" opacity="${waveOpacity(6)}" />
        <text x="92" y="69" font-size="9.5" fill="#c2410c" font-family="ui-monospace, monospace">6GHz ${sim.bands.b6.status}</text>
      ` : `
        <line x1="88" y1="74" x2="152" y2="74" stroke="#9aa2aa" stroke-width="1.5" stroke-dasharray="3 3" />
        <text x="92" y="69" font-size="9.5" fill="#59626b" font-family="ui-monospace, monospace">6GHz 미지원</text>
      `}

      <line class="wave-arc" x1="88" y1="98" x2="${b5End}" y2="98" stroke="#0f766e" stroke-width="3" opacity="${waveOpacity(5)}" />
      <text x="92" y="93" font-size="9.5" fill="#0f766e" font-family="ui-monospace, monospace">5GHz ${sim.bands.b5.status}</text>

      <line class="wave-arc" x1="88" y1="122" x2="${b24End}" y2="122" stroke="#1e242b" stroke-width="2" opacity="${waveOpacity(2.4)}" />
      <text x="92" y="117" font-size="9.5" fill="#1e242b" font-family="ui-monospace, monospace">2.4GHz ${sim.bands.b24.status}</text>

      <!-- Structural walls -->
      ${wallRects}

      <!-- Living room router -->
      <rect x="28" y="68" width="58" height="44" rx="2" fill="#0f766e" />
      <text x="57" y="88" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">공유기</text>
      <text x="57" y="103" text-anchor="middle" font-size="9" fill="#d9f2ec" font-family="ui-monospace, monospace">${sim.livingMbps}M</text>

      ${secondNode}

      <!-- Bedroom phone / bed -->
      <rect x="366" y="66" width="88" height="50" rx="2" fill="${bedColor}" />
      <text x="410" y="87" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">안방 침대</text>
      <text x="410" y="105" text-anchor="middle" font-size="11" font-weight="700" fill="#fff" font-family="ui-monospace, monospace">${bedLabel}</text>

      <!-- Dimension baseline -->
      <text x="64" y="142" text-anchor="middle" font-size="10" fill="#59626b" font-family="ui-monospace, monospace">거실 ${sim.livingMbps} Mbps</text>
      <text x="410" y="142" text-anchor="middle" font-size="10" font-weight="700" fill="${bedColor}" font-family="ui-monospace, monospace">-${sim.dropPct}% 손실</text>
      ${lossTag}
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
