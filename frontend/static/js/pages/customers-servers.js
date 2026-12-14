// 장비·고객사 — 서버 목록 표 붙여넣기 (S/N·업무명·위치, 있으면 컨사인먼트 부품 수량) → 서버 등록·갱신, 설치 그룹 연결
// 선언만 하는 파일 (CLAUDE.md §7.1). 표 읽기는 customers-bom.js(sbTsv·sbHtmlToTsv), 그룹은 customers-groups.js. 접두어 sl
//
// 열은 머리글 이름으로 맞추고, 화면에서 열마다 바꿀 수 있음. 머리글이 여러 줄이면(예: '컨사인먼트 부품 장착수량' › 'SSD' › '480GB')
// 위 줄을 이어 읽어 그 아래 열을 부품으로 봄. 업무명은 형식을 따지지 않고 적힌 그대로
const SL_FIELDS = [   // [항목, 화면 이름, 머리글 패턴(띄어쓰기를 뺀 글자와 비교)]
  ['', '사용 안 함'], ['serial', 'S/N', /^(s\/?n|시리얼(번호|넘버)?|serial(no\.?|number)?|제조번호)$/i],
  ['work', '업무명', /^(업무명?|용도|서비스명?|서버명)$/i], ['hostname', 'Hostname', /^(hostname|호스트(명|네임))$/i],
  ['facility', '시설번호', /^(시설|자산|관리)번호$/i], ['location', '위치', /^(설치)?(위치|지역|장소)$|^location$/i],
  ['model', '모델', /^(model|모델명?)$/i], ['os', 'OS', /^os(버전|version)?$/i],
  ['mem_total', '최종 메모리(GB)', /^(mem(ory)?|총?메모리)(\(gb\)|용량)$/i], ['mem_base', '기본 장착 메모리(GB)', /기본장착(메모리)?(용량)?$/i],
  ['so', 'SO 번호', /^(so(no\.?|번호)?|주문번호)$/i], ['arrive', '입고일', /입고일$/i], ['note', '비고', /^(비고|메모|note|remarks?)$/i],
  ['consign', '컨사인먼트 부품'],
];
const SL_BAND = /컨사인|consign|사급|지급\s*부품/i;
let slHead = [], slBody = [], slMap = [], slParts = [];   // 열 이름 · 본문 · 열 지정 · 열별 부품 { kind, label }
let slRowState = [];   // 줄마다 { on, group } (null = 자동)

function slParse() {
  const rows = sbTsv(document.getElementById('sl-text').value);
  const n = Math.max(0, ...rows.map(r => r.length));
  const known = c => (SL_FIELDS.find(([, , re]) => re && re.test(String(c || '').replace(/\s+/g, ''))) || [''])[0];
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
  const hasConsign = slMap.includes('consign');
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
    if (!d.serial && !name) it.why = 'S/N·업무명 없음';
    else if (bad.length) it.why = `수량 확인: ${bad.join(', ')}`;
    else {
      const sn = key(d.serial), nm = key(name);
      const byName = () => allAssets.filter(a => a.project_id === p.id && key(a.hostname) === nm);
      let hits = sn ? allAssets.filter(a => key(a.serial) === sn) : byName();
      // S/N을 모른 채 먼저 등록해 둔 같은 이름의 서버 (한 대뿐이고 앞 줄이 맡지 않았을 때만)
      if (sn && !hits.length && nm) { const pre = byName().filter(a => !key(a.serial) && !claimed.has(a.id)); if (pre.length === 1) hits = pre; }
      // 같은 S/N, 또는 이름이 같은데 한쪽에 S/N이 없으면 같은 서버로 봄 (S/N이 다르면 업무명이 같아도 다른 서버)
      const dup = sn ? seen.has('s:' + sn) || (nm && seen.has('x:' + nm)) : seen.has('n:' + nm);
      if (dup || (hits.length === 1 && claimed.has(hits[0].id))) it.why = '표 안에서 중복';
      else if (hits.length > 1) it.why = `일치하는 장비 ${hits.length}대`;
      else if (hits[0] && hits[0].project_id !== p.id) it.why = '다른 프로젝트에 등록된 S/N';
      else { it.match = hits[0] || null; it.state = it.match ? 'update' : 'new'; if (it.match) claimed.add(it.match.id); }
      if (sn) seen.add('s:' + sn);
      if (nm) { seen.add('n:' + nm); if (!sn) seen.add('x:' + nm); }
    }
    // 그룹을 직접 고르지 않았으면: 기존 장비는 지금 그룹 유지, 아니면 이름이 같은 그룹이 하나뿐일 때만 자동
    if (it.group === null) {
      const same = d.work ? groups.filter(g => igKey(g.name) === igKey(d.work)) : [];
      it.group = it.match && igOf(it.match) ? it.match.group_id : same.length === 1 ? same[0].id : '';
    }
    it.on = it.state !== 'skip' && st.on !== false;
    it.mem = hasConsign ? igMemCheck({ consign: d.consign, mem_total_gb: slGb(d.mem_total), mem_base_gb: slGb(d.mem_base) }) : null;
    return it;
  });
}

// ── 창 ──
function slOpen() {
  if (FS.pcOnly('서버 목록 붙여넣기')) return;
  const ta = document.getElementById('sl-text');
  ta.value = '';
  ta.onpaste = e => {
    const tsv = e.clipboardData && sbHtmlToTsv(e.clipboardData.getData('text/html'), true);
    if (!tsv || !tsv.includes('\t')) return;
    e.preventDefault();
    ta.value = tsv;
    slParse();
  };
  document.getElementById('sl-modal').style.display = 'flex';
  slParse();
  ta.focus();
}
function slClose() {
  document.getElementById('sl-modal').style.display = 'none';
  slHead = []; slBody = []; slMap = []; slParts = []; slRowState = [];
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
  const th = slMap.map((f, c) => `<th>${slHead[c] ? `<div class="sl-h">${FS.esc(f === 'consign' ? slParts[c].label : slHead[c])}</div>` : ''}<select class="form-select" onchange="slSetCol(${c}, this.value)" aria-label="${c + 1}번째 열">${
    SL_FIELDS.map(([v, l]) => `<option value="${v}"${v === f ? ' selected' : ''}>${l}</option>`).join('')}</select></th>`).join('');
  const tr = it => `<tr class="${it.on ? '' : 'off'}">
    <td><input type="checkbox"${it.on ? ' checked' : ''}${it.state === 'skip' ? ' disabled' : ''} onchange="slRowState[${it.i}].on=this.checked;slRender()" aria-label="${it.i + 1}번째 줄 넣기"></td>
    <td class="sl-res">${it.state === 'skip' ? `<span class="sb-flag">${FS.esc(it.why)}</span>` : it.state === 'new' ? '새 서버' : `갱신 · ${FS.esc(it.match.hostname || it.match.serial || '')}`}${
      it.mem ? `<div class="${it.mem.ok ? 'sl-mem' : 'sb-flag'}">${FS.esc(it.mem.text)}</div>` : ''}</td>
    <td><select class="form-select" onchange="slRowState[${it.i}].group=this.value;slRender()" aria-label="${it.i + 1}번째 줄 그룹">${gOpts(it.group)}</select></td>${
      slMap.map((f, c) => `<td class="${f ? '' : 'sl-unused'}">${FS.esc(slBody[it.i][c] || '')}</td>`).join('')}</tr>`;
  document.getElementById('sl-preview').innerHTML = !any ? ''
    : `<table class="sb-table"><thead><tr><th>넣기</th><th>결과</th><th class="sl-grp">설치 그룹</th>${th}</tr></thead><tbody>${items.map(tr).join('')}</tbody></table>`;
  const on = items.filter(it => it.on), add = on.filter(it => it.state === 'new').length, upd = on.length - add;
  const bad = on.filter(it => it.mem && !it.mem.ok).length, skip = items.filter(it => it.state === 'skip').length;
  document.getElementById('sl-note').textContent = any ? `기존 서버의 위치·모델·OS·메모는 비어 있을 때만 채우고, 업무명·시설번호${slMap.includes('consign') ? '·컨사인먼트' : ''}는 표 내용으로 바꿉니다. 하드웨어 구성이 비어 있는 서버에는 고른 그룹의 스펙도 들어갑니다.` : '';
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
  if (it.hasConsign) out.consign = d.consign;
  if (slGb(d.mem_total)) out.mem_total_gb = slGb(d.mem_total);
  if (slGb(d.mem_base)) out.mem_base_gb = slGb(d.mem_base);
  const memo = [d.so && `SO ${d.so}`, d.arrive && `입고 ${d.arrive}`, d.note].filter(Boolean).join(' · ');
  Object.entries({ serial: d.serial, location: d.location, model: d.model, os: d.os, memo }).forEach(([k, v]) => { if (v && !(match && match[k])) out[k] = v; });   // 기존 값이 있으면 그대로
  const spec = g && spClean(g.spec);
  if (spec && Object.keys(spec).length && !(match && Object.keys(spOf(match)).length)) Object.assign(out, spPatch(match, spec, Object.keys(spec)));
  if (!match) Object.assign(out, { customer_id: p.customer_id, project_id: p.id, hostname: d.hostname || d.work || d.serial, serial: d.serial || '',
    device_type: p.device_type || '서버', install_date: '', ...FS.creator() });
  return out;
}
function slApply() {
  if (FS.pcOnly('서버 목록 붙여넣기')) return;
  const p = igProject();
  if (!p) return;
  const on = slItems().filter(it => it.on);   // 지금 장비 목록 기준으로 다시 맞춤
  if (!on.length) return;
  const add = on.filter(it => !it.match), upd = on.filter(it => it.match);
  add.forEach(it => FS.addNow('assets', slData(it, p)));
  upd.forEach(it => FS.updateNow('assets', it.match.id, slData(it, p)));
  const names = l => l.map(it => it.d.serial || it.d.hostname || it.d.work).join(', ');
  if (add.length) FS.audit('등록', '장비', '', `서버 목록 ${add.length}대`, names(add));
  if (upd.length) FS.audit('수정', '장비', '', `서버 목록 갱신 ${upd.length}대`, names(upd));
  slClose();
  Toast.success([add.length && `${add.length}대 등록`, upd.length && `${upd.length}대 갱신`].filter(Boolean).join(' · ') + '했습니다');
}
