// 납품확인서 — 납품 품목 → 장비 일괄 등록
// pages/delivery.html의 일부를 기능별로 나눈 파일. 화면 조각 스크립트와 같은 전역 스코프에서 실행되고,
// 조각의 <script> 보다 먼저 불러온다(loadPage). 불러올 때는 선언만 하고, 조각의 변수는 함수 안에서만 쓴다.
// 함수 이름은 다른 화면과 겹치지 않게(페이지 접두어) — 화면을 다시 열 때 복원 대상(_pageGlobals)이 아님

// ── 납품 품목 → 장비 일괄 등록: 수량만큼 호스트네임 규칙대로 만들고 S/N 붙여넣기, 등록 후 이 품목에 연결 ──
const DN_TYPE_BY_MODEL = { Server: '서버', Storage: '스토리지', GPU: 'GPU서버', Switch: '스위치' };
function dnOpenBulk() {
  const tr = dnPickRow;
  if (!tr) return;
  const desc = tr.querySelector('.it-desc')?.value.trim() || '';
  const cid = useCustomerText ? '' : document.getElementById('h-customer').value;
  FS.setOptions(document.getElementById('dnb-cust'), [...deliveryCusts].sort((a, b) => (a.name || '').localeCompare(b.name || ''))
    .map(c => ({ value: c.id, label: c.name || c.id })));
  document.getElementById('dnb-cust').value = cid;
  document.getElementById('dnb-qty').value = Math.min(200, parseInt(tr.querySelector('.it-qty')?.value) || 1);
  document.getElementById('dnb-type').value = DN_TYPE_BY_MODEL[tr.querySelector('select')?.value] || '';
  document.getElementById('dnb-model').value = desc;
  document.getElementById('dnb-date').value = document.getElementById('h-date').value || FS.localDate();
  document.getElementById('dnb-prefix').value = '';
  document.getElementById('dnb-start').value = 1;
  document.getElementById('dnb-serials').value = '';
  dnBulkFillProjects();
  document.getElementById('dn-bulk-modal').style.display = 'flex';
  document.getElementById(cid ? 'dnb-prefix' : 'dnb-cust').focus();
}
function dnCloseBulk() { document.getElementById('dn-bulk-modal').style.display = 'none'; }
function dnBulkFillProjects() {
  const cid = document.getElementById('dnb-cust').value;
  const sel = document.getElementById('dnb-proj');
  const projName = document.getElementById('h-project').value.trim();
  const projs = dnProjects.filter(p => p.customer_id === cid).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  sel.innerHTML = projs.map(p => `<option value="${p.id}">${FS.esc(p.name || '(이름 없음)')}</option>`).join('') + '<option value="__new">+ 새 프로젝트</option>';
  // 납품확인서의 프로젝트명과 같은 프로젝트가 있으면 그것, 없으면 새 프로젝트(이름 미리 채움)
  const same = projs.find(p => (p.name || '').trim() === projName);
  sel.value = same ? same.id : projs.length && !projName ? projs[0].id : '__new';
  document.getElementById('dnb-proj-new').value = projName;
  dnBulkPreview();
}
function dnBulkPlan() {
  const qty = Math.max(0, Math.min(200, parseInt(document.getElementById('dnb-qty').value) || 0));
  const prefix = document.getElementById('dnb-prefix').value.trim();
  const start = Math.max(0, parseInt(document.getElementById('dnb-start').value) || 0);
  const digits = parseInt(document.getElementById('dnb-digits').value) || 1;
  const serials = document.getElementById('dnb-serials').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const rows = Array.from({ length: qty }, (_, i) => ({ hostname: prefix + String(start + i).padStart(digits, '0'), serial: serials[i] || '' }));
  return { qty, prefix, serials, rows };
}
function dnBulkPreview() {
  const isNew = document.getElementById('dnb-proj').value === '__new';
  document.getElementById('dnb-proj-new').style.display = isNew ? '' : 'none';
  const { qty, prefix, serials, rows } = dnBulkPlan();
  const cid = document.getElementById('dnb-cust').value;
  const box = document.getElementById('dnb-preview');
  box.textContent = !prefix || !qty ? 'Hostname 앞부분과 수량을 입력하세요'
    : rows.map(r => `${r.hostname.padEnd(18)} ${r.serial || '(S/N 없음)'}`).join('\n');
  const warns = [], errs = [];
  if (!cid) errs.push('고객사를 선택하세요');
  if (isNew && !document.getElementById('dnb-proj-new').value.trim()) errs.push('새 프로젝트 이름을 입력하세요');
  if (serials.length > qty) errs.push(`S/N이 ${serials.length}개로 수량(${qty})보다 많습니다`);
  else if (serials.length && serials.length < qty) warns.push(`S/N ${serials.length}개 — 나머지 ${qty - serials.length}대는 S/N 없이 등록`);
  const hostTaken = rows.filter(r => dnAssets.some(a => a.customer_id === cid && (a.hostname || '').toLowerCase() === r.hostname.toLowerCase())).map(r => r.hostname);
  if (prefix && hostTaken.length) errs.push(`이미 있는 Hostname: ${hostTaken.slice(0, 5).join(', ')}${hostTaken.length > 5 ? ` 외 ${hostTaken.length - 5}` : ''}`);
  const snTaken = rows.filter(r => r.serial && dnAssets.some(a => (a.serial || '').toLowerCase() === r.serial.toLowerCase())).map(r => r.serial);
  if (snTaken.length) warns.push(`이미 등록된 S/N: ${snTaken.slice(0, 5).join(', ')}${snTaken.length > 5 ? ` 외 ${snTaken.length - 5}` : ''}`);
  const dupSn = serials.filter((s, i) => serials.indexOf(s) !== i);
  if (dupSn.length) errs.push(`S/N 중복 입력: ${[...new Set(dupSn)].join(', ')}`);
  document.getElementById('dnb-warn').innerHTML = errs.map(e => `<div class="dnb-warn err">${FS.esc(e)}</div>`).join('') + warns.map(w => `<div class="dnb-warn">${FS.esc(w)}</div>`).join('');
  const ok = !errs.length && prefix && qty;
  const btn = document.getElementById('dnb-save');
  btn.disabled = !ok;
  btn.textContent = ok ? `${qty}대 등록하고 연결` : '등록하고 연결';
  return ok;
}
function dnSaveBulk() {
  if (FS.pcOnly('장비 일괄 등록')) return;
  if (!dnBulkPreview() || !dnPickRow) return;
  const cid = document.getElementById('dnb-cust').value;
  let pid = document.getElementById('dnb-proj').value;
  if (pid === '__new') {
    const name = document.getElementById('dnb-proj-new').value.trim();
    pid = FS.addNow('projects', { customer_id: cid, name, install_date: document.getElementById('dnb-date').value, ...FS.creator() });
    FS.audit('등록', '프로젝트', pid, name, '납품확인서에서 장비 일괄 등록');
    dnProjects.push({ id: pid, customer_id: cid, name });
  }
  const base = {
    customer_id: cid, project_id: pid,
    device_type: document.getElementById('dnb-type').value.trim(),
    model: document.getElementById('dnb-model').value.trim(),
    install_date: document.getElementById('dnb-date').value,
    location: '', ip_address: '', bmc_ip: '', os: '', cpu: '', memory: '', gpu: '', disk: '',
    bmc_version: '', bios_version: '', raid_version: '', driver_version: '', vendor_case_no: '',
    memo: `납품: ${document.getElementById('h-docno').value.trim() || '납품확인서'}`,
  };
  // 서버 응답을 기다리지 않음 (오프라인이어도 바로 반영, 연결되면 동기화)
  const ids = dnBulkPlan().rows.map(r => {
    const data = { ...base, hostname: r.hostname, serial: r.serial };
    const id = FS.addNow('assets', { ...data, ...FS.creator() });
    dnAssets.push({ id, ...data });
    return id;
  });
  FS.audit('등록', '장비', '', `납품확인서 일괄 ${ids.length}대`, dnBulkPlan().rows.map(r => r.hostname).join(', '));
  ids.forEach(id => dnPickSel.add(id));
  dnCloseBulk();
  dnApplyAssetPicker();
  Toast.success(`장비 ${ids.length}대 등록·연결 — 납품확인서를 저장하세요`);
}
