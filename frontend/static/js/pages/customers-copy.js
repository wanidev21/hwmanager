// 장비·고객사 — 서버 복사해서 추가 (스펙은 같고 S/N만 다른 서버를 정한 대수만큼)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 cp. 구성은 customers-spec.js, 설치 완료 되돌림은 customers-install.js
//
// 복사하는 것: 아래 CP_FIELDS + 하드웨어 구성 + 컨사인먼트. 복사하지 않는 것: S/N·IP·BMC IP·메모·설치일·설치 확인 기록(서버마다 다름)
// 설치 완료한 서버를 복사하면 컨사인먼트가 반영되기 전의 출하 구성으로 (새 서버는 설치 완료 때 따로 반영되므로 두 번 들어가지 않게)
const CP_FIELDS = ['device_type', 'model', 'machine_type', 'location', 'os', 'bmc_version', 'bios_version', 'raid_version', 'driver_version', 'work_name', 'contact', 'contact_phone', 'mem_base_gb', 'mem_total_gb'];
const CP_MAX = 50;
let cpId = null, cpRows = [], cpSnap = '';   // cpRows: [{ host, sn, auto }]  auto = 이름을 직접 고치지 않음

// 복사할 하드웨어 구성
function cpSpec(a) {
  const spec = spOf(a), ins = a.install || {};
  if (ins.done_at) Object.keys(ins.after || {}).forEach(k => {
    spec[k] = icUndoRows(spec[k] || [], (ins.before || {})[k] || [], ins.after[k] || []).rows.filter(r => !icHas([r]));
  });
  Object.keys(spec).forEach(k => { spec[k] = spLive(spec[k]); });
  return spClean(spec);
}
// 이어지는 이름: 끝 숫자를 늘림(srv01 → srv02), 숫자가 없으면 -2, -3 …. 같은 프로젝트에 있는 이름은 건너뜀
function cpNames(a, n) {
  const base = a.hostname || '', m = base.match(/^(.*?)(\d{1,6})$/), used = new Set(allAssets.filter(x => x.project_id === a.project_id).map(x => (x.hostname || '').toLowerCase()));
  if (!base || base === a.serial) return Array(n).fill('');   // 이름 대신 S/N을 쓰던 서버 → 새 서버도 S/N으로
  const out = [];
  for (let i = m ? Number(m[2]) + 1 : 2; out.length < n; i++) {
    const name = m ? m[1] + String(i).padStart(m[2].length, '0') : `${base}-${i}`;
    if (!used.has(name.toLowerCase())) out.push(name);
  }
  return out;
}
function cpOpen(id) {
  if (FS.pcOnly('서버 복사')) return;
  const a = allAssets.find(x => x.id === id);
  if (!a) { Toast.error('이미 삭제된 장비입니다'); return; }
  cpId = id; cpRows = [];
  const g = igOf(a), n = g ? allAssets.filter(x => x.project_id === a.project_id && x.group_id === a.group_id).length : 0;
  document.getElementById('cp-sum').textContent = [`'${a.hostname || a.serial}'에서 복사`, g && `${igLabel(g)}${g.count ? ` (계획 ${g.count}대 중 ${n}대 등록)` : ''}`, a.model].filter(Boolean).join(' · ');
  document.getElementById('cp-n').value = 1;
  cpResize(1);
  cpSnap = JSON.stringify(cpRows);
  document.getElementById('cp-modal').style.display = 'flex';
  document.getElementById('cp-n').select();
}
async function cpClose(saved) {
  if (saved !== true && JSON.stringify(cpRows) !== cpSnap && !await Dialog.confirm('입력한 내용이 있습니다.\n저장하지 않고 닫으시겠습니까?', true)) return;
  document.getElementById('cp-modal').style.display = 'none';
  cpId = null; cpRows = [];
}
// 대수를 바꿔도 적어 둔 줄은 그대로 (줄이면 뒤에서부터 빠짐)
function cpResize(n) {
  const a = allAssets.find(x => x.id === cpId);
  if (!a) return;
  const names = cpNames(a, n);
  cpRows = Array.from({ length: n }, (_, i) => cpRows[i] ? { ...cpRows[i], ...(cpRows[i].auto ? { host: names[i] } : {}) } : { host: names[i], sn: '', auto: true });
  cpRender();
}
function cpCount(el) {
  const n = spQty(el.value);
  if (!n) return;   // 지우고 다시 쓰는 중
  if (n > CP_MAX) { el.value = CP_MAX; Toast.info(`한 번에 ${CP_MAX}대까지 추가할 수 있습니다`); }
  cpResize(Math.min(n, CP_MAX));
}
function cpRender() {
  document.getElementById('cp-rows').innerHTML = `<table class="gt-table"><thead><tr><th style="width:32px"></th><th>S/N</th><th>Hostname</th></tr></thead><tbody>${cpRows.map((r, i) => `<tr><td class="text-hint">${i + 1}</td>
    <td><input class="form-input" data-cp="${i}-sn" data-ime="sn" value="${FS.esc(r.sn)}" aria-label="${i + 1}번째 서버 S/N" autocomplete="off" spellcheck="false" oninput="cpRows[${i}].sn=this.value" onpaste="cpPaste(event,${i},'sn')" onkeydown="cpKey(event,${i},'sn')"></td>
    <td><input class="form-input" data-cp="${i}-host" value="${FS.esc(r.host)}" placeholder="비우면 S/N으로" aria-label="${i + 1}번째 서버 Hostname" autocomplete="off" spellcheck="false" oninput="cpRows[${i}].host=this.value;cpRows[${i}].auto=false" onpaste="cpPaste(event,${i},'host')" onkeydown="cpKey(event,${i},'host')"></td></tr>`).join('')}</tbody></table>`;
  document.getElementById('cp-save').textContent = `${cpRows.length}대 추가`;
}
const cpFocus = (i, f) => document.querySelector(`#cp-rows [data-cp="${i}-${f}"]`)?.focus();
function cpKey(e, i, f) {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  if (i + 1 < cpRows.length) cpFocus(i + 1, f); else document.getElementById('cp-save').focus();
}
// 엑셀·메일에서 여러 줄을 붙여 넣으면 이 줄부터 아래로 채움. 모자라면 대수를 늘림
function cpPaste(e, i, f) {
  const list = (e.clipboardData.getData('text/plain') || '').replace(/\s+$/, '').split(/\r?\n/).map(l => l.split('\t')[0].trim());   // 중간의 빈 줄은 자리를 지킴 (S/N이 다른 서버로 밀리지 않게)
  if (list.length < 2) return;
  e.preventDefault();
  const fit = list.slice(0, CP_MAX - i), need = Math.max(cpRows.length, i + fit.length);
  if (need > cpRows.length) { document.getElementById('cp-n').value = need; cpResize(need); }
  fit.forEach((v, k) => { if (!v) return; cpRows[i + k][f] = v; if (f === 'host') cpRows[i + k].auto = false; });
  cpRender(); cpFocus(i + fit.length - 1, f);
  if (fit.length < list.length) Toast.warn(`한 번에 ${CP_MAX}대까지라 뒤의 ${list.length - fit.length}줄은 넣지 않았습니다`);
}
async function cpSave() {
  if (FS.pcOnly('서버 복사')) return;
  if (spQty(document.getElementById('cp-n').value) !== cpRows.length) { document.getElementById('cp-n').focus(); Toast.error('추가할 대수를 1 이상의 정수로 입력하세요'); return; }
  const id = cpId, key = v => v.trim().toLowerCase();
  const check = () => {   // 문제가 있으면 그 칸으로 이동하고 false
    const seen = new Set(), bad = (i, f, m) => { cpFocus(i, f); Toast.error(m); return false; };
    if (!allAssets.some(x => x.id === id)) { Toast.error('복사할 서버가 다른 곳에서 삭제되었습니다'); return false; }
    for (let i = 0; i < cpRows.length; i++) {
      const sn = key(cpRows[i].sn);
      if (!sn) { if (!cpRows[i].host.trim()) return bad(i, 'sn', `${i + 1}번째 서버의 S/N이나 Hostname을 입력하세요`); continue; }
      if (seen.has(sn)) return bad(i, 'sn', `S/N '${cpRows[i].sn.trim()}'이(가) 두 번 있습니다`);
      const old = allAssets.find(x => key(x.serial || '') === sn);
      if (old) return bad(i, 'sn', `S/N '${cpRows[i].sn.trim()}'은(는) 이미 등록된 서버(${old.hostname || old.serial})입니다`);
      seen.add(sn);
    }
    return true;
  };
  if (!check()) return;
  const none = cpRows.filter(r => !r.sn.trim()).length;
  if (none) {
    if (!await Dialog.confirm(`S/N을 적지 않은 서버가 ${none}대 있습니다.\n그대로 추가하고 나중에 적을까요?`)) return;
    if (FS.pcOnly('서버 복사') || cpId !== id || !check()) return;   // 묻는 사이 바뀌었을 수 있음
  }
  const a = allAssets.find(x => x.id === id), spec = cpSpec(a), mode = (a.install || {}).mode;
  const copy = { customer_id: a.customer_id, project_id: a.project_id, group_id: igOf(a) ? a.group_id : '' };
  CP_FIELDS.forEach(f => { if (a[f]) copy[f] = a[f]; });
  if ((a.consign || []).length) { copy.consign = a.consign; if (mode) copy.install = { mode }; }
  const names = cpRows.map(r => {
    const sn = r.sn.trim(), data = { ...JSON.parse(JSON.stringify(copy)), hostname: r.host.trim() || sn, serial: sn, ip_address: '', bmc_ip: '', memo: '', install_date: '', ...spPatch(null, spec, []) };
    const nid = FS.addNow('assets', { ...data, ...FS.creator() });
    if (!allAssets.some(x => x.id === nid)) allAssets.push({ id: nid, ...data });
    return data.serial || data.hostname;
  });
  FS.audit('등록', '장비', '', `서버 복사 ${names.length}대`, `${a.hostname || a.serial} → ${names.join(', ')}`);
  cpClose(true);
  renderAssets(); renderCustomers();
  Toast.success(`서버 ${names.length}대를 추가했습니다`);
}
