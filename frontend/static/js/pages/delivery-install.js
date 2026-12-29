// 납품확인서 — 기본 정보에서 고객사·프로젝트를 고르면 지역·서버 창 → 품목·S/N을 채움 (설치 건에서 불러오기)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 dni. 구성 읽기는 customers-spec.js(spOf·spLive·spBody),
// 설치 완료 되돌림은 customers-install.js(icUndoRows·icHas) — delivery.html이 이 파일보다 먼저 부름
//
// 품목: 서버 모델마다 한 줄(모델 × 대수) + 구성 부품은 같은 부품끼리 대수만큼 합친 줄
// 구성은 출하 구성 — 설치 때 반영한 컨사인먼트(고객 제공 부품)는 빼고, 교체돼 빠진 출하 부품은 넣음
let dniSel = new Set();   // 고른 서버 id

// 출하 구성 (설치 완료한 서버는 완료가 바꾼 것을 되돌린 구성, 컨사인먼트 줄은 뺌)
function dniShipSpec(a) {
  const spec = spOf(a), ins = a.install || {};
  Object.keys(spec).forEach(k => { spec[k] = spShip(spec[k]); });   // 나중에 증설한 부품은 처음 납품 건이 아님
  if (ins.done_at) Object.keys(ins.after || {}).forEach(k => {
    const before = (ins.before || {})[k] || [], u = icUndoRows(spec[k] || [], before, ins.after[k] || []);
    spec[k] = u.lost ? before : u.rows;   // 완료 뒤 구성을 고쳐 되돌릴 수 없으면 완료 직전(출하) 구성으로
  });
  Object.keys(spec).forEach(k => { spec[k] = spLive(spec[k]).filter(r => !icHas([r])); });
  return spec;
}
// 부품 종류 → 납품 품목의 분류(모델/규격 칸)
function dniCat(key, r) {
  if (key === 'disks') { const t = `${r.type || ''} ${r.model || ''}`; return /nvme/i.test(t) ? 'NVMe' : /hdd/i.test(t) ? 'HDD' : 'SSD'; }
  return { cpu: 'CPU', memory: 'Memory', gpu: 'GPU', nic: 'NIC', raid_ctrl: 'RAID', hba: 'HBA', psu: 'PSU', rail: 'Rack', power_cable: 'Cable' }[key] || 'Other';
}
const dniName = a => a.hostname || a.serial || '(이름 없음)';
const dniGroupLabel = g => [g.batch, g.site || g.name].filter(Boolean).join(' ') || '이름 없는 지역';

// 고른 서버로 품목·S/N 만들기
function dniBuild(assets) {
  const items = [], servers = new Map(), parts = new Map();
  assets.forEach(a => {
    const name = (a.model || a.device_type || '서버').trim(), mt = (a.machine_type || '').trim();
    const k = `${name}|${mt}`.toLowerCase();
    if (!servers.has(k)) servers.set(k, { description: name, pn: mt, model: 'Server', qty: 0, unit: '대', note: '', asset_ids: [] });
    const s = servers.get(k); s.qty++; s.asset_ids.push(a.id);
    const spec = dniShipSpec(a);
    SP_PARTS.forEach(p => (spec[p.key] || []).forEach(r => {
      const desc = (spBody(p, { ...r, role: '' }) || r.pn || '').trim();   // 용도(OS·DATA)는 빼고 같은 디스크끼리 합침
      if (!desc) return;
      const pk = `${p.key}|${desc}|${r.pn || ''}`.toLowerCase();
      if (!parts.has(pk)) parts.set(pk, { description: desc, pn: r.pn || '', model: dniCat(p.key, r), qty: 0, unit: 'EA', note: '', asset_ids: [] });
      const it = parts.get(pk); it.qty += r.qty || 1;
      if (!it.asset_ids.includes(a.id)) it.asset_ids.push(a.id);
    }));
  });
  items.push(...servers.values(), ...parts.values());
  const serials = assets.map(a => (a.serial || '').trim()).filter(Boolean);
  return { items, serials: [...new Set(serials)].join(', '), noSn: assets.filter(a => !(a.serial || '').trim()).length };
}

// ── 기본 정보의 프로젝트 선택 ── 고객사를 고르면 그 고객사의 프로젝트 목록, 고르면 지역·서버 창. 목록에 없으면 '직접 입력'
let dniPid = '';   // 서버 창이 보여 주는 프로젝트
const dnProjLabel = p => [p.name, p.pjt].filter(Boolean).join(' · ') || p.id;
function dnProjSel() { return document.getElementById('h-project-sel'); }
// keep: 문서를 열 때 고를 프로젝트 id — 없으면 프로젝트명 글자가 같은 제목의 프로젝트로 (문서를 열 때만 이름으로 맞춤)
// keep 없이 부르면(목록 갱신) 지금 선택을 그대로 둠 ('직접 입력'을 고른 것도 유지)
function dnProjFill(keep) {
  const sel = dnProjSel();
  if (!sel) return;
  const cid = useCustomerText ? '' : document.getElementById('h-customer').value;
  const projs = cid ? dnProjects.filter(p => p.customer_id === cid).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko')) : [];
  const opening = keep !== undefined, want = opening ? keep : sel.value;
  FS.setOptions(sel, [...projs.map(p => ({ value: p.id, label: dnProjLabel(p) })), { value: '_text', label: '직접 입력' }]);
  const pn = document.getElementById('h-project'), text = pn.value.trim();
  sel.value = projs.some(p => p.id === want) ? want
    : (opening && (projs.find(p => text && (p.name || '').trim() === text) || {}).id) || (text || want === '_text' ? '_text' : '');
  const p = projs.find(x => x.id === sel.value);
  if (p) pn.value = p.name || '';   // 고른 프로젝트면 저장·인쇄되는 이름도 보이는 제목과 같게
  dnProjSync();
}
// 고객사를 바꾸면: 앞 고객사의 프로젝트를 골라 둔 것이었으면 프로젝트명도 비움 (다른 고객사 프로젝트 이름이 남지 않게)
function dnCustChanged() {
  const sel = dnProjSel();
  if (sel && dnProjects.some(p => p.id === sel.value)) { sel.value = ''; document.getElementById('h-project').value = ''; }
  dnProjFill();
}
function dnProjSync() {
  const sel = dnProjSel(), cid = useCustomerText ? '' : document.getElementById('h-customer').value;
  const pick = !!cid && !useCustomerText, proj = pick && sel.value && sel.value !== '_text';
  sel.style.display = pick ? '' : 'none';
  document.getElementById('h-project').style.display = !pick || sel.value === '_text' ? '' : 'none';
  document.getElementById('h-project-servers').style.display = proj ? '' : 'none';
  sel.title = proj ? sel.selectedOptions[0]?.text || '' : '';
}
// 프로젝트를 고르면 제목을 프로젝트명으로 하고 지역·서버 창을 엶
function dnProjChanged() {
  const sel = dnProjSel(), p = dnProjects.find(x => x.id === sel.value);
  if (p || !sel.value) document.getElementById('h-project').value = p ? p.name || '' : '';   // '프로젝트 선택'으로 되돌리면 이름도 비움
  dnDirty = true;
  dnProjSync();
  if (p) dniOpen(p.id);
  else if (sel.value === '_text') document.getElementById('h-project').focus();
}
function dnProjId() {
  const sel = dnProjSel(), cid = useCustomerText ? '' : document.getElementById('h-customer').value;
  return cid && sel && dnProjects.some(p => p.id === sel.value && p.customer_id === cid) ? sel.value : '';
}

// ── 지역·서버 창 ──
function dniBlocked() {
  if (dnItemsReady) return false;
  Toast.info(dnItemsLoadFailed ? '품목을 불러오지 못한 문서입니다 — 목록으로 나갔다가 다시 열어 주세요' : '품목을 불러오는 중입니다. 잠시 후 다시 눌러 주세요');
  return true;
}
function dniOpen(pid) {
  if (FS.pcOnly('납품확인서 작성')) return;
  if (dniBlocked()) return;
  const p = dnProjects.find(x => x.id === (pid || dnProjId()));
  if (!p) { Toast.info('기본 정보에서 고객사와 프로젝트를 먼저 고르세요'); return; }
  dniPid = p.id;
  const c = deliveryCusts.find(x => x.id === p.customer_id);
  document.getElementById('dni-title').textContent = [c && c.name, dnProjLabel(p)].filter(Boolean).join(' › ');
  dniFillGroups();
  document.getElementById('dni-modal').style.display = 'flex';
  document.getElementById('dni-group').focus();
}
function dniClose() { document.getElementById('dni-modal').style.display = 'none'; }
function dniFillGroups() {
  const pid = dniPid, p = dnProjects.find(x => x.id === pid);
  const groups = Object.entries((p && p.groups) || {}).filter(([, g]) => g && typeof g === 'object')
    .sort(([, a], [, b]) => (a.order ?? 0) - (b.order ?? 0));
  const loose = dnAssets.some(a => a.project_id === pid && (!a.group_id || !groups.some(([id]) => id === a.group_id)));
  const opts = groups.map(([id, g]) => ({ value: id, label: dniGroupLabel(g) }));
  if (loose && groups.length) opts.push({ value: '_none', label: '지역 없음' });
  FS.setOptions(document.getElementById('dni-group'), opts);
  document.getElementById('dni-group').value = groups.length === 1 && !loose ? groups[0][0] : '';
  dniSel = new Set(dniServers().map(a => a.id));
  dniRender();
}
// 고른 프로젝트·지역의 서버 (지역을 안 고르면 프로젝트 전체)
function dniServers() {
  const pid = dniPid, gid = document.getElementById('dni-group').value;
  if (!pid) return [];
  const p = dnProjects.find(x => x.id === pid), known = new Set(Object.keys((p && p.groups) || {}));
  return dnAssets.filter(a => a.project_id === pid
      && (!gid || (gid === '_none' ? !a.group_id || !known.has(a.group_id) : a.group_id === gid)))
    .sort((a, b) => dniName(a).localeCompare(dniName(b), 'ko', { numeric: true }));
}
function dniGroupChanged() { dniSel = new Set(dniServers().map(a => a.id)); dniRender(); }
function dniRender() {
  const list = dniServers(), box = document.getElementById('dni-list');
  box.innerHTML = !list.length ? '<div class="dap-row dni-empty">등록된 서버가 없습니다 — 장비·고객사의 서버 표에서 먼저 등록하세요</div>'
    : `<div class="dap-group"><span>서버 ${list.length}대</span><button type="button" onclick="dniAll(${dniSel.size < list.length})">${dniSel.size < list.length ? '모두 선택' : '모두 해제'}</button></div>`
      + list.map(a => {
        const ins = a.install || {}, spec = dniShipSpec(a), n = SP_PARTS.reduce((s, p) => s + (spec[p.key] || []).length, 0);
        return `<label class="dap-row"><input type="checkbox" ${dniSel.has(a.id) ? 'checked' : ''} onchange="dniToggle('${a.id}', this.checked)">
          <span><span class="dap-host${FS.isKo(dniName(a)) ? ' ko-host' : ''}">${FS.esc(dniName(a))}</span>
          <br><span class="dap-meta">${[a.serial ? 'S/N ' + a.serial : 'S/N 없음', a.model, n ? `부품 ${n}종` : '구성 없음', ins.done_at ? '설치 완료' : ''].filter(Boolean).map(FS.esc).join(' · ')}</span></span></label>`;
      }).join('');
  const sel = list.filter(a => dniSel.has(a.id)), b = dniBuild(sel);
  document.getElementById('dni-sum').textContent = sel.length
    ? `${sel.length}대 → 품목 ${b.items.length}줄${b.noSn ? ` · S/N 없는 서버 ${b.noSn}대` : ''}${sel.some(a => (a.install || {}).done_at) ? ' · 컨사인먼트 부품은 빠짐' : ''}`
    : '서버를 고르세요';
  document.getElementById('dni-apply').disabled = !sel.length;
}
function dniToggle(id, on) { on ? dniSel.add(id) : dniSel.delete(id); dniRender(); }
function dniAll(on) { dniSel = on ? new Set(dniServers().map(a => a.id)) : new Set(); dniRender(); }

// 편집 화면에 채우기: 납품일(설치 완료일 → 설치 예정일) · 품목 · S/N
async function dniApply() {
  if (FS.pcOnly('납품확인서 작성')) return;
  const sel = dniServers().filter(a => dniSel.has(a.id));
  if (!sel.length) return;
  if (dniBlocked()) return;   // 늦게 온 기존 품목과 섞이지 않게
  const b = dniBuild(sel);
  const rows = [...document.querySelectorAll('#item-tbody tr')].filter(tr => !dnRowBlank(tr));
  const snNow = dnSerials(document.getElementById('h-serials').value), snLost = snNow && snNow !== dnSerials(b.serials);
  const lose = [rows.length && `품목 ${rows.length}줄`, snLost && '적어 둔 S/N'].filter(Boolean);
  if (lose.length && !await Dialog.confirm(`지금 적힌 ${lose.join('과 ')}을 지우고 불러온 내용으로 바꿀까요?`, true)) return;
  if (FS.pcOnly('납품확인서 작성') || !dnItemsReady) return;
  const gid = document.getElementById('dni-group').value;
  const p = dnProjects.find(x => x.id === dniPid) || {}, g = ((p.groups || {})[gid]) || {};
  if (useCustomerText) toggleCustomerInput();
  document.getElementById('h-customer').value = p.customer_id || '';
  document.getElementById('h-project').value = p.name || '';
  dnProjFill(p.id);
  // 납품일: 고른 서버를 모두 설치 완료했으면 마지막 완료일, 아니면 지역의 설치 예정일 (둘 다 없으면 적힌 날짜 그대로)
  const done = sel.map(a => (a.install || {}).done_at).filter(Boolean).sort();
  const date = done.length === sel.length ? done[done.length - 1] : (g.install_date || '');
  if (date) document.getElementById('h-date').value = date;
  document.getElementById('h-serials').value = b.serials;
  document.getElementById('item-tbody').innerHTML = '';
  b.items.forEach(addItemRow);
  dnDirty = true;
  dniClose();
  Toast.success(`서버 ${sel.length}대 · 품목 ${b.items.length}줄 채움 — 확인 후 저장`);
}
