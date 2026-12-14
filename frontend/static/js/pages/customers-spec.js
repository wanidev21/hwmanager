// 장비·고객사 — 장비 하드웨어 구성 (assets.spec)
// pages/customers.html의 일부를 기능별로 나눈 파일. 화면 조각 스크립트와 같은 전역 스코프에서 실행되고,
// 조각의 <script> 보다 먼저 불러온다(loadPage). 불러올 때는 선언만 하고, 조각의 변수는 함수 안에서만 쓴다.
// 함수 이름은 다른 화면과 겹치지 않게(페이지 접두어) — 화면을 다시 열 때 복원 대상(_pageGlobals)이 아님
//
// 데이터: assets.spec = { cpu:[{model,qty}], memory:[…], gpu:[…], disks:[{role,type,model,capacity,qty}],
//                         nic:[…], raid_ctrl:[…], psu:[…], rail:[…], power_cable:[…], etc:[{cat,model,qty}] }
//   모든 줄에 선택 항목 pn(파트넘버). etc = 위 종류에 없는 부품(섀시·라이저 등), cat은 자유 글자. 수량은 서버 1대 기준
//   모델과 수량은 따로 (qty: 정수 또는 null). 같은 부품도 모델이 다르면 여러 줄 (예: NIC 25G ×2 + 1G ×1)
// 예전 글자 칸 cpu·memory·gpu·disk는 저장할 때 spec의 요약(예: 'Intel Xeon Gold 6338 ×2')으로 함께 씀
//   → 워런티 화면 등 글자 칸을 읽는 곳은 그대로 동작. spec이 없는 예전 장비는 글자 칸을 그대로 보여 주고,
//     수정 창을 열 때만 글자를 모델·수량으로 나눠 미리 채움(저장해야 바뀜 — DB 일괄 변환 없음)

const SP_PARTS = [
  { key: 'cpu',         label: 'CPU',          legacy: 'cpu',    ph: 'Intel Xeon Gold 6338' },
  { key: 'memory',      label: '메모리',       legacy: 'memory', ph: '64GB DDR5-4800 RDIMM' },
  { key: 'gpu',         label: 'GPU',          legacy: 'gpu',    ph: 'NVIDIA H100 80GB SXM5' },
  { key: 'disks',       label: '디스크',       legacy: 'disk',   disk: true },
  { key: 'nic',         label: 'NIC',          ph: 'Mellanox ConnectX-7 400G' },
  { key: 'raid_ctrl',   label: 'RAID 컨트롤러', ph: 'PERC H755' },
  { key: 'psu',         label: 'PSU',          ph: '2400W Platinum' },
  { key: 'rail',        label: '레일 킷',       ph: 'ReadyRails II' },
  { key: 'power_cable', label: '전원 케이블',   ph: 'C13-C14 2m' },
  { key: 'etc',         label: '기타 부품',     cat: true, ph: 'ThinkSystem SR650 V4 x8 Rear Riser Slot 1' },
];
const SP_CATS = ['Chassis', 'Heatsink', 'SSD Tray', 'Backplane', 'OCP Cable kit', 'Riser Slot 1', 'Riser Slot 2', 'Fan Module', 'XCC Premier'];   // 자주 쓰는 구분 (직접 입력 가능)
const SP_DISK_TYPES = ['SATA SSD', 'SAS SSD', 'NVMe SSD', 'M.2 (BOSS)', 'SAS HDD', 'SATA HDD'];
const SP_DISK_ROLES = ['OS', 'DATA', '캐시', '기타'];
// 예전 글자에서 디스크 종류 찾기 (앞의 것부터)
const SP_DISK_GUESS = [
  ['NVMe SSD', /nvme(\s*ssd)?/i], ['SAS SSD', /sas\s*ssd/i], ['SATA SSD', /sata\s*ssd/i], ['M.2 (BOSS)', /m\.2(\s*\(?boss\)?)?|boss/i],
  ['SAS HDD', /sas(\s*hdd)?/i], ['SATA HDD', /sata(\s*hdd)?/i], ['SSD', /\bssd\b/i], ['HDD', /\bhdd\b/i],
];
const SP_CAP_RE = /(\d+(?:\.\d+)?)\s*(TB|GB)\b/i;
const SP_SEP = ' / ';   // 여러 줄을 한 칸에 적을 때 (요약·엑셀·CSV)

// 1~9999 정수만 수량으로 인정 ('8'·'8개'·'8 EA'). 그 밖('1.5'·'-2'·'1e2')은 다른 숫자로 바꾸지 않고 null — 저장 전에 spFormError·spFlatError가 알림
function spQty(v) { const m = String(v ?? '').trim().match(/^(\d{1,4})\s*(?:ea|개|pcs)?$/i); const n = m ? parseInt(m[1], 10) : 0; return n > 0 ? n : null; }
function spTrim(v) { return String(v ?? '').replace(/\s+/g, ' ').trim(); }

// 'Intel Xeon Gold 6338 x2' · '2 x Intel …' → { model, qty }. 못 찾으면 글자 전체가 모델 (글자를 버리지 않음)
function spSplitQty(text) {
  const t = spTrim(text);
  // 'x'는 앞에 공백이 있을 때만 수량으로 봄 ('ConnectX6'·'H100x8'은 모델 글자로 남김), '×'·'*'는 붙어 있어도
  let m = t.match(/^(.*\S)\s+[x×*]\s*(\d{1,4})\s*(?:ea|개|pcs)?$/i) || t.match(/^(.*\S)\s*[×*]\s*(\d{1,4})\s*(?:ea|개|pcs)?$/i);
  if (m) return { model: m[1].trim(), qty: spQty(m[2]) };
  m = t.match(/^(\d{1,4})\s*[x×*]\s+(.+)$/i);
  if (m) return { model: m[2].trim(), qty: spQty(m[1]) };
  return { model: t, qty: null };
}
// 엑셀·CSV 한 칸에 적은 여러 줄을 나눔 (' / '와 줄바꿈만 — 'SFP+' 같은 모델명의 +를 자르지 않게)
function spSplitList(text) {
  return String(text ?? '').split(/\s+\/\s+|\n/).map(spTrim).filter(Boolean);
}
// 예전 자유 글자 칸: ' + '(양쪽 공백)·'x4+'(수량 바로 뒤)·';'도 나눔
function spSplitLegacy(text) {
  return String(text ?? '').split(/\s+\/\s+|\s+\+\s+|(?<=\s[x×*]\s?\d{1,4})\+|\s*;\s*|\n/i).map(spTrim).filter(Boolean);
}

// 엑셀·CSV 한 칸에서 P/N은 모델 뒤 '(P/N 4X77A90965)'로 적음 → [남은 글자, pn]
function spTakePn(text) {
  const i = text.toUpperCase().lastIndexOf('(P/N ');   // P/N 안의 괄호('ABC(01)')도 그대로
  return i >= 0 && text.endsWith(')') ? [text.slice(0, i).trim(), text.slice(i + 5, -1).trim()] : [text, ''];
}
// 디스크가 아닌 부품 한 줄: '[구분] 모델 (P/N …) ×2' ([구분]은 기타 부품만)
function spParseRow(p, text) {
  let t = spTrim(text), cat = '';
  const cm = p.cat && t.match(/^\[([^\]]+)\]\s*/);
  if (cm) { cat = cm[1]; t = t.slice(cm[0].length); }
  const s = spSplitQty(t), [model, pn] = spTakePn(s.model);
  return { ...(p.cat ? { cat } : {}), model, pn, qty: s.qty };
}
// 디스크 한 줄 글자 → { role, type, model, capacity, qty }. 우리 요약 형식('[OS] SATA SSD · 480GB · 모델 ×2')과 예전 자유 글자 모두
function spParseDisk(text) {
  let t = spTrim(text);
  const row = { role: '', type: '', model: '', capacity: '', qty: null };
  const rm = t.match(/^\[([^\]]+)\]\s*/);
  if (rm) { row.role = rm[1].trim(); t = t.slice(rm[0].length); }
  const sq = spSplitQty(t); row.qty = sq.qty;
  [t, row.pn] = spTakePn(sq.model);
  const rest = [];
  const toks = t.split(/\s+·\s+/);
  // '종류 · 용량 · 모델' 세 칸은 순서대로 읽음 (직접 입력한 종류·모델을 추정으로 바꾸지 않게. '-'는 빈 칸)
  const isCap = x => new RegExp('^' + SP_CAP_RE.source + '$', 'i').test(x);
  const isType = x => SP_DISK_TYPES.some(k => k.toLowerCase() === x.toLowerCase());
  if (toks.length === 3 && (toks[1] === '-' || isCap(toks[1]) || (!isType(toks[1]) && !isCap(toks[2])))) {   // 순서를 바꿔 적은 것은 아래 추정으로
    const [type, capacity, model] = toks.map(x => x === '-' ? '' : x);
    return { ...row, type, capacity, model };
  }
  toks.forEach(tok => {
    if (!row.capacity && new RegExp('^' + SP_CAP_RE.source + '$', 'i').test(tok)) { row.capacity = tok.replace(/\s+/g, ''); return; }
    if (!row.type && SP_DISK_TYPES.some(x => x.toLowerCase() === tok.toLowerCase())) { row.type = SP_DISK_TYPES.find(x => x.toLowerCase() === tok.toLowerCase()); return; }
    // 예전 자유 글자: 안에서 용량·종류·용도를 찾아 떼어 내고 남은 것은 모델
    let s = tok;
    if (!row.capacity) { const c = s.match(SP_CAP_RE); if (c) { row.capacity = c[1] + c[2].toUpperCase(); s = s.replace(c[0], ' '); } }
    if (!row.type) { const g = SP_DISK_GUESS.find(([, re]) => re.test(s)); if (g) { row.type = g[0]; s = s.replace(g[1], ' '); } }
    if (!row.role) {
      if (/\b(os|boot)\b/i.test(s)) { row.role = 'OS'; s = s.replace(/\b(os|boot)\b(\s*용)?/i, ' '); }
      else if (/\bdata\b/i.test(s)) { row.role = 'DATA'; s = s.replace(/\bdata\b(\s*용)?/i, ' '); }
    }
    s = spTrim(s.replace(/^[-:,()\s]+|[-:,(\s]+$/g, ''));
    if (s) rest.push(s);
  });
  row.model = rest.join(' ');
  return row;
}

// 모델 글자 안의 ' / '·' · '는 엑셀·CSV 한 칸에서 구분자로 쓰므로 공백 없이 붙임 ('C13 / C14' → 'C13/C14')
function spText(v) { return spTrim(v).replace(/\s+([/·])\s+/g, '$1'); }
// 빈 줄 빼고 정리. 저장·비교 전에
function spClean(spec) {
  const out = {};
  const pnOf = r => { const pn = spText(r.pn); return pn ? { pn } : {}; };   // 없으면 칸을 만들지 않음
  SP_PARTS.forEach(p => {
    const rows = (spec && Array.isArray(spec[p.key]) ? spec[p.key] : []).map(r => p.disk
      ? { role: spText(r.role), type: spText(r.type), model: spText(r.model), capacity: spText(r.capacity), ...pnOf(r), qty: spQty(r.qty) }
      : { ...(p.cat ? { cat: spText(r.cat).replace(/[[\]]/g, '') || '기타' } : {}), model: spText(r.model), ...pnOf(r), qty: spQty(r.qty) })
      .filter(r => r.model || r.pn || (p.disk && (r.type || r.capacity)));
    if (rows.length) out[p.key] = rows;
  });
  return out;
}

// 장비 → spec. 저장된 spec이 있으면 그것, 없으면 예전 글자 칸을 나눈 것(화면 미리 채우기용)
function spOf(a) {
  if (a && a.spec && typeof a.spec === 'object') return spClean(a.spec);
  const spec = {};
  SP_PARTS.filter(p => p.legacy && a && a[p.legacy]).forEach(p => {
    spec[p.key] = spSplitLegacy(a[p.legacy]).map(p.disk ? spParseDisk : spSplitQty);
  });
  return spClean(spec);
}

// 한 줄 글자
function spLine(p, r) {
  const body = spBody(p, r);
  return (body || r.pn || '') + spQ(r);
}
const spQ = r => r.qty ? ` ×${r.qty}` : '';
function spBody(p, r) {   // P/N·수량을 뺀 글자
  if (p.disk) return (r.role ? `[${r.role}] ` : '') + [r.type, r.capacity, r.model].filter(Boolean).join(' · ');
  return (p.cat ? `[${r.cat}] ` : '') + r.model;
}
// 엑셀·CSV용 한 줄. 다시 읽었을 때 달라지는 디스크 줄(직접 입력한 종류 등)은 '종류 · 용량 · 모델' 세 칸을 모두 적음
function spFlatLine(p, r) {
  const pn = r.pn ? ` (P/N ${r.pn})` : '';
  const line = (spBody(p, r) + pn).trim() + spQ(r);
  if (!p.disk || JSON.stringify(spClean({ disks: [spParseDisk(line)] }).disks) === JSON.stringify(spClean({ disks: [r] }).disks)) return line;
  return (r.role ? `[${r.role}] ` : '') + [r.type, r.capacity, r.model].map(x => x || '-').join(' · ') + pn + spQ(r);
}
// 메모리 합계 (모든 줄에 용량·수량이 있을 때만). 예: 64GB ×8 → '512GB'
function spMemTotal(rows) {
  if (!rows || !rows.length) return '';
  let gb = 0;
  for (const r of rows) {
    const c = String(r.model || '').match(SP_CAP_RE);
    if (!c || !r.qty) return '';
    gb += parseFloat(c[1]) * (c[2].toUpperCase() === 'TB' ? 1024 : 1) * r.qty;
  }
  return gb >= 1024 && gb % 1024 === 0 ? `${gb / 1024}TB` : `${+gb.toFixed(2)}GB`;
}
// 예전 글자 칸(cpu·memory·gpu·disk)에 함께 쓸 요약
function spLegacyFields(spec) {
  const out = {};
  SP_PARTS.filter(p => p.legacy).forEach(p => { out[p.legacy] = (spec[p.key] || []).map(r => spLine(p, r)).join(SP_SEP); });
  return out;
}

// 장비 상세에 보일 [라벨, 글자] — 값 있는 부품만. 여러 줄은 줄바꿈. spec이 없는 예전 장비는 글자 칸 그대로
function spDisplayPairs(a) {
  if (!(a && a.spec)) {
    return SP_PARTS.filter(p => p.legacy && a && a[p.legacy]).map(p => [p.label, a[p.legacy]]);
  }
  const spec = spClean(a.spec);
  return SP_PARTS.filter(p => spec[p.key]).map(p => {
    let text = spec[p.key].map(r => [spBody(p, r).trim(), r.pn && `P/N ${r.pn}`].filter(Boolean).join(' · ') + spQ(r)).join('\n');
    if (p.key === 'memory') { const t = spMemTotal(spec.memory); if (t) text += `\n합계 ${t}`; }
    return [p.label, text];
  });
}

// ── 엑셀·CSV 열 (내보낸 파일을 고쳐 다시 가져올 수 있게 같은 모양) ──
// CPU·메모리·GPU는 모델과 수량 열을 따로, 나머지는 '모델 ×수량' 한 칸(여러 줄은 ' / ')
const SP_FLAT = [
  ['cpu', 'CPU'], ['cpu_qty', 'CPU 수량'], ['memory', '메모리'], ['memory_qty', '메모리 수량'],
  ['gpu', 'GPU'], ['gpu_qty', 'GPU 수량'], ['disk', '디스크'],
  ['nic', 'NIC'], ['raid_ctrl', 'RAID 컨트롤러'], ['psu', 'PSU'], ['rail', '레일 킷'], ['power_cable', '전원 케이블'], ['etc', '기타 부품'],
];
const SP_SPLIT_QTY = ['cpu', 'memory', 'gpu'];   // 모델·수량 열이 따로인 부품
function spToFlat(a) {
  const spec = spOf(a), out = {};
  SP_PARTS.forEach(p => {
    const rows = spec[p.key] || [];
    const col = p.legacy || p.key;
    if (SP_SPLIT_QTY.includes(p.key)) {
      out[col] = rows.map(r => spFlatLine(p, { ...r, qty: null })).join(SP_SEP);
      out[col + '_qty'] = rows.some(r => r.qty) ? rows.map(r => r.qty || '').join(SP_SEP) : '';
    } else {
      out[col] = rows.map(r => spFlatLine(p, r)).join(SP_SEP);
    }
  });
  return out;
}
// CSV 한 행의 하드웨어 칸에 잘못된 수량이 있으면 안내 글자, 없으면 ''
function spFlatError(flat) {
  for (const [col, label] of SP_FLAT) {
    const text = String(flat[col] ?? '').trim();   // 칸 안 줄바꿈은 부품 구분이라 남김
    if (!text) continue;
    if (col.endsWith('_qty')) {
      const qtys = text.split(/\s*[\/\n]\s*/);
      if (qtys.some(q => q && !spQty(q))) return `${label} '${text}' — 1 이상의 정수가 아님`;
      const models = spSplitList(flat[col.slice(0, -4)]);
      if (models.length && qtys.length > models.length) return `${label} '${text}' — 모델보다 수량이 많음`;
    } else if (spSplitList(text).some(x => /(\s[x×*]|[×*])\s*(-\d+(\.\d+)?|\d+\.\d+|0+|\d{5,})\s*(ea|개|pcs)?$/i.test(x))) return `${label} '${text}' — 수량이 1 이상의 정수가 아님`;
  }
  return '';
}
// CSV 한 행의 값 → 바꿀 부품만 spec에 반영 (빈 칸은 기존 값 유지). 반환: { spec(전체), keys(CSV에 값이 있는 부품) } 또는 없으면 null
function spFromFlat(flat, base) {
  const spec = spOf(base || null);
  const keys = [];
  SP_PARTS.forEach(p => {
    const col = p.legacy || p.key;
    const text = String(flat[col] ?? '').trim();   // 칸 안 줄바꿈은 부품 구분이라 남김
    const qtyText = SP_SPLIT_QTY.includes(p.key) ? String(flat[col + '_qty'] ?? '').trim() : '';
    if (!text && !qtyText) return;
    keys.push(p.key);
    const prev = spec[p.key] || [];
    // P/N을 적지 않았으면 같은 모델의 기존 P/N 유지 (모델이 바뀌면 비움)
    const twin = (r, i) => { const eq = o => o && o.model === spText(r.model) && (!r.pn || (o.pn || '') === spText(r.pn)) && (o.cat || '') === (r.cat || '') && (o.capacity || '') === (r.capacity || '');
      return eq(prev[i]) ? prev[i] : prev.find(eq); };   // 같은 모델이 여러 줄이면 같은 순서의 줄 먼저
    const keepPn = (r, i) => ({ ...r, pn: r.pn || (r.model && twin(r, i)?.pn) || '' });
    if (p.disk) { spec[p.key] = spSplitList(text).map(spParseDisk).map(keepPn); return; }
    const models = spSplitList(text);
    const qtys = qtyText ? qtyText.split(/\s*[\/\n]\s*/) : [];
    if (!models.length && qtys.length) {   // 수량만 바꿈 → 기존 모델 유지
      spec[p.key] = (spec[p.key] || []).map((r, i) => ({ ...r, qty: spQty(qtys[i]) ?? r.qty }));
      return;
    }
    // 수량 열이 따로인 부품은 수량이 비면 기존 수량 유지: 같은 모델의 수량, 없으면 줄 수가 같을 때 같은 순서의 수량
    const old = SP_SPLIT_QTY.includes(p.key) ? prev : [];
    spec[p.key] = models.map((m, i) => {
      const s = keepPn(spParseRow(p, m), i);
      const kept = (old.length && twin(s, i)) || (old.length === models.length ? old[i] : null);
      return { ...s, qty: spQty(qtys[i]) ?? s.qty ?? kept?.qty ?? null };
    });
  });
  return keys.length ? { spec: spClean(spec), keys } : null;
}
// 저장할 값. 이미 spec이 있는 장비는 바꾼 부품(keys)만 'spec.<부품>' 경로로 써서 다른 사람이 고친 부품을 되돌리지 않음.
// spec이 없는 장비(새 장비·예전 글자 칸만)는 전체를 씀
function spPatch(live, spec, keys) {
  const legacy = spLegacyFields(spec);
  if (!live || !live.spec) return { spec, ...legacy };
  const out = {};
  SP_PARTS.filter(p => keys.includes(p.key)).forEach(p => {
    out['spec.' + p.key] = spec[p.key] || firebase.firestore.FieldValue.delete();
    if (p.legacy) out[p.legacy] = legacy[p.legacy];
  });
  return out;
}

// ── 등록·수정 창의 '하드웨어 구성' 칸 ──
let spForm = {};   // 창에서 편집 중인 spec (key → 줄 목록)
let spFormBase = {};   // 창을 열 때의 spec (바꾼 부품만 저장하고, 그사이 다른 곳에서 바뀌었는지 비교)
function spFormLoad(a) {
  const spec = a ? spOf(a) : {};
  spFormBase = spec;
  spForm = {};
  SP_PARTS.forEach(p => { spForm[p.key] = (spec[p.key] || []).map(r => ({ ...r })); });
  spFormRender();
}
function spBlank(p) { return p.disk ? { role: '', type: '', model: '', pn: '', capacity: '', qty: null } : { ...(p.cat ? { cat: '' } : {}), model: '', pn: '', qty: null }; }
function spFormRender() {
  const box = document.getElementById('sp-form');
  if (!box) return;
  box.innerHTML = SP_PARTS.map(p => {
    const rows = spForm[p.key].length ? spForm[p.key] : [spBlank(p)];
    return `<div class="sp-group" data-key="${p.key}">
      <div class="sp-head"><span class="sp-name">${p.label}</span>
        ${p.key === 'memory' ? '<span class="sp-total" id="sp-mem-total"></span>' : ''}
        <button type="button" class="sp-add" onclick="spAdd('${p.key}')" aria-label="${p.label} 줄 추가">+ 추가</button></div>
      ${rows.map((r, i) => spRowHtml(p, r, i)).join('')}
    </div>`;
  }).join('') + `<datalist id="sp-disk-types">${SP_DISK_TYPES.map(t => `<option value="${t}">`).join('')}</datalist><datalist id="sp-cats">${SP_CATS.map(t => `<option value="${t}">`).join('')}</datalist>`;
  spMemTotalShow();
}
function spRowHtml(p, r, i) {
  const qty = `<input type="number" class="form-input sp-qty" min="1" step="1" inputmode="numeric" value="${r.qty || ''}" placeholder="수량" aria-label="${p.label} 수량"${p.key === 'memory' ? ' oninput="spMemTotalShow()"' : ''}>`;
  const pn = `<input type="text" class="form-input mono sp-pn" value="${FS.esc(r.pn || '')}" placeholder="P/N" aria-label="${p.label} P/N" autocomplete="off" spellcheck="false">`;
  const del = `<button type="button" class="wp-del" onclick="spRemove('${p.key}', ${i})" aria-label="${p.label} 줄 삭제">${FS.icon('close', 14)}</button>`;
  if (p.disk) {
    const roles = ['', ...SP_DISK_ROLES, ...(r.role && !SP_DISK_ROLES.includes(r.role) ? [r.role] : [])];
    return `<div class="sp-row sp-disk">
      <select class="form-select sp-role" aria-label="디스크 용도">${roles.map(v => `<option value="${FS.esc(v)}"${v === (r.role || '') ? ' selected' : ''}>${v ? FS.esc(v) : '용도'}</option>`).join('')}</select>
      <input type="text" class="form-input sp-type" list="sp-disk-types" value="${FS.esc(r.type)}" placeholder="종류" aria-label="디스크 종류" autocomplete="off">
      <input type="text" class="form-input sp-model" value="${FS.esc(r.model)}" placeholder="모델명" aria-label="디스크 모델명" autocomplete="off">
      ${pn}
      <input type="text" class="form-input sp-cap" value="${FS.esc(r.capacity)}" placeholder="용량" aria-label="디스크 용량" autocomplete="off">
      ${qty}${del}
    </div>`;
  }
  return `<div class="sp-row${p.cat ? ' sp-etc' : ''}">
    ${p.cat ? `<input type="text" class="form-input sp-cat" list="sp-cats" value="${FS.esc(r.cat || '')}" placeholder="구분" aria-label="기타 부품 구분" autocomplete="off">` : ''}
    <input type="text" class="form-input sp-model" value="${FS.esc(r.model)}" placeholder="${FS.esc(p.ph || '모델')}" aria-label="${p.label} 모델" autocomplete="off"${p.key === 'memory' ? ' oninput="spMemTotalShow()"' : ''}>
    ${pn}${qty}${del}
  </div>`;
}
// 화면의 입력값 → spForm
function spFormSync() {
  document.querySelectorAll('#sp-form .sp-group').forEach(g => {
    const p = SP_PARTS.find(x => x.key === g.dataset.key);
    spForm[p.key] = [...g.querySelectorAll('.sp-row')].map(row => p.disk ? {
      role: row.querySelector('.sp-role').value, type: row.querySelector('.sp-type').value,
      model: row.querySelector('.sp-model').value, pn: row.querySelector('.sp-pn').value, capacity: row.querySelector('.sp-cap').value,
      qty: row.querySelector('.sp-qty').value,
    } : { ...(p.cat ? { cat: row.querySelector('.sp-cat').value } : {}), model: row.querySelector('.sp-model').value, pn: row.querySelector('.sp-pn').value, qty: row.querySelector('.sp-qty').value });
  });
}
function spAdd(key) {
  spFormSync();
  const p = SP_PARTS.find(x => x.key === key);
  if (!spForm[key].length) spForm[key].push(spBlank(p));   // 화면에 보이던 빈 줄
  spForm[key].push(spBlank(p));
  spFormRender();
  const rows = document.querySelectorAll(`#sp-form .sp-group[data-key="${key}"] .sp-row`);
  rows[rows.length - 1]?.querySelector('input, select')?.focus();
}
function spRemove(key, i) {
  spFormSync();
  spForm[key].splice(i, 1);   // 마지막 한 줄을 지우면 빈 줄로 보임
  spFormRender();
}
function spMemTotalShow() {
  const el = document.getElementById('sp-mem-total');
  if (!el) return;
  const rows = [...document.querySelectorAll('#sp-form .sp-group[data-key="memory"] .sp-row')]
    .map(row => ({ model: row.querySelector('.sp-model').value, qty: spQty(row.querySelector('.sp-qty').value) }))
    .filter(r => spTrim(r.model));
  const t = spMemTotal(rows);
  el.textContent = t ? `합계 ${t}` : '';
}
// 잘못 적은 수량이 있으면 그 칸으로 이동하고 안내 글자를 돌려줌, 없으면 ''
function spFormError() {
  const bad = [...document.querySelectorAll('#sp-form .sp-qty')].find(el => el.validity.badInput || (el.value.trim() && !spQty(el.value)));
  if (!bad) return '';
  bad.focus();
  return `${bad.getAttribute('aria-label')}은 1 이상의 정수로 입력하세요`;
}
// 저장할 구성. live: 지금의 장비 문서(새 장비는 null)
// 반환 { spec: 저장 뒤의 전체 구성, patch: 쓸 값, conflicts: 창을 연 뒤 다른 곳에서도 바뀐 부품 이름 }
function spFormValue(live) {
  spFormSync();
  const mine = spClean(spForm), now = live ? spOf(live) : {};
  const same = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
  const changed = SP_PARTS.filter(p => !same(mine[p.key], spFormBase[p.key]));
  const merged = { ...now };
  changed.forEach(p => { merged[p.key] = mine[p.key]; });
  const spec = spClean(merged);
  return {
    spec, patch: spPatch(live, spec, changed.map(p => p.key)),
    conflicts: changed.filter(p => !same(now[p.key], spFormBase[p.key]) && !same(now[p.key], mine[p.key])).map(p => p.label),
  };
}
