// 장비·고객사 — 서버 목록 표 붙여넣기 (S/N·업무명·위치, 있으면 컨사인먼트 부품 수량) → 서버 등록·갱신, 설치 그룹 연결
// 선언만 하는 파일 (CLAUDE.md §7.1). 표 읽기는 customers-bom.js(sbTsv·sbHtmlToTsv), 그룹은 customers-groups.js. 접두어 sl
//
// 열은 머리글 이름으로 맞추고, 화면에서 열마다 바꿀 수 있음. 머리글이 여러 줄이면(예: '컨사인먼트 부품 장착수량' › 'SSD' › '480GB')
// 위 줄을 이어 읽어 그 아래 열을 부품으로 봄. 업무명은 형식을 따지지 않고 적힌 그대로
const SL_FIELDS = [   // [항목, 화면 이름, 머리글 패턴(띄어쓰기를 뺀 글자와 비교)]
  ['', '사용 안 함'], ['gno', '그룹', /^그룹(번호|no\.?)?$/i], ['sid', '서버ID(자동)', /^서버id$/i], ['serial', 'S/N', /^(s\/?n|시리얼(번호|넘버)?|serial(no\.?|number)?|제조번호)$/i],
  ['work', '업무명', /^(업무명?|용도|서비스명?|서버명)$/i], ['hostname', 'Hostname', /^(hostname|호스트(명|네임))$/i],
  ['facility', '시설번호', /^(시설|자산|관리)번호$/i], ['location', '위치', /^(설치)?(위치|지역|장소)$|^location$/i],
  ['model', '모델', /^(model|모델명?)$/i], ['os', 'OS', /^os(버전|version)?$/i],
  ['mem_total', '최종 메모리(GB)', /^(mem(ory)?|총?메모리)(\(gb\)|용량)$/i], ['mem_base', '기본 장착 메모리(GB)', /기본장착(메모리)?(용량)?$/i],
  ['ip', 'IP', /^ip(주소)?$/i], ['bmc_ip', 'BMC IP', /^bmcip(주소)?$/i], ['bios', 'BIOS', /^bios(버전|version)?$/i], ['bmc', 'BMC 버전', /^bmc(버전|version)?$/i], ['raid', 'RAID 버전', /^raid(버전|펌웨어|version)?$/i],
  ['so', 'SO 번호', /^(so(no\.?|번호)?|주문번호)$/i], ['arrive', '입고일', /입고일$/i], ['note', '비고', /^(비고|메모|note|remarks?)$/i],
  ['consign', '컨사인먼트 부품'],
];
const SL_BAND = /컨사인|consign|사급|지급\s*부품/i;
let slHead = [], slBody = [], slMap = [], slParts = [];   // 열 이름 · 본문 · 열 지정 · 열별 부품 { kind, label }
const slKnown = c => (SL_FIELDS.find(([, , re]) => re && re.test(String(c || '').replace(/\s+/g, ''))) || [''])[0];
let slMeta = null;   // 받은 양식의 비교값 (customers-excel.js ixMeta)
let slGno = null;    // 엑셀 스펙 시트의 그룹 번호 → 그룹 id (엑셀로 올렸을 때만)
let slRowState = [];   // 줄마다 { on, group } (null = 자동)

function slParse() {
  const rows = sbTsv(document.getElementById('sl-text').value);
  const n = Math.max(0, ...rows.map(r => r.length));
  const known = slKnown;
  const score = r => new Set(r.map(known).filter(Boolean)).size;
  let at = rows.reduce((b, r, i) => score(r) > (b < 0 ? 1 : score(rows[b])) ? i : b, -1);   // 아는 이름이 가장 많은 줄(2개 이상)
  // 세로로 병합된 머리글은 아래 줄에도 같은 이름이 있음 → 이어지는 머리글의 맨 아래 줄을 열 이름으로
  while (at >= 0 && rows[at + 1] && score(rows[at + 1]) >= 2 && score(rows[at + 1]) >= score(rows[at])) at++;
  const cols = [...Array(n).keys()];
  slHead = cols.map(c => at >= 0 ? rows[at][c] || '' : '');
  slBody = rows.slice(at + 1).filter(r => score(r) < 2);   // 중간에 되풀이된 머리글은 뺌
  // 위 머리글 줄: 병합된 칸은 첫 칸에만 글자가 있으므로 오른쪽으로 이어 읽음
  const bands = (at > 0 ? rows.slice(0, at) : []).map(r => { let last = ''; return cols.map(c => (last = r[c] || last)); });
  const used = new Set();
  slMap = slHead.map((h, c) => {
    const f = known(h);
    if (f && !used.has(f)) { used.add(f); return f; }
    return h && !f && bands.some(b => SL_BAND.test(b[c])) ? 'consign' : '';
  });
  slParts = slHead.map((h, c) => slPartOf(h, [...bands].reverse().map(b => b[c]).find(v => v && !SL_BAND.test(v)) || ''));
  slRowState = slBody.map(() => ({ on: null, group: null }));
  slRender();
}
function slPartOf(leaf, band) {
  const kindOf = t => /ddr|dimm|\bmem|메모리/i.test(t) ? 'memory' : /ssd|hdd|nvme|disk|디스크/i.test(t) ? 'disks' : '';
  const own = kindOf(leaf), kind = own || kindOf(band) || 'etc';
  const label = own || !band || leaf.toLowerCase().includes(band.toLowerCase()) ? leaf : `${band} ${leaf}`;
  return { kind, label: label || '부품' };
}
const slGb = v => { const m = String(v || '').replace(/,/g, '').match(/^(\d+(?:\.\d+)?)\s*(gb|tb)?$/i); return m ? +m[1] * (/tb/i.test(m[2] || '') ? 1024 : 1) : 0; };

// 지금 열 지정으로 읽은 서버들. state: 'new' | 'update' | 'skip'(넣을 수 없음)
function slItems() {
  const p = igProject(), groups = igList(p), seen = new Set(), claimed = new Set(), key = v => String(v || '').trim().toLowerCase();
  const hasConsign = slMap.includes('consign'), col = f => slMap.indexOf(f), sidN = {}, snRows = new Set();
  slBody.forEach(r => { const id = r[col('sid')], sn = key(r[col('serial')]); if (id) sidN[id] = (sidN[id] || 0) + 1; if (sn) snRows.add(sn); });
  return slBody.map((r, i) => {
    const d = { consign: [] }, bad = [], st = slRowState[i];
    slMap.forEach((f, c) => {
      const v = r[c] || '';
      if (f === 'consign') {
        if (!v || /^[-–0]$/.test(v)) return;
        const q = spQty(v);
        if (q) d.consign.push({ ...slParts[c], qty: q }); else bad.push(`${slParts[c].label} '${v}'`);
      } else if (f) d[f] = v;
    });
    const it = { i, d, hasConsign, group: st.group, match: null, state: 'skip', why: '' };
    const name = d.hostname || d.work;
    if (!r.some((v, c) => v && !['gno', 'location', 'sid'].includes(slMap[c]))) it.state = 'blank';   // 양식의 빈 줄
    else if (!d.serial && !name) it.why = 'S/N이나 업무명을 적어야 등록됩니다';
    else if (bad.length) it.why = `수량 확인: ${bad.join(', ')}`;
    else {
      const sn = key(d.serial), nm = key(name);
      const byName = () => allAssets.filter(a => a.project_id === p.id && key(a.hostname) === nm);
      let hits = sn ? allAssets.filter(a => key(a.serial) === sn) : [], byId = false, stop = '';
      // 받은 양식의 서버ID가 먼저: S/N을 고친 서버도 찾고, 잘못 적은 S/N 때문에 다른 서버에 저장하지 않음 (줄을 복사해 ID가 겹치면 S/N으로)
      if (d.sid && sidN[d.sid] === 1) {
        const a = allAssets.find(x => x.id === d.sid && x.project_id === p.id), other = hits.find(x => x.id !== d.sid);
        if (a && other) stop = `S/N이 다른 서버(${other.hostname || other.serial})의 것입니다`;
        else if (a && key(a.serial) && key(a.serial) !== sn && snRows.has(key(a.serial))) stop = `원래 S/N(${a.serial})이 다른 줄에 있습니다`;
        else if (a) { hits = [a]; byId = true; }
        else if (!hits.length && slMeta && slMeta.servers[d.sid]) stop = '양식을 받은 뒤 앱에서 삭제한 서버입니다';
      }
      if (!stop && !hits.length && !sn) hits = byName();
      // S/N을 모른 채 먼저 등록해 둔 같은 이름의 서버 (한 대뿐이고 앞 줄이 맡지 않았을 때만)
      if (sn && !hits.length && nm) { const pre = byName().filter(a => !key(a.serial) && !claimed.has(a.id)); if (pre.length === 1) hits = pre; }
      // 같은 S/N, 또는 이름이 같은데 한쪽에 S/N이 없으면 같은 서버로 봄 (S/N이 다르면 업무명이 같아도 다른 서버)
      const dup = (sn && seen.has('s:' + sn)) || (!byId && nm && seen.has((sn ? 'x:' : 'n:') + nm));
      if (stop) it.why = stop;
      else if (dup || (hits.length === 1 && claimed.has(hits[0].id))) it.why = '표 안에서 중복';
      else if (hits.length > 1) it.why = `일치하는 장비 ${hits.length}대`;
      else if (hits[0] && hits[0].project_id !== p.id) it.why = '다른 프로젝트에 등록된 S/N';
      else { it.match = hits[0] || null; it.state = it.match ? 'update' : 'new'; if (it.match) claimed.add(it.match.id); }
      if (stop) return it;   // 넣지 않는 줄이 원래 서버의 줄까지 '중복'으로 막지 않게
      if (sn) seen.add('s:' + sn);
      if (nm && !byId) { seen.add('n:' + nm); if (!sn) seen.add('x:' + nm); }
    }
    it.base = it.match && slMeta ? slMeta.servers[it.match.id] || null : null;   // 양식을 받을 때의 값
    // 그룹: 직접 고른 것 > 양식의 그룹(받은 뒤 고치지 않았으면 지금 그룹 유지) > 지금 그룹 > 이름이 같은 그룹이 하나뿐일 때
    const no = (String(d.gno || '').match(/^0*(\d+)/) || [])[1] || '', byNo = slGno && no ? slGno[no] || '' : '', liveNo = byNo && (p.groups || {})[byNo] ? byNo : '';
    const kept = !!it.base && it.base.g === byNo;
    if (it.group === null && liveNo && !kept) it.group = liveNo;
    if (it.group === null) {
      const same = d.work ? groups.filter(g => igKey(g.name) === igKey(d.work)) : [];
      it.group = it.match && igOf(it.match) ? it.match.group_id : !kept && same.length === 1 ? same[0].id : '';   // kept: 앱에서 그룹을 뺀 서버를 되돌리지 않음
    }
    if (slGno && no && !it.group && st.group === null && !kept) it.gwarn = `'${d.gno}' 그룹이 앱에 없습니다 — 넣을 그룹을 고르세요`;
    if (it.match) { it.data = slData(it, p); it.what = slChanges(it); if (!it.what.length) it.state = 'same'; }
    it.on = (it.state === 'new' || it.state === 'update') && st.on !== false;
    it.mem = hasConsign ? igMemCheck({ consign: d.consign, mem_total_gb: slGb(d.mem_total), mem_base_gb: slGb(d.mem_base) }) : null;
    return it;
  });
}

// ── 창 ──
// preset: 엑셀에서 온 서버 목록 { text, gno }
function slOpen(preset) {
  if (FS.pcOnly('서버 목록 붙여넣기')) return;
  const ta = document.getElementById('sl-text');
  ta.value = (preset && preset.text) || '';
  slGno = (preset && preset.gno) || null;
  slMeta = (preset && preset.meta) || null;
  ta.onpaste = e => {
    const tsv = e.clipboardData && sbHtmlToTsv(e.clipboardData.getData('text/html'), true);
    if (!tsv || !tsv.includes('\t')) return;
    e.preventDefault();
    ta.value = tsv; slGno = null; slMeta = null;
    slParse();
  };
  document.getElementById('sl-modal').style.display = 'flex';
  slParse();
  ta.focus();
}
function slClose() {
  document.getElementById('sl-modal').style.display = 'none';
  slHead = []; slBody = []; slMap = []; slParts = []; slRowState = []; slGno = null; slMeta = null;
}
function slSetCol(c, f) {
  if (f && f !== 'consign') slMap = slMap.map((x, i) => x === f && i !== c ? '' : x);   // 한 항목은 한 열만
  slMap[c] = f;
  slRender();
}
function slGroupAll(v) {
  if (v === '-') return;
  slItems().forEach(it => { if (it.on) slRowState[it.i].group = v; });
  slRender();
}
function slRender() {
  const items = slItems(), groups = igList(igProject()), any = slBody.length > 0;
  const gOpts = cur => '<option value="">그룹 없음</option>' + groups.map(g => `<option value="${g.id}"${g.id === cur ? ' selected' : ''}>${FS.esc(igLabel(g))}</option>`).join('');
  document.getElementById('sl-opts').innerHTML = any && groups.length
    ? `<label>선택한 줄을 모두 <select class="form-select" onchange="slGroupAll(this.value)"><option value="-">그룹 고르기</option>${gOpts(null)}</select></label>` : '';
  const th = slMap.map((f, c) => f === 'sid' ? '' : `<th>${slHead[c] ? `<div class="sl-h">${FS.esc(f === 'consign' ? slParts[c].label : slHead[c])}</div>` : ''}<select class="form-select" onchange="slSetCol(${c}, this.value)" aria-label="${c + 1}번째 열">${
    SL_FIELDS.map(([v, l]) => `<option value="${v}"${v === f ? ' selected' : ''}>${l}</option>`).join('')}</select></th>`).join('');
  const tr = it => `<tr class="${it.on ? '' : 'off'}">
    <td><input type="checkbox"${it.on ? ' checked' : ''}${it.state === 'skip' || it.state === 'same' ? ' disabled' : ''} onchange="slRowState[${it.i}].on=this.checked;slRender()" aria-label="${it.i + 1}번째 줄 넣기"></td>
    <td class="sl-res">${it.state === 'skip' ? `<span class="sb-flag">${FS.esc(it.why)}</span>` : it.state === 'new' ? '새 서버' : it.state === 'same' ? '<span class="text-hint">바뀐 내용 없음</span>' : `${FS.esc(it.match.hostname || it.match.serial || '')} 갱신<div class="sl-mem">${FS.esc(it.what.join(', '))}${it.what.includes('S/N') && it.match.serial ? ` (S/N ${FS.esc(it.match.serial)} → ${FS.esc(it.d.serial)})` : ''}</div>`}${
      it.mem ? `<div class="${it.mem.ok ? 'sl-mem' : 'sb-flag'}">${FS.esc(it.mem.text)}</div>` : ''}${it.gwarn ? `<div class="sb-flag">${FS.esc(it.gwarn)}</div>` : ''}</td>
    <td><select class="form-select" onchange="slRowState[${it.i}].group=this.value;slRender()" aria-label="${it.i + 1}번째 줄 그룹">${gOpts(it.group)}</select></td>${
      slMap.map((f, c) => f === 'sid' ? '' : `<td class="${f ? '' : 'sl-unused'}">${FS.esc(slBody[it.i][c] || '')}</td>`).join('')}</tr>`;
  document.getElementById('sl-preview').innerHTML = !any ? ''
    : `<table class="sb-table"><thead><tr><th>넣기</th><th>결과</th><th class="sl-grp">설치 그룹</th>${th}</tr></thead><tbody>${items.filter(it => it.state !== 'blank').map(tr).join('')}</tbody></table>`;
  const on = items.filter(it => it.on), add = on.filter(it => it.state === 'new').length, upd = on.length - add;
  const bad = on.filter(it => it.mem && !it.mem.ok).length, skip = items.filter(it => it.state === 'skip').length;
  document.getElementById('sl-note').textContent = !any ? '' : slMeta ? '이미 등록된 서버는 양식을 받은 뒤 고친 칸만 바뀝니다. 지운 칸은 그대로 둡니다.' : `기존 서버의 위치·모델·OS·메모는 비어 있을 때만 채우고, 업무명·시설번호${slMap.includes('consign') ? '·컨사인먼트' : ''}는 표 내용으로 바꿉니다. 하드웨어 구성이 비어 있는 서버에는 고른 그룹의 스펙도 들어갑니다.`;
  document.getElementById('sl-warn').textContent = [any && !slMap.includes('serial') && 'S/N 열이 지정되지 않았습니다', skip && `넣을 수 없는 줄 ${skip}개`,
    bad && `메모리 용량이 맞지 않는 줄 ${bad}개 — 넣을 수는 있습니다`].filter(Boolean).join(' / ');
  const btn = document.getElementById('sl-apply');
  btn.disabled = !on.length;
  btn.textContent = on.length ? [add && `${add}대 등록`, upd && `${upd}대 갱신`].filter(Boolean).join(' · ') : '적용';
}
// 한 줄 → 쓸 값
function slData(it, p) {
  const { d, match } = it, g = (p.groups || {})[it.group];
  const out = { group_id: g ? it.group : '' };
  if (d.work) out.work_name = d.work;
  if (d.facility) out.facility_no = d.facility;
  if (it.hasConsign && (!slMeta || !match || d.consign.length)) out.consign = d.consign;   // 양식의 빈 칸은 기존 목록을 지우지 않음
  if (slGb(d.mem_total)) out.mem_total_gb = slGb(d.mem_total);
  if (slGb(d.mem_base)) out.mem_base_gb = slGb(d.mem_base);
  const memo = [d.so && `SO ${d.so}`, d.arrive && `입고 ${d.arrive}`, d.note].filter(Boolean).join(' · ');
  if (it.base) {   // 받은 양식: 고친 칸만 (지운 칸은 그대로 둠)
    delete out.work_name; delete out.facility_no; delete out.consign;
    IX_COLS.forEach(([k, f]) => { if (d[k] && d[k] !== (it.base.f || {})[k] && d[k] !== sbCell(match[f])) out[f] = d[k]; });
    const ch = it.hasConsign ? d.consign.filter(c => c.qty !== ((it.base.c || {})[c.label] || 0)) : [];
    if (ch.length) {   // 고친 컨사인먼트 부품만 지금 목록에 반영
      const now = match.consign || [], hit = c => ch.find(x => x.label === sbCell(c.label));
      out.consign = [...now.map(c => hit(c) ? { ...c, qty: hit(c).qty } : c), ...ch.filter(x => !now.some(c => sbCell(c.label) === x.label))];
    }
  } else {   // 붙여 넣은 표: 기존 값이 있으면 그대로
    const vals = { memo };
    IX_COLS.forEach(([k, f]) => { if (!['work', 'facility', 'note', 'hostname'].includes(k)) vals[f] = d[k]; });
    Object.entries(vals).forEach(([k, v]) => { if (v && !(match && match[k])) out[k] = v; });
  }
  const spec = g && spClean(g.spec);
  // 양식의 기존 서버는 그룹을 옮길 때만 (고치지 않은 줄이 바뀌지 않게. 그룹 스펙을 바꿨을 때는 igOfferSpec이 물음)
  if (spec && Object.keys(spec).length && !(it.base && match.group_id === it.group) && !(match && Object.keys(spOf(match)).length)) Object.assign(out, spPatch(match, spec, Object.keys(spec)));
  if (!match) Object.assign(out, { customer_id: p.customer_id, project_id: p.id, hostname: d.hostname || d.work || d.serial, serial: d.serial || '',
    device_type: p.device_type || '서버', install_date: '', ...FS.creator() });
  return out;
}
// 갱신할 서버에서 실제로 바뀌는 칸 이름 (없으면 '바뀐 내용 없음')
const SL_NAMES = { group_id: '그룹', work_name: '업무명', facility_no: '시설번호', serial: 'S/N', hostname: 'Hostname', model: '모델', location: '위치', memo: '비고', ip_address: 'IP', bmc_ip: 'BMC IP',
  os: 'OS', bios_version: 'BIOS', bmc_version: 'BMC', raid_version: 'RAID', consign: '컨사인먼트', mem_total_gb: '최종 메모리', mem_base_gb: '기본 메모리', spec: '부품' };
function slChanges(it) {
  const val = v => JSON.stringify(Array.isArray(v) && !v.length ? '' : v || '');
  Object.keys(it.data).forEach(k => { if (SL_NAMES[k] && k !== 'spec' && val(it.data[k]) === val(it.match[k])) delete it.data[k]; });
  return [...new Set(Object.keys(it.data).map(k => SL_NAMES[k.split('.')[0]]).filter(Boolean))];
}
function slApply() {
  if (FS.pcOnly('서버 목록 붙여넣기')) return;
  const p = igProject();
  if (!p) return;
  const on = slItems().filter(it => it.on);   // 지금 장비 목록 기준으로 다시 맞춤
  if (!on.length) return;
  const add = on.filter(it => !it.match), upd = on.filter(it => it.match);
  add.forEach(it => FS.addNow('assets', slData(it, p)));
  upd.forEach(it => {
    FS.updateNow('assets', it.match.id, it.data);
    if (it.data.hostname) FS.relinkName(['tickets', 'jobs', 'parts'], 'asset_id', it.match.id, { asset_host: it.data.hostname }).catch(e => console.warn('장비 이름 갱신 실패', e));
  });
  const names = l => l.map(it => it.d.serial || it.d.hostname || it.d.work).join(', ');
  if (add.length) FS.audit('등록', '장비', '', `서버 목록 ${add.length}대`, names(add));
  if (upd.length) FS.audit('수정', '장비', '', `서버 목록 갱신 ${upd.length}대`, names(upd));
  slClose();
  Toast.success([add.length && `${add.length}대 등록`, upd.length && `${upd.length}대 갱신`].filter(Boolean).join(' · ') + '했습니다');
}
