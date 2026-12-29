// 장비·고객사 — 서버 표: 한 프로젝트의 서버를 엑셀처럼 한 표에서 넣고 고침 (PC)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 gr. 선택·복사·되돌리기는 customers-cells.js, 스펙은 여기서 넣지 않고 스펙 표(customers-sheet.js)에서
//
// 등록된 서버 + 빈 줄이 한 표에 보임. 모르는 칸은 비워 두고 나중에 같은 표에서 채움. 저장하면 새 줄은 등록, 기존 줄은 바꾼 칸만 씀
// 붙여넣기: 머리글 없는 칸들은 누른 칸부터 그대로, 머리글(업무명·S/N …)이 있는 표는 이름으로 맞추고 기존 서버는 빈 칸만 채움. 빈 칸이 값을 지우지 않음
const GR_COLS = [   // [장비 문서의 칸, 이름, 폭, 머리글 패턴(띄어쓰기를 뺀 글자), '칸 더 보기'에만]
  ['work_name', '업무명', 180, /^(업무명?|용도|서비스명?|서버명)$/i],
  ['serial', 'S/N', 105, /^(s\/?n|시리얼(번호|넘버)?|serial(no\.?|number)?|제조번호)$/i],
  ['hostname', 'Hostname', 130, /^(hostname|호스트(명|네임))$/i],
  ['location', '위치', 80, /^(설치)?(위치|장소)$|^location$/i],
  ['rack', 'Rack', 70, /^(rack|랙)(번호|no\.?)?$/i],
  ['rack_unit', 'Unit', 60, /^(unit|유닛|rackunit|u위치|실장위치)$/i],
  ['ip_address', 'IP', 108, /^ip(주소)?$/i],
  ['bmc_ip', 'BMC IP', 108, /^bmcip(주소)?$/i],
  ['model', '모델', 120, /^(model|모델명?)$/i, 1],
  ['machine_type', 'M/T', 90, /^(m\/?t|머신타입|machinetype)(\(.*\))?$/i, 1],
  ['contact', '담당자', 90, /^(현장|고객)?담당자?(명|이름)?$/i, 1],
  ['contact_phone', '담당자 연락처', 130, /^(현장|고객)?(담당자?)?(연락처|전화(번호)?|휴대폰)$/i, 1],
  ['os', 'OS', 120, /^os(버전|version)?$/i, 1],
  ['bios_version', 'UEFI', 90, /^(uefi|bios)(버전|version)?$/i, 1],
  ['bmc_version', 'XCC', 90, /^(xcc|bmc|imm)(버전|version)?$/i, 1],
  ['raid_version', 'RAID', 90, /^raid(버전|펌웨어|version)?$/i, 1],
  ['memo', '메모', 180, /^(비고|메모|note|remarks?)$/i, 1],
];
const GR_IME = { work_name: 'ko', location: 'ko', rack: 'sn', rack_unit: 'sn', contact: 'ko', serial: 'sn', machine_type: 'sn', ip_address: 'en', bmc_ip: 'en', contact_phone: 'tel' };   // 칸에 맞춘 입력 (ime.js)
const GR_BAND = /컨사인|consign|사급|지급\s*부품/i;
const GR_NONAME = '이름 미정';   // 업무명·S/N도 모르는 서버의 Hostname (표에서는 빈 칸으로 보임)
const GR_MAX = 500;
const GR_LOCK_DONE = '설치 완료한 서버라 여기서 바꿀 수 없습니다';
let grPid = null, grMore = false;
let grRows = [];   // [{ id(null = 새 줄), g: 지역, v: { 칸: 값 }, c: { 컨사인먼트 이름: 수량 글자 }, base: 열 때의 { g, v, c }, lock: 수량을 못 고치는 이름 }]
let grCs = [];     // 컨사인먼트 열 [{ label, kind, mode, like: 이미 쓰는 같은 부품 }]
const grKey = v => String(v || '').trim().toLowerCase();
const grProject = () => allProjects.find(p => p.id === grPid);
const grUsed = r => !!r.id || Object.values(r.v).some(Boolean) || Object.values(r.c).some(Boolean);
const grChanged = r => r.g !== r.base.g || GR_COLS.some(([f]) => r.v[f] !== r.base.v[f]) || grCs.some(c => (r.c[c.label] || '') !== (r.base.c[c.label] || ''));
const grDirty = () => grRows.some(r => r.id ? grChanged(r) : grUsed(r));
const grCols = () => [...(igList(grProject()).length ? [['g']] : []), ...GR_COLS.filter(c => grMore || !c[4]).map(c => ['v', c[0]]), ...grCs.map(c => ['c', c.label])];   // 화면에 보이는 열
const grFirst = () => grCols()[0][0] === 'g' ? 1 : 0;   // 처음 적을 칸

function grVals(a) {
  const c = {}, n = {};
  (a.consign || []).forEach(x => { const l = sbCell(x.label); c[l] = String((Number(c[l]) || 0) + (Number(x.qty) || 0)); n[l] = (n[l] || 0) + 1; });
  return { g: igOf(a) ? a.group_id : '', v: Object.fromEntries(GR_COLS.map(([f]) => [f, f === 'hostname' && a[f] === GR_NONAME ? '' : sbCell(a[f])])), c, n };
}
function grNew(g) {
  const v = Object.fromEntries(GR_COLS.map(([f]) => [f, '']));
  return { id: null, g: g || '', v, c: {}, lock: {}, base: { g: g || '', v: { ...v }, c: {} } };
}
function grOpen() {
  if (FS.pcOnly('서버 표')) return;
  const p = igProject();
  if (!p) return;
  grPid = p.id; grRows = []; grCs = [];
  const servers = allAssets.filter(a => a.project_id === p.id).sort((a, b) => (a.hostname || '').localeCompare(b.hostname || '', 'ko', { numeric: true }));
  const how = x => JSON.stringify([x.kind, x.mode || '', x.replaces || '']);
  servers.forEach(a => (a.consign || []).forEach(x => {
    const label = sbCell(x.label), c = grCs.find(y => y.label === label);
    if (label && !c) grCs.push({ label, kind: x.kind, like: x });
    else if (c && how(c.like) !== how(x)) { c.mixed = true; c.like = { kind: c.kind, label, mode: 'add' }; }   // 추가·교체가 서버마다 다르면 새로 적는 서버에는 추가로
  }));
  const add = (gid, list, blanks) => {
    list.forEach(a => {
      const { n, ...now } = grVals(a), done = !!(a.install || {}).done_at, lock = {};
      grCs.forEach(c => { if (done) lock[c.label] = GR_LOCK_DONE; else if (n[c.label] > 1) lock[c.label] = '여러 줄로 나뉜 부품이라 장비 수정에서 고칩니다'; });
      grRows.push({ id: a.id, done, ...now, base: JSON.parse(JSON.stringify(now)), lock });
    });
    for (let i = 0; i < blanks; i++) grRows.push(grNew(gid));
  };
  const groups = igList(p);
  groups.forEach(g => { const l = servers.filter(a => a.group_id === g.id); add(g.id, l, Math.min(200, Math.max(l.length ? 0 : 1, (Number(g.count) || 0) - l.length))); });
  const rest = servers.filter(a => !igOf(a));
  add('', rest, groups.length ? 0 : Math.min(200, Math.max(3, (Number(p.quantity) || 0) - rest.length)));
  if (!grRows.some(r => !r.id)) grRows.push(grNew(groups.some(g => g.id === igFilter) ? igFilter : (groups[groups.length - 1] || {}).id));
  document.getElementById('gr-title').textContent = `서버 표 — ${p.name || ''}`;
  document.getElementById('gr-modal').style.display = 'flex';
  grE.open();
  grRender();
  grE.focus(grRows.findIndex(r => !r.id), grFirst());
}
async function grClose(saved) {
  if (saved !== true && grDirty() && !await Dialog.confirm('저장하지 않은 내용이 있습니다.\n저장하지 않고 닫으시겠습니까?', true)) return;
  document.getElementById('gr-modal').style.display = 'none';
  grPid = null; grRows = []; grCs = [];
}

const grE = ceGrid({
  wrap: '#gr-wrap', rows: () => grRows.length, cols: () => grCols().length, first: () => grFirst(),
  get: (i, c) => { const [t, k] = grCols()[c], r = grRows[i]; return t === 'g' ? igLabel((grProject().groups || {})[r.g] || {}) : r[t][k] || ''; },
  put: (i, c, v) => { const col = grCols()[c], x = col[0] === 'g' ? grRegion(v) : v; if (!x || (col[0] === 'c' && grRows[i].lock[col[1]] && grRows[i].c[col[1]] !== x)) return false; grPut(grRows[i], col, x); return true; },
  clear: (i, c) => { const col = grCols()[c]; if (col[0] !== 'g') grPut(grRows[i], col, ''); },   // 지역은 그대로 둠
  addRow: () => {
    if (grRows.length >= GR_MAX) { Toast.info(`한 표에는 ${GR_MAX}줄까지 넣을 수 있습니다`); return false; }
    grRows.push(grNew((grRows[grRows.length - 1] || {}).g)); return true;
  },
  snap: () => ({ cs: grCs.map(c => ({ ...c })), rows: grRows.map(r => ({ ...r, v: { ...r.v }, c: { ...r.c } })) }),
  restore: s => { grRows = s.rows; grCs = s.cs; },
  render: () => grRender(),
  table: (plain, html) => {
    const rows = html.some(r => grScore(r) >= 2) ? html : plain;
    if (rows.some(r => grScore(r) >= 2)) { grPasteTable(rows); return true; }
    if (rows.some(sbIsHead)) { Toast.warn("부품 표로 보입니다 — 서버를 등록한 뒤 '스펙 표'에서 S/N을 골라 붙여 주세요", 5000); return true; }
    return false;
  },
});

// ── 표 ──
function grRender() {
  const p = grProject();
  if (!p) return;
  const groups = igList(p), cols = grCols();
  const cell = (r, i, [t, k], c) => {
    const at = `data-ce="${i}-${c}" aria-label="${i + 1}번째 줄 ${t === 'g' ? '지역' : t === 'v' ? GR_COLS.find(x => x[0] === k)[1] : FS.esc(k)}"`;
    if (t === 'g') return `<td><select class="form-select" ${at} onchange="grSet(this,${i},${c})"><option value="">없음</option>${groups.map(g => `<option value="${g.id}"${g.id === r.g ? ' selected' : ''}>${FS.esc(igLabel(g))}</option>`).join('')}</select></td>`;
    const v = r[t][k] || '', lock = t === 'c' && r.lock[k];
    return `<td${k === 'work_name' ? ' class="gr-key"' : ''}><input type="text" class="form-input${v !== (r.base[t][k] || '') ? ' gr-new' : ''}" ${at} value="${FS.esc(v)}"${lock ? ` readonly title="${lock}"` : ''}${t === 'c' ? ' inputmode="numeric"' : GR_IME[k] ? ` data-ime="${GR_IME[k]}"` : ''} autocomplete="off" spellcheck="false" oninput="grSet(this,${i},${c})"></td>`;
  };
  const head = ([t, k]) => {
    if (t === 'g') return '<th style="min-width:96px">지역</th>';
    if (t === 'v') { const c = GR_COLS.find(x => x[0] === k); return `<th${k === 'work_name' ? ' class="gr-key"' : ''} style="min-width:${c[2]}px">${c[1]}</th>`; }
    const i = grCs.findIndex(x => x.label === k), x = grCs[i];
    const how = x.mixed ? '서버마다 다름 · 새로 적으면 추가' : x.like ? FS.esc(igCsHow(x.like).replace(/^ \(|\)$/g, '') || '컨사인먼트')
      : `${['memory', 'disks'].includes(x.kind) ? `<select aria-label="${FS.esc(k)} 방식" onchange="grE.keep();grCs[${i}].mode=this.value"><option value="add">추가</option><option value="all"${x.mode === 'all' ? ' selected' : ''}>출하 전체 교체</option></select>` : '추가'} <button type="button" onclick="grCsDrop(${i})" aria-label="${FS.esc(k)} 열 빼기">빼기</button>`;
    return `<th style="min-width:92px" class="gr-cs">${FS.esc(k)}<small>${how}</small></th>`;
  };
  let no = 0;   // 등록된 서버만 셈
  document.getElementById('gr-table').innerHTML = `<thead><tr><th></th>${cols.map(head).join('')}</tr></thead><tbody>${
    grRows.map((r, i) => `<tr><td class="gr-no">${r.id ? ++no : '새'}</td>${cols.map((c, n) => cell(r, i, c, n)).join('')}</tr>`).join('')}</tbody>`;
  const th = document.querySelectorAll('#gr-table th'), key = document.querySelector('#gr-table th.gr-key'), wrap = document.getElementById('gr-wrap');   // 고정된 줄 번호·업무명 열의 폭
  wrap.style.setProperty('--gr-no', th[0].offsetWidth + 'px');
  wrap.style.setProperty('--gr-key', key.offsetWidth + 'px');
  document.getElementById('gr-more').textContent = grMore ? '칸 줄이기' : '칸 더 보기 (모델·담당자·OS·펌웨어·메모)';
  grSum();
}
function grSum() {
  const add = grRows.filter(r => !r.id && grUsed(r)).length, upd = grRows.filter(r => r.id && grChanged(r)).length;
  const btn = document.getElementById('gr-save');
  btn.textContent = [add && `${add}대 등록`, upd && `${upd}대 수정`].filter(Boolean).join(' · ') || '저장';
  btn.disabled = !grDirty();
}
function grPut(r, [t, k], v) { if (t === 'g') r.g = v; else if (t === 'v' || !r.lock[k]) r[t][k] = v; }
function grSet(el, i, c) {
  grE.touch(i, c);
  const r = grRows[i], col = grCols()[c], [t, k] = col, v = el.value.trim();
  grPut(r, col, v);
  if (t !== 'g') el.classList.toggle('gr-new', v !== (r.base[t][k] || ''));
  grSum();
}
function grToggle() { grE.select(); grMore = !grMore; grRender(); }
async function grCsAdd() {
  const name = sbCell(await Dialog.prompt('컨사인먼트 부품 이름 (예: DDR5 16GB, SSD 480GB)', ''));
  if (!name || !grPid) return;
  if (grCs.some(c => grKey(c.label) === grKey(name))) { Toast.info('이미 있는 부품입니다'); return; }
  grE.keep(); grE.select();
  grCsNew(name, igCsKind(name));
  grRender();
}
function grCsNew(label, kind) {
  grCs.push({ label, kind: kind || 'etc', mode: 'add' });
  grRows.forEach(r => { if (r.done) r.lock[label] = GR_LOCK_DONE; });
}
function grCsDrop(i) { grE.keep(); grE.select(); const l = grCs[i].label; grCs.splice(i, 1); grRows.forEach(r => { delete r.c[l]; }); grRender(); }

// ── 붙여넣기 ──
const grHead = c => { const t = String(c || '').replace(/\s+/g, ''); return /^지역(선택)?$/.test(t) ? 'g' : (GR_COLS.find(x => x[3].test(t)) || [''])[0]; };
const grScore = r => new Set(r.map(grHead).filter(Boolean)).size;   // 아는 머리글 이름의 수
function grRegion(text) {   // 적힌 지역 이름 → id ('' = 못 찾음)
  const hit = igList(grProject()).filter(g => [igLabel(g), g.site].some(x => x && igKey(x) === igKey(text)));
  return hit.length === 1 ? hit[0].id : '';
}
// 머리글이 있는 표: 열은 이름으로, 줄은 S/N(없으면 Hostname·업무명)으로 맞춤. 있는 서버는 빈 칸만 채움
function grPasteTable(rows) {
  grE.keep(); grE.select();
  let at = rows.reduce((b, r, i) => grScore(r) > (b < 0 ? 1 : grScore(rows[b])) ? i : b, -1);
  while (rows[at + 1] && grScore(rows[at + 1]) >= 2 && grScore(rows[at + 1]) >= grScore(rows[at])) at++;   // 세로로 병합된 머리글
  const idx = [...Array(Math.max(...rows.map(r => r.length))).keys()];
  const bands = rows.slice(0, at).map(r => { let last = ''; return idx.map(c => (last = r[c] || last)); });   // 위 머리글 줄 ('컨사인먼트' › 'SSD' › '480GB')
  const seen = new Set(), skipped = [];
  const map = idx.map(c => {
    const h = rows[at][c] || '', f = grHead(h);
    if (!h) return null;
    if (f && !seen.has(f)) { seen.add(f); return f === 'g' ? ['g'] : ['v', f]; }
    const own = igCsKind(h), band = bands.map(b => b[c]).reverse().find(v => v && !GR_BAND.test(v)) || '';
    if (f || (!own && !bands.some(b => GR_BAND.test(b[c])))) { skipped.push(h); return null; }
    const label = own || !band || h.toLowerCase().includes(band.toLowerCase()) ? h : `${band} ${h}`, hit = grCs.find(x => grKey(x.label) === grKey(label));
    if (!hit) grCsNew(label, own || igCsKind(band));
    return ['c', hit ? hit.label : label];
  });
  if (map.some(m => m && m[0] === 'v' && GR_COLS.find(c => c[0] === m[1])[4])) grMore = true;
  const took = new Set(), blank = x => !grUsed(x) && !took.has(x);
  let fill = 0, fresh = 0, keep = 0, cut = 0;
  const vague = [], snAt = map.findIndex(m => m && m[1] === 'serial'), given = new Set(rows.slice(at + 1).map(l => grKey(l[snAt])).filter(Boolean));   // 이 표에 적힌 S/N
  const twin = x => JSON.stringify([x.g, x.v, x.c, x.id ? spOf(allAssets.find(a => a.id === x.id)) : '']);   // 내용까지 똑같은 서버끼리는 어느 쪽에 넣어도 같음
  rows.slice(at + 1).filter(r => grScore(r) < 2).forEach(line => {
    if (!map.some((m, c) => m && m[0] !== 'g' && line[c])) return;
    const get = f => { const c = map.findIndex(m => m && (m[1] || m[0]) === f); return c < 0 ? '' : line[c] || ''; };
    const gt = get('g'), g = gt ? grRegion(gt) : '', sn = grKey(get('serial')), host = grKey(get('hostname')), work = grKey(get('work_name'));
    const free = grRows.filter(x => !took.has(x) && grUsed(x));
    let r = sn && free.find(x => grKey(x.v.serial) === sn);
    if (!r) {   // 한쪽에 S/N이 없고 이름이 같은 서버. 여러 대면 짐작하지 않음
      const same = free.filter(x => !(x.v.serial && (sn || given.has(grKey(x.v.serial)))) && !(g && x.g && x.g !== g) && ((host && grKey(x.v.hostname) === host) || (work && grKey(x.v.work_name) === work)));
      if (new Set(same.map(twin)).size > 1) { vague.push(get('work_name') || get('hostname')); return; }
      r = same[0];
    }
    if (r) fill++;
    else {
      r = (g && grRows.find(x => blank(x) && x.g === g)) || grRows.find(blank);
      if (!r) {
        if (grRows.length >= GR_MAX) { cut++; return; }
        grRows.push(r = grNew((grRows[grRows.length - 1] || {}).g));
      }
      if (g) r.g = g;
      fresh++;
    }
    took.add(r);
    if (g && !r.g) r.g = g;
    map.forEach((m, c) => {
      const v = m ? line[c] || '' : '';
      if (!v || (m[0] === 'g' && g) || (m[0] === 'c' && /^[-–0]$/.test(v))) return;
      const [t, k] = m[0] === 'g' ? ['v', 'location'] : m, cur = r[t][k] || '';   // 앱에 없는 지역 이름은 위치에
      if (!cur) grPut(r, [t, k], v); else if (cur !== v) keep++;
    });
  });
  grRender();
  Toast[keep || skipped.length || cut || vague.length ? 'warn' : 'info']([`새 줄 ${fresh}개, 있던 서버 ${fill}대를 맞췄습니다 — 확인 후 저장하세요`, keep && `이미 다른 값이 있는 ${keep}칸은 그대로 두었습니다`,
    vague.length && `이름이 같은 서버가 여러 대라 넣지 않은 ${vague.length}줄: ${[...new Set(vague)].slice(0, 3).join(', ')} (그 서버 줄에 직접 적어 주세요)`,
    skipped.length && `쓰지 않은 열: ${skipped.slice(0, 5).join(', ')}`, cut && `${GR_MAX}줄을 넘는 ${cut}줄은 넣지 않았습니다`].filter(Boolean).join(' / '), 6000);
}

// ── 저장 ──
function grCheck() {   // 문제가 있으면 그 칸으로 가고 false
  const cols = grCols(), seen = new Map();
  const bad = (i, t, k, m) => { grE.focus(i, cols.findIndex(c => c[0] === t && c[1] === k)); Toast.error(m, 5000); return false; };
  for (let i = 0; i < grRows.length; i++) {
    const r = grRows[i], sn = grKey(r.v.serial);
    if (!grUsed(r)) continue;
    const odd = grCs.find(c => r.c[c.label] && !r.lock[c.label] && !/^[-–0]$/.test(r.c[c.label]) && !spQty(r.c[c.label]));
    if (odd) return bad(i, 'c', odd.label, `'${odd.label}' 수량은 1 이상의 정수로 입력하세요`);
    if (!sn) continue;
    if (seen.has(sn)) return bad(i, 'v', 'serial', `S/N '${r.v.serial}'이(가) ${seen.get(sn) + 1}번째 줄에도 있습니다`);
    seen.set(sn, i);
    if (r.id && r.v.serial === r.base.v.serial) continue;
    const other = allAssets.find(a => a.id !== r.id && grKey(a.serial) === sn && !grRows.some(x => x.id === a.id && x.v.serial !== x.base.v.serial));   // 이 표에서 S/N을 바꾸는 서버는 위에서 비교
    if (other) return bad(i, 'v', 'serial', `S/N '${r.v.serial}'은(는) 이미 등록된 서버(${other.hostname || other.serial})의 것입니다`);
  }
  return true;
}
function grConsign(r, now) {   // 지금 목록에 바꾼 부품만 얹음 (추가·교체 방식은 유지). 안 바꿨으면 null
  const qty = v => spQty(v) || 0, ch = grCs.filter(c => !r.lock[c.label] && qty(r.c[c.label]) !== qty(r.base.c[c.label]));
  if (!ch.length) return null;
  const out = JSON.parse(JSON.stringify(now));
  ch.forEach(c => {
    const q = qty(r.c[c.label]), at = out.findIndex(x => sbCell(x.label) === c.label);
    if (at >= 0) { if (q) out[at].qty = q; else out.splice(at, 1); }
    else if (q && c.like) out.push({ ...JSON.parse(JSON.stringify(c.like)), qty: q });
    else if (q) out.push({ kind: c.kind, label: c.label, qty: q, ...(c.mode === 'all' ? { mode: 'replace', replaces: { key: c.kind, all: true } } : { mode: 'add' }) });
  });
  return out;
}
function grPlan() {
  const p = grProject(), name = v => v.work_name || v.serial || GR_NONAME, gid = g => (p.groups || {})[g] ? g : '';
  const add = [], upd = [], gone = [], clash = [], held = [];   // held = 컨사인먼트를 쓰지 않은 서버
  grRows.forEach(r => {
    if (!r.id) {
      if (!grUsed(r)) return;
      const v = r.v, cs = grConsign(r, []);
      add.push({ customer_id: p.customer_id, project_id: p.id, group_id: gid(r.g), device_type: p.device_type || '서버', install_date: '', ...v,
        hostname: v.hostname || name(v), ...(cs ? { consign: cs } : {}) });
      return;
    }
    const a = allAssets.find(x => x.id === r.id);
    if (!grChanged(r)) return;
    if (!a || a.project_id !== p.id) { gone.push(r.base.v.hostname || r.base.v.serial || GR_NONAME); return; }
    const now = grVals(a), d = {}, lost = [];
    GR_COLS.forEach(([f, l]) => {
      if (r.v[f] === r.base.v[f] || r.v[f] === now.v[f]) return;
      if (now.v[f] !== r.base.v[f]) lost.push(`${l} '${now.v[f]}'`);
      d[f] = r.v[f];
    });
    // Hostname을 비웠거나, 업무명으로 대신 넣어 둔 것이면 새 업무명을 따름
    if ('hostname' in d ? !d.hostname : !now.v.hostname || ('work_name' in d && now.v.hostname === now.v.work_name)) {
      d.hostname = name({ ...now.v, ...d });
      if (d.hostname === a.hostname) delete d.hostname;
    }
    if (r.g !== r.base.g && r.g !== now.g) { if (now.g !== r.base.g) lost.push('지역'); d.group_id = gid(r.g); }
    const cs = grConsign(r, a.consign || []);
    // 그사이 설치 완료됐거나(이미 구성에 반영됨) 같은 부품이 여러 줄로 나뉘었으면 수량을 쓰지 않음
    if (cs && ((a.install || {}).done_at || grCs.some(c => now.n[c.label] > 1 && (r.c[c.label] || '') !== (r.base.c[c.label] || '')))) held.push(a.hostname || a.serial);
    else if (cs) {
      if (JSON.stringify(now.c) !== JSON.stringify(r.base.c)) lost.push(`컨사인먼트 ${Object.entries(now.c).map(([l, q]) => `${l} ×${q}`).join(', ') || '없음'}`);
      d.consign = cs;
    }
    if (!Object.keys(d).length) return;
    if (lost.length) clash.push(`${a.hostname || a.serial}: ${lost.join(', ')}`);
    upd.push({ a, d });
  });
  return { p, add, upd, gone, clash, held };
}
async function grSave() {
  if (FS.pcOnly('서버 표 저장') || !grProject() || !grCheck()) return;
  let plan = grPlan(), asked = '';
  while (plan.clash.length && plan.clash.join('\n') !== asked) {   // 묻는 사이 또 바뀌었으면 다시 물음
    asked = plan.clash.join('\n');
    if (!await Dialog.confirm(`이 창을 연 뒤 다른 곳에서 바뀐 값이 있습니다.\n${plan.clash.slice(0, 5).join('\n')}${plan.clash.length > 5 ? `\n외 ${plan.clash.length - 5}대` : ''}\n\n이 표의 내용으로 덮어쓸까요?`)) return;
    if (FS.pcOnly('서버 표 저장') || !grProject() || !grCheck()) return;
    plan = grPlan();
  }
  const { p, add, upd, gone, held } = plan, names = l => l.map(x => x.serial || x.hostname).join(', ');
  add.forEach(d => { const id = FS.addNow('assets', { ...d, ...FS.creator() }); if (!allAssets.some(x => x.id === id)) allAssets.push({ id, ...d }); });
  upd.forEach(({ a, d }) => {
    FS.updateNow('assets', a.id, d);
    if (d.hostname) FS.relinkName(['tickets', 'jobs', 'parts'], 'asset_id', a.id, { asset_host: d.hostname }).catch(e => console.warn('장비 이름 갱신 실패', e));
  });
  if (add.length) FS.audit('등록', '장비', '', `서버 표 ${add.length}대`, names(add));
  if (upd.length) FS.audit('수정', '장비', '', `서버 표 ${upd.length}대`, names(upd.map(x => x.a)));
  grClose(true);
  renderAssets(); renderCustomers();
  const did = [add.length && `${add.length}대 등록`, upd.length && `${upd.length}대 수정`].filter(Boolean).join(' · ');
  if (did) Toast.success(did + '했습니다' + (add.length ? " — 스펙은 '스펙 표'에서 S/N을 골라 넣으세요" : ''), add.length ? 5000 : undefined);
  if (held.length) Toast.warn(`그사이 설치 완료됐거나 컨사인먼트가 여러 줄로 나뉘어 수량을 저장하지 않은 서버: ${held.join(', ')}`, 7000);
  if (gone.length) Toast.warn(`다른 곳에서 삭제되거나 다른 프로젝트로 옮긴 서버는 저장하지 않았습니다: ${gone.join(', ')}`, 6000);
}
