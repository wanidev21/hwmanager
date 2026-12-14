// 장비·고객사 — 서버별 설치 체크와 설치 완료 (그룹 단위로 한 창에서, 폰에서도 사용)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 ic. 그룹·컨사인먼트 계산은 customers-groups.js, 구성은 customers-spec.js
//
// 데이터: assets.install = { checks: { sn|spec|parts|recog|repack: { at, by } }, mode: { memory|disks: 'add'|'replace' },
//                           done_at, done_by, before, after, date_set }   늘 'install.<칸>' 경로로 씀 (동시에 체크해도 서로 덮어쓰지 않음)
//   컨사인먼트가 없는 서버가 보통 → 항목은 S/N·출고 스펙뿐이고 완료해도 구성은 그대로.
//   컨사인먼트가 있는 서버만 장착·인식(사무실에서 장착하면 재포장도) 항목이 생기고, 완료할 때 그 부품을 spec에 넣음
const IC_MARK = '컨사인먼트';   // 고객 제공 부품 표시 (장애 때 구분, 두 번 넣지 않기 위한 표시이기도 함)
const IC_KIND = { memory: '메모리', disks: '디스크', etc: '기타 부품' };
let icGroup = null, icAsset = null, icBusy = false;   // 창에 보이는 그룹 또는 서버 하나

const icBy = () => { const u = FS.getCurrentUser(); return (u && (u.displayName || u.email)) || ''; };
const icRelevant = a => !!(igOf(a) || (a.consign || []).length || a.install);
function icItems(a) {
  const g = igOf(a), out = [['sn', 'S/N 확인'], ['spec', '출고 스펙 확인']];
  if ((a.consign || []).length) {
    out.push(['parts', '컨사인먼트 장착'], ['recog', '용량·개수 인식']);
    if (g && g.swap_place === '사무실') out.push(['repack', '재포장']);
  }
  return out;
}
function icState(a) {
  const ins = a.install || {}, items = icItems(a), n = items.filter(([k]) => (ins.checks || {})[k]).length;
  return { done: ins.done_at || '', n, total: items.length };
}
// 장비 목록의 이름 아래 한 줄
function icBadge(a) {
  if (!icRelevant(a)) return '';
  const s = icState(a);
  return s.done ? `설치 완료 ${s.done}` : `설치 전 · 확인 ${s.n}/${s.total}`;
}

// ── 완료할 때의 구성 변화 ── { spec, before, after, need: 정해야 할 종류, text }
function icPartRows(a, kind) {
  return (a.consign || []).filter(c => c.kind === kind).map(c => {
    if (kind === 'memory') return { model: `${c.label} (${IC_MARK})`, qty: c.qty };
    if (kind === 'etc') return { cat: IC_MARK, model: c.label, qty: c.qty };
    const d = spParseDisk(c.label);
    return { role: d.role || '', ...(d.pn ? { pn: d.pn } : {}), type: d.type, capacity: d.capacity, model: [d.model, `(${IC_MARK})`].filter(Boolean).join(' '), qty: c.qty };
  });
}
const icHas = rows => JSON.stringify(rows || []).includes(IC_MARK);
// 이미 들어 있는 컨사인먼트 줄은 수량만 맞추고(모자랄 때), 없는 줄만 더함 — 다시 완료해도 두 번 들어가거나 새로 추가된 부품이 빠지지 않게
function icMerge(now, add) {
  const key = r => ['cat', 'role', 'type', 'capacity', 'model', 'pn'].map(f => String(r[f] || '').trim().toLowerCase()).join('|');
  const out = now.map(r => ({ ...r }));
  add.forEach(r => {
    const old = out.find(x => key(x) === key(r));
    if (!old) out.push(r);
    else if ((Number(old.qty) || 0) < r.qty) old.qty = r.qty;
  });
  return out;
}
function icMode(a, kind) {
  const set = ((a.install || {}).mode || {})[kind];
  if (set) return set;
  const m = kind === 'memory' ? igMemCheck(a) : null;   // 메모리는 표의 용량으로 유지·교체를 앎
  return (m && m.mode) || '';
}
// 기존 부품을 유지할지 뺄지 골라야 하는 종류 (출고 스펙에 그 종류가 있고, 아직 컨사인먼트를 넣지 않았을 때)
const icChoice = a => ['memory', 'disks'].filter(k => { const now = spOf(a)[k]; return icPartRows(a, k).length && now && !icHas(now); });
function icPlan(a) {
  const spec = spOf(a), before = {}, after = {}, text = [];
  const need = icChoice(a).filter(k => !icMode(a, k));
  Object.keys(IC_KIND).forEach(k => {
    const add = icPartRows(a, k), now = spec[k] || [];
    if (!add.length) return;
    const merged = icMerge(now, add);
    if (JSON.stringify(merged) === JSON.stringify(now)) return;   // 모두 반영돼 있음
    const replace = k !== 'etc' && now.length && !icHas(now) && icMode(a, k) === 'replace';
    before[k] = now;
    after[k] = spClean({ [k]: replace ? add : merged })[k];
    text.push(`${IC_KIND[k]}: ${replace ? '기존 부품을 빼고 ' : now.length ? '기존 부품에 더해 ' : ''}${(a.consign || []).filter(c => c.kind === k).map(c => `${c.label} ×${c.qty}`).join(', ')}`);
  });
  return { spec: spClean({ ...spec, ...after }), before, after, need, text };
}

// ── 창 ──
function icServers() {
  return allAssets.filter(a => icAsset ? a.id === icAsset : icGroup && a.group_id === icGroup)
    .sort((a, b) => (a.hostname || '').localeCompare(b.hostname || '', 'ko', { numeric: true }) || (a.serial || '').localeCompare(b.serial || ''));
}
function icOpen(groupId, assetId) {
  icGroup = groupId || null; icAsset = assetId || null;
  document.getElementById('ic-modal').style.display = 'flex';
  icRender();
}
function icClose() { document.getElementById('ic-modal').style.display = 'none'; icGroup = icAsset = null; }
function icRender() {
  const modal = document.getElementById('ic-modal');
  if (!modal || modal.style.display !== 'flex') return;
  const list = icServers(), g = list[0] && igOf(list[0]);
  if (!list.length) { icClose(); return; }
  const doneN = list.filter(a => icState(a).done).length;
  document.getElementById('ic-sum').textContent = [g && igLabel(g), list.length > 1 && `설치 완료 ${doneN}/${list.length}대`].filter(Boolean).join(' · ');
  document.getElementById('ic-job').style.display = icGroup && g ? '' : 'none';
  const box = document.getElementById('ic-list'), focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.ic : '';
  box.innerHTML = list.map(icServerHtml).join('');
  if (focus) box.querySelector(`[data-ic="${focus}"]`)?.focus();   // 다시 그려도 키보드 위치 유지
}
function icServerHtml(a) {
  const ins = a.install || {}, s = icState(a), mem = igMemCheck(a);
  const odd = !!mem && mem.ok && icChoice(a).includes('memory') && icMode(a, 'memory') !== mem.mode;   // 용량 계산과 다른 선택
  const head = `<div class="ic-head"><b>${FS.esc(a.hostname || '-')}</b><span class="ic-sn">S/N ${FS.esc(a.serial || '-')}</span>${a.location ? `<span class="ic-sub">${FS.esc(a.location)}</span>` : ''}</div>`;
  if (s.done) return `<div class="ic-srv ic-done">${head}<div class="ic-foot"><span>설치 완료 ${FS.esc(s.done)}${ins.done_by ? ' · ' + FS.esc(ins.done_by) : ''}</span>
    <button class="btn btn-sm pc-only" onclick="icUndo('${a.id}')">완료 취소</button></div></div>`;
  const parts = (a.consign || []).length ? `<div class="ic-parts"><b>컨사인먼트</b> ${a.consign.map(c => `<span class="ig-nb">${FS.esc(`${c.label} ×${c.qty}`)}</span>`).join(' · ')}${
    mem ? `<div class="${mem.ok && !odd ? 'ic-sub' : 'sb-flag'}">${FS.esc(mem.text)}${odd ? ' — 아래에서 고른 것과 다릅니다' : ''}</div>` : ''}</div>` : '';
  const choice = icChoice(a).map(k => `<label class="ic-mode">기존 ${IC_KIND[k]} <select class="form-select" data-ic="${a.id}-m-${k}" onchange="icSetMode('${a.id}','${k}',this.value)">
    ${[['', '고르세요'], ['add', '유지하고 추가'], ['replace', '빼고 교체']].map(([v, l]) => `<option value="${v}"${icMode(a, k) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('');
  return `<div class="ic-srv">${head}${parts}
    <div class="ic-checks">${icItems(a).map(([k, l]) => {
      const c = (ins.checks || {})[k];
      return `<button type="button" class="ic-check${c ? ' on' : ''}" data-ic="${a.id}-${k}" aria-pressed="${!!c}" onclick="icToggle('${a.id}','${k}')"${c ? ` title="${FS.esc([c.by, c.at].filter(Boolean).join(' · '))}"` : ''}>
        <span class="ic-box">${c ? FS.icon('check', 14) : ''}</span>${l}</button>`; }).join('')}</div>
    <div class="ic-foot">${choice}<button class="btn btn-sm" data-ic="${a.id}-done" onclick="icDone('${a.id}')">${FS.icon('check', 14)} 설치 완료</button></div></div>`;
}
function icToggle(id, k) {
  const a = allAssets.find(x => x.id === id);
  if (!a || (a.install || {}).done_at) return;
  const on = !!((a.install || {}).checks || {})[k];
  icWrite(a, { [`install.checks.${k}`]: on ? firebase.firestore.FieldValue.delete() : { at: FS.localDate(), by: icBy() } });
}
function icSetMode(id, kind, v) {
  const a = allAssets.find(x => x.id === id);
  if (a) icWrite(a, { [`install.mode.${kind}`]: v || firebase.firestore.FieldValue.delete() });
}
function icWrite(a, patch) { FS.updateNow('assets', a.id, patch); }   // 화면은 구독(로컬 캐시 즉시 반영)이 다시 그림

async function icDone(id) {
  if (icBusy) return;
  const get = () => allAssets.find(x => x.id === id);
  let a = get();
  if (!a || (a.install || {}).done_at) return;
  let pl = icPlan(a);
  if (pl.need.length) { Toast.error(`기존 ${pl.need.map(k => IC_KIND[k]).join('·')}를 유지했는지 뺐는지 먼저 고르세요`); return; }
  const left = icItems(a).filter(([k]) => !((a.install || {}).checks || {})[k]).map(([, l]) => l);
  const shown = JSON.stringify([pl.after, left]);
  icBusy = true;
  const date = await Dialog.prompt([`'${a.hostname || a.serial}' 설치를 완료합니다.`, left.length && `체크하지 않은 항목: ${left.join(', ')}`,
    pl.text.length && `장비 구성에 반영:\n${pl.text.join('\n')}`, '설치한 날 (YYYY-MM-DD)'].filter(Boolean).join('\n\n'), FS.localDate(), { maxLength: 10 });
  icBusy = false;
  if (date === null) return;
  const t = new Date(date + 'T00:00:00');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(t) || FS.localDate(t) !== date || date > FS.localDate()) { Toast.error('설치한 날을 확인하세요 (오늘 이후 날짜는 안 됩니다)'); return; }
  a = get();   // 묻는 사이 바뀌었을 수 있으므로 다시
  if (!a) { Toast.error('이미 삭제된 장비입니다'); return; }
  if ((a.install || {}).done_at) { Toast.info('다른 곳에서 이미 완료했습니다'); return; }
  pl = icPlan(a);
  const leftNow = icItems(a).filter(([k]) => !((a.install || {}).checks || {})[k]).map(([, l]) => l);
  if (pl.need.length || JSON.stringify([pl.after, leftNow]) !== shown) { Toast.warn('그사이 이 서버의 내용이 바뀌었습니다 — 확인 후 다시 완료하세요', 5000); return; }
  const keys = Object.keys(pl.after);
  icWrite(a, { 'install.done_at': date, 'install.done_by': icBy(), 'install.before': pl.before, 'install.after': pl.after, 'install.date_set': !a.install_date,
    ...(a.install_date ? {} : { install_date: date }), ...(keys.length ? spPatch(a, pl.spec, keys) : {}) });
  FS.audit('수정', '장비', id, a.hostname, `설치 완료 (${date})${pl.text.length ? ' · ' + pl.text.join(' / ') : ''}`);
  Toast.success(`설치 완료: ${a.hostname || a.serial}`);
}
// 완료 취소 (PC): 완료할 때 바꾼 구성만 되돌림. 그 뒤 직접 고친 종류는 그대로 둠
async function icUndo(id) {
  if (FS.pcOnly('설치 완료 취소')) return;
  if (!navigator.onLine) { Toast.error('완료 취소는 인터넷에 연결된 상태에서 할 수 있습니다'); return; }   // 오래된 구성으로 되돌리지 않도록
  if (!await Dialog.confirm('설치 완료를 취소할까요?\n완료할 때 반영한 컨사인먼트 구성도 되돌립니다.', true)) return;
  if (FS.pcOnly('설치 완료 취소')) return;
  const a = allAssets.find(x => x.id === id), ins = (a && a.install) || {};
  if (!ins.done_at) return;
  const spec = spOf(a), same = (x, y, k) => JSON.stringify(spClean({ [k]: x })[k] || []) === JSON.stringify(spClean({ [k]: y })[k] || []);
  const kinds = Object.keys(ins.after || {}), back = kinds.filter(k => same(spec[k], ins.after[k], k));
  back.forEach(k => { spec[k] = (ins.before || {})[k] || []; });
  const del = firebase.firestore.FieldValue.delete();
  icWrite(a, { 'install.done_at': del, 'install.done_by': del, 'install.before': del, 'install.after': del, 'install.date_set': del,
    ...(ins.date_set && a.install_date === ins.done_at ? { install_date: '' } : {}), ...(back.length ? spPatch(a, spClean(spec), back) : {}) });
  FS.audit('수정', '장비', id, a.hostname, '설치 완료 취소');
  if (back.length < kinds.length) Toast.warn(`완료 뒤 직접 고친 구성(${kinds.filter(k => !back.includes(k)).map(k => IC_KIND[k]).join('·')})은 그대로 두었습니다`, 5000);
  else Toast.success('설치 완료를 취소했습니다');
}
