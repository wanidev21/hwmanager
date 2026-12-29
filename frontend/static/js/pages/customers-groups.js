// 장비·고객사 — 설치 그룹 (한 프로젝트를 지역별로 나눔. 업무명은 서버마다 — 예전 그룹 이름(name)은 그대로 보임)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 ig
//
// 데이터: projects.groups = { <id>: { name, batch, site, contact, phone, count, install_date, swap_place, memo, order, spec } }
//   swap_place = 컨사인먼트 장착 장소 ('사무실'|'현장'|'' 해당 없음)
//   프로젝트 문서의 맵이고 늘 'groups.<id>.<칸>' 경로로 씀 → 다른 그룹을 동시에 고쳐도 서로 덮어쓰지 않음
//   spec = 출고 당시 스펙(서버 1대 기준, assets.spec과 같은 모양). 서버는 assets.group_id로 연결
const IG_FIELDS = ['name', 'batch', 'site', 'contact', 'phone', 'install_date', 'swap_place', 'memo'];
let igFilter = '';       // 장비 목록에 보일 그룹 ('' = 전체, 'none' = 그룹 없음)
let igEditId = null;     // 수정 중인 그룹 (null = 새 그룹)
let igEditPid = null, igBase = null, igSnap = '';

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
  box.style.display = list.length ? '' : 'none';   // 지역을 쓰지 않는 프로젝트에는 보이지 않음 (추가는 '지역' 버튼)
  const row = (id, main, rest) => `<div class="ig-row${igFilter === id ? ' on' : ''}">
    <button type="button" class="ig-main" aria-pressed="${igFilter === id}" onclick="igPick('${id}')">${main}</button>${rest}</div>`;
  box.innerHTML = `<div class="ig-head"><b>지역 ${list.length}개</b>
      <span class="ig-sum">${[plan && `계획 ${plan}대${p.quantity ? ` / 프로젝트 ${Number(p.quantity) || 0}대` : ''}`, igFilter ? '다시 누르면 전체 서버가 보입니다' : '누르면 그 지역의 서버만 보입니다'].filter(Boolean).join(' · ')}</span></div>` +
    list.map(g => {
      const mine = servers.filter(a => a.group_id === g.id), n = mine.length, doneN = mine.filter(a => icState(a).done).length;
      const none = allAssets.filter(a => a.project_id === p.id && a.group_id === g.id && !Object.keys(spOf(a)).length).length;
      const meta = [g.batch, `서버 ${n}${g.count ? `/${Number(g.count) || 0}` : ''}대`, g.install_date && `설치 예정 ${FS.formatDate(g.install_date)}`, none && `스펙 없는 서버 ${none}대`].filter(Boolean).map(t => `<span class="ig-nb">${FS.esc(t)}</span>`).join(' · ');
      const tel = igTelHref(g.phone);
      return row(g.id, `<span class="ig-name">${FS.esc([g.site, g.name].filter(Boolean).join(' · ') || '(이름 없음)')}</span><span class="ig-meta">${meta}</span>${g.memo ? `<span class="ig-meta">${FS.esc(g.memo)}</span>` : ''}`,
        `<span class="ig-contact">${FS.esc(g.contact || '')}${tel ? ` <a href="tel:${FS.esc(tel)}">${FS.esc(igTelText(g.phone))}</a>` : ''}</span>
        ${n ? `<button class="btn btn-sm ig-check" onclick="icOpen('${g.id}')">설치 확인 ${doneN}/${n}대</button>` : ''}`);
    }).join('') +
    (list.length && none ? row('none', '<span class="ig-name">지역 없음</span>', `<span class="ig-count">${none}대</span>`) : '');
}
// 이 그룹의 작업 일정 등록 (작업 화면의 등록 창을 채워서 엶)
function igJob(id) {
  if (FS.pcOnly('작업 일정 등록')) return;
  const p = igProject(), g = p && (p.groups || {})[id];
  if (!g) return;
  const on = ijOf(ijJobs, p.id, id).find(j => ijOpen(j) && ijWhole(j));
  if (on) { window.hwPageFilter = { page: 'jobs', jobId: on.id }; loadPage('jobs'); return; }   // 이미 잡힌 작업이 있으면 그 작업을 엶
  window.hwPageFilter = { page: 'jobs', newFor: { customer_id: p.customer_id, project_id: p.id, group_id: id, type: '신규 설치',
    ...(g.install_date && g.install_date >= FS.localDate() ? { date: g.install_date } : {}) } };
  loadPage('jobs');
}
// 버튼 아래에 뜨는 메뉴. items: { label, hint, danger, fn } 또는 '-'(구분선)
function igMenu(btn, items) {
  if (document.getElementById('ig-menu')) return;   // 닫기는 아래 document 이벤트가 처리
  const m = document.createElement('div');
  m.id = 'ig-menu'; m.className = 'ig-menu'; m.setAttribute('role', 'menu');
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button type="button" role="menuitem" data-i="${i}"${it.danger ? ' class="danger"' : ''}>${FS.esc(it.label)}${it.hint ? `<small>${FS.esc(it.hint)}</small>` : ''}</button>`).join('');
  document.getElementById('page-content').appendChild(m);   // 화면을 옮기면 같이 사라짐
  const r = btn.getBoundingClientRect(), below = r.bottom + 4 + m.offsetHeight <= innerHeight;
  m.style.left = Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8)) + 'px';
  m.style.top = Math.max(8, below ? r.bottom + 4 : r.top - m.offsetHeight - 4) + 'px';
  const list = [...m.querySelectorAll('button')];
  const close = back => {
    m.remove();
    document.removeEventListener('pointerdown', out, true); document.removeEventListener('keydown', key, true);
    window.removeEventListener('scroll', gone, true); window.removeEventListener('resize', gone);
    if (back) btn.focus();
  };
  const gone = () => close(false);
  // 메뉴를 연 버튼을 다시 누르면 닫히기만 하도록, 그 클릭이 끝난 뒤에 지움
  const out = e => { if (!m.contains(e.target)) btn.contains(e.target) ? setTimeout(() => close(false), 250) : close(false); };
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') close(true);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      list[(list.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus();
    }
  };
  m.onclick = e => { const b = e.target.closest('button'); if (b) { close(false); items[+b.dataset.i].fn(); } };
  document.addEventListener('pointerdown', out, true); document.addEventListener('keydown', key, true);
  window.addEventListener('scroll', gone, true); window.addEventListener('resize', gone);
  list[0].focus({ preventScroll: true });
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
  if (FS.pcOnly('지역 등록·수정')) return;
  const p = igProject(), g = id ? (p.groups || {})[id] : null;
  if (id && !g) { Toast.error('이미 삭제된 지역입니다'); return; }
  igEditId = id || null; igEditPid = p.id;
  document.getElementById('ig-title').textContent = id ? '지역 수정' : '지역 추가';
  igBase = { count: (g && g.count) || 0 };
  IG_FIELDS.forEach(f => { igBase[f] = (g && g[f]) || ''; document.getElementById('f-ig-' + f).value = igBase[f]; });
  document.getElementById('f-ig-count').value = igBase.count || '';
  const uniq = f => [...new Set(igList(p).map(x => x[f]).filter(Boolean))].map(v => `<option value="${FS.esc(v)}">`).join('');
  document.getElementById('ig-batches').innerHTML = uniq('batch');
  document.getElementById('ig-sites').innerHTML = uniq('site');
  document.getElementById('f-ig-name').closest('.form-group').style.display = igBase.name ? '' : 'none';   // 예전 그룹 이름이 있을 때만
  igMountSpec('ig-spec-host');
  spFormLoad({ spec: (g && g.spec) || {} });
  document.getElementById('ig-modal').style.display = 'flex';
  igSnap = igVals();
}
const igVals = () => JSON.stringify([...IG_FIELDS, 'count'].map(f => document.getElementById('f-ig-' + f).value.trim()));
async function igClose(saved) {   // saved: 저장한 뒤 닫기 — 묻지 않음
  if (saved !== true && (igVals() !== igSnap || spFormDirty()) && !await Dialog.confirm('입력한 내용이 있습니다.\n저장하지 않고 닫으시겠습니까?', true)) return;
  document.getElementById('ig-modal').style.display = 'none';
}
async function igSave() {
  if (FS.pcOnly('지역 저장')) return;
  const val = f => document.getElementById('f-ig-' + f).value.trim();
  if (!val('name') && !val('site')) { Toast.error('지역을 입력하세요'); return; }
  const cEl = document.getElementById('f-ig-count');
  if (cEl.validity.badInput || (cEl.value.trim() && !spQty(cEl.value))) { cEl.focus(); Toast.error('계획 대수는 1 이상의 정수로 입력하세요'); return; }
  const qtyErr = spFormError();
  if (qtyErr) { Toast.error(qtyErr); return; }
  const pid = igEditPid, id = igEditId;
  const live = () => ((allProjects.find(p => p.id === pid) || {}).groups || {})[id];
  const gone = () => { if (!id || live()) return false; Toast.error('다른 곳에서 삭제된 지역입니다'); igClose(true); return true; };
  if (gone()) return;
  const specOf = () => spFormValue({ spec: (live() || {}).spec || {} });
  let hw = specOf();
  if (hw.conflicts.length) {
    if (!await Dialog.confirm(`이 창을 연 뒤 다른 곳에서 ${hw.conflicts.join(', ')} 구성이 바뀌었습니다.\n지금 입력한 내용으로 덮어쓸까요?`)) return;
    if (FS.pcOnly('지역 저장') || gone()) return;
    hw = specOf();
  }
  const now = { count: spQty(cEl.value) || 0 };
  IG_FIELDS.forEach(f => { now[f] = val(f); });
  const gid = id || igNewId(), patch = {};
  if (id) {   // 바꾼 칸만
    Object.keys(now).forEach(k => { if (now[k] !== igBase[k]) patch[`groups.${gid}.${k}`] = now[k]; });
    Object.entries(hw.patch).forEach(([k, v]) => { if (k.startsWith('spec.')) patch[`groups.${gid}.${k}`] = v; });
  } else patch[`groups.${gid}`] = { ...now, spec: hw.spec, order: Date.now() };
  // 지금의 지역에 바꾼 칸만 얹음 (창을 연 사이 다른 곳에서 바꾼 대수 등을 예전 값으로 되돌리지 않게)
  const pj = allProjects.find(p => p.id === pid), ch = id ? Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== igBase[k])) : now;
  const merged = { ...((pj && (pj.groups || {})[gid]) || { order: Date.now() }), ...ch, spec: hw.spec };
  const roll = pj ? igRollupPatch(pj, { ...(pj.groups || {}), [gid]: merged }) : {};
  Object.assign(patch, roll);
  igClose(true);
  if (!Object.keys(patch).length) return;
  const was = { ...((pj && pj.groups) || {}) };
  FS.updateNow('projects', pid, patch);
  FS.audit('수정', '프로젝트', pid, (allProjects.find(p => p.id === pid) || {}).name, `지역 ${id ? '수정' : '추가'}: ${igLabel(now)}`);
  Toast.success('저장했습니다');
  const p = allProjects.find(x => x.id === pid);
  if (p) { p.groups = { ...(p.groups || {}), [gid]: merged }; Object.assign(p, roll); await Promise.race([ijSync(pid, was), new Promise(r => setTimeout(r, 3000))]); }   // 신호가 약하면 등록은 뒤에서 계속
  if (id && Object.keys(patch).some(k => k.includes('.spec'))) await igOfferSpec([id]);
}
// 그룹 스펙이 바뀌었을 때 이미 등록된 서버에도 넣을지 물음. 스펙에 있는 종류만 바꾸고,
// 설치를 완료한 서버는 컨사인먼트까지 반영된 실제 구성이라 건드리지 않음
async function igOfferSpec(ids) {
  const pid = selectedProjectId;
  const plan = () => {
    const gs = (allProjects.find(p => p.id === pid) || {}).groups || {};
    return ids.filter(id => gs[id]).flatMap(id => {
      const spec = spClean(gs[id].spec || {}), keys = Object.keys(spec), same = (a, k) => JSON.stringify(spOf(a)[k] || []) === JSON.stringify(spec[k]);
      return allAssets.filter(a => a.project_id === pid && a.group_id === id && !(a.install || {}).done_at && keys.some(k => !same(a, k)))
        .map(a => ({ a, spec, keys, over: keys.some(k => spOf(a)[k] && !same(a, k)) }));
    });
  };
  let list = plan();
  if (!list.length) return;
  const over = list.filter(x => x.over).map(x => x.a.hostname || x.a.serial);
  if (!await Dialog.confirm(`이미 등록된 서버 ${list.length}대에도 바뀐 스펙을 넣을까요?` +
    (over.length ? `\n\n다른 구성이 적힌 ${over.length}대는 지역 스펙으로 바뀝니다:\n${over.slice(0, 5).join(', ')}${over.length > 5 ? ` 외 ${over.length - 5}대` : ''}` : ''))) return;
  if (FS.pcOnly('지역 스펙 넣기')) return;
  list = plan();
  if (!list.length) return;
  list.forEach(({ a, spec, keys }) => FS.updateNow('assets', a.id, spPatch(a, spClean({ ...spOf(a), ...spec }), keys)));
  FS.audit('수정', '장비', '', `지역 스펙 적용 ${list.length}대`, list.map(x => x.a.hostname || x.a.serial).join(', '));
  Toast.success(`서버 ${list.length}대에 스펙을 넣었습니다`);
}

// ── 컨사인먼트(고객이 주는 부품) ── 선택 항목: 없는 설치 건이 많으므로 값이 있는 서버에만 표시하고, 없어도 경고하지 않음
// assets.consign = [{ kind:'memory'|'disks'|'pcie'|'etc', label, qty, mode:'add'|'replace', replaces }] — 장비 창·서버 표에서 넣음, mem_base_gb·mem_total_gb
function igConsignText(a) {
  return (a.consign || []).map(c => `${c.label} ×${c.qty}${igCsHow(c)}`).join('\n');
}
const igCsFields = ['model', 'pn', 'capacity', 'role', 'type', 'cat'];   // replaces에 적는 출하 부품의 칸
const igCsTarget = t => t ? t.all ? '출하 전체' : [t.role && `[${t.role}]`, t.type, t.capacity, t.model, t.pn && `P/N ${t.pn}`].filter(Boolean).join(' ') : '';
const igCsHow = c => c.mode === 'replace' ? ` (교체: ${igCsTarget(c.replaces) || '?'})` : c.mode === 'add' ? ' (추가)' : '';
// 저장·비교용으로 정리 (칸 순서를 맞춤). mode가 없는 예전 줄은 없는 채로 둠 — 설치 확인에서 고르는 방식(install.mode)이 바뀌지 않게
function igCsNorm(list) {
  return (list || []).map(c => {
    const t = c.mode === 'replace' && c.replaces;
    return { kind: c.kind, label: String(c.label || '').trim(), qty: spQty(c.qty), ...(c.mode ? { mode: c.mode === 'replace' ? 'replace' : 'add' } : {}),
      ...(t ? { replaces: t.all ? { key: t.key, all: true } : { key: t.key, ...Object.fromEntries(igCsFields.filter(f => f in t).map(f => [f, t[f] || ''])) } } : {}) };
  });
}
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
// 부품 이름으로 종류 추정 ('' = 모름)
const igCsKind = t => /ddr|dimm|\bmem|메모리/i.test(t) ? 'memory' : /ssd|hdd|nvme|disk|디스크/i.test(t) ? 'disks' : /pci-?e|\bhba\b|\bnic\b|\bgpu\b|connectx/i.test(t) ? 'pcie'
  : /gbic|sfp|transceiver|트랜시버|케이블|cable/i.test(t) ? 'etc' : '';
// 메모리 합계: now = 지금 구성, after = 컨사인먼트의 추가·교체까지 반영한 설치 후 (설치 완료했거나 메모리 컨사인먼트가 없으면 '')
// skip = 용량을 알 수 없어 합계에서 뺀 컨사인먼트 (종류를 잘못 고른 경우가 많음). need = 유지·교체를 아직 안 고른 예전 줄
function igMemSum(a) {
  const done = !!(a.install || {}).done_at, part = rows => { const l = spLive(rows), skip = l.filter(r => icHas([r]) && !SP_CAP_RE.test(r.model)); return { t: spMemTotal(l.filter(r => !skip.includes(r))), skip }; };
  const now = part(spOf(a).memory), out = { now: now.t, after: '', skip: now.skip, need: false };
  if (!done && (a.consign || []).some(c => c.kind === 'memory')) {
    const pl = icPlan(a), p = part(pl.spec.memory);
    out.need = pl.need.includes('memory'); out.skip = p.skip;
    if (!out.need) out.after = p.t;
  }
  out.skip = out.skip.map(r => r.model.replace(` (${IC_MARK})`, ''));
  return out;
}
const igMemText = m => m.after ? m.now ? `${m.now} (컨사인먼트 포함 ${m.after})` : `${m.after} (컨사인먼트만, 출고 메모리 없음)` : m.now;
const igMemWarn = m => [m.need && '기존 메모리를 유지할지 교체할지 고르면 설치 후 합계가 계산됩니다', m.skip.length && `'${m.skip.join("', '")}'은(는) 메모리 용량을 알 수 없어 합계에서 뺐습니다 — 종류가 메모리가 맞는지 확인하세요`].filter(Boolean).join(' / ');
// 장비 상세의 '설치' 구역 (값이 있을 때만)
// 서버 담당자: 서버에 이름이나 번호를 적었으면 서버 값만(지역 담당자와 섞지 않음 — 다른 사람의 이름·번호가 짝지어지지 않게),
// 둘 다 비었으면 지역 담당자. own = 서버에 직접 적은 값. 서버 목록 담당자 열·장비 상세 공용
function igContact(a) {
  if (a.contact || a.contact_phone) return { name: a.contact || '', phone: a.contact_phone || '', own: true };
  const g = igOf(a);
  return { name: (g && g.contact) || '', phone: (g && g.phone) || '', own: false };
}
// 전화번호 표시: 숫자만 저장된 예전 값도 하이픈 붙여 보여 줌(저장값은 그대로)
const igTelText = v => (typeof imeTel === 'function' ? imeTel(String(v || '')) : String(v || ''));
const igTelHref = v => String(v || '').replace(/[^0-9+]/g, '');
const igContactLabel = c => c.own ? '담당자' : '지역 담당';
function igDetailPairs(a) {
  const g = igOf(a), mem = igMemCheck(a), ct = igContact(a);
  return [['지역', g && igLabel(g)], ['업무명', a.work_name], [igContactLabel(ct), [ct.name, igTelText(ct.phone)].filter(Boolean).join(' ')],
    ['컨사인먼트', igConsignText(a)], ['메모리 구성', mem && mem.text], ['지역 메모', g && g.memo]].filter(x => x[1]);
}
