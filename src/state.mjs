// Explicit UI state handler for loading, slow, error, empty, and stale views.
// Triggered automatically on fetch/measurement failure or via ?state=error|empty|slow|stale|loading.

export const STATE_MESSAGES = {
  loading: {
    code: 'loading',
    badge: '불러오는 중',
    title: '측정 데이터와 집 도면을 불러오는 중입니다',
    body: '잠시만 기다려 주세요. 저장된 GenRank.com 10주 스냅샷을 읽고 있습니다.',
    retry: false,
  },
  slow: {
    code: 'slow',
    badge: '응답 지연',
    title: '응답이 3초 이상 늦어지고 있습니다',
    body: '네트워크가 약한 안방·복도 구간일 수 있습니다. 계속 기다리거나 다시 시도해 주세요.',
    retry: true,
  },
  error: {
    code: 'error',
    badge: '오류 발생',
    title: '데이터를 불러오거나 측정하지 못했습니다',
    body: '인터넷 연결이나 측정 파일(probe-256k.bin) 응답을 확인한 뒤 다시 눌러 주세요.',
    retry: true,
  },
  empty: {
    code: 'empty',
    badge: '빈 결과',
    title: '조건에 맞는 공유기·답변 기록이 없습니다',
    body: '필터나 붙여 넣은 답변에서 일치하는 모델명을 찾지 못했습니다. 조건을 지우고 다시 확인해 보세요.',
    retry: true,
  },
  stale: {
    code: 'stale',
    badge: '이전 주 자료',
    title: '새 주 측정 결과를 기다리는 중입니다',
    body: '가장 최근 완료된 GenRank.com 스냅샷을 보여 주고 있으며, 다음 주 월요일 03:00 KST에 자동 갱신합니다.',
    retry: false,
  },
};

export function readStateParam(search = '') {
  try {
    const p = new URLSearchParams(search);
    const val = (p.get('state') || '').toLowerCase();
    return STATE_MESSAGES[val] ? val : null;
  } catch {
    return null;
  }
}

export function renderStateBanner(stateCode, detail = '') {
  const info = STATE_MESSAGES[stateCode];
  if (!info) return '';
  const body = detail ? `${info.body} (${escapeHtml(detail)})` : info.body;
  const retryBtn = info.retry
    ? '<button type="button" class="btn-secondary" data-action="retry-state">다시 불러오기</button>'
    : '';
  return `
    <div class="state-banner state-${info.code}" role="status" aria-live="polite" data-state-view="${info.code}">
      <span class="state-badge">${escapeHtml(info.badge)}</span>
      <div class="state-copy">
        <strong>${escapeHtml(info.title)}</strong>
        <p>${body}</p>
      </div>
      ${retryBtn}
    </div>
  `;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}
