// 납품확인서 — 품목 표 붙여넣기 (엑셀·견적서 표 → 품목 행)
// pages/delivery.html의 일부를 기능별로 나눈 파일. 화면 조각 스크립트와 같은 전역 스코프에서 실행되고,
// 조각의 <script> 보다 먼저 불러온다(loadPage). 불러올 때는 선언만 하고, 조각의 변수는 함수 안에서만 쓴다.
// 함수 이름은 다른 화면과 겹치지 않게(페이지 접두어) — 화면을 다시 열 때 복원 대상(_pageGlobals)이 아님

// ── 품목 표 붙여넣기 (PC): 엑셀·공급사 견적서에서 복사한 표(탭 구분)를 한 번에 품목 행으로 ──
// 첫 줄이 머리글이면 열 이름으로 자동 지정, 아니면 화면 순서(품목명·P/N·분류·수량·단위·비고). 열마다 바꿀 수 있음
const DN_PASTE_FIELDS = [['description', '품목명'], ['pn', 'P/N'], ['model', '분류'], ['qty', '수량'], ['unit', '단위'], ['note', '비고'], ['', '사용 안 함']];
const DN_PASTE_HEADER = [
  ['description', /^(품목\s*명?|품명|제품\s*명|description|desc\.?|item(\s*name)?|모델\s*명|model\s*name)$/i],
  ['pn', /^(p\s*\/?\s*n|part\s*(no\.?|number|#)|부품\s*번호|fru(\s*(no\.?|#))?)$/i],
  ['model', /^(분류|구분|category|type|규격|모델\s*\/\s*규격)$/i],
  ['qty', /^(수량|qty\.?|quantity|q'?ty)$/i],
  ['unit', /^(단위|unit|uom)$/i],
  ['note', /^(비고|메모|note|remarks?|comments?)$/i],
];
let dnPasteRows = [], dnPasteMap = [];
let dnPasteHeaderForce = null;   // null = 자동 판정, true/false = '첫 줄은 머리글' 직접 지정
// 분류 열이 없을 때 품목명·P/N의 단어로 분류 추정 (못 찾으면 기존 기본값 Server). 화면에서 바꿀 수 있음
const DN_MODEL_GUESS = [['NVMe', /nvme/i], ['SSD', /ssd/i], ['HDD', /hdd|\bsas\b.*\btb\b|7\.?2k|10k\s*rpm/i], ['Memory', /ddr\d|dimm|memory|메모리/i],
  ['GPU', /gpu|\b[ahlb]\d{2,3}\b|tesla|rtx/i], ['NIC', /\bnic\b|ethernet|connectx|infiniband|\bhca\b|qsfp|\bsfp/i], ['RAID', /raid|perc|megaraid|\bhba\b/i],
  ['PSU', /\bpsu\b|power\s*supply|파워/i], ['Cable', /cable|케이블|\bdac\b|\baoc\b/i], ['Rack', /\brack\b|\brail|랙/i], ['Switch', /switch|스위치/i], ['Storage', /storage|스토리지|\bnas\b|\bsan\b/i],
  ['Software', /license|라이선스|software|s\/w/i]];
function dnGuessModel(text) { return (DN_MODEL_GUESS.find(([, re]) => re.test(text)) || ['Server'])[0]; }

// 엑셀 클립보드 형식: 탭으로 칸, 줄바꿈으로 행. 칸 안의 줄바꿈은 따옴표로 감싸짐
function dnParseTsv(text) {
  text = String(text || '').replace(/^﻿/, '');
  const rows = [];
  let row = [], field = '', q = false;
  const endRow = () => { row.push(field); if (row.some(v => v.trim())) rows.push(row.map(v => v.trim())); row = []; field = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"' && field === '') q = true;
    else if (c === '\t') { row.push(field); field = ''; }
    else if (c === '\r') { if (text[i + 1] === '\n') i++; endRow(); }
    else if (c === '\n') endRow();
    else field += c;
  }
  if (field || row.length) endRow();
  return rows;
}
// 표처럼 보이는지 (여러 칸 또는 여러 줄)
function dnLooksLikeTable(text) { return /\t/.test(text) || /\n\s*\S/.test(String(text).trim()); }

function dnOpenPaste(text = '') {
  dnPasteHeaderForce = null;
  document.getElementById('dn-paste-text').value = text;
  document.getElementById('dn-paste-modal').style.display = 'flex';
  dnPasteParse();
  if (!text) document.getElementById('dn-paste-text').focus();
}
function dnClosePaste() {
  document.getElementById('dn-paste-modal').style.display = 'none';
  dnPasteRows = []; dnPasteMap = [];
}
function dnPasteParse() {
  const rows = dnParseTsv(document.getElementById('dn-paste-text').value);
  const cols = Math.max(0, ...rows.map(r => r.length));
  // 머리글 판정: 첫 줄 칸 중 두 개 이상이 열 이름과 맞으면 머리글로 보고 제외
  const guess = h => (DN_PASTE_HEADER.find(([, re]) => re.test(h)) || [''])[0];
  const head = rows[0] ? rows[0].map(guess) : [];
  // 서로 다른 열 이름 두 개 이상이 정확히 맞아야 머리글 (품목 행을 머리글로 잘못 보고 버리지 않도록). 직접 바꿀 수 있음
  const auto = new Set(head.filter(Boolean)).size >= 2;
  const hasHeader = dnPasteHeaderForce === null ? auto : dnPasteHeaderForce;
  const hdrBox = document.getElementById('dn-paste-hdr');
  if (hdrBox) { hdrBox.checked = hasHeader; hdrBox.disabled = !rows.length; }
  dnPasteRows = hasHeader ? rows.slice(1) : rows;
  const order = ['description', 'pn', 'model', 'qty', 'unit', 'note'];
  dnPasteMap = [...Array(cols)].map((_, i) => hasHeader && auto ? (head[i] || '') : (order[i] || ''));
  // 같은 항목이 두 열에 지정되면 뒤의 것은 '사용 안 함'
  const used = new Set();
  dnPasteMap = dnPasteMap.map(f => (f && used.has(f)) ? '' : (used.add(f), f));
  document.getElementById('dn-paste-headnote').textContent = rows.length
    ? (hasHeader ? '첫 줄을 머리글로 보고 열을 맞췄습니다' : '머리글이 없어 화면 순서(품목명·P/N·분류·수량·단위·비고)로 맞췄습니다') + ' — 열 위의 선택으로 바꿀 수 있습니다'
    : '';
  dnPasteRender();
}
function dnPasteItems() {
  const unitOf = v => UNIT_OPTIONS.find(u => u.toLowerCase() === String(v).trim().toLowerCase());
  const modelOf = v => MODEL_OPTIONS.find(m => m.toLowerCase() === String(v).trim().toLowerCase()) || String(v).trim();
  return dnPasteRows.map(r => {
    const o = { description: '', pn: '', model: '', qty: 1, unit: 'EA', note: '', asset_ids: [] };
    const extra = [];
    dnPasteMap.forEach((f, i) => {
      const v = (r[i] || '').replace(/\s*[\r\n]+\s*/g, ' ').trim();   // 칸 안 줄바꿈은 공백으로 (입력칸은 한 줄)
      if (!f || !v) return;
      if (f === 'qty') {
        // 정수(쉼표 허용)만 수량으로. 2x8·1.5 같은 값은 바꾸지 않고 비고에 남김
        if (/^\d{1,3}(,\d{3})+$|^\d+$/.test(v) && parseInt(v.replace(/,/g, ''), 10) > 0) o.qty = parseInt(v.replace(/,/g, ''), 10);
        else extra.push('수량 ' + v);
      } else if (f === 'unit') {
        if (unitOf(v)) o.unit = unitOf(v); else extra.push('단위 ' + v);   // 목록에 없는 단위는 비고로
      } else if (f === 'model') o.model = modelOf(v);
      else o[f] = o[f] ? o[f] + ' ' + v : v;
    });
    if (extra.length) o.note = [o.note, ...extra].filter(Boolean).join(' · ');
    if (!o.model) o.model = dnGuessModel(o.description + ' ' + o.pn);
    return o;
  }).filter(o => o.description || o.pn || o.note);
}
function dnPasteRender() {
  const box = document.getElementById('dn-paste-preview');
  const btn = document.getElementById('dn-paste-apply');
  if (!dnPasteRows.length) { box.innerHTML = ''; btn.disabled = true; btn.textContent = '추가'; return; }
  const sel = i => `<select onchange="dnPasteMap[${i}]=this.value;dnPasteRender()" aria-label="${i + 1}번째 열">${
    DN_PASTE_FIELDS.map(([v, l]) => `<option value="${v}"${dnPasteMap[i] === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  const shown = dnPasteRows.slice(0, 30);
  box.innerHTML = `<table class="dn-paste-table"><thead><tr>${dnPasteMap.map((_, i) => `<th>${sel(i)}</th>`).join('')}</tr></thead>
    <tbody>${shown.map(r => `<tr>${dnPasteMap.map((f, i) => `<td class="${f ? '' : 'off'}">${FS.esc(r[i] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>
    ${dnPasteRows.length > shown.length ? `<div class="dn-paste-more">… 외 ${dnPasteRows.length - shown.length}행</div>` : ''}`;
  const n = dnPasteItems().length;
  const noDesc = !dnPasteMap.includes('description');
  btn.disabled = !n;
  btn.textContent = n ? `${n}행 추가` : '추가할 행 없음';
  document.getElementById('dn-paste-warn').textContent = noDesc ? '품목명 열이 지정되지 않았습니다 — 인쇄 양식에 품목명이 비게 됩니다' : '';
}
function dnApplyPaste() {
  const items = dnPasteItems();
  if (!items.length) return;
  // 아무것도 안 쓴 기본 빈 행은 지우고 붙여 넣은 행을 뒤에 추가 (장비를 연결한 행은 글자가 없어도 남김)
  document.querySelectorAll('#item-tbody tr').forEach(tr => {
    if (dnRowBlank(tr)) tr.remove();
  });
  items.forEach(addItemRow);
  document.querySelectorAll('#item-tbody tr').forEach((tr, i) => { tr.cells[0].textContent = i + 1; });
  dnDirty = true;
  dnClosePaste();
  Toast.success(`품목 ${items.length}행을 추가했습니다 — 확인 후 저장하세요`);
}
// 품목명 칸에 여러 칸·여러 줄을 붙여 넣으면 표 붙여넣기 창으로
// (이 파일은 처음 열 때 한 번만 실행되어 등록이 유지됨. 혹시 다시 실행돼도 중복되지 않도록 이전 핸들러를 떼고 등록)
if (window._dnPasteHandler) document.removeEventListener('paste', window._dnPasteHandler);
window._dnPasteHandler = e => {
  const t = e.target;
  if (!t || !t.classList || !t.classList.contains('it-desc') || !t.closest('#item-tbody')) return;
  const text = e.clipboardData && e.clipboardData.getData('text/plain');
  if (!text || !dnLooksLikeTable(text)) return;
  e.preventDefault();
  dnOpenPaste(text);
};
document.addEventListener('paste', window._dnPasteHandler);
