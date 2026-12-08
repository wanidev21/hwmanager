// 장애 티켓 — 해결한 티켓 → 지식베이스 초안 (고객 정보 가림)
// pages/tickets.html의 일부를 기능별로 나눈 파일. 화면 조각 스크립트와 같은 전역 스코프에서 실행되고,
// 조각의 <script> 보다 먼저 불러온다(loadPage). 불러올 때는 선언만 하고, 조각의 변수는 함수 안에서만 쓴다.
// 함수 이름은 다른 화면과 겹치지 않게(페이지 접두어) — 화면을 다시 열 때 복원 대상(_pageGlobals)이 아님

// ── 해결한 티켓 → 지식베이스 초안 (개인 KB) ──
// 증상·분석·조치 계획·조치 결과를 채운 등록 창을 KB 화면에서 엶. 저장은 사용자가 확인 후.
// 다른 현장에서도 다시 볼 문서이므로 고객사명·호스트명·S/N·IP·케이스 번호는 표시로 바꿔 둠
function tkKbMask(text, t, a) {
  let s = String(text || '');
  const reEsc = v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 영문·숫자 식별자(호스트명·S/N·케이스 번호)는 앞뒤가 영문·숫자·-·_가 아닐 때만, 대소문자 무시
  // (호스트명 'db'가 'standby' 가운데를 바꾸지 않도록)
  const ident = (v, tag) => {
    v = String(v || '').trim();
    if (v.length < 2) return;
    s = s.replace(new RegExp(`(^|[^0-9A-Za-z_-])${reEsc(v)}(?![0-9A-Za-z_-])`, 'gi'), `$1${tag}`);
  };
  // 고객사명은 뒤에 조사가 붙으므로(…부는) 경계 없이, 대소문자 무시
  const name = (v, tag) => {
    v = String(v || '').trim();
    if (v.length < 2) return;
    s = s.replace(new RegExp(reEsc(v), 'gi'), tag);
  };
  name(ticketCusts[t.customer_id], '[고객사]');
  // 장비가 목록에 없을 때도 티켓에 남은 이름·S/N으로 가림
  [a?.hostname, t.asset_host].forEach(v => ident(v, '[호스트]'));
  [a?.serial, t.asset_serial].forEach(v => ident(v, '[S/N]'));
  ident(t.case_no, '[케이스]');
  // IPv6: 콜론이 들어간 토큰을 하나씩 검사 — 시각(12:30:45)·MAC(aa:bb:cc:dd:ee:ff)은 제외
  s = s.replace(/[0-9A-Fa-f:.]*:[0-9A-Fa-f:.]*/g, tok => tkIsIPv6(tok) ? '[IP]' : tok);
  s = s.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP]');   // IPv4 (IPv6 다음에 — ::ffff:1.2.3.4가 두 번 바뀌지 않도록)
  return s;
}
function tkIsIPv6(tok) {
  const v = tok.replace(/^[.]+|[.]+$/g, '');
  if (!v.includes(':')) return false;
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(v)) return false;                      // 시각
  if (/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(v)) return false;                // MAC
  if ((v.match(/::/g) || []).length > 1) return false;
  let groups = v.split(':');
  let need = 8;
  const last = groups[groups.length - 1];
  if (last.includes('.')) {                                                      // IPv4 포함형 (::ffff:1.2.3.4)
    if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(last)) return false;
    groups = groups.slice(0, -1); need = 6;
  }
  if (v.includes('::')) {
    const filled = groups.filter(g => g !== '');
    return filled.length < need && filled.every(g => /^[0-9a-f]{1,4}$/i.test(g)) && (filled.length > 0 || v === '::' || last.includes('.') || v.length > 2);
  }
  return groups.length === need && groups.every(g => /^[0-9a-f]{1,4}$/i.test(g));
}
function tkToKb(id) {
  if (FS.pcOnly('지식베이스 정리')) return;
  const t = allTickets.find(x => x.id === id);
  if (!t) return;
  const a = ticketAssets.find(x => x.id === t.asset_id);
  const m = v => tkKbMask(v, t, a);
  const symLogs = (tlTicketId === id ? tlLogs : []).filter(l => l.type === '증상' && l.text).map(l => l.text);
  const solution = [
    t.action_plan && '[조치 계획]\n' + t.action_plan,
    t.action && '[조치 결과]\n' + t.action,
  ].filter(Boolean).join('\n\n');
  const vendor = String(t.case_vendor || '').trim().split(/[\s·/,]+/)[0] || '';
  window.hwPageFilter = {
    page: 'kb',
    kbDraft: {
      at: Date.now(),   // 오래된(버려진) 초안은 KB 화면이 무시
      title: m(t.title),
      symptom: m(t.symptom || symLogs.join('\n')),
      cause: m(t.analysis),
      solution: m(solution),
      vendors: vendor && !/^\d/.test(vendor) ? [vendor] : [],
      keywords: [a?.model, a?.device_type].map(v => String(v || '').trim()).filter(Boolean),
    },
  };
  loadPage('kb', { force: true });
}
