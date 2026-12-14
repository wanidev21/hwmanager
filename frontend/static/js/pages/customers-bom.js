// 장비·고객사 — 스펙 표(P/N·설명·수량) 붙여넣기 → 장비 등록 창의 하드웨어 구성
// 선언만 하는 파일 (CLAUDE.md §7.1). customers-spec.js(SP_PARTS·spForm)를 함수 안에서 씀. 접두어 sb
//
// 받는 모양: 메일·엑셀의 표 '파트 | 설명 | 수량'. 중간의 '1 | 업무명 | 2대' 줄은 그룹 제목(그 아래가 그 그룹의 서버 1대 기준 스펙).
// 표가 아닌 글은 줄마다 P/N·수량을 추정하고, 확실하지 않은 줄은 '확인'으로 표시

const SB_HEADER = [
  ['pn', /^(파트(\s*(넘버|번호))?|부품\s*번호|p\s*\/?\s*n|part(\s*(no\.?|number|#))?)$/i],
  ['desc', /^(설명|품명|품목\s*명?|파트\s*설명|(part\s*)?desc(ription)?\.?)$/i],
  ['qty', /^(수량|qty\.?|quantity|q'?ty)$/i],
];
// 그룹 제목 줄에만 적는 칸 (엑셀 템플릿의 오른쪽 열, 모두 선택)
const SB_EXTRA = [['batch', /^차수$/], ['site', /^지역$/], ['contact', /^(고객\s*)?담당자?$/], ['phone', /^(연락처|전화(번호)?)$/],
  ['install_date', /^설치\s*(예정)?\s*일$/], ['memo', /^(메모|비고)$/]];
function sbDate(v) {   // '2027-01-15' · '2027.1.15' · '2027/1/15' → YYYY-MM-DD, 아니면 ''
  const m = String(v).match(/^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})\.?$/);
  if (!m) return '';
  const s = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, d = new Date(s + 'T00:00:00');
  return !isNaN(d) && FS.localDate(d) === s ? s : '';
}
// 설명 → 부품 종류 [key, 구분(기타 부품만), 패턴]. 앞의 것부터 — 'Riser Slot'의 x8·'RAID … 케이블'처럼 겹치는 말은 좁은 것 먼저
const SB_GUESS = [
  ['etc', 'Riser', /\briser\b/i], ['etc', 'Heatsink', /heat\s*sink/i], ['etc', 'Chassis', /\bchassis\b/i],
  ['etc', 'Backplane', /back\s*plane/i], ['etc', 'SSD Tray', /\b(tray|blank|filler)\b/i], ['etc', 'OCP Cable kit', /\bocp\b.*\bcable/i],
  ['power_cable', '', /(power|line|jumper)\s*(cord|cable)|\bc1[39]\b.*\bc(14|20)\b|전원\s*케이블/i],
  ['psu', '', /power\s*supply|\bpsu\b/i], ['etc', 'Fan Module', /\bfans?\b/i], ['rail', '', /\brails?\b|레일/i],
  ['etc', 'XCC Premier', /\bxcc\d?\b|xclarity/i], ['etc', '케이블', /\bcables?\b|케이블/i], ['etc', 'Transceiver', /transceiver/i],
  ['cpu', '', /\bprocessor\b|\bxeon\b|\bepyc\b|\bcpu\b/i], ['memory', '', /dimm\b|ddr\d|memory|메모리/i],
  ['raid_ctrl', '', /\braid\b|\bhba\b|megaraid|\bperc\b/i],
  ['nic', '', /ethernet|infiniband|connectx|\bnic\b|\d+\s*gbe\b|sfp/i],
  ['gpu', '', /\bgpu\b|nvidia|accelerator/i], ['disks', '', /\bssd\b|\bhdd\b|nvme|hard\s*drive/i],
];
let sbGroups = [];   // [{ name, count, items:[{on,key,cat,pn,desc,qty,flag}] }]
let sbCur = 0;       // 고른 그룹
let sbMode = '';     // '' = 열린 창의 하드웨어 구성에 넣기, 'groups' = 표의 그룹마다 설치 그룹 만들기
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
function sbTsv(text) {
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
  return rows.filter(r => r.some(Boolean));
}
// 칸 전체를 감싼 따옴표인지 (닫는 따옴표 뒤가 탭·줄 끝). 아니면 인치 표시 같은 글자로 봄
function sbQuoted(t, i) { return /^"(?:[^"]|"")*"(?=\t|\n|$)/.test(t.slice(i)); }

function sbHeadOf(row) { return row.map(c => (SB_HEADER.find(([, re]) => re.test(c)) || [''])[0]); }
const sbIsHead = row => new Set(sbHeadOf(row).filter(Boolean)).size >= 2;
// 열 찾기: 머리글이 있으면 그것, 없으면 내용으로 (수량 = 거의 정수인 마지막 열, 설명 = 가장 긴 열, P/N = 나머지 중 띄어쓰기 없는 열)
function sbAutoMap(rows) {
  const head = rows.find(sbIsHead);
  if (head) { const h = sbHeadOf(head); return { pn: h.indexOf('pn'), desc: h.indexOf('desc'), qty: h.indexOf('qty') }; }
  const n = Math.max(0, ...rows.map(r => r.length)), cols = [...Array(n).keys()];
  const share = (i, f) => rows.filter(r => f(r[i] || '')).length / rows.length;
  const len = i => rows.reduce((s, r) => s + (r[i] || '').length, 0);
  const qty = [...cols].reverse().find(i => share(i, v => /^\d{1,4}\s*(ea|개|대|pcs)?$/i.test(v)) >= 0.6) ?? -1;
  const desc = cols.filter(i => i !== qty).sort((a, b) => len(b) - len(a))[0] ?? -1;
  const pn = cols.find(i => i !== qty && i !== desc && share(i, v => /^[A-Z0-9][A-Z0-9-]{3,19}$/i.test(v)) >= 0.5) ?? -1;
  return { pn, desc, qty };
}
function sbItem(pn, desc, qtyText, unsure) {
  const g = sbGuess(desc), qty = spQty(qtyText);
  const flag = [!qty ? (qtyText ? `수량 '${qtyText}'` : '수량 없음') : unsure ? '수량·P/N' : '', !g.sure && '구분'].filter(Boolean).join(' · ');
  return { on: true, key: g.key, cat: g.cat, pn, desc, qty, flag: flag && flag + ' 확인' };
}
function sbFromRows(rows, map) {
  const groups = []; const skipped = [];
  const cur = () => groups[groups.length - 1] || (groups.push({ name: '', count: null, items: [] }), groups[0]);
  const headAt = rows.findIndex(sbIsHead);
  const extra = headAt < 0 ? [] : SB_EXTRA.map(([k, re]) => [k, rows[headAt].findIndex((c, i) => re.test(c) && !Object.values(map).includes(i))]).filter(([, i]) => i >= 0);
  rows.forEach((r, i) => {
    if (sbIsHead(r)) return;
    if (i < headAt) { skipped.push(r.filter(Boolean).join(' ')); return; }   // 머리글 위의 메일 제목 등
    const at = k => map[k] >= 0 ? (r[map[k]] || '') : '';
    const pn = at('pn'), desc = at('desc'), q = at('qty');
    // 그룹 제목: 수량이 'N대'이거나, 파트 칸이 1~3자리 번호뿐인 줄 ('대'를 빠뜨려도)
    const cnt = q.match(/^(\d{1,4})\s*대$/), no = (pn.match(/^(\d{1,3})\.?$/) || [])[1];
    // 받은 양식에서는 모르는 번호이고 설명이 부품이면 짧은 P/N으로 봄
    const part = no && q && ixMeta && !ixMeta.groups[String(+no)] && sbGuess(desc).sure;
    if (cnt || (no && desc && !part && /^\d{0,4}$/.test(q))) {
      const g = { name: [pn.replace(/\.$/, ''), desc].filter(Boolean).join('. '), no: no ? String(+no) : '', count: cnt ? +cnt[1] : spQty(q), items: [], info: {}, flag: '' };
      extra.forEach(([k, c]) => {
        const v = r[c] || '';
        if (k === 'install_date' && v && !sbDate(v)) g.flag = `설치 예정일 '${v}'을(를) 읽지 못했습니다 (예: 2027-01-15) — 비워 두고 만듭니다`;
        else if (v) g.info[k] = k === 'install_date' ? sbDate(v) : v;
      });
      groups.push(g);
      return;
    }
    if (!pn && !desc) { skipped.push(r.filter(Boolean).join(' ')); return; }
    cur().items.push(sbItem(pn, desc, q));
  });
  // 그룹을 만들 때는 아직 스펙을 모르는 그룹(제목 줄만)도 만듦
  return { groups: groups.filter(g => g.items.length || (sbMode === 'groups' && g.name)), skipped };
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
function sbOpen(mode = '') {
  if (FS.pcOnly('스펙 표 붙여넣기')) return;
  sbMode = mode;
  ixServers = null; ixMeta = null;
  document.getElementById('sb-file').style.display = mode === 'groups' ? '' : 'none';
  document.getElementById('sb-text').placeholder = mode === 'groups' ? '파일 대신 메일·엑셀의 스펙 표(P/N·설명·수량)나 서버 목록 표를 붙여 넣어도 됩니다 (Ctrl+V)' : '메일·엑셀에서 스펙 표(파트·설명·수량)를 복사해 여기에 붙여 넣으세요 (Ctrl+V)';
  if (mode === 'groups') document.getElementById('sb-hint').textContent = igList(igProject()).length ? '양식에는 지금 그룹·대수·등록된 서버가 채워집니다' : "'그룹 나누기'를 먼저 하면 그룹이 채워진 양식이 나옵니다";
  document.getElementById('sb-title').textContent = mode === 'groups' ? '엑셀로 등록' : '메일·엑셀 표로 부품 채우기';
  if (!mode) spFormSync();   // 장비 창에 입력 중인 값 기준으로 '바뀌는 줄' 안내·적용
  const ta = document.getElementById('sb-text');
  ta.value = '';
  ta.onpaste = e => {   // 메일·엑셀 표는 HTML로 읽어야 칸이 정확함
    const html = e.clipboardData ? e.clipboardData.getData('text/html') : '';
    if (sbMode === 'groups') {   // 서버 목록 표면 서버 확인 창으로
      const list = sbHtmlToTsv(html, true) || (e.clipboardData ? e.clipboardData.getData('text/plain') : '');
      if (list.includes('\t') && ixServerHead(sbTsv(list)) >= 0 && !sbTsv(list).some(sbIsHead)) { e.preventDefault(); sbClose(); slOpen({ text: list }); return; }
    }
    const tsv = sbHtmlToTsv(html);
    if (!tsv || !tsv.includes('\t')) return;
    e.preventDefault();
    ta.value = tsv; ixServers = null; ixMeta = null;
    sbParse();
  };
  document.getElementById('sb-modal').style.display = 'flex';
  sbParse();
  (mode === 'groups' ? document.querySelector('#sb-file button') : ta).focus();   // 엑셀로 등록은 '양식 받기'부터
}
function sbClose() {
  document.getElementById('sb-modal').style.display = 'none';
  sbGroups = []; sbRows = []; sbMap = null; ixServers = null; ixMeta = null;
}
function sbParse(map) {
  const text = document.getElementById('sb-text').value;
  const isTable = text.includes('\t');
  sbRows = isTable ? sbTsv(text) : [];
  sbMap = isTable ? (map || sbAutoMap(sbRows)) : null;
  const res = isTable ? sbFromRows(sbRows, sbMap) : sbFromText(text);
  sbGroups = res.groups; sbCur = 0;
  if (sbMode === 'groups') { sbLink(sbGroups); sbCur = Math.max(0, sbGroups.findIndex(g => !['same', 'gone', 'dup', 'many'].includes(g.state))); }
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
    (sbGroups.length > 1 ? `<label>그룹 <select class="form-select" onchange="sbPick(this.value)">${sbGroups.map((g, i) =>
      `<option value="${i}">${FS.esc((g.label ? `${g.no ? g.no + '. ' : ''}${g.label}` : g.name) || '(제목 없음)')}${g.count ? ` (${g.count}대)` : ''}${g.state && g.state !== 'new' ? ` — ${SB_STATE[g.state]}` : ''}</option>`).join('')}</select></label>`
      : sbGroups[0]?.name ? `<span><b>${FS.esc(sbGroups[0].name)}</b>${sbGroups[0].count ? ` (${sbGroups[0].count}대)` : ''}</span>` : '') +
    (sbMap ? col('pn', 'P/N') + col('desc', '설명') + col('qty', '수량') : '');
}
function sbSet(i, k, v) {
  const it = sbGroups[sbCur].items[i];
  if (k === 'qty') { it.qty = spQty(v); it.flag = it.qty ? '' : '수량 확인'; }
  else it[k] = v;
  if (k === 'key' || k === 'cat') it.flag = it.qty ? '' : it.flag;
  if (k === 'key' && v === 'etc' && !it.cat) it.cat = '기타';
  setTimeout(() => {   // 다시 그려도 Tab으로 옮긴 칸의 포커스 유지
    const label = document.activeElement?.closest?.('#sb-preview') && document.activeElement.getAttribute('aria-label');
    sbRender();
    if (label) [...document.querySelectorAll('#sb-preview [aria-label]')].find(el => el.getAttribute('aria-label') === label)?.focus();
  }, 0);
}
const sbName = (g, i) => g.name.replace(/^\d+\.\s*/, '') || `그룹 ${i + 1}`;
// 표의 그룹을 앱의 그룹과 맞춤 (그룹으로 만들 때만). 받은 양식이면 번호 → id로, 아니면 이름으로
function sbLink(groups) {
  const p = igProject(), list = igList(p), SAME = /^(\d{1,3})\s*번\s*(그룹)?\s*(과|와|이랑|하고)?\s*(같|동일)/;
  const refOf = g => g.items.map(it => it.desc.match(SAME) || it.pn.match(SAME)).find(Boolean);
  const refs = groups.map(g => { const m = refOf(g); return m ? String(+m[1]) : ''; });
  groups.forEach((g, i) => {   // 'N번과 같음' → 그 그룹의 부품
    if (!refs[i]) return;
    g.items = g.items.filter(it => !SAME.test(it.desc) && !SAME.test(it.pn));
    const at = groups.findIndex((x, j) => j !== i && x.no === refs[i]), src = groups[at];
    if (!src || refs[at] || !src.items.length) g.flag = `${refs[i]}번 그룹의 스펙을 찾지 못했습니다`;
    else g.items.push(...src.items.map(it => ({ ...it })));
  });
  const metas = ixMeta ? Object.values(ixMeta.groups) : [], used = new Set();
  groups.forEach((g, i) => {
    // 엑셀에서 번호를 바꿔 적었을 수 있어 이름이 같은 그룹을 먼저, 없으면 번호로 (이름만 고친 경우)
    const named = metas.filter(x => igKey(x.label) === igKey(sbName(g, i))), m = named.length === 1 ? named[0] : ixMeta && g.no ? ixMeta.groups[g.no] : null;
    const same = m ? [] : igFindAll(list, { ...(g.info || {}), name: sbName(g, i) });
    if (same.length > 1) { g.state = 'many'; g.id = ''; g.flag = `이름이 같은 그룹이 ${same.length}개라 건너뜁니다 — 지역까지 적어 주세요 (예: ${igLabel(same[0])})`; return; }
    g.id = m ? m.id : (same[0] || {}).id || '';
    const live = g.id ? (p.groups || {})[g.id] : null;
    if (m && !live) { g.state = 'gone'; return; }
    if (!live) { g.state = 'new'; return; }
    g.label = igLabel(live);
    if (used.has(g.id)) { g.state = 'dup'; g.flag = '같은 그룹이 표에 두 번 있어 뒤의 것은 건너뜁니다'; return; }
    used.add(g.id);
    const rows = spTableRows({ spec: live.spec || {} }), sig = r => [sbCell(r.text), sbCell(r.pn)].join('|').toLowerCase();
    const now = ixSig(rows), mine = ixSig(g.items.map(it => ({ text: it.desc, pn: it.pn, qty: it.qty })));
    // 부품 줄을 모두 지운 것도 바뀐 것 (미리 선택하지는 않음). 'N번과 같음'을 못 찾아 빈 것은 아님
    const wiped = !g.items.length && !!m && !refs[i] && !!m.spec;
    g.now = now;
    g.state = (!g.items.length && !wiped) || mine === now || (m && mine === m.spec) ? 'same' : rows.length || (m && m.spec !== now) ? 'change' : 'fill';
    g.clash = g.state === 'change' && !!m && m.spec !== now;   // 양식을 받은 뒤 앱에서도 바뀜
    g.lost = [];
    g.take = g.state === 'fill' || (g.state === 'change' && !!m && !g.clash && !wiped);
    if (g.state !== 'change') return;
    // 그대로인 부품 줄은 앱에서 정해 둔 종류·구분을 유지 (설명으로 다시 추정하지 않음)
    const spec = spClean(live.spec || {});
    const src = SP_PARTS.flatMap(pt => (spec[pt.key] || []).map(r => ({ key: pt.key, r, t: spTableRows({ spec: { [pt.key]: [r] } })[0] })));
    g.items.forEach(it => {
      const hit = src.find(x => !x.used && sig(x.t) === sig({ text: it.desc, pn: it.pn }));
      if (hit) { hit.used = true; it.key = it.rowKey = hit.key; it.cat = hit.r.cat || it.cat; it.row = hit.r; it.flag = it.qty ? '' : it.flag; }
    });
    g.lost = src.filter(x => !x.used).map(x => x.t.text || x.t.pn);   // 표에 없어 빠지는 부품 (같은 부품이 두 줄이면 한 줄씩 맞춤)
  });
}
const sbUses = g => g.state === 'new' || ((g.state === 'fill' || g.state === 'change') && g.take);   // 저장할 그룹인지
const SB_STATE = { new: '새 그룹', fill: '스펙 넣기', change: '스펙이 바뀜', same: '바뀐 내용 없음', gone: '앱에서 뺀 그룹 — 건너뜀', dup: '중복 — 건너뜀', many: '이름이 같은 그룹이 여러 개 — 건너뜀' };
function sbRender() {
  const items = sbGroups[sbCur]?.items || [];
  const btn = document.getElementById('sb-apply'), warn = document.getElementById('sb-warn');
  document.getElementById('sb-info').textContent = '';
  document.getElementById('sb-preview').innerHTML = !items.length ? '' : `<table class="sb-table"><thead><tr><th>넣기</th><th>구분</th><th>P/N</th><th>설명</th><th>수량</th><th>확인</th></tr></thead><tbody>${
    items.map((it, i) => `<tr class="${it.on ? '' : 'off'}"><td><input type="checkbox"${it.on ? ' checked' : ''} onchange="sbSet(${i}, 'on', this.checked)" aria-label="${i + 1}번째 줄 넣기"></td>
      <td><div class="sb-sec"><select class="form-select" onchange="sbSet(${i}, 'key', this.value)" aria-label="${i + 1}번째 줄 종류">${SP_PARTS.map(p => `<option value="${p.key}"${p.key === it.key ? ' selected' : ''}>${p.label}</option>`).join('')}</select>${
        it.key === 'etc' ? `<input type="text" class="form-input" list="sp-cats" value="${FS.esc(it.cat)}" onchange="sbSet(${i}, 'cat', this.value)" aria-label="${i + 1}번째 줄 구분">` : ''}</div></td>
      <td class="mono">${FS.esc(it.pn || '-')}</td><td>${FS.esc(it.desc)}</td>
      <td><input type="text" inputmode="numeric" class="form-input sb-q" value="${it.qty || ''}" onchange="sbSet(${i}, 'qty', this.value)" aria-label="${i + 1}번째 줄 수량"></td>
      <td class="sb-flag">${FS.esc(it.flag)}</td></tr>`).join('')}</tbody></table>`;
  const on = items.filter(it => it.on), noQty = on.filter(it => !it.qty).length;
  const over = sbMode ? [] : SP_PARTS.filter(p => on.some(it => it.key === p.key) && spClean(spForm)[p.key]).map(p => p.label);
  warn.textContent = [noQty && `수량이 없는 줄 ${noQty}개 — 수량을 적거나 '넣기'를 끄세요`, over.length && `지금 입력된 ${over.join('·')} 줄은 이 표의 내용으로 바뀝니다`].filter(Boolean).join(' / ');
  btn.disabled = !on.length || !!noQty;
  btn.textContent = on.length ? `${on.length}줄 적용` : '적용';
  if (sbMode === 'groups') {
    const g = sbGroups[sbCur], use = sbGroups.filter(sbUses), bad = use.filter(x => x.items.some(it => it.on && !it.qty));
    const fresh = use.filter(x => x.state === 'new').length, spec = use.length - fresh;
    const info = g && [igLabel({ ...g.info }), g.info?.contact, g.info?.phone, g.info?.install_date && `설치 예정 ${g.info.install_date}`, g.info?.memo].filter(Boolean).join(' · ');
    document.getElementById('sb-info').innerHTML = !g ? '' : g.state === 'change'
      ? `<label class="sb-take"><input type="checkbox"${g.take ? ' checked' : ''} onchange="sbGroups[sbCur].take=this.checked;sbRender()"> 이 그룹에 이미 있는 스펙을 아래 내용으로 바꿉니다</label>${g.clash ? '<div class="sb-flag">양식을 받은 뒤 앱에서도 이 그룹의 스펙이 바뀌었습니다 — 확인하고 선택하세요</div>' : ''}${g.lost.length ? `<div class="sb-flag">표에 없어 빠지는 부품 ${g.lost.length}개: ${FS.esc(g.lost.join(', '))}</div>` : ''}`
      : FS.esc([SB_STATE[g.state], info, g.state === 'new' && !g.items.length && '스펙은 나중에 넣을 수 있습니다'].filter(Boolean).join(' · '));
    warn.textContent = sbGroups.map(x => x.flag && `${x.label || x.name}: ${x.flag}`).filter(Boolean).join(' / ');
    if (bad.length) warn.textContent = `수량을 확인할 그룹: ${bad.map(x => x.label || x.name || '(제목 없음)').join(', ')}`;
    btn.disabled = !!bad.length || (!use.length && !ixServers);
    btn.textContent = [[fresh && `그룹 ${fresh}개 만들기`, spec && `스펙 ${spec}개 넣기`].filter(Boolean).join(' · '), ixServers && `다음: 서버 ${ixServers.count}대 확인`].filter(Boolean).join(' → ') || '적용';
  }
}
// 미리보기 줄 → 종류별 구성 줄
function sbSpecRows(on) {
  const out = {};
  SP_PARTS.forEach(p => {
    const rows = on.filter(it => it.key === p.key);
    if (!rows.length) return;
    out[p.key] = rows.map(it => {
      if (p.disk && !(it.row && it.rowKey === 'disks')) { const d = spParseDisk(it.desc); return { role: d.role, type: d.type, capacity: d.capacity, model: it.desc, pn: it.pn, qty: it.qty }; }
      if (it.row && it.rowKey === it.key && (!p.cat || it.row.cat === it.cat)) return { ...it.row, qty: it.qty };
      return { ...(p.cat ? { cat: it.cat } : {}), model: it.desc, pn: it.pn, qty: it.qty };
    });
  });
  return out;
}
function sbApply() {
  if (sbMode === 'groups') {
    if (FS.pcOnly('엑셀로 등록')) return;
    const p = igProject(), use = sbGroups.filter(sbUses);
    if (!p || use.some(g => g.items.some(it => it.on && !it.qty)) || (!use.length && !ixServers)) return;
    const specOf = g => spClean(sbSpecRows(g.items.filter(it => it.on)));
    const fresh = use.filter(g => g.state === 'new'), old = use.filter(g => g.state !== 'new' && (p.groups || {})[g.id]);
    // 미리보기를 보는 사이 다른 곳에서 바뀐 그룹이 있으면 저장하지 않고 다시 비교
    if (old.some(g => ixSig(spTableRows({ spec: p.groups[g.id].spec || {} })) !== g.now)) {
      sbParse(sbMap || undefined);
      Toast.warn('그사이 다른 곳에서 그룹 스펙이 바뀌었습니다 — 바뀐 내용으로 다시 비교했으니 확인 후 적용하세요', 6000);
      return;
    }
    const all = sbGroups, next = ixServers, meta = ixMeta;
    const ids = fresh.length ? igCreateMany(fresh.map(g => ({ ...(g.info || {}), name: sbName(g, all.indexOf(g)), count: g.count, spec: specOf(g) }))) : [];
    fresh.forEach((g, i) => { g.id = ids[i]; });
    if (old.length) igSetSpecs(old.map(g => [g.id, specOf(g)]));
    const gno = {};   // 서버 목록의 그룹 번호 → 그룹 (같은 번호가 두 번이면 '')
    if (meta) Object.entries(meta.groups).forEach(([no, g]) => { gno[no] = g.id; });
    all.forEach(g => { if (g.no && !(meta && meta.groups[g.no])) gno[g.no] = g.no in gno && gno[g.no] !== g.id ? '' : g.id; });   // 양식의 그룹 칸은 받을 때의 번호
    sbClose();
    (async () => {
      if (old.length) await igOfferSpec(old.map(g => g.id));   // 이미 등록된 서버에도 넣을지
      if (next && selectedProjectId === p.id) slOpen({ text: next.text, gno, meta });
    })();
    return;
  }
  const on = (sbGroups[sbCur]?.items || []).filter(it => it.on);
  if (!on.length || on.some(it => !it.qty)) return;
  // 표에 있는 종류만 바꾸고 나머지 종류는 그대로 둠. 열려 있는 장비·그룹 창의 '저장'을 눌러야 저장됨
  Object.assign(spForm, sbSpecRows(on));
  spFormRender();
  sbClose();
  Toast.success(`부품 ${on.length}줄을 넣었습니다 — 확인 후 저장하세요`);
}
