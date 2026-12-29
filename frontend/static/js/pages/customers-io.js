// 장비·고객사 — 엑셀 내보내기 (PC)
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
  const assetRows = [['고객사', '프로젝트', 'Hostname', '장비유형', '모델명', 'M/T', 'S/N', 'IP', 'BMC IP', '위치', 'Rack', 'Unit', '업무명', '담당자', '담당자 연락처', 'OS',
                      ...SP_FLAT.map(([, l]) => l), 'UEFI', 'XCC', 'RAID', '드라이버', '설치일', '워런티 만료', '벤더케이스', '메모'],
    ...assets.map(a => {
      const p = proj(a.project_id);
      const hw = spToFlat(a);
      return [cust(a.customer_id).name || '', p.name || '', a.hostname, a.device_type, a.model, a.machine_type, a.serial, a.ip_address, a.bmc_ip, a.location, a.rack, a.rack_unit, a.work_name, a.contact, a.contact_phone, a.os,
              ...SP_FLAT.map(([k]) => hw[k]), a.bios_version, a.bmc_version, a.raid_version, a.driver_version,
              ymd(a.install_date), ymd(p.warranty_expire), a.vendor_case_no, a.memo].map(v => v ?? '');
    })];
  const custRows = [['고객사', '담당자', '연락처', '이메일', '주소', '프로젝트 수', '장비 수', '메모'],
    ...allCustomers.map(c => [c.name, c.contact, c.phone, c.email, c.address,
      allProjects.filter(p => p.customer_id === c.id).length, allAssets.filter(a => a.customer_id === c.id).length, c.memo].map(v => v ?? ''))];
  FS.exportXlsx(`HW장비목록_${FS.localDate()}`, [{ name: '장비', rows: assetRows }, { name: '고객사', rows: custRows }]);
}
