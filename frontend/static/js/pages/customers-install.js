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
// 컨사인먼트 줄마다 mode: 'add' = 출하 부품에 더함 / 'replace' = replaces로 고른 출하 부품을 교체.
// 교체된 출하 부품은 지우지 않고 removed: true로 남김 (화면은 취소선, 요약·합계에서는 빠짐). 완료 취소는 before로 되돌림
// mode가 없는 줄(예전 방식)은 종류별 선택(install.mode: add/replace — 메모리·디스크)을 따름
const IC_TO = ['nic', 'gpu', 'hba', 'raid_ctrl'];   // PCIe 카드가 출하 부품을 교체하면 그 부품 칸으로
function icDest(c) {
  if (c.kind === 'memory' || c.kind === 'disks') return c.kind;
  return c.mode === 'replace' && c.replaces && IC_TO.includes(c.replaces.key) ? c.replaces.key : 'etc';
}
function icRowOf(c) {
  const k = icDest(c), m = `${c.label} (${IC_MARK})`;
  if (k === 'disks') { const d = spParseDisk(c.label); return { role: d.role || '', ...(d.pn ? { pn: d.pn } : {}), type: d.type, capacity: d.capacity, model: [d.model, `(${IC_MARK})`].filter(Boolean).join(' '), qty: c.qty }; }
  if (k === 'etc') return c.kind === 'pcie' ? { cat: 'PCIe', model: m, qty: c.qty } : { cat: IC_MARK, model: c.label, qty: c.qty };
  return { model: m, qty: c.qty };
}
function icPartRows(a, kind) { return (a.consign || []).filter(c => icDest(c) === kind).map(icRowOf); }
const icHas = rows => JSON.stringify(rows || []).includes(IC_MARK);
const icRowKey = r => ['cat', 'role', 'type', 'capacity', 'model', 'pn'].map(f => String(r[f] || '').trim().toLowerCase()).join('|');
// 교체 대상과 같은 출하 줄 (replaces에 적힌 칸이 모두 같은 것 — 디스크는 용도·종류까지)
const icIsTarget = (r, t) => !icHas([r]) && (t.all || igCsFields.filter(f => f in t).every(f => String(r[f] || '').trim().toLowerCase() === String(t[f] || '').trim().toLowerCase()));
function icMode(a, kind) {
  const set = ((a.install || {}).mode || {})[kind];
  if (set) return set;
  const m = kind === 'memory' ? igMemCheck(a) : null;   // 메모리는 표의 용량으로 유지·교체를 앎
  return (m && m.mode) || '';
}
// 예전 방식 줄(mode 없음)만: 기존 부품을 유지할지 뺄지 골라야 하는 종류
const icChoice = a => ['memory', 'disks'].filter(k => { const now = spLive(spOf(a)[k]); return (a.consign || []).some(c => !c.mode && icDest(c) === k) && now.length && !icHas(now); });
function icPlan(a) {
  const spec = spOf(a), work = {}, text = [], mine = new Set();   // mine = 이번에 교체 표시를 한 출하 줄
  const get = k => work[k] || (work[k] = (spec[k] || []).map(r => ({ ...r })));
  const need = icChoice(a).filter(k => !icMode(a, k));
  const label = k => (SP_PARTS.find(p => p.key === k) || {}).label || k;
  // 1) 교체: 고른 출하 부품에 표시 (예전 방식 '빼고 교체'는 그 종류의 출하 부품 전부)
  (a.consign || []).forEach(c => {
    const t = c.mode === 'replace' ? c.replaces : !c.mode && ['memory', 'disks'].includes(c.kind) && icMode(a, c.kind) === 'replace' && !icHas(spLive(spec[c.kind])) ? { key: c.kind, all: true } : null;
    if (!t) return;
    // 하나를 고른 교체는 한 줄만 (똑같은 줄이 둘이어도). 여러 컨사인먼트가 같은 출하 부품을 대신하면 먼저 표시한 줄을 함께 봄
    const same = get(t.key).filter(r => icIsTarget(r, t)), live = same.filter(r => !r.removed);
    const hit = live.length ? (t.all ? live : live.slice(0, 1)) : same.filter(r => mine.has(r));
    hit.forEach(r => { r.removed = true; mine.add(r); });
    text.push(`${label(icDest(c))}: ${c.label} ×${c.qty} — ${hit.length ? `출하 ${hit.map(r => spLine(SP_PARTS.find(p => p.key === t.key), r)).join(', ')} 교체 (취소선으로 남김)` : '확인 필요: 교체할 출하 부품을 하드웨어 구성에서 찾지 못해 추가만 합니다'}`);
  });
  // 2) 컨사인먼트 줄 넣기 — 같은 부품이 여러 줄이면 합쳐서, 이미 들어 있으면 수량만 맞춤 (다시 완료해도 두 번 들어가지 않게)
  const sum = new Map();
  (a.consign || []).forEach(c => {
    const k = icDest(c), r = icRowOf(c), id = k + '|' + icRowKey(r), got = sum.get(id);
    if (got) got.r.qty = (Number(got.r.qty) || 0) + (Number(r.qty) || 0); else sum.set(id, { k, r });
    if (c.mode !== 'replace' && !(!c.mode && icMode(a, c.kind) === 'replace')) text.push(`${label(k)}: ${c.label} ×${c.qty} — 출하 부품에 추가`);
  });
  sum.forEach(({ k, r }) => {
    const rows = get(k), old = rows.find(x => !x.removed && icRowKey(x) === icRowKey(r));
    if (!old) rows.push(r); else if ((Number(old.qty) || 0) < r.qty) old.qty = r.qty;
  });
  const before = {}, after = {};
  Object.keys(work).forEach(k => {
    const now = spClean({ [k]: spec[k] || [] })[k] || [], next = spClean({ [k]: work[k] })[k] || [];
    if (JSON.stringify(now) === JSON.stringify(next)) return;   // 모두 반영돼 있음
    before[k] = now; after[k] = next;
  });
  return { spec: spClean({ ...spec, ...after }), before, after, need, text: Object.keys(after).length ? text : [] };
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
  const parts = (a.consign || []).length ? `<div class="ic-parts"><b>컨사인먼트</b> ${a.consign.map(c => `<span class="ig-nb">${FS.esc(`${c.label} ×${c.qty}${igCsHow(c)}`)}</span>`).join('')}${
    mem ? `<div class="${mem.ok && !odd ? 'ic-sub' : 'sb-flag'}">${FS.esc(mem.text)}${odd ? ' — 아래에서 고른 것과 다릅니다' : ''}</div>` : ''}</div>` : '';
  const sum = igMemSum(a), warn = igMemWarn({ ...sum, need: false });
  const total = [sum.after && `<div class="ic-sub">메모리 합계 ${FS.esc(igMemText(sum))}</div>`, warn && `<div class="sb-flag">${FS.esc(warn)}</div>`].filter(Boolean).join('');
  const choice = icChoice(a).map(k => `<label class="ic-mode">기존 ${IC_KIND[k]} <select class="form-select" data-ic="${a.id}-m-${k}" onchange="icSetMode('${a.id}','${k}',this.value)">
    ${[['', '고르세요'], ['add', '유지하고 추가'], ['replace', '빼고 교체']].map(([v, l]) => `<option value="${v}"${icMode(a, k) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('');
  return `<div class="ic-srv">${head}${parts}${total}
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
// 완료할 때 바뀐 줄만 되돌림: 넣은 줄은 빼고, 교체 표시는 풀고, (예전 방식으로) 지운 출하 줄은 다시 넣음.
// 완료 뒤 직접 더하거나 고친 줄은 그대로. lost = 되돌릴 줄을 찾지 못한 것이 있음
function icUndoRows(now, before, after) {
  const rows = now.map(r => ({ ...r })), left = before.map(r => ({ ...r })), key = icRowKey;
  const at = (list, r, ok) => list.findIndex(x => key(x) === key(r) && ok(x));
  let lost = false;
  after.forEach(x => {
    const b = at(left, x, () => true), i = at(rows, x, r => !!r.removed === !!x.removed);
    if (b < 0) { if (i < 0) lost = true; else rows.splice(i, 1); return; }
    const y = left.splice(b, 1)[0];
    if (i < 0) { if (!!x.removed !== !!y.removed || x.qty !== y.qty) lost = true; return; }
    if (x.removed && !y.removed) delete rows[i].removed;
    if (x.qty !== y.qty && rows[i].qty === x.qty) rows[i].qty = y.qty;
  });
  return { rows: [...left, ...rows], lost };
}
// 완료 취소 (PC): 완료할 때 바꾼 구성만 되돌림 (완료 뒤 직접 고친 내용은 남김)
async function icUndo(id) {
  if (FS.pcOnly('설치 완료 취소')) return;
  if (!navigator.onLine) { Toast.error('완료 취소는 인터넷에 연결된 상태에서 할 수 있습니다'); return; }   // 오래된 구성으로 되돌리지 않도록
  if (!await Dialog.confirm('설치 완료를 취소할까요?\n완료할 때 반영한 컨사인먼트 구성도 되돌립니다.', true)) return;
  if (FS.pcOnly('설치 완료 취소')) return;
  const a = allAssets.find(x => x.id === id), ins = (a && a.install) || {};
  if (!ins.done_at) return;
  const spec = spOf(a), same = (x, y, k) => JSON.stringify(spClean({ [k]: x })[k] || []) === JSON.stringify(spClean({ [k]: y })[k] || []);
  const kinds = Object.keys(ins.after || {}), edited = kinds.filter(k => !same(spec[k], ins.after[k], k)), lost = [];
  kinds.forEach(k => {
    const before = (ins.before || {})[k] || [];
    if (!edited.includes(k)) { spec[k] = before; return; }
    const u = icUndoRows(spec[k] || [], before, ins.after[k] || []);
    spec[k] = u.rows;
    if (u.lost) lost.push(k);
  });
  const del = firebase.firestore.FieldValue.delete();
  icWrite(a, { 'install.done_at': del, 'install.done_by': del, 'install.before': del, 'install.after': del, 'install.date_set': del,
    ...(ins.date_set && a.install_date === ins.done_at ? { install_date: '' } : {}), ...(kinds.length ? spPatch(a, spClean(spec), kinds) : {}) });
  FS.audit('수정', '장비', id, a.hostname, '설치 완료 취소');
  const names = ks => ks.map(k => (SP_PARTS.find(p => p.key === k) || {}).label || k).join('·');
  if (lost.length) Toast.warn(`설치 완료를 취소했습니다 — 완료 뒤 직접 고친 줄이 있어 ${names(lost)} 구성을 확인하세요`, 6000);
  else if (edited.length) Toast.success(`설치 완료를 취소했습니다 — 완료 뒤 ${names(edited)}에서 고친 내용은 남겼습니다`, 5000);
  else Toast.success('설치 완료를 취소했습니다');
}
