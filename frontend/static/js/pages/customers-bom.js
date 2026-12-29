// 장비·고객사 — 스펙 표(P/N·설명·수량) 붙여넣기 → 장비 등록 창의 하드웨어 구성
// 선언만 하는 파일 (CLAUDE.md §7.1). customers-spec.js(SP_PARTS·spForm)를 함수 안에서 씀. 접두어 sb
//
// 받는 모양: 메일·엑셀의 표 '파트 | 설명 | 수량'. 중간의 '1 | 업무명 | 2대' 줄은 그룹 제목(그 아래가 그 그룹의 서버 1대 기준 스펙).
// 표가 아닌 글은 줄마다 P/N·수량을 추정하고, 확실하지 않은 줄은 '확인'으로 표시

const SB_HEADER = [
  ['pn', /^(파트(\s*(넘버|번호))?|부품\s*번호|p\s*\/?\s*n|part(\s*(no\.?|number|#))?)$/i],
  ['desc', /^(설명|품명|품목\s*명?|파트\s*설명|(part\s*)?desc(ription)?\.?)$/i],
  ['qty', /^(수량|(installed\s*)?qty\.?|quantity|q'?ty)$/i],
  ['type', /^commodity\s*type$/i],   // 레노버 부품 엑셀 (customers-lenovo.js)
  ['cat', /^(구분|부품\s*종류)$/],
];
// 설명 → 부품 종류 [key, 구분(기타 부품만), 패턴]. 앞의 것부터 — 'Riser Slot'의 x8·'RAID … 케이블'처럼 겹치는 말은 좁은 것 먼저
const SB_GUESS = [
  ['etc', '메인보드', /\b(processor|system|mother)\s*board\b/i], ['etc', 'CMA', /\bCMA\s+for\b|cable\s*management/i], ['etc', '케이블', /\bcable,?\s*internal\b/i],
  ['etc', '더미', /\bdummy\b/i],   // 'Memory Dummy'·'CPU Dummy'가 메모리·CPU로 잡히지 않게
  ['etc', 'Riser', /\briser\b/i], ['etc', 'Heatsink', /heat\s*sink/i], ['etc', 'Chassis', /\bchassis\b/i],
  ['etc', 'Backplane', /back\s*plane/i], ['etc', 'SSD Tray', /\b(tray|blank|filler)\b/i], ['etc', 'OCP Cable kit', /\bocp\b.*\bcable/i],
  ['power_cable', '', /(power|line|jumper)\s*(cord|cable)|\bc1[39]\b.*\bc(14|20)\b|전원\s*케이블/i],
  ['psu', '', /power\s*supply|\bpsu\b/i], ['etc', 'Fan Module', /\bfans?\b/i], ['rail', '', /\brails?\b|레일/i],
  ['etc', 'XCC Premier', /\bxcc\d?\b|xclarity/i], ['etc', '케이블', /\bcables?\b|케이블/i], ['etc', 'Transceiver', /transceiver/i],
  ['cpu', '', /\bprocessor\b|\bxeon\b|\bepyc\b|\bcpu\b/i], ['memory', '', /dimm\b|ddr\d|memory|메모리/i],
  ['hba', '', /\bhba\b|host\s*bus\s*adapter|fibre\s*channel|\bfc\s*\d+g/i],
  ['raid_ctrl', '', /\braid\b|megaraid|\bperc\b/i],
  ['nic', '', /ethernet|infiniband|connectx|\bnic\b|\d+\s*gbe\b|sfp/i],
  ['gpu', '', /\bgpu\b|nvidia|accelerator/i], ['disks', '', /\bssd\b|\bhdd\b|nvme|hard\s*drive/i],
];
let sbGroups = [];   // [{ name, count, items:[{on,key,cat,pn,desc,qty,flag}] }]
let sbCur = 0;       // 고른 그룹
let sbMap = null;    // { pn, desc, qty } 열 번호 (null = 자동)
let sbRows = [];     // 표로 읽은 칸들

function sbGuess(desc) {
  const g = SB_GUESS.find(([, , re]) => re.test(desc));
  if (!g) return { key: 'etc', cat: '기타', sure: false };
  if (g[1] === 'Riser') { const m = desc.match(/slot\s*(\d+)/i); return { key: 'etc', cat: m ? `Riser Slot ${m[1]}` : 'Riser', sure: true }; }
  return { key: g[0], cat: g[1], sure: true };
}
const sbCell = v => String(v ?? '').replace(/[\s ​]+/g, ' ').trim();

// 메일·엑셀의 표(HTML) → 탭 구분 글자. 표가 없으면 ''. 화면에 넣지 않고 글자만 읽음
// 세로로 병합된 칸은 아래 줄에도 자리를 잡음 (repeatRows면 같은 글자를 채움 — 서버 목록의 병합된 업무명 등)
function sbHtmlToTsv(html, repeatRows = false) {
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  const lines = [], held = new Map();   // table → { 열: { left, text } }
  [...doc.querySelectorAll('tr')].filter(tr => !tr.querySelector('table')).forEach(tr => {
    const table = tr.closest('table');
    if (!held.has(table)) held.set(table, {});
    const hold = held.get(table), row = [];
    const fill = () => { while (hold[row.length] && hold[row.length].left > 0) { const h = hold[row.length]; h.left--; row.push(h.text); } };
    [...tr.children].filter(c => /^T[DH]$/.test(c.tagName)).forEach(c => {
      fill();
      const text = sbCell(c.textContent), down = Math.min(500, c.rowSpan || 1) - 1;
      for (let i = 0; i < Math.min(50, Math.max(1, c.colSpan || 1)); i++) {
        if (down > 0) hold[row.length] = { left: down, text: repeatRows && !i ? text : '' };
        row.push(i ? '' : text);
      }
    });
    fill();
    lines.push(row.join('\t'));
  });
  return lines.filter(l => l.trim()).join('\n');
}
// 엑셀 글자(탭 구분, 칸 안 줄바꿈은 따옴표) → 칸
function sbTsv(text, keepBlank) {
  const rows = [[]]; let f = '', q = false;
  const cell = () => { rows[rows.length - 1].push(sbCell(f)); f = ''; };
  const t = String(text).replace(/\r\n?/g, '\n');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c !== '"') f += c; else if (t[i + 1] === '"') { f += '"'; i++; } else q = false; }
    else if (c === '"' && !f && sbQuoted(t, i)) q = true;
    else if (c === '\t') cell();
    else if (c === '\n') { cell(); rows.push([]); }
    else f += c;
  }
  cell();
  return keepBlank ? rows : rows.filter(r => r.some(Boolean));
}
// 칸 전체를 감싼 따옴표인지 (닫는 따옴표 뒤가 탭·줄 끝). 아니면 인치 표시 같은 글자로 봄
function sbQuoted(t, i) { return /^"(?:[^"]|"")*"(?=\t|\n|$)/.test(t.slice(i)); }

function sbHeadOf(row) { return row.map(c => (SB_HEADER.find(([, re]) => re.test(c)) || [''])[0]); }
const sbIsHead = row => new Set(sbHeadOf(row).filter(Boolean)).size >= 2;
// 열 찾기: 머리글이 있으면 그것, 없으면 내용으로 (수량 = 거의 정수인 마지막 열, 설명 = 가장 긴 열, P/N = 나머지 중 띄어쓰기 없는 열)
function sbAutoMap(rows) {
  const head = rows.find(sbIsHead);
  if (head) { const h = sbHeadOf(head); return { pn: h.indexOf('pn'), desc: h.indexOf('desc'), qty: h.indexOf('qty'), cat: h.indexOf('cat'), type: h.indexOf('type') }; }
  const n = Math.max(0, ...rows.map(r => r.length)), cols = [...Array(n).keys()];
  const share = (i, f) => rows.filter(r => f(r[i] || '')).length / rows.length;
  const len = i => rows.reduce((s, r) => s + (r[i] || '').length, 0);
  const qty = [...cols].reverse().find(i => share(i, v => /^\d{1,4}\s*(ea|개|대|pcs)?$/i.test(v)) >= 0.6) ?? -1;
  const desc = cols.filter(i => i !== qty).sort((a, b) => len(b) - len(a))[0] ?? -1;
  const pn = cols.find(i => i !== qty && i !== desc && share(i, v => /^[A-Z0-9][A-Z0-9-]{3,19}$/i.test(v)) >= 0.5) ?? -1;
  return { pn, desc, qty, cat: -1 };
}
// 구분 칸에 적은 것이 있으면 그대로 (부품 종류 이름이면 그 종류, 아니면 기타 부품의 구분), 없으면 설명으로 추정
function sbKind(cat, desc) {
  if (!cat) return sbGuess(desc);
  const n = v => String(v).replace(/\s+/g, '').toLowerCase(), p = SP_PARTS.find(x => !x.cat && n(x.label) === n(cat));
  return p ? { key: p.key, cat: '', sure: true } : { key: 'etc', cat, sure: true };
}
function sbItem(pn, desc, qtyText, unsure, cat) {
  const g = sbKind(cat, desc), qty = spQty(qtyText);
  const flag = [!qty ? (qtyText ? `수량 '${qtyText}'` : '수량 없음') : unsure ? '수량·P/N' : '', !g.sure && '구분'].filter(Boolean).join(' · ');
  return { on: true, key: g.key, cat: g.cat, pn, desc, qty, noQty: !qty && !qtyText, rawQty: qtyText || '', rawCat: cat || '', flag: flag && flag + ' 확인' };
}
function sbFromRows(rows, map) {
  const groups = []; const skipped = [], known = map.type >= 0 ? lvKnown() : null;
  const cur = () => groups[groups.length - 1] || (groups.push({ name: '', count: null, items: [] }), groups[0]);
  const headAt = rows.findIndex(sbIsHead);
  rows.forEach((r, i) => {
    if (sbIsHead(r)) return;
    if (i < headAt) { skipped.push(r.filter(Boolean).join(' ')); return; }   // 머리글 위의 메일 제목 등
    const at = k => map[k] >= 0 ? (r[map[k]] || '') : '';
    const pn = at('pn'), desc = at('desc'), q = at('qty');
    // 그룹 제목: 수량이 'N대'이거나, 파트 칸이 1~3자리 번호뿐인 줄 ('대'를 빠뜨려도). 레노버 표에는 없음
    const cnt = q.match(/^(\d{1,4})\s*대$/), no = (pn.match(/^(\d{1,3})\.?$/) || [])[1];
    if (!known && (cnt || (no && desc && /^\d{0,4}$/.test(q)))) {
      const g = { name: [pn.replace(/\.$/, ''), desc].filter(Boolean).join('. '), count: cnt ? +cnt[1] : spQty(q), items: [] };
      groups.push(g);
      return;
    }
    if (known && q === '0') return;   // 레노버 표에서 달려 있지 않은 부품
    if (!pn && !desc) { skipped.push(r.filter(Boolean).join(' ')); return; }
    const it = sbItem(pn, desc, q, false, at('cat'));
    if (known) { const w = lvPick({ pn, desc, type: at('type') }, known); Object.assign(it, { on: w.on, key: w.key, cat: w.cat, desc: w.desc, flag: [w.flag, !it.qty && '수량 확인'].filter(Boolean).join(' · ') }); }
    cur().items.push(it);
  });
  return { groups: groups.filter(g => g.items.length), skipped };
}
// 표가 아닌 글: 줄마다 추정. P/N·수량·부품 이름이 모두 안 보이는 줄(인사말 등)은 넣지 않고 알림
function sbFromText(text) {
  const groups = [], skipped = [];
  String(text).split(/\r?\n/).map(sbLine => sbLine.replace(/^\s*[-•·*▪]\s+/, '').trim()).filter(Boolean).forEach(line => {
    const g = line.match(/^(?:(\d{1,2})\s*[.)]?\s+|(\d{1,2})[.)])?(.+?)\s*\(?\s*(\d{1,4})\s*대\s*\)?$/);
    if (g) { groups.push({ name: [g[1] || g[2], sbCell(g[3])].filter(Boolean).join('. '), count: +g[4], items: [] }); return; }
    let t = sbCell(line), pn = '', qty = '', unsure = true;
    const p = t.match(/^([A-Z0-9][A-Z0-9-]{3,19})\s+(?=\S)/);
    // '32GB'·'800W'·'DDR5-4800' 같은 사양 글자는 P/N이 아님
    if (p && /\d/.test(p[1]) && !/^[\d.]+(GB|TB|MB|GBE|GHZ|MHZ|KW|W|V|U|C|CORE)$|^(DDR|PC)\d/.test(p[1])) { pn = p[1]; t = t.slice(p[0].length); }
    let m = t.match(/^(.*\S)\s*(?:\s[x×*]|[×*])\s*(\d{1,4})\s*(?:ea|개|pcs)?$/i) || t.match(/^(.*\S)\s+(\d{1,4})\s*(?:ea|개|pcs)$/i);
    if (m) { unsure = pn.length < 7; t = m[1]; qty = m[2]; }
    else if (!/slot\s*\d+$/i.test(t) && (m = t.match(/^(.*\S)\s+(\d{1,4})$/))) { t = m[1]; qty = m[2]; }   // 끝의 숫자만: 확인 필요
    if (!pn && !qty && !sbGuess(t).sure) { skipped.push(line); return; }
    if (!groups.length) groups.push({ name: '', count: null, items: [] });
    const it = sbItem(pn, t.replace(/[\s,:-]+$/, ''), qty, unsure);
    if (!pn && !qty) it.on = false;   // 부품 이름만 보이는 줄: 보여 주되 직접 켜고 수량을 적어야 들어감
    groups[groups.length - 1].items.push(it);
  });
  return { groups: groups.filter(g => g.items.length), skipped };
}

// ── 창 ──
function sbOpen() {
  if (FS.pcOnly('부품 표 붙여넣기')) return;
  spFormSync();   // 장비 창에 입력 중인 값 기준으로 '바뀌는 줄' 안내·적용
  const ta = document.getElementById('sb-text');
  ta.value = '';
  ta.onpaste = e => {   // 메일·엑셀 표는 HTML로 읽어야 칸이 정확함
    const tsv = sbHtmlToTsv(e.clipboardData ? e.clipboardData.getData('text/html') : '');
    if (!tsv || !tsv.includes('\t')) return;
    e.preventDefault();
    ta.value = tsv;
    sbParse();
  };
  document.getElementById('sb-modal').style.display = 'flex';
  sbParse();
  ta.focus();
}
function sbClose() {
  document.getElementById('sb-modal').style.display = 'none';
  sbGroups = []; sbRows = []; sbMap = null;
}
function sbParse(map) {
  const text = document.getElementById('sb-text').value;
  const isTable = text.includes('\t');
  sbRows = isTable ? sbTsv(text) : [];
  sbMap = isTable ? (map || sbAutoMap(sbRows)) : null;
  const res = isTable ? sbFromRows(sbRows, sbMap) : sbFromText(text);
  sbGroups = res.groups; sbCur = 0;
  // 분류 없이 옮긴 레노버 부품 목록: 부속은 꺼 둠 (Commodity Type이 있으면 sbFromRows에서 정함)
  if (isTable && !(sbMap.type >= 0)) sbGroups.filter(g => !g.items.some(it => it.rawCat) && lvRaw(g.items)).forEach(g => g.items.forEach(it => { it.on = lvKind('', it.desc).tier === 1; }));
  document.getElementById('sb-note').textContent = !text.trim() ? '' : !sbGroups.length ? '부품 줄을 찾지 못했습니다'
    : (isTable ? '' : '표가 아닌 글이라 줄마다 P/N과 수량을 추정했습니다. ') + '수량은 서버 1대 기준으로 들어갑니다.'
      + (res.skipped.length ? ` 넣지 않은 줄 ${res.skipped.length}개: ${res.skipped.slice(0, 3).join(' / ').slice(0, 160)}` : '');
  sbRenderOpts();
  sbRender();
}
function sbSetCol(k, v) { sbParse({ ...sbMap, [k]: +v }); }
function sbPick(i) { sbCur = +i; sbRender(); }
function sbRenderOpts() {
  const head = sbRows.find(sbIsHead), n = Math.max(0, ...sbRows.map(r => r.length));
  const col = (k, label) => `<label>${label} <select class="form-select" onchange="sbSetCol('${k}', this.value)"><option value="-1">없음</option>${
    [...Array(n).keys()].map(i => `<option value="${i}"${sbMap[k] === i ? ' selected' : ''}>${i + 1}열${head && head[i] ? ' · ' + FS.esc(head[i]) : ''}</option>`).join('')}</select></label>`;
  document.getElementById('sb-opts').innerHTML =
    (sbGroups.length > 1 ? `<label>지역 <select class="form-select" onchange="sbPick(this.value)">${sbGroups.map((g, i) =>
      `<option value="${i}">${FS.esc(g.name || '(제목 없음)')}${g.count ? ` (${g.count}대)` : ''}</option>`).join('')}</select></label>`
      : sbGroups[0]?.name ? `<span><b>${FS.esc(sbGroups[0].name)}</b>${sbGroups[0].count ? ` (${sbGroups[0].count}대)` : ''}</span>` : '') +
    (sbMap ? col('pn', 'P/N') + col('desc', '설명') + col('qty', '수량') : '');
}
function sbSet(i, k, v) {
  const it = sbGroups[sbCur].items[i];
  if (k === 'qty') { it.qty = spQty(v); it.noQty = !String(v).trim(); it.flag = it.qty ? '' : '수량 확인'; }
  else it[k] = v;
  if (k === 'key' || k === 'cat') it.flag = it.qty ? '' : it.flag;
  if (k === 'key' && v === 'etc' && !it.cat) it.cat = '기타';
  setTimeout(() => {   // 다시 그려도 Tab으로 옮긴 칸의 포커스 유지
    const label = document.activeElement?.closest?.('#sb-preview') && document.activeElement.getAttribute('aria-label');
    sbRender();
    if (label) [...document.querySelectorAll('#sb-preview [aria-label]')].find(el => el.getAttribute('aria-label') === label)?.focus();
  }, 0);
}
function sbRender() {
  const items = sbGroups[sbCur]?.items || [];
  const btn = document.getElementById('sb-apply'), warn = document.getElementById('sb-warn');
  document.getElementById('sb-preview').innerHTML = !items.length ? '' : `<table class="sb-table"><thead><tr><th>넣기</th><th>구분</th><th>P/N</th><th>설명</th><th>수량</th><th>확인</th></tr></thead><tbody>${
    items.map((it, i) => `<tr class="${it.on ? '' : 'off'}"><td><input type="checkbox"${it.on ? ' checked' : ''} onchange="sbSet(${i}, 'on', this.checked)" aria-label="${i + 1}번째 줄 넣기"></td>
      <td><div class="sb-sec"><select class="form-select" onchange="sbSet(${i}, 'key', this.value)" aria-label="${i + 1}번째 줄 종류">${SP_PARTS.map(p => `<option value="${p.key}"${p.key === it.key ? ' selected' : ''}>${p.label}</option>`).join('')}</select>${
        it.key === 'etc' ? `<input type="text" class="form-input" list="sp-cats" value="${FS.esc(it.cat)}" onchange="sbSet(${i}, 'cat', this.value)" aria-label="${i + 1}번째 줄 구분">` : ''}</div></td>
      <td class="mono">${FS.esc(it.pn || '-')}</td><td>${FS.esc(it.desc)}</td>
      <td><input type="text" inputmode="numeric" class="form-input sb-q" value="${it.qty || ''}" onchange="sbSet(${i}, 'qty', this.value)" aria-label="${i + 1}번째 줄 수량"></td>
      <td class="sb-flag">${FS.esc(it.flag)}</td></tr>`).join('')}</tbody></table>`;
  const on = items.filter(it => it.on), noQty = on.filter(it => !it.qty && !it.noQty).length;   // 수량을 비운 줄은 비운 채 넣음
  const over = SP_PARTS.filter(p => on.some(it => it.key === p.key) && spClean(spForm)[p.key]).map(p => p.label);
  warn.textContent = [noQty && `수량을 잘못 적은 줄 ${noQty}개 — 고치거나 '넣기'를 끄세요`, over.length && `지금 입력된 ${over.join('·')} 줄은 이 표의 내용으로 바뀝니다`].filter(Boolean).join(' / ');
  btn.disabled = !on.length || !!noQty;
  btn.textContent = on.length ? `${on.length}줄 적용` : '적용';
}
// 미리보기 줄 → 종류별 구성 줄
function sbSpecRows(on) {
  const out = {};
  SP_PARTS.forEach(p => {
    const rows = on.filter(it => it.key === p.key);
    if (!rows.length) return;
    out[p.key] = rows.map(it => {
      if (p.disk && !(it.row && it.rowKey === 'disks')) { const d = spParseDisk(it.desc); return { role: d.role, type: d.type, capacity: d.capacity, model: /^\[| · /.test(it.desc) ? d.model : it.desc, pn: it.pn, qty: it.qty }; }
      if (it.row && it.rowKey === it.key && (!p.cat || it.row.cat === it.cat)) return { ...it.row, qty: it.qty };
      return { ...(p.cat ? { cat: it.cat } : {}), model: it.desc, pn: it.pn, qty: it.qty };
    });
  });
  return out;
}
function sbApply() {
  const on = (sbGroups[sbCur]?.items || []).filter(it => it.on);
  if (!on.length || on.some(it => !it.qty && !it.noQty)) return;
  // 표에 있는 종류만 바꾸고 나머지 종류는 그대로 둠. 열려 있는 장비·그룹 창의 '저장'을 눌러야 저장됨
  Object.assign(spForm, sbSpecRows(on));
  spFormRender();
  sbClose();
  Toast.success(`부품 ${on.length}줄을 넣었습니다 — 확인 후 저장하세요`);
}
