// 장비·고객사 — 서버별 설치 체크와 설치 완료 (그룹 단위로 한 창에서, 폰에서도 사용)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 ic. 그룹·컨사인먼트 계산은 customers-groups.js, 구성은 customers-spec.js
//
// 데이터: assets.install = { checks: { sn|spec|parts|recog|repack: { at, by } }, mode: { memory|disks: 'add'|'replace' },
//                           done_at, done_by, before, after, date_set }   늘 'install.<칸>' 경로로 씀 (동시에 체크해도 서로 덮어쓰지 않음)
//   컨사인먼트가 없는 서버가 보통 → 항목은 S/N·출고 스펙뿐이고 완료해도 구성은 그대로.
//   컨사인먼트가 있는 서버만 장착·인식(사무실에서 장착하면 재포장도) 항목이 생기고, 완료할 때 그 부품을 spec에 넣음
const IC_MARK = '컨사인먼트';   // 고객 제공 부품 표시 (장애 때 구분, 두 번 넣지 않기 위한 표시이기도 함)
const IC_KIND = { memory: '메모리', disks: '디스크', etc: '기타 부품' };
let icGroup = null, icAsset = null, icBusy = false;   // 창에 보이는 그룹 또는 서버 하나 (서버 하나면 같은 지역의 서버를 이전·다음으로 넘김)

// ── 현장 정보: 직배송처럼 사전에 모르는 값을 현장에서 칸마다 적음 (폰·PC, 설치 전후 모두 — 사전 값도 확정이 아니라 고칠 수 있음)
// 라벨이 미리 깔린 양식에 값만 적고, 칸을 떠날 때 그 칸만 저장 (오프라인 가능). 누가 언제 적었는지는 install.field.<칸>
// [구역, [[장비 칸, 이름, data-ime, inputmode]]]
const IC_INFO = [
  ['서버', [['hostname', 'Hostname', 'en'], ['model', '모델명'], ['machine_type', 'M/T', 'sn']]],
  ['네트워크', [['ip_address', 'IP', 'en', 'decimal'], ['bmc_ip', 'BMC IP', 'en', 'decimal']]],
  ['Rack', [['location', '위치', 'ko'], ['rack', 'Rack', 'sn'], ['rack_unit', 'Unit', 'sn']]],
  ['펌웨어 · OS', [['bios_version', 'UEFI', 'en'], ['bmc_version', 'XCC', 'en'], ['raid_version', 'RAID', 'en'], ['os', 'OS']]],
];
const IC_INFO_ALL = IC_INFO.flatMap(([, f]) => f);
const icInfoOpen = new Map();   // 서버마다 펼침 여부 (실시간 갱신으로 다시 그려도 유지). 정하지 않았으면 설치 전 서버는 펼침
let icLater = false;            // 쓰는 중이라 미룬 다시 그리기
// 칸을 떠난 뒤 미뤄 둔 것을 그림 (저장(icInfoSet, 30ms 뒤)이 먼저 반영되도록 그보다 늦게, 다음 칸으로 옮겼으면 그 칸을 떠날 때)
function icInfoLeave() {
  setTimeout(() => { const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.ic || '' : ''; if (icLater && !f.includes('-f-')) icRender(); }, 60);
}
// 이름을 모를 때 넣어 둔 임시 Hostname(업무명 그대로·'이름 미정')은 빈 칸으로 보임
const icTempHost = a => !a.hostname || a.hostname === a.work_name || a.hostname === '이름 미정';
const icName = a => icTempHost(a) ? a.serial || a.hostname || '-' : a.hostname;   // 이름을 모르는 서버는 S/N으로 구분
const icInfoVal = (a, k) => k === 'hostname' && icTempHost(a) ? '' : String(a[k] || '');
const icInfoEmpty = a => IC_INFO_ALL.filter(([k]) => !icInfoVal(a, k)).map(([, l]) => l);
function icInfoHtml(a) {
  const n = IC_INFO_ALL.length - icInfoEmpty(a).length, f = (a.install || {}).field || {};
  const fld = ([k, l, ime, im]) => {
    const who = f[k] ? ` title="${FS.esc([f[k].by, f[k].at].filter(Boolean).join(' · '))}"` : '';
    const ph = k === 'hostname' && a.hostname && icTempHost(a) ? ` placeholder="${FS.esc('임시: ' + a.hostname)}"` : '';
    return `<label class="ic-fld"${who}><span>${l}</span><input class="form-input" type="text" autocomplete="off" data-ic="${a.id}-f-${k}"${ime ? ` data-ime="${ime}"` : ''}${im ? ` inputmode="${im}"` : ''}${ph}
      value="${FS.esc(icInfoVal(a, k))}" onchange="icInfoSet('${a.id}','${k}',this)"></label>`;
  };
  const open = icInfoOpen.has(a.id) ? icInfoOpen.get(a.id) : !(a.install || {}).done_at;
  return `<details class="ic-info"${open ? ' open' : ''} ontoggle="icInfoOpen.set('${a.id}', this.open)">
    <summary>현장 정보 <small>${n}/${IC_INFO_ALL.length} · 칸을 떠나면 저장</small></summary>
    ${IC_INFO.map(([t, fs]) => `<div class="ic-info-sec"><h5>${t}</h5><div class="ic-info-row">${fs.map(fld).join('')}</div></div>`).join('')}
    <label class="ic-fld ic-fld-memo"><span>메모</span><textarea class="form-textarea" rows="2" placeholder="이 서버에 저장 (장애로 등록되지 않음)" data-ic="${a.id}-f-memo" onchange="icInfoSet('${a.id}','memo',this)">${FS.esc(a.memo || '')}</textarea></label>
  </details>`;
}
// 칸을 떠날 때 저장. ime.js가 떠날 때 고치는 값(한글 상태로 친 IP 등)을 받도록 그 뒤에 읽음
let icSaving = 0;   // 칸을 떠나 저장을 기다리는 수 (설치 완료가 방금 적은 값을 보도록)
// 한글 자판으로 친 IP·펌웨어 등은 저장 값에서도 영문으로 (ime.js가 칸을 떠날 때 고치기 전에 창이 다시 그려져도)
function icInfoNorm(el, v) {
  const ime = el.dataset.ime;
  if ((ime === 'en' || ime === 'sn') && /[ㄱ-ㅣ]/.test(v)) { v = imeToEn(v); if (ime === 'sn') v = v.toUpperCase(); }
  return v;
}
function icInfoSet(id, k, el) {
  icSaving++;
  setTimeout(async () => {
    try {
      let a = allAssets.find(x => x.id === id);
      if (!a) return;
      const cur = x => k === 'memo' ? String(x.memo || '') : icInfoVal(x, k);
      const v = icInfoNorm(el, el.value.trim()), base = el.defaultValue.trim(), was = cur(a);
      if (v !== el.value.trim()) el.value = v;
      if (v === was) { el.defaultValue = v; return; }
      if (k === 'hostname' && !v) { Toast.error('Hostname은 비울 수 없습니다'); el.value = was; return; }
      const label = k === 'memo' ? '메모' : IC_INFO_ALL.find(x => x[0] === k)[1];
      // 쓰는 사이 다른 곳에서 같은 칸을 바꿨으면 (쓰는 동안은 창을 다시 그리지 않아 화면에 안 보였음) 덮어쓸지 확인
      if (was !== base && !await Dialog.confirm(`${label}이(가) 그사이 다른 곳에서 '${was || '(빈 칸)'}'(으)로 바뀌었습니다.\n'${v || '(빈 칸)'}'(으)로 바꿀까요?`)) {
        el.value = el.defaultValue = was; return;
      }
      a = allAssets.find(x => x.id === id) || a;
      el.defaultValue = v;   // 다시 그리기 전에 이 칸을 또 고쳐도 내가 저장한 값을 기준으로
      FS.updateNow('assets', id, { [k]: v, [`install.field.${k}`]: { at: FS.localDate(), by: icBy() } });
      FS.audit('수정', '장비', id, k === 'hostname' ? v : a.hostname, k === 'memo' ? '현장 정보: 메모' : `현장 정보: ${label} ${cur(a) || '(빈 칸)'} → ${v || '(빈 칸)'}`);
      if (k === 'hostname') icRelink(id, v);
    } finally { icSaving--; }
  }, 30);
}
// 연결 문서(장애·작업·부품)의 장비 이름 갱신. 오프라인이면 기기 캐시에 있는 것만 바뀌므로 연결되면 서버 기준으로 한 번 더
function icRelink(id, host) {
  const run = h => FS.relinkName(['tickets', 'jobs', 'parts'], 'asset_id', id, { asset_host: h }).catch(e => console.warn('장비 이름 갱신 실패', e));
  run(host);
  if (navigator.onLine) return;
  window.addEventListener('online', async () => {
    try { const a = await FS.getOne('assets', id); if (a && a.hostname) run(a.hostname); } catch (e) { console.warn('장비 이름 갱신 실패', e); }
  }, { once: true });
}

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
const icSort = (a, b) => (a.hostname || '').localeCompare(b.hostname || '', 'ko', { numeric: true }) || (a.serial || '').localeCompare(b.serial || '') || a.id.localeCompare(b.id);
function icServers() {
  return allAssets.filter(a => icAsset ? a.id === icAsset : icGroup && a.group_id === icGroup)
    .sort(icSort);
}
function icOpen(groupId, assetId) {
  icGroup = groupId || null; icAsset = assetId || null;
  document.getElementById('ic-modal').style.display = 'flex';
  icRender();
}
// 이 지역의 설치 작업(취소 제외, 가장 최근) — 설치를 끝낸 뒤 '작업 기록'을 적으러 감 (jobs-installlog.js)
function icLogJob(a) {
  if (!icGroup || !a) return null;
  return ijOf(ijJobs, a.project_id, icGroup).filter(j => j.status !== '취소' && ijWhole(j)).sort((x, y) => (y.date || '').localeCompare(x.date || ''))[0] || null;
}
function icLog() {
  const j = icLogJob(icServers()[0]);
  if (!j) return;
  icClose();
  window.hwPageFilter = { page: 'jobs', jobId: j.id, view: '전체' };
  loadPage('jobs');
}
// 폰에서 서버를 눌렀을 때: 설치 전이면 상세를 거치지 않고 바로 설치 확인 (메모가 장애로 가지 않게). 그 밖에는 장비 상세
function icTap(id) {
  if (FS.isField() && FS.installPending(allAssets.find(x => x.id === id), allProjects)) icOpen(null, id); else viewAsset(id);
}
// 서버 하나를 볼 때 이전·다음으로 넘길 서버 (같은 지역)
function icMates() {
  const a = icAsset && allAssets.find(x => x.id === icAsset);
  return a && igOf(a) ? allAssets.filter(x => x.project_id === a.project_id && x.group_id === a.group_id).sort(icSort) : [];
}
// 쓰던 칸을 떠나게 해 저장시킴 (iOS는 버튼을 눌러도 칸에 커서가 남아, 그대로 다시 그리면 쓴 값이 저장되지 않음)
function icBlur() { const el = document.activeElement; if (el && el.dataset && el.dataset.ic) el.blur(); }
function icGo(step) {
  const list = icMates(), a = list[list.findIndex(x => x.id === icAsset) + step];
  if (!a) return;
  icBlur();
  icAsset = a.id;
  icRender();
  document.querySelector('#ic-modal .modal-body').scrollTop = 0;
}
function icDetail() { const id = icAsset; icClose(); viewAsset(id); }
function icIncident() {   // 설치 중 불량 등 정말 장애일 때만
  const a = allAssets.find(x => x.id === icAsset);
  if (!a) return;
  icBlur();
  avFieldNote(a);
}
function icClose() { icBlur(); document.getElementById('ic-modal').style.display = 'none'; icGroup = icAsset = null; }
function icRender() {
  const modal = document.getElementById('ic-modal');
  if (!modal || modal.style.display !== 'flex') return;
  const list = icServers(), g = list[0] && igOf(list[0]);
  if (!list.length) { icClose(); return; }
  const doneN = list.filter(a => icState(a).done).length;
  document.getElementById('ic-sum').textContent = [g && igLabel(g), list.length > 1 && `설치 완료 ${doneN}/${list.length}대`].filter(Boolean).join(' · ');
  document.getElementById('ic-job').style.display = icGroup && g ? '' : 'none';
  const mates = icMates(), at = mates.findIndex(x => x.id === icAsset), nav = document.getElementById('ic-nav');
  nav.style.display = mates.length > 1 ? '' : 'none';
  document.getElementById('ic-prev').disabled = at <= 0;
  document.getElementById('ic-next').disabled = at >= mates.length - 1;
  document.getElementById('ic-pos').textContent = `${at + 1} / ${mates.length}대 · 설치 완료 ${mates.filter(x => icState(x).done).length}`;
  document.getElementById('ic-one').style.display = icAsset ? '' : 'none';
  document.getElementById('ic-log').style.display = icLogJob(list[0]) ? '' : 'none';
  const box = document.getElementById('ic-list'), focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.ic : '';
  // 현장 정보 칸에 쓰는 중이면 다시 그리지 않고 칸을 떠날 때 그림 — 쓰는 도중 칸을 바꿔 끼우면 한글 조합 중인 마지막 글자가 빠짐
  if (focus && focus.includes('-f-')) { icLater = true; return; }
  icLater = false;
  box.innerHTML = list.map(icServerHtml).join('');
  modal.style.setProperty('--ic-top', (modal.querySelector('.modal-header')?.offsetHeight || 0) + 'px');   // 고정되는 서버 제목 줄이 창 머리줄 아래에
  if (focus) box.querySelector(`[data-ic="${focus}"]`)?.focus();   // 다시 그려도 키보드 위치 유지
}
// 부품 구성 (접어 둠). 설치 전에는 출고 스펙 — '출고 스펙 확인'을 하려면 무엇이 들어 있어야 하는지 보여야 함
const icSpecOpen = new Set();   // 펼친 서버 (다시 그려도 유지)
function icSpecHtml(a, done) {
  const rows = spTableRows(a), n = rows.filter(r => !r.off).length, t = done ? '부품 구성' : '출고 스펙';
  if (!rows.length) return `<div class="ic-sub" style="margin-top:8px;">${t}: 입력된 부품이 없습니다</div>`;
  return `<details class="ic-info"${icSpecOpen.has(a.id) ? ' open' : ''} ontoggle="icSpecOpen[this.open ? 'add' : 'delete']('${a.id}')"><summary>${t} <small>부품 ${n}줄</small></summary>
    <div class="ic-spec">${avPartsTable(rows)}</div></details>`;
}
function icServerHtml(a) {
  const ins = a.install || {}, s = icState(a), mem = igMemCheck(a);
  const odd = !!mem && mem.ok && icChoice(a).includes('memory') && icMode(a, 'memory') !== mem.mode;   // 용량 계산과 다른 선택
  const head = `<div class="ic-head"><b>${FS.esc(icName(a))}</b>${icName(a) === a.serial ? '' : `<span class="ic-sn">S/N ${FS.esc(a.serial || '-')}</span>`}${a.work_name ? `<span class="ic-sub">${FS.esc(a.work_name)}</span>` : ''}${FS.placeText(a) ? `<span class="ic-sub">${FS.esc(FS.placeText(a))}</span>` : ''}</div>`;
  if (s.done) return `<div class="ic-srv ic-done">${head}${icSpecHtml(a, true)}${icInfoHtml(a)}<div class="ic-foot"><span>설치 완료 ${FS.esc(s.done)}${ins.done_by ? ' · ' + FS.esc(ins.done_by) : ''}</span>
    <button class="btn btn-sm pc-only" onclick="icUndo('${a.id}')">완료 취소</button></div></div>`;
  const parts = (a.consign || []).length ? `<div class="ic-parts"><b>컨사인먼트</b> ${a.consign.map(c => `<span class="ig-nb">${FS.esc(`${c.label} ×${c.qty}${igCsHow(c)}`)}</span>`).join('')}${
    mem ? `<div class="${mem.ok && !odd ? 'ic-sub' : 'sb-flag'}">${FS.esc(mem.text)}${odd ? ' — 아래에서 고른 것과 다릅니다' : ''}</div>` : ''}</div>` : '';
  const sum = igMemSum(a), warn = igMemWarn({ ...sum, need: false });
  const total = [sum.after && `<div class="ic-sub">메모리 합계 ${FS.esc(igMemText(sum))}</div>`, warn && `<div class="sb-flag">${FS.esc(warn)}</div>`].filter(Boolean).join('');
  const choice = icChoice(a).map(k => `<label class="ic-mode">기존 ${IC_KIND[k]} <select class="form-select" data-ic="${a.id}-m-${k}" onchange="icSetMode('${a.id}','${k}',this.value)">
    ${[['', '고르세요'], ['add', '유지하고 추가'], ['replace', '빼고 교체']].map(([v, l]) => `<option value="${v}"${icMode(a, k) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`).join('');
  return `<div class="ic-srv">${head}${icSpecHtml(a)}${parts}${total}${icInfoHtml(a)}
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
  for (let i = 0; icSaving && i < 20; i++) await new Promise(r => setTimeout(r, 50));   // 방금 떠난 칸의 저장을 먼저
  const get = () => allAssets.find(x => x.id === id);
  let a = get();
  if (!a || (a.install || {}).done_at) return;
  let pl = icPlan(a);
  if (pl.need.length) { Toast.error(`기존 ${pl.need.map(k => IC_KIND[k]).join('·')}를 유지했는지 뺐는지 먼저 고르세요`); return; }
  const left = icItems(a).filter(([k]) => !((a.install || {}).checks || {})[k]).map(([, l]) => l);
  const shown = JSON.stringify([pl.after, left]);
  icBusy = true;
  const empty = icInfoEmpty(a);   // 비어 있어도 완료는 됨 — 알리기만
  const date = await Dialog.prompt([`'${icName(a)}' 설치를 완료합니다.`, left.length && `체크하지 않은 항목: ${left.join(', ')}`,
    empty.length && `현장 정보 빈 칸: ${empty.join(', ')} (나중에 채워도 됩니다)`,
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
  Toast.success(`설치 완료: ${icName(a)}`);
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
  const blocked = () => { const x = allAssets.find(v => v.id === id); if (!x || !spUpgraded(x)) return false; Toast.error("파트 증설을 한 서버입니다 — 작업 일정에서 그 증설 작업을 먼저 '예정'으로 되돌리세요", 6000); return true; };
  if (blocked()) return;
  if (!await Dialog.confirm('설치 완료를 취소할까요?\n완료할 때 반영한 컨사인먼트 구성도 되돌립니다.', true)) return;
  if (FS.pcOnly('설치 완료 취소') || blocked()) return;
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
