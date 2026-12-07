// 장애 티켓 — 정리 칸 임시 저장 (이 기기 localStorage)
// pages/tickets.html의 일부를 기능별로 나눈 파일. 화면 조각 스크립트와 같은 전역 스코프에서 실행되고,
// 조각의 <script> 보다 먼저 불러온다(loadPage). 불러올 때는 선언만 하고, 조각의 변수는 함수 안에서만 쓴다.
// 함수 이름은 다른 화면과 겹치지 않게(페이지 접두어) — 화면을 다시 열 때 복원 대상(_pageGlobals)이 아님

// ── 정리 칸 임시 저장 (이 기기 localStorage, 계정·티켓·칸별, 7일) ──
// 화면을 옮기거나 앱이 종료·자동 로그아웃돼도 쓰던 분석·조치 내용이 남도록. 저장·취소하면 지움
const TD_DRAFT_TTL = 7 * 86400000;
function tdDraftKey(id, key) { return `hw-draft:${FS.getCurrentUser()?.uid || ''}:${id}:${key}`; }
// 반환: { at, v: 입력값, base: 쓰기 시작할 때 저장돼 있던 값 } | null
function tdDraftGet(id, key) {
  if (!id) return null;
  try {
    const d = JSON.parse(localStorage.getItem(tdDraftKey(id, key)) || 'null');
    if (!d) return null;
    if (Date.now() - d.at > TD_DRAFT_TTL) { localStorage.removeItem(tdDraftKey(id, key)); return null; }
    return d;
  } catch (e) { return null; }
}
function tdDraftClear(id, key) { try { localStorage.removeItem(tdDraftKey(id, key)); } catch (e) {} }
function tdFormValues(key) {
  const o = {};
  document.querySelectorAll(`#td-sec-${key} [id^="td-e-"]`).forEach(el => { o[el.id] = el.value; });
  return o;
}
// 티켓에 지금 저장돼 있는 값 (편집 칸 id → 값)
function tdSavedValues(key) {
  const t = allTickets.find(x => x.id === tlTicketId) || {};
  return key === 'case'
    ? { 'td-e-case_no': t.case_no || '', 'td-e-case_opened': t.case_opened || FS.localDate(), 'td-e-case_vendor': t.case_vendor || '', 'td-e-log_note': t.log_note || '' }
    : { ['td-e-' + key]: t[TD_FIELD[key]] || '' };
}
const tdSameValues = (a, b) => Object.keys({ ...a, ...b }).every(i => (a[i] || '').trim() === (b[i] || '').trim());
// 저장된 값과 다른지 (임시 저장할 가치가 있는지)
function tdFormChanged(key) { return !tdSameValues(tdFormValues(key), tdSavedValues(key)); }
function tdDraftSave(key) {
  if (!tlTicketId) return;
  try {
    if (!tdFormChanged(key)) { tdDraftClear(tlTicketId, key); return; }
    const prev = tdDraftGet(tlTicketId, key);
    const base = prev ? prev.base : tdSavedValues(key);   // 처음 쓰기 시작할 때의 저장값 (다른 기기 저장 감지용)
    localStorage.setItem(tdDraftKey(tlTicketId, key), JSON.stringify({ at: Date.now(), v: tdFormValues(key), base }));
  } catch (e) {}
}
function tdDraftHint(id, key) {
  return tdDraftGet(id, key) ? `<button class="td-draft" onclick="tdEdit('${key}')">${FS.icon('edit', 14)} 작성 중이던 내용 있음 — 이어서 쓰기</button>` : '';
}
async function tdCancel(key) {
  if (tdFormChanged(key) && !await Dialog.confirm('작성한 내용을 저장하지 않고 버릴까요?', true)) return;
  tdDraftClear(tlTicketId, key);
  tdEditing = null; tdCompleteAfter = null;
  tlRenderInfo();
}
// 이 기기에 임시 저장된 내용이 있으면 이어서 쓰기. 그사이 다른 곳에서 이 칸을 저장했으면 어느 쪽을 쓸지 확인
async function tdDraftRestore(key) {
  const id = tlTicketId;
  const d = tdDraftGet(id, key);
  if (!d || !d.v) return;
  const saved = tdSavedValues(key);
  if (tdSameValues(d.v, saved)) { tdDraftClear(id, key); return; }   // 이미 같은 내용이 저장됨
  if (d.base && !tdSameValues(d.base, saved)
      && !await Dialog.confirm('임시 저장한 뒤에 다른 곳에서 이 칸이 먼저 저장되었습니다.\n\n확인: 내 임시 저장 내용으로 바꿔서 이어 쓰기\n취소: 지금 저장된 내용을 유지하고 임시 저장 삭제')) {
    tdDraftClear(id, key);
    tlRenderInfo();
    return;
  }
  if (tlTicketId !== id || tdEditing !== key) return;   // 확인 창 사이에 다른 티켓·칸으로 이동
  Object.entries(d.v).forEach(([i, v]) => { const el = document.getElementById(i); if (el) el.value = v; });
  Toast.info('작성 중이던 내용을 불러왔습니다');
}
