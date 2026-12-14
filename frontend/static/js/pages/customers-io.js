// 장비·고객사 — 엑셀 내보내기 · CSV 일괄 가져오기 (PC)
// pages/customers.html의 일부를 기능별로 나눈 파일. 화면 조각 스크립트와 같은 전역 스코프에서 실행되고,
// 조각의 <script> 보다 먼저 불러온다(loadPage). 불러올 때는 선언만 하고, 조각의 변수는 함수 안에서만 쓴다.
// 함수 이름은 다른 화면과 겹치지 않게(페이지 접두어) — 화면을 다시 열 때 복원 대상(_pageGlobals)이 아님

// ── 엑셀 내보내기 (PC): 장비 시트 + 고객사 시트 ──
function exportAssetsXlsx() {
  const cust = id => allCustomers.find(c => c.id === id) || {};
  const proj = id => allProjects.find(p => p.id === id) || {};
  const ymd = v => FS.formatDate(v) || '';
  const assets = [...allAssets].sort((a, b) =>
    (cust(a.customer_id).name || '').localeCompare(cust(b.customer_id).name || '') ||
    (proj(a.project_id).name || '').localeCompare(proj(b.project_id).name || '') ||
    (a.hostname || '').localeCompare(b.hostname || '', 'ko', { numeric: true }));
  // 하드웨어 구성은 CSV 가져오기와 같은 열(SP_FLAT) — 내보낸 파일을 고쳐 다시 가져올 수 있게
  const assetRows = [['고객사', '프로젝트', 'Hostname', '장비유형', '모델명', 'M/T', 'S/N', 'IP', 'BMC IP', '위치', 'OS',
                      ...SP_FLAT.map(([, l]) => l), 'BIOS', 'BMC', 'RAID', '드라이버', '설치일', '워런티 만료', '벤더케이스', '메모'],
    ...assets.map(a => {
      const p = proj(a.project_id);
      const hw = spToFlat(a);
      return [cust(a.customer_id).name || '', p.name || '', a.hostname, a.device_type, a.model, a.machine_type, a.serial, a.ip_address, a.bmc_ip, a.location, a.os,
              ...SP_FLAT.map(([k]) => hw[k]), a.bios_version, a.bmc_version, a.raid_version, a.driver_version,
              ymd(a.install_date), ymd(p.warranty_expire), a.vendor_case_no, a.memo].map(v => v ?? '');
    })];
  const custRows = [['고객사', '담당자', '연락처', '이메일', '주소', '프로젝트 수', '장비 수', '메모'],
    ...allCustomers.map(c => [c.name, c.contact, c.phone, c.email, c.address,
      allProjects.filter(p => p.customer_id === c.id).length, allAssets.filter(a => a.customer_id === c.id).length, c.memo].map(v => v ?? ''))];
  FS.exportXlsx(`HW장비목록_${FS.localDate()}`, [{ name: '장비', rows: assetRows }, { name: '고객사', rows: custRows }]);
}

// ── CSV 일괄 가져오기 ─────────────────────────────────────────────────────────
// 하드웨어 구성 열(SP_FLAT: CPU·CPU 수량·메모리·…·전원 케이블)은 customers-spec.js — 저장할 때 assets.spec으로 바꿈
const CSV_FIELDS = [
  'hostname','device_type','model','machine_type','serial','location','ip_address','bmc_ip','os',
  ...SP_FLAT.map(([k]) => k),'bmc_version','bios_version','raid_version','driver_version',
  'install_date','vendor_case_no','memo'
];
const CSV_LABELS = [
  'Hostname(필수)','장비유형','모델명','M/T','S/N','위치','IP주소','BMC IP','OS',
  ...SP_FLAT.map(([, l]) => l),'BMC버전','BIOS버전','RAID펌웨어','드라이버버전',
  '설치일(YYYY-MM-DD)','벤더케이스번호','메모'
];
const CSV_HW = SP_FLAT.map(([k]) => k);   // 하드웨어 구성 열 (spec으로 바꿔 저장)
// 엑셀 내보내기의 머리글(IP·BIOS·BMC·RAID·드라이버·벤더케이스)도 알아봄 — 내보낸 파일을 그대로 가져올 수 있게
const CSV_ALIASES = { 'ip': 'ip_address', 'bios': 'bios_version', 'bmc': 'bmc_version', 'raid': 'raid_version',
  '드라이버': 'driver_version', '설치일': 'install_date', '벤더케이스': 'vendor_case_no', 'hostname': 'hostname' };
// CSV 한 행(d) → 장비 문서에 쓸 값. 하드웨어 구성 열은 spec과 예전 글자 칸 요약으로 (base: 갱신할 기존 장비 — CSV에 값이 있는 부품만 씀)
function csvAssetData(d, base, onlyFilled) {
  const o = {};
  CSV_FIELDS.forEach(f => {
    if (CSV_HW.includes(f) || d[f] === undefined) return;
    if (!onlyFilled || d[f]) o[f] = d[f];
  });
  const hw = spFromFlat(d, base);
  return hw ? { ...o, ...spPatch(base, hw.spec, hw.keys) } : o;
}

function downloadCsvTemplate() {
  const sample = [
    'server-01','GPU서버','DGX H100','7X06','SN123456','Rack-A01','192.168.1.10',
    '10.0.0.10','Ubuntu 22.04',
    'Intel Xeon Gold 6338','2','64GB DDR4-3200 RDIMM','16','NVIDIA H100 80GB SXM5','8',
    '[OS] M.2 (BOSS) · 480GB ×2 / [DATA] NVMe SSD · 3.84TB ×8',
    'ConnectX-7 400G ×8 / Intel X710 10G ×1','PERC H755 ×1','3000W Titanium ×6','ReadyRails II ×1','C19-C20 2m ×6','[Fan Module] 고성능 팬 (P/N ABC1234) ×6',
    '3.00.00','1.12.3','52.26.0-5179','550.107.02','2024-01-15','','샘플 장비'
  ];
  const rows = [
    CSV_LABELS.map(h => `"${h}"`).join(','),
    sample.map(v => `"${v}"`).join(',')
  ];
  const blob = new Blob(['﻿' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'asset_template.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

// 따옴표 안의 줄바꿈(엑셀 메모 칸 등)까지 처리하도록 전체 텍스트를 한 글자씩 파싱
function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const result = [];
  let row = [], field = '', inQuote = false;
  const endRow = () => { row.push(field); if (row.some(v => v.trim())) result.push(row); row = []; field = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuote) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuote = false;
      else field += c;
    } else if (c === '"') inQuote = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\r') { if (text[i + 1] === '\n') i++; endRow(); }
    else if (c === '\n') endRow();
    else field += c;
  }
  if (field || row.length) endRow();
  return result;
}

async function importAssetCsv(input) {
  if (FS.pcOnly('CSV 가져오기')) { input.value = ''; return; }
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  // 가져올 위치는 파일을 고른 시점의 고객사·프로젝트로 고정 (미리보기 중 선택·실시간 변경과 무관하게)
  const target = { customerId: selectedCustomerId, projectId: selectedProjectId };
  if (!target.customerId || !target.projectId) { Toast.error('고객사와 프로젝트를 먼저 선택하세요'); return; }

  // Map header row to field names (supports Korean labels or English field names)
  const headerLookup = {};
  CSV_LABELS.forEach((lbl, i) => { headerLookup[lbl.toLowerCase()] = CSV_FIELDS[i]; });
  CSV_FIELDS.forEach(f => { headerLookup[f.toLowerCase()] = f; });
  Object.entries(CSV_ALIASES).forEach(([h, f]) => { if (!headerLookup[h]) headerLookup[h] = f; });
  const mapHeader = r => r.map(h => headerLookup[h.trim().toLowerCase()] || null);

  // 한국어 엑셀의 'CSV (쉼표로 분리)' 저장은 CP949 → UTF-8로 읽어 헤더가 안 맞으면 EUC-KR로 다시 읽기
  const buf = await file.arrayBuffer();
  let rows = parseCsv(new TextDecoder('utf-8').decode(buf));
  let colMap = rows.length ? mapHeader(rows[0]) : [];
  if (!colMap.includes('hostname')) {
    rows = parseCsv(new TextDecoder('euc-kr').decode(buf));
    colMap = rows.length ? mapHeader(rows[0]) : [];
  }
  if (rows.length < 2) { Toast.error('데이터 행이 없습니다'); return; }
  if (!colMap.includes('hostname')) { Toast.error('Hostname 열을 찾을 수 없습니다. 템플릿 양식을 사용하세요'); return; }

  const validRows = [];
  const errors = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.every(c => !c.trim())) continue;
    const obj = { _line: i + 1 };
    colMap.forEach((field, ci) => { if (field) obj[field] = (row[ci] || '').trim(); });
    if (!obj.hostname) { errors.push(`행 ${i + 1}: hostname 없음`); continue; }
    const hwErr = spFlatError(obj);
    if (hwErr) { errors.push(`행 ${i + 1}: ${hwErr}`); continue; }
    validRows.push(obj);
  }
  if (!validRows.length) { Toast.error(errors[0] || '추가할 장비가 없습니다'); return; }
  csvTarget = target;
  csvPlan = csvBuildPlan(validRows, target.projectId);
  csvRenderPlan(errors);
}

// ── CSV 미리보기 ──
// 각 행: { d: CSV 값, match: 기존 장비|null, kind: 'new'|'same'|'other'|'dup', changes: [필드], action: 'add'|'update'|'skip' }
let csvPlan = [], csvTarget = null, csvApplying = false;
const csvKey = v => String(v || '').trim().toLowerCase();
function csvBuildPlan(rowsIn, projectId) {
  // 키별 후보 목록 (같은 S/N·같은 호스트명 장비가 여러 대면 어느 것인지 모호 → 건너뛰기 기본)
  const bySerial = new Map(), byHostInProj = new Map();
  const push = (m, k, a) => { if (!m.has(k)) m.set(k, []); m.get(k).push(a); };
  allAssets.forEach(a => {
    if (csvKey(a.serial)) push(bySerial, csvKey(a.serial), a);
    if (a.project_id === projectId && csvKey(a.hostname)) push(byHostInProj, csvKey(a.hostname), a);
  });
  const seen = new Set(), claimed = new Set();
  const plannedHosts = new Map();   // 이 파일에서 새로 등록할 행의 호스트명 → S/N (파일 안 중복 판정)
  // 호스트명·S/N은 대소문자만 다르면 같은 값으로 봄 (일치 판정과 같은 기준)
  const same = (f, a, b) => ['hostname', 'serial'].includes(f) ? csvKey(a) === csvKey(b) : a === String(b ?? '').trim();
  return rowsIn.map(d => {
    const sn = csvKey(d.serial), host = csvKey(d.hostname);
    const dup = { d, match: null, kind: 'dup', changes: [], action: 'skip' };
    const fileKey = sn ? 's:' + sn : 'h:' + host;
    if (seen.has(fileKey)) return dup;
    seen.add(fileKey);
    const snHits = sn ? (bySerial.get(sn) || []) : [];
    // S/N 일치 우선. 없으면 이 프로젝트에서 호스트명이 같고, 기존 장비 S/N이 비었거나 CSV에 S/N이 없을 때
    // (기존 장비 S/N이 다르면 호스트명만 재사용한 다른 장비로 보고 새로 등록)
    const hostHits = (byHostInProj.get(host) || []).filter(a => !sn || !csvKey(a.serial));
    const cands = snHits.length ? snHits : hostHits;
    if (cands.length > 1) return { d, match: null, kind: 'ambig', count: cands.length, changes: [], action: 'skip' };
    const match = cands[0] || null;
    if (!match) {
      // 파일 안: 같은 호스트명을 새로 등록하는 앞 행이 있고 둘 중 하나라도 S/N이 없으면 같은 장비로 봄
      if (plannedHosts.has(host) && (!sn || !plannedHosts.get(host))) return dup;
      plannedHosts.set(host, sn);
      const hostTaken = (byHostInProj.get(host) || [])[0] || null;
      return { d, match: null, kind: 'new', changes: [], action: 'add', hostTaken };
    }
    if (claimed.has(match.id)) return dup;   // 앞 행이 이미 이 장비를 맡음
    claimed.add(match.id);
    const changes = CSV_FIELDS.filter(f => d[f] && !CSV_HW.includes(f) && !same(f, d[f], match[f]));
    // 하드웨어 구성: 표기(x2·×2 등)가 아니라 나눈 결과(spec)로 비교
    const hw = spFromFlat(d, match);
    if (hw && JSON.stringify(hw.spec) !== JSON.stringify(spOf(match))) changes.push(...CSV_HW.filter(f => d[f]));
    const other = match.project_id !== projectId;
    return { d, match, kind: other ? 'other' : 'same', changes, action: !other && changes.length ? 'update' : 'skip' };
  });
}
function csvStatusHtml(r) {
  const label = f => CSV_LABELS[CSV_FIELDS.indexOf(f)].replace(/\(.*\)/, '');
  if (r.kind === 'new') return r.hostTaken
    ? `<span class="csv-st warn"><b>새 장비</b> · 이 프로젝트에 같은 호스트명(S/N ${FS.esc(r.hostTaken.serial || '-')})이 있음</span>`
    : '<span class="csv-st"><b>새 장비</b></span>';
  if (r.kind === 'ambig') return `<span class="csv-st warn"><b>일치 장비 ${r.count}대</b> · 같은 S/N·호스트명 장비가 여러 대라 자동 선택 안 함 — 직접 확인</span>`;
  if (r.kind === 'dup') return '<span class="csv-st warn"><b>파일 안 중복</b> · 앞 행과 같은 장비를 가리킴</span>';
  const where = r.kind === 'other'
    ? ` · 다른 위치: ${FS.esc(allCustomers.find(c => c.id === r.match.customer_id)?.name || '-')} › ${FS.esc(allProjects.find(p => p.id === r.match.project_id)?.name || '-')}` : '';
  const what = r.changes.length ? `바뀌는 칸 ${r.changes.length}개 (${FS.esc(r.changes.slice(0, 4).map(label).join(', '))}${r.changes.length > 4 ? ' 등' : ''})` : '바뀌는 내용 없음';
  return `<span class="csv-st${r.kind === 'other' ? ' warn' : ''}"><b>기존 장비 ${FS.esc(r.match.hostname || '')}</b>${where} · ${what}</span>`;
}
function csvRenderPlan(errors = []) {
  document.getElementById('csv-errors').innerHTML = errors.length
    ? `<div class="csv-err">건너뛴 행 ${errors.length}개: ${FS.esc(errors.slice(0, 5).join(' / '))}${errors.length > 5 ? ' …' : ''}</div>` : '';
  document.getElementById('csv-rows').innerHTML = csvPlan.map((r, i) => {
    const opts = [['add', '새로 등록'], ...(r.match ? [['update', '갱신']] : []), ['skip', '건너뛰기']]
      .map(([v, l]) => `<option value="${v}"${r.action === v ? ' selected' : ''}>${l}</option>`).join('');
    return `<tr><td>${r.d._line}</td><td class="mono">${FS.esc(r.d.hostname)}</td><td class="mono">${FS.esc(r.d.serial || '-')}</td>
      <td class="mono">${FS.esc(r.d.ip_address || '-')}</td><td>${csvStatusHtml(r)}</td>
      <td><select aria-label="행 ${r.d._line} 처리" onchange="csvPlan[${i}].action=this.value;csvSummary()">${opts}</select></td></tr>`;
  }).join('');
  csvSummary();
  document.getElementById('csv-modal').style.display = 'flex';
}
function csvSummary() {
  const n = k => csvPlan.filter(r => r.action === k).length;
  const add = n('add'), upd = n('update'), skip = n('skip');
  document.getElementById('csv-summary').textContent = `등록 ${add} · 갱신 ${upd} · 건너뛰기 ${skip}`;
  const btn = document.getElementById('csv-apply-btn');
  btn.disabled = csvApplying || (!add && !upd);
  btn.textContent = add || upd ? `${[add && `${add}대 등록`, upd && `${upd}대 갱신`].filter(Boolean).join(' · ')}` : '적용할 행 없음';
}
function closeCsvModal() {
  if (csvApplying) return;   // 적용 중에는 닫지 않음
  document.getElementById('csv-modal').style.display = 'none';
  csvPlan = []; csvTarget = null;
}
async function applyCsvImport() {
  if (FS.pcOnly('CSV 가져오기')) return;
  if (csvApplying || !csvTarget) return;
  const { customerId, projectId } = csvTarget;
  // 미리보기를 연 뒤 다른 곳에서 고객사·프로젝트가 지워졌으면 적용하지 않음
  if (!allCustomers.some(c => c.id === customerId) || !allProjects.some(p => p.id === projectId && p.customer_id === customerId)) {
    Toast.error('가져올 고객사·프로젝트를 찾을 수 없습니다 (다른 곳에서 삭제·이동됨). 다시 선택해 주세요');
    closeCsvModal();
    return;
  }
  csvApplying = true;
  const lock = on => document.querySelectorAll('#csv-modal select, #csv-modal button').forEach(el => { el.disabled = on; });
  lock(true);
  document.getElementById('csv-apply-btn').textContent = '적용 중...';
  const clean = d => csvAssetData(d, null, false);
  const adds = csvPlan.filter(r => r.action === 'add');
  const upds = csvPlan.filter(r => r.action === 'update');
  let relinkFail = 0;
  try {
    const ids = await Promise.all(adds.map(r => FS.add('assets', {
      ...clean(r.d), customer_id: customerId, project_id: projectId, ...FS.creator() })));
    await Promise.all(upds.map(async r => {
      // 미리보기 뒤 다른 곳에서 고친 내용이 있으면 지금 문서 기준으로
      const patch = csvAssetData(r.d, allAssets.find(a => a.id === r.match.id) || r.match, true);   // 빈 칸으로 기존 값을 지우지 않음 (부품도 값 있는 부품만 바꿈)
      await FS.update('assets', r.match.id, patch);
      if (patch.hostname && patch.hostname !== r.match.hostname) {
        // 연결 티켓·작업·부품의 장비 이름도 갱신. 실패는 끝에 따로 알림 (장비 저장은 이미 됨)
        await FS.relinkName(['tickets', 'jobs', 'parts'], 'asset_id', r.match.id, { asset_host: patch.hostname })
          .catch(e => { relinkFail++; console.warn('장비 이름 갱신 실패', e); });
      }
    }));
    if (adds.length) FS.audit('등록', '장비', '', `CSV 일괄 ${adds.length}대`, adds.map(r => r.d.hostname).join(', '));
    if (upds.length) FS.audit('수정', '장비', '', `CSV 일괄 갱신 ${upds.length}대`, upds.map(r => r.match.hostname).join(', '));
    ids.forEach((id, i) => allAssets.push({ id, ...clean(adds[i].d), customer_id: customerId, project_id: projectId }));
    csvApplying = false;
    closeCsvModal();
    renderAssets();
    renderCustomers();
    renderProjects();
    Toast.success([adds.length && `${adds.length}대 추가`, upds.length && `${upds.length}대 갱신`].filter(Boolean).join(' · ') + '되었습니다');
    if (relinkFail) Toast.error(`장비 ${relinkFail}대는 연결된 티켓·작업·부품의 이름을 바꾸지 못했습니다. 장비 수정에서 다시 저장해 주세요`);
  } catch (e) {
    // 일부만 들어갔을 수 있으므로 같은 계획으로 다시 적용하지 않음 (중복 등록 방지) → 다시 가져오면 들어간 장비는 '기존 장비'로 보임
    csvApplying = false;
    closeCsvModal();
    Toast.error('적용 중 오류: ' + (e.code || e.message) + ' — 일부만 반영됐을 수 있습니다. CSV를 다시 가져와 확인해 주세요');
  }
}
