// 작업 일정 — 설치 작업의 '작업 기록' (복기용 시간표 + 다음에 챙길 것)
// pages/jobs.html의 일부를 기능별로 나눈 파일 (CLAUDE.md §7.1). 선언만 하고, 조각의 변수(jbJobs·jbTemplatesDb 등)는 함수 안에서만 쓴다. 접두어 jbLog
//
// 설치를 끝낸 뒤 PC에서 되짚어 적는 기록 (현장 입력은 설치 확인 창의 '현장 정보'). 폰은 보기만
// 데이터: jobs.install_log = { rows: { <id>: { date, time, step, text, order } }, lessons: { <id>: { text, order } } }
//   늘 'install_log.rows.<id>.<칸>' 경로로 씀 (준비 항목 items와 같은 방식 — 규칙 변경 없음, 오프라인 가능)
//   시각은 시작만(끝 시각은 적지 않음). 날짜는 줄마다 (여러 날 걸리는 설치), 없으면 작업 날짜. 화면은 날짜 머리줄로 묶음
const JB_LOG_STEPS = ['입고', '랙 마운트', '케이블링', '전원·부팅', '펌웨어 확인', 'RAID 구성', 'OS 셋업', '네트워크 설정', '고객 확인', '정리·반출'];
let jbLogLater = false;      // 쓰는 중이라 미룬 다시 그리기 (쓰는 도중 칸을 바꿔 끼우면 한글 조합 중인 글자가 빠짐)
const jbLogVirt = {};        // 작업마다 아직 저장 전인 기본 단계 줄 { jobId: [{ id, step, order }] } — 처음 고칠 때 한꺼번에 저장

const jbLogIs = j => !!j && (j.type === IJ_TYPE || !!j.group_id);   // 설치 작업만
const jbLogNewId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const JB_LOG_DATE = /^\d{4}-\d{2}-\d{2}$/;
const jbLogDateOf = (j, r) => (r.date && JB_LOG_DATE.test(r.date) ? r.date : j.date) || '';   // 날짜가 없으면 작업 날짜
function jbLogRows(j) {
  // id가 앱이 만든 모양인 줄만 (화면 코드에 들어감). 다른 PC가 뺀 줄에 날짜·순서만 다시 쓰여 되살아난 것(단계·시각·내용 칸이 하나도 없음)은 뺌
  const rows = Object.entries((j.install_log || {}).rows || {}).filter(([id, r]) => /^[\w-]+$/.test(id) && r && ('step' in r || 'time' in r || 'text' in r))
    .map(([id, r]) => ({ id, ...r }));
  return rows.sort((a, b) => jbLogDateOf(j, a).localeCompare(jbLogDateOf(j, b)) || (a.order ?? 0) - (b.order ?? 0));
}
// 적은 게 있는 줄 (시각·내용, 또는 기본 단계가 아닌 단계 이름)
const jbLogFilled = r => !!(r.time || r.text || (r.step && !JB_LOG_STEPS.includes(r.step)));
function jbLogLessons(j) {
  return Object.entries((j.install_log || {}).lessons || {}).filter(([id]) => /^[\w-]+$/.test(id)).map(([id, r]) => ({ id, ...r })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
function jbLogVirtual(j) {   // 저장된 줄이 하나도 없을 때 깔아 두는 기본 단계
  if (jbLogRows(j).length) { delete jbLogVirt[j.id]; return []; }
  // id를 고정(s0~s9): 두 PC가 처음 고쳐도 같은 줄로 합쳐짐 (무작위면 기본 단계가 두 벌)
  if (!jbLogVirt[j.id]) jbLogVirt[j.id] = JB_LOG_STEPS.map((step, i) => ({ id: 's' + i, step, order: i, virt: true }));
  return jbLogVirt[j.id];
}
// 준비 템플릿('신규 설치')에 이미 있는 줄인지
function jbLogTpl() { return jbTemplates().find(t => t.name === IJ_TYPE); }
const jbLogInTpl = text => !!(jbLogTpl()?.items || []).some(i => (i.text || '').trim() === text.trim());

// ── 그리기 ── #jb-log (작업을 바꿀 때만 뼈대를 새로 만드는 상세 안에 있음)
function jbLogRender(j) {
  const box = document.getElementById('jb-log');
  if (!box) return;
  if (!jbLogIs(j)) { box.innerHTML = ''; return; }
  if (box.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) { jbLogLater = true; return; }
  jbLogLater = false;
  const rows = jbLogRows(j), lessons = jbLogLessons(j);
  if (FS.isField()) {   // 폰: 적힌 줄만 보기
    const shown = rows.filter(jbLogFilled), vd = {};
    shown.forEach(r => (vd[jbLogDateOf(j, r)] = vd[jbLogDateOf(j, r)] || []).push(r));
    const vk = Object.keys(vd).sort();
    box.innerHTML = (shown.length ? `<div class="jb-check-head"><span>작업 기록</span></div><div class="jbl-view">
      ${vk.map((d, i) => `<div class="jbl-vday">${FS.esc(FS.formatDate(d))}${vk.length > 1 ? ` · ${i + 1}일차` : ''}</div>
        ${vd[d].map(r => `<div class="jbl-vrow"><span class="jbl-vt">${FS.esc(r.time || '--:--')}</span><b>${FS.esc(r.step || '')}</b><span>${FS.esc(r.text || '')}</span></div>`).join('')}`).join('')}</div>` : '')
      + (lessons.some(l => l.text) ? `<div class="jb-check-head"><span>다음에 챙길 것</span></div><div class="jbl-view">${lessons.filter(l => l.text).map(l => `<div class="jbl-vl">· ${FS.esc(l.text)}</div>`).join('')}</div>` : '');
    return;
  }
  const list = rows.length ? rows : jbLogVirtual(j), byDay = {};
  list.forEach(r => (byDay[jbLogDateOf(j, r)] = byDay[jbLogDateOf(j, r)] || []).push(r));
  const dayKeys = Object.keys(byDay).sort(), multi = dayKeys.length > 1;
  // 날짜는 머리줄 하나에 (여러 날 설치면 'N일차'). 머리줄의 날짜를 바꾸면 그날 줄이 모두 옮겨 감
  const day = (d, i) => `<div class="jbl-day"><input type="date" class="form-input" value="${FS.esc(d)}" aria-label="${i + 1}일차 날짜" onchange="jbLogDay('${j.id}','${FS.esc(d)}',this)">
      ${multi ? `<b>${i + 1}일차</b>` : ''}<button type="button" class="btn btn-ghost btn-sm" onclick="jbLogAdd('${j.id}','${FS.esc(d)}')">+ 이 날에 줄 추가</button></div>
      ${byDay[d].map(row).join('')}`;
  // 시작 시각은 24시간 'HH:MM' 글자 칸 (0910·9:10도 됨 — 시각 선택 칸은 오전/오후를 거쳐야 해 되짚어 적기 느림)
  const row = r => `<div class="jbl-row${jbLogFilled(r) ? '' : ' jbl-blank'}" data-row="${r.id}">
      <input type="text" class="form-input jbl-time" value="${FS.esc(r.time || '')}" placeholder="--:--" maxlength="5" inputmode="numeric" data-ime="en" autocomplete="off" aria-label="시작 시각" onchange="jbLogSet('${j.id}','${r.id}','time',this)">
      <input type="text" class="form-input jbl-step" value="${FS.esc(r.step || '')}" placeholder="단계" data-ime="ko" aria-label="단계" onchange="jbLogSet('${j.id}','${r.id}','step',this)">
      <button type="button" class="btn btn-ghost btn-sm jbl-drop" tabindex="-1" aria-label="이 줄 빼기" title="이 줄 빼기" onclick="jbLogDrop('${j.id}','${r.id}')">${FS.icon('close', 14)}</button>
      <input type="text" class="form-input jbl-text" value="${FS.esc(r.text || '')}" placeholder="한 일·특이사항" aria-label="내용" onchange="jbLogSet('${j.id}','${r.id}','text',this)"></div>`;
  const lesson = l => `<div class="jbl-lrow">
      <input type="text" class="form-input" value="${FS.esc(l.text || '')}" placeholder="예: C13-C14 전원 케이블 따로 준비" aria-label="다음에 챙길 것" onchange="jbLogLessonSet('${j.id}','${l.id}',this)">
      ${l.text && jbLogInTpl(l.text) ? '<span class="jbl-intpl">준비 템플릿에 있음</span>'
        : `<button type="button" class="btn btn-sm" ${l.text ? '' : 'disabled'} onclick="jbLogToTpl('${j.id}','${l.id}')">준비 템플릿에 추가</button>`}
      <button type="button" class="btn btn-ghost btn-sm" aria-label="빼기" onclick="jbLogLessonDrop('${j.id}','${l.id}')">${FS.icon('close', 14)}</button></div>`;
  box.innerHTML = `<div class="jb-check-head"><span>작업 기록 <small class="text-hint" style="font-weight:400;">설치를 되짚어 시작 시각과 한 일을 적음 · 칸을 떠나면 저장${multi ? ` · ${dayKeys.length}일` : ''}</small></span>
      ${rows.length > 1 ? `<button type="button" class="btn btn-sm" title="시각이 없는 줄은 그날의 맨 아래로" onclick="jbLogSort('${j.id}')">시각순 정렬</button>` : ''}</div>
    <div class="jbl-box">
      ${dayKeys.map(day).join('')}
      <button type="button" class="btn btn-sm jbl-add" onclick="jbLogNextDay('${j.id}')">+ 다음 날 추가</button>
    </div>
    <div class="jb-check-head jbl-lhead"><span>다음에 챙길 것</span><small class="text-hint">'준비 템플릿에 추가'를 누르면 다음 설치 작업의 준비 항목에 들어감</small></div>
    <div class="jbl-box">${lessons.map(lesson).join('')}
      <button type="button" class="btn btn-sm jbl-add" onclick="jbLogLessonAdd('${j.id}')">+ 추가</button></div>`;
}
// 칸을 떠난 뒤 미뤄 둔 다시 그리기 (저장이 먼저 반영되도록 조금 뒤, 다른 기록 칸으로 옮겼으면 그 칸을 떠날 때)
function jbLogLeave() {
  setTimeout(() => {
    const box = document.getElementById('jb-log'), a = document.activeElement;
    if (!jbLogLater || (box && box.contains(a) && /INPUT|TEXTAREA/.test(a.tagName))) return;
    const j = jbJobs.find(x => x.id === jbSelectedId);
    if (j) jbLogRender(j);
  }, 60);
}

// ── 쓰기 (PC 전용) ──
const jbLogJob = id => jbJobs.find(x => x.id === id);
const jbLogW = (j, patch) => FS.updateNow('jobs', j.id, patch);
// 아직 저장 전인 기본 단계 줄을 한꺼번에 저장 (skip: 뺄 줄). 단계·순서 칸만 씀 — 다른 PC가 먼저 적은 시각·내용을 빈 값으로 덮지 않게
// (날짜는 비워 두면 작업 날짜). 고친 칸은 호출한 쪽이 따로 칸 경로로 더함
function jbLogMaterialize(j, skip, patch = {}) {
  const v = jbLogVirt[j.id] || [];
  v.forEach(r => { if (r.id !== skip) { patch[`install_log.rows.${r.id}.step`] = r.step; patch[`install_log.rows.${r.id}.order`] = r.order; } });
  delete jbLogVirt[j.id];
  return patch;
}
// '0910'·'9:10'·'9시10분'·'14' → 'HH:MM' (24시간). 알아볼 수 없으면 ''
function jbLogTime(t) {
  const d = String(t).replace(/[ㅁ-ㅣ]/g, '').match(/^(\d{1,2})(?:\s*[:시.h]\s*|(?=\d{2}$))?(\d{2})?\s*분?$/i);
  if (!d) return '';
  const h = +d[1], m = +(d[2] || 0);
  return h < 24 && m < 60 ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` : '';
}
function jbLogSet(jobId, rowId, f, el) {
  if (FS.pcOnly('작업 기록')) return;
  const j = jbLogJob(jobId);
  if (!j) return;
  let v = el.value.trim();
  if (f === 'time' && v) {
    v = jbLogTime(v);
    if (!v) { Toast.error('시작 시각은 09:10처럼 적어 주세요 (24시간)'); el.value = ((((j.install_log || {}).rows || {})[rowId]) || {}).time || ''; return; }
    el.value = v;
  }
  const virt = (jbLogVirt[j.id] || []).some(r => r.id === rowId);
  if (virt) {
    const patch = jbLogMaterialize(j);
    patch[`install_log.rows.${rowId}.${f}`] = v;
    jbLogW(j, patch);
    return;
  }
  const cur = ((j.install_log || {}).rows || {})[rowId];
  if (!cur || String(cur[f] ?? '') === v) return;
  if (f === 'date' && !v) { el.value = cur.date || j.date || ''; return; }   // 날짜는 비우지 않음
  jbLogW(j, { [`install_log.rows.${rowId}.${f}`]: v });
}
function jbLogAdd(jobId, date) {
  if (FS.pcOnly('작업 기록')) return;
  const j = jbLogJob(jobId);
  if (!j) return;
  const rows = jbLogRows(j), last = rows[rows.length - 1], id = jbLogNewId();
  const virt = jbLogVirt[j.id] || [], patch = jbLogMaterialize(j);
  const all = [...rows, ...virt];
  patch[`install_log.rows.${id}`] = { date: date || (last && jbLogDateOf(j, last)) || j.date || '', time: '', step: '', text: '', order: Math.max(-1, ...all.map(r => r.order ?? 0)) + 1 };
  jbLogW(j, patch);
  setTimeout(() => document.querySelector(`#jb-log [data-row="${id}"] .jbl-time`)?.focus(), 150);
}
// 마지막 날의 다음 날로 빈 줄 하나 (여러 날 걸리는 설치)
function jbLogNextDay(jobId) {
  const j = jbLogJob(jobId);
  if (!j) return;
  // 기록이 있으면 기록의 마지막 날, 없으면 작업 날짜 (기록을 작업일보다 앞당겨 적은 경우도)
  const dates = jbLogRows(j).map(r => jbLogDateOf(j, r)).filter(Boolean).sort(), last = dates[dates.length - 1] || j.date;
  const t = last ? new Date(last + 'T00:00:00') : new Date();
  t.setDate(t.getDate() + 1);
  jbLogAdd(jobId, FS.localDate(t));
}
// 머리줄의 날짜를 바꾸면 그날의 줄을 모두 그 날짜로
function jbLogDay(jobId, from, el) {
  if (FS.pcOnly('작업 기록')) return;
  const j = jbLogJob(jobId), to = el.value;
  if (!j) return;
  if (!JB_LOG_DATE.test(to)) { el.value = from; return; }   // 날짜는 비우지 않음
  if (to === from) return;
  const virt = jbLogVirt[j.id] || [], patch = jbLogMaterialize(j);
  virt.forEach(r => { if ((j.date || '') === from) patch[`install_log.rows.${r.id}.date`] = to; });
  jbLogRows(j).filter(r => jbLogDateOf(j, r) === from).forEach(r => { patch[`install_log.rows.${r.id}.date`] = to; });
  jbLogW(j, patch);
}
async function jbLogDrop(jobId, rowId) {
  if (FS.pcOnly('작업 기록')) return;
  const j = jbLogJob(jobId);
  if (!j) return;
  if ((jbLogVirt[j.id] || []).some(r => r.id === rowId)) { jbLogW(j, jbLogMaterialize(j, rowId)); return; }
  const r = ((j.install_log || {}).rows || {})[rowId];
  if (!r) return;
  if (jbLogFilled(r) && !await Dialog.confirm(`'${r.step || '이 줄'}' 기록을 뺄까요?`, true)) return;
  jbLogW(j, { [`install_log.rows.${rowId}`]: firebase.firestore.FieldValue.delete() });
}
// 시각순 정렬: 날짜마다 시각이 있는 줄을 시각순으로, 시각이 없는 줄은 그 뒤에 원래 순서대로
function jbLogSort(jobId) {
  if (FS.pcOnly('작업 기록')) return;
  const j = jbLogJob(jobId);
  if (!j) return;
  const rows = jbLogRows(j), out = [], byDay = {};
  rows.forEach(r => (byDay[jbLogDateOf(j, r)] = byDay[jbLogDateOf(j, r)] || []).push(r));
  Object.keys(byDay).sort().forEach(d => out.push(...byDay[d].filter(r => r.time).sort((a, b) => a.time.localeCompare(b.time)), ...byDay[d].filter(r => !r.time)));
  const patch = {};
  out.forEach((r, i) => { if ((r.order ?? 0) !== i) patch[`install_log.rows.${r.id}.order`] = i; });
  if (Object.keys(patch).length) jbLogW(j, patch);
}

// ── 다음에 챙길 것 ──
function jbLogLessonAdd(jobId) {
  if (FS.pcOnly('작업 기록')) return;
  const j = jbLogJob(jobId);
  if (!j) return;
  const id = jbLogNewId();
  jbLogW(j, { [`install_log.lessons.${id}`]: { text: '', order: Math.max(-1, ...jbLogLessons(j).map(l => l.order ?? 0)) + 1 } });
  setTimeout(() => document.querySelector(`#jb-log input[onchange*="'${id}'"]`)?.focus(), 150);
}
function jbLogLessonSet(jobId, id, el) {
  if (FS.pcOnly('작업 기록')) return;
  const j = jbLogJob(jobId), cur = j && ((j.install_log || {}).lessons || {})[id];
  if (!cur || (cur.text || '') === el.value.trim()) return;
  jbLogW(j, { [`install_log.lessons.${id}.text`]: el.value.trim() });
}
async function jbLogLessonDrop(jobId, id) {
  if (FS.pcOnly('작업 기록')) return;
  const j = jbLogJob(jobId), cur = j && ((j.install_log || {}).lessons || {})[id];
  if (!cur) return;
  if (cur.text && !await Dialog.confirm(`'${cur.text}'을(를) 뺄까요?`, true)) return;
  jbLogW(j, { [`install_log.lessons.${id}`]: firebase.firestore.FieldValue.delete() });
}
// '신규 설치' 준비 템플릿 끝에 한 줄 추가 (기한 없음). 템플릿을 아직 저장한 적이 없으면 기본 템플릿을 함께 저장 (jobs-templates.js와 같은 방식)
async function jbLogToTpl(jobId, id) {
  if (FS.pcOnly('준비 템플릿 관리')) return;
  const j = jbLogJob(jobId), l = j && ((j.install_log || {}).lessons || {})[id];
  const text = l && (l.text || '').trim(), t = jbLogTpl();
  if (!text) return;
  if (!t) { Toast.error(`'${IJ_TYPE}' 준비 템플릿이 없습니다 — 준비 템플릿 관리에서 만들어 주세요`); return; }
  if (jbLogInTpl(text)) { Toast.info('이미 준비 템플릿에 있습니다'); return; }
  if (!await Dialog.confirm(`'${IJ_TYPE}' 준비 템플릿에 추가할까요?\n\n${text}\n\n앞으로 만드는 설치 작업의 준비 항목에 들어갑니다 (이미 있는 작업은 그대로).`)) return;
  const db = firebase.firestore();
  if (t.id) {   // 저장된 템플릿: 최신 문서를 읽어 끝에 붙임 (확인 창을 연 사이 다른 곳에서 추가한 항목을 덮지 않게, 온라인 전용)
    const ref = db.collection('job_templates').doc(t.id);
    db.runTransaction(async tx => {
      const cur = await tx.get(ref), items = ((cur.exists && cur.data().items) || []).map(i => ({ text: i.text, due_days: i.due_days ?? null }));
      if (items.some(i => (i.text || '').trim() === text)) return false;
      tx.update(ref, { items: [...items, { text, due_days: null }], updated_at: firebase.firestore.FieldValue.serverTimestamp() });
      return true;
    }).then(added => {
      if (!added) { Toast.info('이미 준비 템플릿에 있습니다'); return; }
      Toast.success('준비 템플릿에 추가했습니다');
      FS.audit('수정', '준비 템플릿', ref.id, t.name, `항목 추가: ${text}`);
    }).catch(e => Toast.error((e.code === 'unavailable' ? '인터넷에 연결된 상태에서 추가할 수 있습니다' : '템플릿 저장 실패: ' + (e.code || e.message))));
    return;
  }
  const batch = db.batch();   // 아직 저장한 적 없는 기본 템플릿: 기본 템플릿을 함께 저장 (jobs-templates.js와 같은 방식)
  jbTplSeedBatch(batch, t.idx);
  const ref = db.collection('job_templates').doc();
  const items = [...(t.items || []).map(i => ({ text: i.text, due_days: i.due_days ?? null })), { text, due_days: null }];
  batch.set(ref, { name: t.name, items, order: t.order ?? t.idx ?? 0, updated_at: firebase.firestore.FieldValue.serverTimestamp(), ...FS.creator() }, { merge: true });
  batch.commit().then(() => Toast.success('준비 템플릿에 추가했습니다')).catch(e => Toast.error('템플릿 저장 실패: ' + (e.code || e.message)));
  FS.audit('수정', '준비 템플릿', ref.id, t.name, `항목 추가: ${text}`);
}
