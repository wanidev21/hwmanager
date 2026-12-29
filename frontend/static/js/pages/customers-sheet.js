// 장비·고객사 — 스펙 표: S/N을 고르면 그 서버의 하드웨어 구성이 엑셀 같은 표로 열림 (PC)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 ss. 표 동작은 customers-cells.js, 부품 해석은 customers-bom.js(sbItem·sbSpecRows), 구성 모양은 customers-spec.js
//
// 서버 표에서 스펙 없이 등록 → 여기서 S/N마다 스펙을 넣음. 열은 메일의 부품 표와 같은 순서(파트·설명·수량) + 구분(비우면 설명으로 추정)
// 여러 서버를 오가며 고치고 한 번에 저장. 다른 서버에서 자동으로 가져오지 않음 — 같은 스펙이면 '다른 서버에도 넣기'로 넣을 서버를 직접 고름
const SS_COLS = [['pn', 'P/N', 150], ['desc', '설명', 430], ['qty', '수량', 70], ['cat', '구분', 140]];
const SS_MAX = 200;
let ssPid = null, ssId = null;
let ssRows = [];   // 지금 고른 서버의 줄 [{ pn, desc, qty, cat, src: 저장된 줄 { key, row, pn, desc, cat } }]
let ssEdit = {};   // 이 창에서 연 서버 { id: { rows, base: 열 때의 구성, from: 열 때의 줄을 구성으로 읽은 것, start: 열 때의 줄 글자, sn: 열 때의 S/N, undo: 되돌리기 기록 } }

const ssServers = () => {   // 지역 순 → 이름 순
  const order = igList(allProjects.find(p => p.id === ssPid)).map(g => g.id), pos = a => { const i = order.indexOf(a.group_id); return i < 0 ? 999 : i; };
  return allAssets.filter(a => a.project_id === ssPid).sort((a, b) => pos(a) - pos(b) || (a.hostname || '').localeCompare(b.hostname || '', 'ko', { numeric: true }));
};
const ssAsset = id => allAssets.find(a => a.id === id);
const ssCount = spec => Object.values(spec).reduce((n, r) => n + spLive(r).length, 0);
const ssText = rows => JSON.stringify(rows.filter(r => r.pn || r.desc || r.qty || r.cat).map(r => [r.pn, r.desc, r.qty, r.cat]));
const ssDirty = id => !!ssEdit[id] && ssText(ssEdit[id].rows) !== ssEdit[id].start;
// 설치 완료했거나 교체된 부품이 남아 있는 서버는 실제 구성이라 보기만
const ssLock = a => spUpgraded(a) ? '파트 증설을 한 서버라 보기만 할 수 있습니다. 고치려면 장비 상세의 [수정]에서 바꾸세요' : (a.install || {}).done_at || Object.values(spOf(a)).some(l => l.some(r => r.removed)) ? '설치 완료한 서버라 보기만 할 수 있습니다. 고치려면 장비 상세의 [수정]에서 바꾸세요' : '';
const ssBlank = () => ({ pn: '', desc: '', qty: '', cat: '', src: null });
const ssMark = r => !!r.src && (icHas([r.src.row]) || !!r.src.row.up);   // 설치 때 넣은 컨사인먼트·나중에 증설한 부품 — 다른 서버로 복사하지 않음
const ssSn = a => String(a.serial || '').trim().toUpperCase();
const ssName = a => a.serial || '(S/N 없음)';

function ssLoad(a) {
  return SP_PARTS.flatMap(p => (spOf(a)[p.key] || []).map(row => {
    const v = { pn: row.pn || '', desc: p.cat ? row.model : spBody(p, row), cat: p.cat ? row.cat : p.label };
    // 글자만 복사해도 디스크 칸(종류·용량·모델)이 그대로 읽히지 않으면 '종류 · 용량 · 모델' 세 칸을 모두 적음
    if (p.disk && JSON.stringify((ssSpec([{ ...v, qty: '' }]).disks || [])[0]) !== JSON.stringify(spClean({ disks: [{ ...row, qty: null, removed: false }] }).disks[0])) v.desc = spFlatLine(p, { ...row, pn: '', qty: null, removed: false });
    return { ...v, qty: row.qty ? String(row.qty) : '', off: !!row.removed, src: { key: p.key, row, ...v } };
  }));
}
// 표의 줄 → 구성. 손대지 않은 줄은 저장된 모양(디스크 용도·종류 등)을 그대로 둠
function ssSpec(rows) {
  return spClean(sbSpecRows(rows.filter(r => r.pn || r.desc).map(r => {
    const it = sbItem(r.pn, r.desc, r.qty, false, r.cat), s = r.src;
    if (s && r.desc === s.desc && r.cat === s.cat) Object.assign(it, { key: s.key, rowKey: s.key, cat: s.row.cat || '', row: { ...s.row, pn: r.pn } });
    return it;
  })));
}

const ssE = ceGrid({
  wrap: '#ss-wrap', blank: true, rows: () => ssRows.length, cols: () => SS_COLS.length, first: () => 0,
  get: (i, c) => ssMark(ssRows[i]) ? '' : ssRows[i][SS_COLS[c][0]],
  copied: s => { if (ssRows.slice(s.i0, s.i1 + 1).some(r => ssMark(r) || r.off)) Toast.info('처음 출하 구성으로 복사했습니다 (컨사인먼트·증설 부품은 빠짐)', 5000); },
  put: (i, c, v) => { if (ssLock(ssAsset(ssId))) return false; ssRows[i][SS_COLS[c][0]] = v; return true; },
  clear: (i, c) => { if (!ssLock(ssAsset(ssId))) ssRows[i][SS_COLS[c][0]] = ''; },
  addRow: () => { if (ssRows.length >= SS_MAX || ssLock(ssAsset(ssId))) return false; ssRows.push(ssBlank()); return true; },
  snap: () => ssRows.map(r => ({ ...r })),
  restore: s => { ssRows = ssEdit[ssId].rows = s; },
  render: () => ssRender(),
  // 한 열만 붙이면 P/N과 설명의 짝이 어긋날 수 있음 (저장한 뒤에는 줄이 구분 순서로 바뀌어 있음)
  pasted: s => {
    ssAskRaw(ssRows.slice(s.i0, s.i1 + 1));
    const k = s.c0 === s.c1 && s.i1 - s.i0 > 1 && SS_COLS[s.c0][0], other = { pn: 'desc', desc: 'pn' }[k];
    if (other && ssRows.slice(s.i0, s.i1 + 1).some(r => r[other])) Toast.warn('P/N과 설명이 줄마다 맞는지 확인하세요 — 저장한 표는 구분 순서로 정렬되어 원본과 줄 순서가 다릅니다', 7000);
  },
  table: (plain, html) => ssPasteTable(html.some(sbIsHead) ? html : plain),
});
// 분류 없이 붙은 레노버 부품 목록(열을 나눠 붙여도)이면 쓸 부품을 고르는 창으로. 넣지 않고 닫으면 붙인 줄이 그대로 남음
const ssRawNote = 'Commodity Type 열이 없어 설명만 보고 골랐습니다 — 넣을 부품이 맞는지 확인하세요';
function ssAskRaw(pasted) {   // 붙인 자리의 줄만 (따로 적어 둔 줄은 건드리지 않게)
  const raw = pasted.filter(r => (r.pn || r.desc) && !r.cat && !r.off);
  if (ssLock(ssAsset(ssId)) || !lvRaw(raw) || raw.filter(r => r.qty).length < raw.length * .8) return;
  lvOpen([{ id: ssId, raw, rows: raw.map(r => ({ pn: r.pn, desc: r.desc, type: '', qty: r.qty })) }], [ssRawNote]);
}
// 머리글(파트·설명·수량)이 있는 부품 표: 이 서버의 스펙을 표의 내용으로 바꿈
function ssPasteTable(rows) {
  const lenovo = lvRows(rows);   // 레노버 부품 표는 쓸 부품을 고르는 창으로 (머리글 없이 복사해도)
  if (!lenovo && !rows.some(sbIsHead)) {
    if (lvTypeCol(rows) < 0) return false;
    // Commodity Type이 설명 칸에 들어가면 구분이 대부분 '기타'가 되므로 막음
    Toast.warn('레노버 엑셀은 열을 나누지 말고 표 전체를 복사해 붙여 넣거나, [레노버 엑셀 넣기]로 파일을 그대로 넣으세요', 7000);
    return true;
  }
  if (!ssAsset(ssId)) { Toast.error('다른 곳에서 삭제된 서버입니다'); return true; }
  if (ssLock(ssAsset(ssId))) { Toast.info(ssLock(ssAsset(ssId))); return true; }
  if (lenovo) { if (lenovo.length) lvOpen([{ id: ssId, rows: lenovo }]); else Toast.warn('부품 줄을 찾지 못했습니다'); return true; }
  const { groups, skipped } = sbFromRows(rows, sbAutoMap(rows));
  if (!groups.length) { Toast.warn('부품 줄을 찾지 못했습니다'); return true; }
  if (groups.length > 1) { Toast.warn(`여러 건의 스펙(${groups.map(g => g.name || '제목 없음').slice(0, 3).join(', ')})이 들어 있는 표입니다 — 이 서버의 부품 줄만 복사해 붙여 주세요`, 6000); return true; }
  const its = groups[0].items;
  if (!its.some(it => it.rawCat) && lvRaw(its)) {   // 분류 없는 레노버 목록: 표를 바꾸지 않고 고르는 창부터
    lvOpen([{ id: ssId, rows: its.map(it => ({ pn: it.pn, desc: it.desc, type: '', qty: it.qty ? String(it.qty) : it.rawQty })) }], [ssRawNote]);
    return true;
  }
  const had = ssRows.filter(r => r.pn || r.desc).length, all = groups[0].items, take = all.slice(0, SS_MAX), out = [groups[0].name, ...skipped].filter(Boolean);
  ssE.keep();
  ssRows = ssEdit[ssId].rows = take.map(it => ({ ...ssBlank(), pn: it.pn, desc: it.desc, qty: it.qty ? String(it.qty) : it.rawQty, cat: it.rawCat }));
  ssE.select(); ssRender(); ssE.focus(0, 0);
  Toast[out.length || all.length > take.length ? 'warn' : 'info']([`부품 ${take.length}줄을 넣었습니다${had ? ` (전에 있던 ${had}줄은 빠졌습니다 — Ctrl+Z로 되돌리기)` : ''}`,
    all.length > take.length && `${SS_MAX}줄을 넘는 ${all.length - take.length}줄은 넣지 않았습니다`,
    out.length && `부품이 아닌 것으로 보고 뺀 줄: ${out.slice(0, 3).join(', ')}${out.length > 3 ? ` 외 ${out.length - 3}줄` : ''}`].filter(Boolean).join(' / '), out.length ? 8000 : 5000);
  return true;
}

function ssOpen(id) {
  if (FS.pcOnly('스펙 표')) return;
  const p = igProject();
  if (!p) return;
  ssPid = p.id; ssEdit = {}; ssId = null; ssRows = [];
  const list = ssServers();
  if (!list.length) { ssPid = null; Toast.info("등록된 서버가 없습니다 — 먼저 '서버 표'에서 서버를 등록하세요", 5000); return; }
  document.getElementById('ss-title').textContent = `스펙 표 — ${p.name || ''}`;
  document.getElementById('ss-cats').innerHTML = [...SP_PARTS.filter(x => !x.cat).map(x => x.label), ...SP_CATS].map(v => `<option value="${FS.esc(v)}">`).join('');
  document.getElementById('ss-modal').style.display = 'flex';
  ssE.open();
  ssPick((id && ssAsset(id) ? ssAsset(id) : list.find(a => !ssCount(spOf(a))) || list[0]).id);   // 스펙이 없는 첫 서버부터
}
async function ssClose(saved) {
  if (saved !== true && Object.keys(ssEdit).some(ssDirty) && !await Dialog.confirm('저장하지 않은 스펙이 있습니다.\n저장하지 않고 닫으시겠습니까?', true)) return;
  document.getElementById('ss-modal').style.display = 'none';
  ssPid = ssId = null; ssRows = []; ssEdit = {};
}
function ssStart(a) {   // 이 창에서 처음 여는 서버면 지금 구성을 표로
  if (!ssEdit[a.id]) { const rows = ssLoad(a); ssEdit[a.id] = { rows, start: ssText(rows), sn: ssSn(a), base: spOf(a), from: ssSpec(rows), undo: [] }; }
  const rows = ssEdit[a.id].rows;   // 적을 빈 줄
  while (!ssLock(a) && rows.length < Math.min(SS_MAX, Math.max(12, rows.filter(r => r.pn || r.desc).length + 3))) rows.push(ssBlank());
  return ssEdit[a.id];
}
function ssPick(id) {   // 고치던 내용은 서버마다 남아 있음
  const a = ssAsset(id);
  if (!a) { Toast.error('다른 곳에서 삭제된 서버입니다'); ssList(); return; }
  ssId = id; ssRows = ssStart(a).rows;
  ssE.open(ssEdit[id].undo); ssE.select();
  ssRender();
  document.getElementById('ss-wrap').scrollTop = 0;
  if (!ssLock(a)) ssE.focus(0, 0);
}
function ssList() {
  const list = ssServers(), groups = allProjects.find(p => p.id === ssPid)?.groups || {};
  let last = null;
  document.getElementById('ss-list').innerHTML = list.map(a => {
    const g = igOf(a) ? a.group_id : '', head = Object.keys(groups).length && g !== last ? `<div class="ss-g">${FS.esc(g ? igLabel(groups[g]) : '지역 없음')}</div>` : '';
    last = g;
    const dirty = ssDirty(a.id), n = ssEdit[a.id] ? ssEdit[a.id].rows.filter(r => (r.pn || r.desc) && !r.off).length : ssCount(spOf(a));
    return `${head}<button type="button" class="ss-s${a.id === ssId ? ' on' : ''}" aria-pressed="${a.id === ssId}" onclick="ssPick('${a.id}')"><b>${FS.esc(ssName(a))}</b><span>${FS.esc(a.work_name || a.hostname || '')}</span><span class="ss-n">${n ? `부품 ${n}줄` : '스펙 없음'}${ssLock(a) ? ' · 설치 완료' : dirty ? ' · 저장 전' : ''}</span></button>`;
  }).join('');
  const n = Object.keys(ssEdit).filter(ssDirty).length, btn = document.getElementById('ss-save');
  btn.disabled = !n; btn.textContent = n ? `${n}대 저장` : '저장';
}
const ssGuess = r => { if (r.cat || !r.desc) return ''; const g = sbGuess(r.desc); return g.key === 'etc' ? g.cat : SP_PARTS.find(p => p.key === g.key).label; };   // 구분을 비웠을 때 들어갈 것
const ssHint = r => { const g = ssGuess(r); return g && `${g} (자동)`; };
function ssRender() {
  const a = ssAsset(ssId);
  if (!a) return;
  const lock = ssLock(a);
  document.getElementById('ss-head').innerHTML = `<b>${FS.esc(ssName(a))}</b> ${FS.esc([a.work_name, a.hostname !== a.work_name && a.hostname].filter(Boolean).join(' · '))}${lock ? `<span class="sb-flag">${lock}</span>` : ''}`;
  document.getElementById('ss-table').innerHTML = `<thead><tr><th></th>${SS_COLS.map(c => `<th style="min-width:${c[2]}px">${c[1]}</th>`).join('')}</tr></thead><tbody>${ssRows.map((r, i) =>
    `<tr${r.off ? ' class="ss-off"' : ''}><td class="gr-no">${i + 1}</td>${SS_COLS.map(([k, l], c) => `<td><input type="text" class="form-input${r.src && r[k] !== (k === 'qty' ? String(r.src.row.qty || '') : r.src[k]) || (!r.src && r[k]) ? ' gr-new' : ''}" data-ce="${i}-${c}" aria-label="${i + 1}번째 줄 ${l}" value="${FS.esc(r[k])}"${
      k === 'cat' ? ` list="ss-cats" placeholder="${FS.esc(ssHint(r))}"` : k === 'qty' ? ' inputmode="numeric"' : k === 'pn' ? ' data-ime="sn"' : ''}${lock ? ' readonly' : ''} autocomplete="off" spellcheck="false" oninput="ssSet(this,${i},${c})"></td>`).join('')}</tr>`).join('')}</tbody>`;
  document.getElementById('ss-add').style.display = lock ? 'none' : '';
  document.getElementById('ss-copy').style.display = ssServers().length > 1 ? '' : 'none';
  ssMem(); ssList();
}
function ssMem() {   // 메모리 합계 (컨사인먼트 포함)
  const a = ssAsset(ssId), m = igMemSum({ ...a, spec: ssSpec(ssRows.filter(r => !r.off)) });
  document.getElementById('ss-mem').textContent = igMemText(m) ? `메모리 합계 ${igMemText(m)}` : '';
}
function ssSet(el, i, c) {
  ssE.touch(i, c);
  const r = ssRows[i], k = SS_COLS[c][0];
  r[k] = el.value.trim();
  el.classList.add('gr-new');
  if (k === 'desc') { const cat = document.querySelector(`#ss-wrap [data-ce="${i}-3"]`); if (cat) cat.placeholder = ssHint(r); }
  ssMem(); ssList();
}

// ── 이 스펙을 다른 서버에도 넣기 ── 고른 서버의 표를 이 표의 내용으로 바꿈. 저장은 스펙 표의 [저장]에서 한 번에
// 컨사인먼트는 서버마다 설치 완료 때 따로 반영되므로 빼고, 설치 때 교체된 출하 부품은 교체 전으로
let ssCpOn = new Set();
const ssCpRows = () => ssRows.filter(r => (r.pn || r.desc || r.qty || r.cat) && !ssMark(r)).map(r => {
  const row = r.src && { ...r.src.row };
  if (row) { delete row.removed; delete row.upOff; }
  return { ...ssBlank(), pn: r.pn, desc: r.desc, qty: r.qty, cat: r.cat, src: row ? { ...r.src, row } : null };
});
const ssCpList = () => ssServers().filter(a => a.id !== ssId);
const ssCpCount = a => ssEdit[a.id] ? ssEdit[a.id].rows.filter(r => (r.pn || r.desc) && !r.off).length : ssCount(spOf(a));
function ssCpOpen() {
  if (FS.pcOnly('스펙 넣기')) return;
  const rows = ssCpRows(), bad = ssRows.findIndex(r => !ssMark(r) && ((r.qty && !spQty(r.qty)) || (!r.pn && !r.desc && (r.qty || r.cat))));
  if (!rows.some(r => r.pn || r.desc)) { Toast.info('이 서버의 스펙이 비어 있습니다 — 먼저 부품을 넣으세요'); return; }
  if (bad >= 0) { ssE.focus(bad, 1); Toast.error(`${bad + 1}번째 줄의 P/N·설명과 수량을 먼저 확인하세요`); return; }   // 잘못된 줄이 여러 서버로 퍼지지 않게
  ssCpOn = new Set();
  const a = ssAsset(ssId);
  document.getElementById('sc-sum').textContent = `${ssName(a)}의 부품 ${rows.length}줄을 고른 서버에 그대로 넣습니다`;
  ssCpRender();
  document.getElementById('sc-modal').style.display = 'flex';
}
function ssCpClose() { document.getElementById('sc-modal').style.display = 'none'; ssCpOn = new Set(); }
function ssCpRender() {
  const groups = allProjects.find(p => p.id === ssPid)?.groups || {};
  let last = null;
  document.getElementById('sc-list').innerHTML = ssCpList().map(a => {
    const g = igOf(a) ? a.group_id : '', head = Object.keys(groups).length && g !== last ? `<div class="ss-g">${FS.esc(g ? igLabel(groups[g]) : '지역 없음')}</div>` : '';
    last = g;
    const lock = ssLock(a), n = ssCpCount(a);
    return `${head}<label class="sc-row${lock ? ' off' : ''}"><input type="checkbox" data-sc="${a.id}"${ssCpOn.has(a.id) ? ' checked' : ''}${lock ? ' disabled' : ''} onchange="ssCpPick('${a.id}', this.checked)">
      <span><b>${FS.esc(ssName(a))}</b><small>${FS.esc([a.work_name || a.hostname, a.model].filter(Boolean).join(' · '))}</small></span>
      <span class="sc-st">${lock ? '설치 완료' : n ? `부품 ${n}줄 (덮어씀)` : '스펙 없음'}</span></label>`;
  }).join('');
  ssCpBtn();
}
function ssCpBtn() {
  const btn = document.getElementById('sc-ok'), n = ssCpOn.size;
  btn.disabled = !n; btn.textContent = n ? `${n}대에 넣기` : '넣기';
}
function ssCpPick(id, on) { ssCpOn[on ? 'add' : 'delete'](id); ssCpBtn(); }
function ssCpEmpty() {   // 스펙 없는 서버 모두 (이미 고른 것은 그대로)
  const list = ssCpList().filter(a => !ssLock(a) && !ssCpCount(a));
  if (!list.length) { Toast.info('스펙이 없는 서버가 없습니다'); return; }
  list.forEach(a => ssCpOn.add(a.id));
  ssCpRender();
}
function ssCpNone() { ssCpOn = new Set(); ssCpRender(); }
function ssCpApply() {
  if (FS.pcOnly('스펙 넣기') || !ssPid) return;
  let n = 0, gone = 0;
  ssCpOn.forEach(id => {
    const a = ssAsset(id);
    if (!a || a.project_id !== ssPid || id === ssId || ssLock(a)) { gone++; return; }   // 고르는 사이 바뀜
    const e = ssStart(a);
    e.undo.push(e.rows.map(r => ({ ...r })));   // 그 서버를 열고 Ctrl+Z로 되돌릴 수 있게
    if (e.undo.length > 50) e.undo.shift();
    e.rows = ssCpRows();
    n++;
  });
  ssCpClose();
  ssList();
  if (n) Toast.success(`서버 ${n}대에 넣었습니다 — 아래 [저장]을 눌러야 저장됩니다`, 5000);
  if (gone) Toast.warn(`그사이 삭제·이동되었거나 설치 완료된 서버 ${gone}대에는 넣지 않았습니다`, 6000);
}

async function ssSave() {
  const check = () => !FS.pcOnly('스펙 저장') && !!ssPid;
  if (!check()) return;
  const ids = Object.keys(ssEdit).filter(ssDirty);
  for (const id of ids) {   // 문제가 있으면 그 서버의 그 칸으로
    const rows = ssEdit[id].rows, go = (i, c, m) => { if (ssId !== id) ssPick(id); ssE.focus(i, c); Toast.error(m, 5000); };
    const q = rows.findIndex(r => r.qty && !spQty(r.qty)), d = rows.findIndex(r => !r.pn && !r.desc && (r.qty || r.cat));
    if (q >= 0) { go(q, 2, `${q + 1}번째 줄의 수량은 1 이상의 정수로 입력하세요`); return; }
    if (d >= 0) { go(d, 1, `${d + 1}번째 줄에 P/N이나 설명을 입력하세요`); return; }
  }
  // 내가 고친 부품 종류만 씀. 그 종류가 그사이 다른 곳에서 바뀌었으면 물어봄
  const eq = (x, y) => JSON.stringify(x || []) === JSON.stringify(y || []);
  const plan = () => ids.map(id => {
    const a = ssAsset(id), e = ssEdit[id];
    if (!a || a.project_id !== ssPid || ssLock(a)) return { gone: true };
    const now = spOf(a), mine = ssSpec(e.rows), keys = SP_PARTS.map(p => p.key).filter(k => !eq(e.from[k], mine[k]) && !eq(now[k], mine[k]));
    const spec = { ...now };
    keys.forEach(k => { if (mine[k]) spec[k] = mine[k]; else delete spec[k]; });
    return { a, spec, keys, sn: keys.length && e.sn !== ssSn(a) ? e.sn || '(S/N 없음)' : '', lost: keys.filter(k => !eq(e.base[k], now[k])).map(k => [k, now[k]]) };
  });
  let list = plan(), asked = '';
  for (;;) {
    const clash = list.filter(x => x.a && (x.lost.length || x.sn)), sig = JSON.stringify(clash.map(x => [x.a.id, x.lost, x.sn && ssSn(x.a)]));
    if (!clash.length || sig === asked) break;   // 묻는 사이 또 바뀌었으면 다시 물음
    asked = sig;
    if (!await Dialog.confirm(`이 창을 연 뒤 다른 곳에서 같은 부품이나 S/N이 바뀐 서버가 있습니다.\n${clash.slice(0, 5).map(x => `${ssName(x.a)}: ${[x.sn && `S/N (전: ${x.sn})`, ...x.lost.map(([k]) => SP_PARTS.find(p => p.key === k).label)].filter(Boolean).join(', ')}`).join('\n')}\n\n이 표의 내용으로 덮어쓸까요?`)) return;
    if (!check()) return;
    list = plan();
  }
  const gone = list.filter(x => x.gone), done = list.filter(x => x.a && x.keys.length);
  done.forEach(({ a, spec, keys }) => FS.updateNow('assets', a.id, spPatch(a, spec, keys)));
  if (done.length) FS.audit('수정', '장비', '', `스펙 표 ${done.length}대`, done.map(x => x.a.serial || x.a.hostname).join(', '));
  const lost = done.filter(({ a, spec }) => icPlan({ ...a, spec }).text.some(t => t.includes('확인 필요'))).map(x => ssName(x.a));   // 컨사인먼트가 교체할 부품이 없어짐
  ssClose(true);
  renderAssets();
  if (done.length) Toast.success(`서버 ${done.length}대의 스펙을 저장했습니다`);
  if (gone.length) Toast.warn(`그사이 삭제·이동되었거나 설치 완료된 서버 ${gone.length}대는 저장하지 않았습니다`, 6000);
  if (lost.length) Toast.warn(`컨사인먼트가 교체할 부품이 스펙에 없습니다: ${lost.join(', ')} — 장비 수정에서 교체할 부품을 다시 고르세요`, 7000);
}
