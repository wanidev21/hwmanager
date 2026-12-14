// 장비·고객사 — 설치 그룹 (한 프로젝트를 차수·지역·업무별로 나눔)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 ig
//
// 데이터: projects.groups = { <id>: { name, batch, site, contact, phone, count, install_date, swap_place, memo, order, spec } }
//   swap_place = 컨사인먼트 장착 장소 ('사무실'|'현장'|'' 해당 없음)
//   프로젝트 문서의 맵이고 늘 'groups.<id>.<칸>' 경로로 씀 → 다른 그룹을 동시에 고쳐도 서로 덮어쓰지 않음
//   spec = 출고 당시 스펙(서버 1대 기준, assets.spec과 같은 모양). 서버는 assets.group_id로 연결
const IG_FIELDS = ['name', 'batch', 'site', 'contact', 'phone', 'install_date', 'swap_place', 'memo'];
let igFilter = '';       // 장비 목록에 보일 그룹 ('' = 전체, 'none' = 그룹 없음)
let igEditId = null;     // 수정 중인 그룹 (null = 새 그룹)
let igEditPid = null, igBase = null;

const igProject = () => allProjects.find(p => p.id === selectedProjectId);
function igList(p) {
  return Object.entries((p && p.groups) || {}).map(([id, g]) => ({ id, ...g })).sort((a, b) =>
    (a.batch || '').localeCompare(b.batch || '', 'ko', { numeric: true }) || (a.site || '').localeCompare(b.site || '', 'ko') ||
    (a.order || 0) - (b.order || 0) || (a.name || '').localeCompare(b.name || '', 'ko', { numeric: true }));
}
function igOf(a) { const p = a && allProjects.find(x => x.id === a.project_id); return (a && a.group_id && p && p.groups && p.groups[a.group_id]) || null; }
const igLabel = g => [g.batch, g.site, g.name].filter(Boolean).join(' · ');
const igNewId = i => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + (i || '');
const igSpecRows = g => Object.values(spClean(g.spec || {})).reduce((n, r) => n + r.length, 0);
// 이름 비교용: 띄어쓰기·앞 번호('1.')·끝의 '(2대)'는 무시. 같을 때 미리 골라 주는 용도일 뿐 업무명은 적힌 그대로 저장
const igKey = s => String(s || '').replace(/^\s*\d+\s*\.\s*/, '').replace(/\(\s*\d+\s*대\s*\)\s*$/, '').replace(/\s+/g, '').toLowerCase();

// ── 장비 패널 위의 그룹 목록 ──
function igRender() {
  const box = document.getElementById('ig-box'), p = igProject();
  if (!box || !p) return;
  const list = igList(p), servers = allAssets.filter(a => a.project_id === p.id);
  const none = servers.filter(a => !igOf(a)).length;
  if (igFilter === 'none' ? (!none || !list.length) : !list.some(g => g.id === igFilter)) igFilter = '';
  const plan = list.reduce((s, g) => s + (g.count || 0), 0);
  box.style.display = list.length || !FS.isField() ? '' : 'none';
  const row = (id, main, rest) => `<div class="ig-row${igFilter === id ? ' on' : ''}">
    <button type="button" class="ig-main" aria-pressed="${igFilter === id}" onclick="igPick('${id}')">${main}</button>${rest}</div>`;
  box.innerHTML = `<div class="ig-head"><b>설치 그룹</b>
      <span class="ig-sum">${list.length ? `${list.length}개 · 계획 ${plan}대${p.quantity ? ` / 프로젝트 ${Number(p.quantity) || 0}대` : ''}` : '차수·지역·업무별로 나눠 스펙과 담당자를 관리'}</span>
      <span class="ig-btns pc-only"><button class="btn btn-sm" onclick="sbOpen('groups')">스펙 표로 만들기</button>
        <button class="btn btn-sm" onclick="igOpen()">+ 그룹</button>
        <button class="btn btn-sm" onclick="slOpen()">서버 목록 붙여넣기</button></span></div>` +
    list.map(g => {
      const mine = servers.filter(a => a.group_id === g.id), n = mine.length, rows = igSpecRows(g), doneN = mine.filter(a => icState(a).done).length;
      const meta = [g.batch, g.site, g.install_date && `설치 ${FS.formatDate(g.install_date)}`, rows ? `스펙 ${rows}줄` : '스펙 없음'].filter(Boolean).join(' · ');
      const tel = String(g.phone || '').replace(/[^0-9+]/g, '');
      return row(g.id, `<span class="ig-name">${FS.esc(g.name || '(이름 없음)')}</span><span class="ig-meta">${FS.esc(meta)}</span>${g.memo ? `<span class="ig-meta">${FS.esc(g.memo)}</span>` : ''}`,
        `<span class="ig-contact">${FS.esc(g.contact || '')}${tel ? ` <a href="tel:${FS.esc(tel)}">${FS.esc(g.phone)}</a>` : ''}</span>
        <span class="ig-count">등록 ${n}${g.count ? `/${Number(g.count) || 0}` : ''}대${n ? ` · 설치 ${doneN}/${n}` : ''}</span>
        ${n ? `<button class="btn btn-sm ig-check" onclick="icOpen('${g.id}')">설치 체크</button>` : ''}
        <span class="ig-act pc-only"><button class="btn btn-sm" onclick="igJob('${g.id}')">작업 일정</button>${rows && n ? `<button class="btn btn-sm" onclick="igApplySpec('${g.id}')">서버에 스펙 적용</button>` : ''}
          <button class="btn btn-ghost btn-sm" onclick="igOpen('${g.id}')" aria-label="그룹 수정">${FS.icon('edit', 16)}</button>
          <button class="btn btn-ghost btn-sm" style="color:var(--danger);" onclick="igDelete('${g.id}')" aria-label="그룹 삭제">${FS.icon('trash', 16)}</button></span>`);
    }).join('') +
    (list.length && none ? row('none', '<span class="ig-name">그룹 없음</span>', `<span class="ig-count">${none}대</span>`) : '');
}
// 이 그룹의 작업 일정 등록 (작업 화면의 등록 창을 채워서 엶)
function igJob(id) {
  if (FS.pcOnly('작업 일정 등록')) return;
  const p = igProject(), g = (p.groups || {})[id];
  if (!g) return;
  window.hwPageFilter = { page: 'jobs', newFor: { customer_id: p.customer_id, project_id: p.id, group_id: id, type: '신규 설치',
    ...(g.install_date && g.install_date >= FS.localDate() ? { date: g.install_date } : {}) } };
  loadPage('jobs');
}
function igPick(id) { igFilter = igFilter === id ? '' : id; renderAssets(); }
function igShown(a) { return !igFilter || (igFilter === 'none' ? !igOf(a) : a.group_id === igFilter); }
// 장비 창의 그룹 선택 상자
function igFillSelect(sel, pid, value) {
  const list = igList(allProjects.find(p => p.id === pid));
  sel.innerHTML = '<option value="">없음</option>' + list.map(g => `<option value="${g.id}">${FS.esc(igLabel(g))}</option>`).join('');
  sel.value = list.some(g => g.id === value) ? value : '';
}

// ── 그룹 창 ── 하드웨어 구성 칸(#sp-form)은 장비 창과 하나를 옮겨 가며 같이 씀 (두 창은 동시에 열리지 않음)
function igMountSpec(hostId) { document.getElementById(hostId).appendChild(document.getElementById('sp-form')); }
function igOpen(id) {
  if (FS.pcOnly('설치 그룹 등록·수정')) return;
  const p = igProject(), g = id ? (p.groups || {})[id] : null;
  if (id && !g) { Toast.error('이미 삭제된 그룹입니다'); return; }
  igEditId = id || null; igEditPid = p.id;
  document.getElementById('ig-title').textContent = id ? '설치 그룹 수정' : '설치 그룹 추가';
  igBase = { count: (g && g.count) || 0 };
  IG_FIELDS.forEach(f => { igBase[f] = (g && g[f]) || ''; document.getElementById('f-ig-' + f).value = igBase[f]; });
  document.getElementById('f-ig-count').value = igBase.count || '';
  const uniq = f => [...new Set(igList(p).map(x => x[f]).filter(Boolean))].map(v => `<option value="${FS.esc(v)}">`).join('');
  document.getElementById('ig-batches').innerHTML = uniq('batch');
  document.getElementById('ig-sites').innerHTML = uniq('site');
  igMountSpec('ig-spec-host');
  spFormLoad({ spec: (g && g.spec) || {} });
  document.getElementById('ig-modal').style.display = 'flex';
}
function igClose() { document.getElementById('ig-modal').style.display = 'none'; }
async function igSave() {
  if (FS.pcOnly('설치 그룹 저장')) return;
  const val = f => document.getElementById('f-ig-' + f).value.trim();
  if (!val('name')) { Toast.error('그룹 이름(업무명)을 입력하세요'); return; }
  const cEl = document.getElementById('f-ig-count');
  if (cEl.validity.badInput || (cEl.value.trim() && !spQty(cEl.value))) { cEl.focus(); Toast.error('계획 대수는 1 이상의 정수로 입력하세요'); return; }
  const qtyErr = spFormError();
  if (qtyErr) { Toast.error(qtyErr); return; }
  const pid = igEditPid, id = igEditId;
  const live = () => ((allProjects.find(p => p.id === pid) || {}).groups || {})[id];
  const gone = () => { if (!id || live()) return false; Toast.error('다른 곳에서 삭제된 그룹입니다'); igClose(); return true; };
  if (gone()) return;
  const specOf = () => spFormValue({ spec: (live() || {}).spec || {} });
  let hw = specOf();
  if (hw.conflicts.length) {
    if (!await Dialog.confirm(`이 창을 연 뒤 다른 곳에서 ${hw.conflicts.join(', ')} 구성이 바뀌었습니다.\n지금 입력한 내용으로 덮어쓸까요?`)) return;
    if (FS.pcOnly('설치 그룹 저장') || gone()) return;
    hw = specOf();
  }
  const now = { count: spQty(cEl.value) || 0 };
  IG_FIELDS.forEach(f => { now[f] = val(f); });
  const gid = id || igNewId(), patch = {};
  if (id) {   // 바꾼 칸만
    Object.keys(now).forEach(k => { if (now[k] !== igBase[k]) patch[`groups.${gid}.${k}`] = now[k]; });
    Object.entries(hw.patch).forEach(([k, v]) => { if (k.startsWith('spec.')) patch[`groups.${gid}.${k}`] = v; });
  } else patch[`groups.${gid}`] = { ...now, spec: hw.spec, order: Date.now() };
  igClose();
  if (!Object.keys(patch).length) return;
  FS.updateNow('projects', pid, patch);
  FS.audit('수정', '프로젝트', pid, (allProjects.find(p => p.id === pid) || {}).name, `설치 그룹 ${id ? '수정' : '추가'}: ${igLabel(now)}`);
  const specChanged = id && Object.keys(patch).some(k => k.includes('.spec.')) && allAssets.some(a => a.group_id === id);
  Toast.success(specChanged ? "저장했습니다 — 이미 등록된 서버에는 '서버에 스펙 적용'을 눌러야 들어갑니다" : '저장했습니다');
}
async function igDelete(id) {
  if (FS.pcOnly('설치 그룹 삭제')) return;
  const p = igProject(), g = (p.groups || {})[id];
  if (!g) return;
  const n = allAssets.filter(a => a.group_id === id).length;
  if (!await Dialog.confirm(`'${g.name}' 그룹을 삭제하시겠습니까?${n ? `\n서버 ${n}대는 지우지 않고 '그룹 없음'으로 남깁니다.` : ''}`, true)) return;
  if (FS.pcOnly('설치 그룹 삭제')) return;
  FS.updateNow('projects', p.id, { ['groups.' + id]: firebase.firestore.FieldValue.delete() });
  allAssets.filter(a => a.group_id === id).forEach(a => FS.updateNow('assets', a.id, { group_id: '' }));
  FS.audit('수정', '프로젝트', p.id, p.name, `설치 그룹 삭제: ${igLabel(g)}`);
  Toast.success('그룹을 삭제했습니다');
}
// 스펙 표 한 장으로 그룹 여러 개 (customers-bom.js의 sbApply에서 부름). list: [{ name, count, spec }]
function igCreateMany(list) {
  const p = igProject(), have = new Set(igList(p).map(g => igKey(g.name))), patch = {};
  const add = list.filter(g => !have.has(igKey(g.name)) && have.add(igKey(g.name)));
  add.forEach((g, i) => {
    patch['groups.' + igNewId(i)] = { name: g.name, batch: '', site: '', contact: '', phone: '', install_date: '', swap_place: '', memo: '', count: g.count || 0, spec: g.spec, order: Date.now() + i };
  });
  if (add.length) {
    FS.updateNow('projects', p.id, patch);
    FS.audit('수정', '프로젝트', p.id, p.name, `설치 그룹 ${add.length}개 추가: ${add.map(g => g.name).join(', ')}`);
    Toast.success(`그룹 ${add.length}개를 만들었습니다 — 차수·지역·담당자는 그룹 수정에서 넣으세요`);
  }
  if (add.length < list.length) Toast.warn(`이름이 같은 그룹 ${list.length - add.length}개는 만들지 않았습니다`);
}

// 그룹 스펙 → 그 그룹의 서버. 스펙에 있는 종류만 바꿈
async function igApplySpec(id) {
  if (FS.pcOnly('그룹 스펙 적용')) return;
  const pid = selectedProjectId;
  const plan = () => {
    const g = ((allProjects.find(p => p.id === pid) || {}).groups || {})[id];
    const spec = spClean((g && g.spec) || {}), keys = Object.keys(spec);
    const same = (a, k) => JSON.stringify(spOf(a)[k] || []) === JSON.stringify(spec[k]);
    const targets = allAssets.filter(a => a.group_id === id && keys.some(k => !same(a, k)));
    return { g, spec, keys, targets, over: targets.filter(a => keys.some(k => spOf(a)[k] && !same(a, k))) };
  };
  let pl = plan();
  if (!pl.g || !pl.keys.length) return;
  if (!pl.targets.length) { Toast.info('이 그룹의 서버는 이미 모두 같은 스펙입니다'); return; }
  if (!await Dialog.confirm(`'${pl.g.name}' 스펙을 서버 ${pl.targets.length}대에 넣을까요?` +
    (pl.over.length ? `\n\n이미 다른 구성이 적힌 ${pl.over.length}대는 그룹 스펙으로 바뀝니다:\n${pl.over.slice(0, 5).map(a => a.hostname || a.serial).join(', ')}${pl.over.length > 5 ? ` 외 ${pl.over.length - 5}대` : ''}` : ''), !!pl.over.length)) return;
  if (FS.pcOnly('그룹 스펙 적용')) return;
  pl = plan();
  if (!pl.g || !pl.targets.length) return;
  pl.targets.forEach(a => FS.updateNow('assets', a.id, spPatch(a, spClean({ ...spOf(a), ...pl.spec }), pl.keys)));
  FS.audit('수정', '장비', '', `그룹 스펙 적용 ${pl.targets.length}대`, `${pl.g.name}: ${pl.targets.map(a => a.hostname || a.serial).join(', ')}`);
  Toast.success(`서버 ${pl.targets.length}대에 스펙을 넣었습니다`);
}

// ── 컨사인먼트(고객이 주는 부품) ── 선택 항목: 없는 설치 건이 많으므로 값이 있는 서버에만 표시하고, 없어도 경고하지 않음
// assets.consign = [{ kind:'memory'|'disks'|'etc', label, qty }], mem_base_gb·mem_total_gb
function igConsignText(a) { return (a.consign || []).map(c => `${c.label} ×${c.qty}`).join('\n'); }
// 기본 장착 + 컨사인먼트 = 최종 용량인지. { text, ok } (계산할 값이 모자라면 null)
function igMemCheck(a) {
  const mem = (a.consign || []).filter(c => c.kind === 'memory');
  if (!mem.length || !a.mem_total_gb) return null;
  let add = 0;
  for (const c of mem) {
    const m = String(c.label).match(SP_CAP_RE);
    if (!m) return null;
    add += parseFloat(m[1]) * (/tb/i.test(m[2]) ? 1024 : 1) * c.qty;
  }
  const total = a.mem_total_gb, base = a.mem_base_gb || 0;
  if (base && base + add === total) return { ok: true, mode: 'add', text: `기본 ${base}GB 유지 + 컨사인먼트 ${add}GB = ${total}GB` };
  if (add === total) return { ok: true, mode: 'replace', text: base ? `기본 ${base}GB 제거, 컨사인먼트 ${add}GB로 교체` : `컨사인먼트 ${add}GB` };
  return { ok: false, text: `용량 확인 필요: 기본 ${base}GB, 컨사인먼트 ${add}GB, 최종 ${total}GB` };
}
// 장비 상세의 '설치' 구역 (값이 있을 때만)
function igDetailPairs(a) {
  const g = igOf(a), mem = igMemCheck(a);
  return [['설치 그룹', g && igLabel(g)], ['업무명', a.work_name], ['시설번호', a.facility_no], ['고객 담당', g && [g.contact, g.phone].filter(Boolean).join(' ')],
    ['컨사인먼트 부품', igConsignText(a)], ['메모리 구성', mem && mem.text], ['그룹 메모', g && g.memo]].filter(x => x[1]);
}
