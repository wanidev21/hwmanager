// 작업 일정 — 준비 템플릿 관리 (팀 공용)
// pages/jobs.html의 일부를 기능별로 나눈 파일. 화면 조각 스크립트와 같은 전역 스코프에서 실행되고,
// 조각의 <script> 보다 먼저 불러온다(loadPage). 불러올 때는 선언만 하고, 조각의 변수는 함수 안에서만 쓴다.
// 함수 이름은 다른 화면과 겹치지 않게(페이지 접두어) — 화면을 다시 열 때 복원 대상(_pageGlobals)이 아님

// ── 준비 템플릿 (팀 공용) ──
function jbOpenTemplates() {
  if (FS.pcOnly('준비 템플릿 관리')) return;
  document.getElementById('jb-tpl-modal').style.display = 'flex';
  const first = jbTemplates()[0];
  jbTplCur = first ? jbTplCopy(first) : { id: null, idx: null, name: '', items: [{ text: '', due_days: null }] };
  jbTplRenderList(); jbTplRenderEdit();
}
function jbCloseTemplates() { document.getElementById('jb-tpl-modal').style.display = 'none'; jbTplCur = null; }
function jbTplCopy(t) { return { id: t.id, idx: t.idx ?? null, name: t.name || '', items: (t.items || []).map(i => ({ text: i.text || '', due_days: i.due_days ?? null })) }; }
function jbTplKey(t) { return t.id || 'd' + t.idx; }

function jbTplRenderList() {
  const cur = jbTplCur ? jbTplKey(jbTplCur) : '';
  document.getElementById('jb-tpl-list').innerHTML = jbTemplates().map(t =>
    `<button class="${jbTplKey(t) === cur ? 'on' : ''}" onclick="jbTplPick('${jbTplKey(t)}')">${FS.esc(t.name || '(이름 없음)')} <span class="text-hint" style="font-weight:400;">${(t.items || []).length}</span></button>`).join('');
}
function jbTplPick(key) {
  const t = jbTemplates().find(x => jbTplKey(x) === key);
  if (!t) return;
  jbTplCur = jbTplCopy(t);
  jbTplRenderList(); jbTplRenderEdit();
}
function jbTplNew() {
  jbTplCur = { id: null, idx: null, name: '', items: [{ text: '', due_days: null }] };
  jbTplRenderList(); jbTplRenderEdit();
  document.getElementById('jb-tpl-name').focus();
}
function jbTplSync() {   // 입력값 → jbTplCur
  if (!jbTplCur || !document.getElementById('jb-tpl-name')) return;
  jbTplCur.name = document.getElementById('jb-tpl-name').value;
  jbTplCur.items = jbTplCur.items.map((it, i) => ({
    text: document.getElementById('jb-tpl-t' + i).value,
    due_days: (v => v === '' ? null : Number(v))(document.getElementById('jb-tpl-d' + i).value),
  }));
}
function jbTplRenderEdit() {
  const t = jbTplCur;
  document.getElementById('jb-tpl-edit').innerHTML = `
    <div class="form-group"><label class="form-label">템플릿 이름 (작업 종류)</label>
      <input type="text" class="form-input" id="jb-tpl-name" value="${FS.esc(t.name)}" placeholder="예: 메모리 증설"></div>
    <label class="form-label">준비 항목 · 기한</label>
    ${t.items.map((it, i) => `<div class="jb-tpl-row">
      <input type="text" class="form-input" id="jb-tpl-t${i}" value="${FS.esc(it.text)}" placeholder="예: 출입 신청">
      <select class="form-select" id="jb-tpl-d${i}">${JB_DUES.map(([v, l]) => `<option value="${v ?? ''}"${v === it.due_days ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <button class="btn btn-ghost btn-sm" onclick="jbTplRemoveRow(${i})" aria-label="항목 삭제">${FS.icon('trash', 15)}</button>
    </div>`).join('')}
    <button class="btn btn-sm" onclick="jbTplAddRow()">${FS.icon('plus', 14)} 항목</button>
    <div class="jb-tpl-hint">기한은 작업일 기준입니다. 작업 날짜를 바꾸면 준비 기한도 함께 바뀝니다.<br>템플릿을 고쳐도 이미 등록된 작업의 준비 항목은 바뀌지 않습니다.</div>
    <div class="flex gap-1 mt-3" style="justify-content:flex-end;">
      ${t.id || t.idx !== null ? '<button class="btn btn-danger" onclick="jbTplDelete()">템플릿 삭제</button>' : ''}
      <span style="flex:1;"></span>
      <button class="btn btn-primary" onclick="jbTplSave()">저장</button>
    </div>`;
}
function jbTplAddRow() {
  jbTplSync(); jbTplCur.items.push({ text: '', due_days: null }); jbTplRenderEdit();
  document.getElementById('jb-tpl-t' + (jbTplCur.items.length - 1)).focus();
}
function jbTplRemoveRow(i) { jbTplSync(); jbTplCur.items.splice(i, 1); jbTplRenderEdit(); }

// 아직 저장된 템플릿이 없으면(기본 템플릿 사용 중) 처음 저장할 때 기본 템플릿을 모두 함께 저장
function jbTplSeedBatch(batch, skipIdx) {
  if (jbTemplatesDb.length) return;
  const col = firebase.firestore().collection('job_templates');
  JB_DEFAULT_TEMPLATES.forEach(t => {
    if (t.idx === skipIdx) return;
    batch.set(col.doc(), { name: t.name, order: t.order, items: t.items, ...FS.creator(), created_at: firebase.firestore.FieldValue.serverTimestamp() });
  });
}
function jbTplSave() {
  if (FS.pcOnly('준비 템플릿 관리')) return;
  jbTplSync();
  const t = jbTplCur;
  const name = t.name.trim();
  if (!name) { Toast.error('템플릿 이름을 입력하세요'); return; }
  if (jbTemplates().some(x => x.name === name && jbTplKey(x) !== jbTplKey(t))) { Toast.error('같은 이름의 템플릿이 있습니다'); return; }
  const items = t.items.filter(i => i.text.trim()).map(i => ({ text: i.text.trim(), due_days: i.due_days }));
  const db = firebase.firestore(), batch = db.batch();
  jbTplSeedBatch(batch, t.idx);
  const ref = t.id ? db.collection('job_templates').doc(t.id) : db.collection('job_templates').doc();
  const order = t.id ? (jbTemplatesDb.find(x => x.id === t.id)?.order ?? 0)
    : t.idx !== null ? t.idx : Math.max(JB_DEFAULT_TEMPLATES.length - 1, ...jbTemplatesDb.map(x => x.order ?? 0)) + 1;
  batch.set(ref, { name, items, order, updated_at: firebase.firestore.FieldValue.serverTimestamp(), ...(t.id ? {} : FS.creator()) }, { merge: true });
  batch.commit().catch(e => Toast.error('템플릿 저장 실패: ' + (e.code || e.message)));
  jbTplCur = { id: ref.id, idx: null, name, items };
  Toast.success('템플릿을 저장했습니다');
  jbTplRenderEdit();
}
async function jbTplDelete() {
  if (FS.pcOnly('준비 템플릿 관리')) return;
  const t = jbTplCur;
  if (!await Dialog.confirm(`'${t.name}' 템플릿을 삭제하시겠습니까?\n이미 등록된 작업에는 영향이 없습니다.`, true)) return;
  const db = firebase.firestore(), batch = db.batch();
  jbTplSeedBatch(batch, t.idx);
  if (t.id) batch.delete(db.collection('job_templates').doc(t.id));
  batch.commit().catch(e => Toast.error('템플릿 삭제 실패: ' + (e.code || e.message)));
  jbTplCur = { id: null, idx: null, name: '', items: [{ text: '', due_days: null }] };
  jbTplRenderEdit();
}
