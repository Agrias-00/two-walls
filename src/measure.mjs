// Live same-origin Wi-Fi walk measurement (거실 → 안방).
// Uses static same-origin probe files (probe-1k.bin, probe-256k.bin) with cache-busting
// timestamps so no external speedtest server or CORS header is needed.

export const SAMPLE_APARTMENT_WALK = {
  isSample: true,
  label: '32평 철근콘크리트 아파트 실측 예시',
  note: '예시 기록입니다. [1단계 · 거실(2m 앞) 재기] → [2단계 · 안방 침대 재기]로 우리 집 실제 속도를 잴 수 있습니다.',
  living: { mbps: 412, rttMs: 9, jitterMs: 2 },
  bedroom: { mbps: 34, rttMs: 68, jitterMs: 41 },
};

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function jitterOf(values) {
  if (values.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < values.length; i++) sum += Math.abs(values[i] - values[i - 1]);
  return Math.round(sum / (values.length - 1));
}

export function getConnectionInfo() {
  if (typeof navigator === 'undefined') return null;
  const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (!c) return null;
  return {
    effectiveType: c.effectiveType || 'unknown',
    downlinkMbps: typeof c.downlink === 'number' ? c.downlink : null,
    rttMs: typeof c.rtt === 'number' ? c.rtt : null,
  };
}

export async function runSpotMeasurement({
  basePrefix = '.',
  onProgress = () => {},
  onSlow = () => {},
  timeoutMs = 10000,
} = {}) {
  const slowTimer = setTimeout(() => {
    onSlow('응답이 3초 이상 걸리고 있습니다. 벽 너머 신호가 약하거나 회선이 혼잡합니다.');
  }, 3000);

  const fetchWithTimeout = async (url) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.arrayBuffer();
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const rtts = [];
    for (let i = 0; i < 5; i++) {
      onProgress(`지연 시간 측정 중 (${i + 1}/5)`);
      const t0 = performance.now();
      await fetchWithTimeout(`${basePrefix}/probe-1k.bin?t=${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`);
      rtts.push(Math.max(1, performance.now() - t0));
    }

    const throughputs = [];
    for (let i = 0; i < 4; i++) {
      onProgress(`전송 속도 측정 중 (${i + 1}/4)`);
      const t0 = performance.now();
      const buf = await fetchWithTimeout(`${basePrefix}/probe-256k.bin?t=${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`);
      const dtSec = Math.max(0.002, (performance.now() - t0) / 1000);
      const mbps = (buf.byteLength * 8) / dtSec / 1_000_000;
      throughputs.push(mbps);
    }

    // Clamp impossible local memory-cache spikes gracefully while preserving real LAN/WAN ratios
    const mbps = Math.max(1, Math.min(2500, Math.round(median(throughputs))));
    const rttMs = Math.max(1, Math.round(median(rtts)));
    const jitterMs = Math.max(0, jitterOf(rtts));

    return {
      isSample: false,
      mbps,
      rttMs,
      jitterMs,
      samples: { rtts: rtts.map(v => Math.round(v)), throughputs: throughputs.map(v => Math.round(v)) },
      connection: getConnectionInfo(),
      measuredAt: new Date().toISOString(),
    };
  } finally {
    clearTimeout(slowTimer);
  }
}
