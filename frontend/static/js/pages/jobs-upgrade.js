// 작업 일정 — 파트 증설: 이미 쓰는 서버에 부품을 더하는 작업 (type '파트 증설')
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 ju. 구성 모양은 customers-spec.js, 부품 표 해석은 customers-bom.js — jobs.html이 먼저 부름
//
// 데이터: jobs.upgrade = { servers: { id: { asset_id, serial, host, model, order, checks: { mount, recog: { at, by } } } },
//                          parts: { id: { key, cat, pn, desc, qty(서버 1대), mode: add|replace, rep: 바꿀 기존 부품('*' = 그 종류 전부), order } } }
//   jobs.asset_ids = 앱에 있는 대상 서버 (장비 이력 조회용), jobs.customer_name = 앱에 없는 고객사 이름
// 앱에는 직접 설치한 서버만 있으므로 없는 서버는 S/N만 작업에 남기고 장비 목록에는 만들지 않음.
// 완료하면 앱에 있는 서버의 구성에 줄을 더함: 넣은 줄 up, 바꾼 기존 줄 removed + upOff (값 = 작업 id). 완료를 되돌리면 이 표시로 찾아 뺌
const JU_TYPE = '파트 증설';
const JU_CHECKS = [['mount', '장착'], ['recog', '인식 확인']];
const juIs = j => !!j && j.type === JU_TYPE;
const juList = m => Object.entries(m || {}).filter(([, v]) => v && typeof v === 'object').map(([id, v]) => ({ id, ...v }))
  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
const juServers = j => juList((j.upgrade || {}).servers).filter(s => s.serial || s.asset_id);   // 체크만 남은 조각(그사이 뺀 서버)은 제외
const juParts = j => juList((j.upgrade || {}).parts);
const juAsset = s => s.asset_id ? jbAssets.find(a => a.id === s.asset_id) : null;
function juName(s) { const a = juAsset(s), h = a ? a.hostname : s.host; return (h && h !== '이름 미정' ? h : '') || (a && a.serial) || s.serial || '서버'; }
const juRepText = p => p.rep === '*' ? juKind(p) + ' 전부' : p.rep.split('|')[0] || p.rep.split('|')[1] || '';   // 바꿀 기존 부품
const juHostText = list => !list.length ? '' : juName(list[0]) + (list.length > 1 ? ` 외 ${list.length - 1}대` : '');
const juKind = p => p.key === 'etc' ? p.cat || '기타' : (SP_PARTS.find(x => x.key === p.key) || {}).label || '';
const juNewId = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const juRowId = (key, r) => [spBody(SP_PARTS.find(p => p.key === key), r), r.pn || ''].join('|');
const juOwn = (a, id) => Object.values(spOf(a)).some(l => l.some(r => r.up === id));

// ── 등록 창 ──
let juF = null;   // { servers: [], parts: [], locked } — 파트 증설을 고른 동안만
const juFormOn = () => !!juF && document.getElementById('f-jb-type').value === JU_TYPE;
const juBlank = () => ({ id: juNewId(), key: 'memory', cat: '', pn: '', desc: '', qty: '', mode: 'add', rep: '' });
function juFormLoad(j) {
  const on = juIs(j), sel = document.getElementById('f-jb-type');
  juF = { servers: on ? juServers(j) : [], parts: on ? juParts(j).map(p => ({ ...p, qty: String(p.qty || '') })) : [], locked: on && j.status === '완료' };
  sel.disabled = on;   // 종류를 바꾸면 대상 서버·부품이 사라져 보이므로
  // 티켓·지역에 묶였거나 끝난 작업은 파트 증설로 바꾸지 않음 (그 연결이 끊어짐)
  if (j && !on && (j.ticket_id || j.group_id || (j.status || '예정') !== '예정')) [...sel.options].find(o => o.value === JU_TYPE)?.remove();
  document.getElementById('ju-cust').value = (j && j.customer_name) || '';
  document.getElementById('ju-q').value = '';
  juTypeChanged();
}
function juTypeChanged() {
  const on = juFormOn(), show = (id, v) => { document.getElementById(id).style.display = v ? '' : 'none'; };
  if (on) {
    jbSetAsset(''); document.getElementById('f-jb-ticket').value = ''; document.getElementById('f-jb-group').value = '';
    if (!juF.parts.length && !juF.locked) juF.parts.push(juBlank());
  }
  document.querySelectorAll('#jb-modal .ju-hide').forEach(el => { el.style.display = on ? 'none' : ''; });
  if (!on) jbFillGroups();   // 지역이 없으면 지역 칸은 숨긴 채
  show('ju-form', on);
  document.getElementById('jb-modal-box').style.maxWidth = on ? '860px' : '600px';
  if (on) juRender();
}
function juCustChanged() {   // 목록에서 고르면 직접 적는 칸은 숨김
  document.getElementById('ju-cust-wrap').style.display = juFormOn() && !document.getElementById('f-jb-customer').value ? '' : 'none';
}
const juFormKey = () => juFormOn() ? JSON.stringify([juF.servers.map(s => [s.id, s.model]), juF.parts, document.getElementById('ju-cust').value, document.getElementById('ju-q').value]) : '';

function juRender() {
  juCustChanged();
  const off = juF.locked ? ' disabled' : '';
  document.getElementById('ju-lock').style.display = juF.locked ? '' : 'none';
  document.getElementById('ju-add').style.display = document.getElementById('ju-padd').style.display = juF.locked ? 'none' : '';
  document.getElementById('ju-servers').innerHTML = !juF.servers.length ? '<div class="ju-empty">아직 없습니다 — S/N을 붙여 넣거나 검색해서 추가하세요</div>'
    : juF.servers.map((s, i) => {
      const a = juAsset(s);
      return `<div class="ju-srv"><b class="mono">${FS.esc((a && a.serial) || s.serial || '-')}</b>
        <span class="ju-srv-n">${a ? FS.esc([juName(s) !== a.serial && juName(s), a.model].filter(Boolean).join(' · ')) : `<input type="text" class="form-input" value="${FS.esc(s.model || '')}" placeholder="모델 (선택)" oninput="juF.servers[${i}].model = this.value" aria-label="${FS.esc(s.serial)} 모델"${off}>`}</span>
        <span class="ju-tag">${a ? '앱에 있음' : '앱에 없음'}</span>
        ${juF.locked ? '' : `<button type="button" class="ju-del" onclick="juDrop(${i})" aria-label="${FS.esc(s.serial || '서버')} 빼기">${FS.icon('close', 14)}</button>`}</div>`;
    }).join('');
  document.getElementById('ju-parts').innerHTML = `<div class="ju-part ju-part-h"><span>구분</span><span>P/N</span><span>설명</span><span>수량</span><span>방식</span><span></span></div>`
    + juF.parts.map((p, i) => {
      const n = i + 1, reps = juTargets(p.key), gone = p.mode === 'replace' && p.rep && p.rep !== '*' && !reps.some(r => r.id === p.rep);
      return `<div class="ju-part"><span class="ju-kind"><select class="form-select" onchange="juSet(${i}, 'key', this.value)" aria-label="${n}번째 부품 구분"${off}>${SP_PARTS.map(x => `<option value="${x.key}"${x.key === p.key ? ' selected' : ''}>${x.label}</option>`).join('')}</select>${
        p.key === 'etc' ? `<input type="text" class="form-input" value="${FS.esc(p.cat || '')}" placeholder="Riser 등" oninput="juSet(${i}, 'cat', this.value)" aria-label="${n}번째 부품 세부 구분"${off}>` : ''}</span>
        <input type="text" class="form-input mono" value="${FS.esc(p.pn)}" placeholder="P/N" data-ime="sn" oninput="juSet(${i}, 'pn', this.value)" onchange="juSet(${i}, 'pn', this.value)" aria-label="${n}번째 부품 P/N"${off}>
        <input type="text" class="form-input" value="${FS.esc(p.desc)}" placeholder="예: 64GB DDR5-5600 RDIMM" oninput="juSet(${i}, 'desc', this.value)" aria-label="${n}번째 부품 설명"${off}>
        <input type="text" inputmode="numeric" class="form-input ju-qty" value="${FS.esc(p.qty)}" placeholder="수량" oninput="juSet(${i}, 'qty', this.value)" aria-label="${n}번째 부품 수량 (서버 1대)"${off}>
        <select class="form-select" onchange="juSetMode(${i}, this.value); this.title = this.selectedOptions[0].text" title="${p.rep ? FS.esc('교체: 기존 ' + juRepText(p)) : ''}" aria-label="${n}번째 부품 방식"${off}>
          <option value="">추가</option>${reps.length || p.rep === '*' ? `<option value="*"${p.rep === '*' ? ' selected' : ''}>교체: 기존 ${FS.esc(SP_PARTS.find(x => x.key === p.key).label)} 전부</option>` : ''}${
          reps.map(r => `<option value="${FS.esc(r.id)}"${p.rep === r.id ? ' selected' : ''}>교체: ${FS.esc(r.text)}</option>`).join('')}${gone ? `<option value="${FS.esc(p.rep)}" selected>교체: ${FS.esc(p.rep.split('|')[0])} (대상 서버에 없음)</option>` : ''}</select>
        ${juF.locked ? '<span></span>' : `<button type="button" class="ju-del" onclick="juDropPart(${i})" aria-label="${n}번째 부품 빼기">${FS.icon('close', 14)}</button>`}</div>`;
    }).join('');
  document.getElementById('ju-new').style.display = juF.servers.some(s => !juAsset(s)) ? '' : 'none';
  juSum();
}
function juSum() {
  const n = juF.servers.length, list = juF.parts.filter(p => (p.desc || p.pn) && spQty(p.qty));
  document.getElementById('ju-sum').textContent = n && list.length ? list.map(p => `${p.desc || p.pn}: ${n}대 × ${spQty(p.qty)}개 = 총 ${n * spQty(p.qty)}개`).join('\n') : '';
}
// 고른 서버(앱에 있는)의 그 종류 부품 — 교체할 대상
function juTargets(key) {
  const m = new Map();
  juF.servers.map(juAsset).filter(Boolean).forEach(a => spLive(spOf(a)[key]).forEach(r => { const id = juRowId(key, r); if (!m.has(id)) m.set(id, spBody(SP_PARTS.find(p => p.key === key), r) || r.pn); }));
  return [...m].map(([id, text]) => ({ id, text }));
}
function juSet(i, k, v) {
  const p = juF.parts[i];
  if (!p) return;
  p[k] = v;
  if (k === 'key') { p.mode = 'add'; p.rep = ''; p.cat = v === 'etc' ? p.cat || '' : ''; juRender(); } else juSum();
}
function juSetMode(i, v) { const p = juF.parts[i]; p.mode = v ? 'replace' : 'add'; p.rep = v; }
function juAddPart() { juF.parts.push(juBlank()); juRender(); document.querySelector('#ju-parts .ju-part:last-child select')?.focus(); }
function juDropPart(i) { juF.parts.splice(i, 1); if (!juF.parts.length) juF.parts.push(juBlank()); juRender(); }
function juDrop(i) { juF.servers.splice(i, 1); juRender(); }

// 부품 표 붙여넣기 (메일·엑셀). 한 칸짜리 글자는 보통 붙여넣기
function juPaste(e) {
  if (juF.locked || !e.clipboardData) return;
  const text = sbHtmlToTsv(e.clipboardData.getData('text/html')) || e.clipboardData.getData('text/plain') || '';
  if (!text.includes('\t')) return;
  e.preventDefault();
  const rows = sbTsv(text), { groups, skipped } = sbFromRows(rows, { ...sbAutoMap(rows), type: -1 }), items = groups.flatMap(g => g.items);
  if (!items.length) { Toast.warn('부품 줄을 찾지 못했습니다'); return; }
  juF.parts = [...juF.parts.filter(p => p.pn || p.desc || p.qty), ...items.map(it => ({ ...juBlank(), key: it.key, cat: it.key === 'etc' ? it.cat : '', pn: it.pn, desc: it.desc, qty: it.qty ? String(it.qty) : it.rawQty }))];
  juRender();
  Toast.info(`부품 ${items.length}줄을 넣었습니다 — 구분과 서버 1대 기준 수량을 확인하세요${skipped.length ? ` (넣지 않은 줄 ${skipped.length}개)` : ''}`, 5000);
}

// 대상 서버 추가: S/N 여러 개(줄바꿈·쉼표·띄어쓰기) 또는 검색해서 고르기
const juSn = v => String(v || '').trim().toUpperCase();
function juWhy(a) {   // 고를 수 없는 이유
  const cid = document.getElementById('f-jb-customer').value;
  if (FS.installPending(a, jbProjects)) return '설치 완료 전인 서버입니다 (장비 화면에서 스펙을 고치세요)';
  if (cid && a.customer_id && a.customer_id !== cid) return '다른 고객사의 서버입니다';
  return '';
}
function juPut(a, serial) {
  if (juF.servers.some(s => a ? s.asset_id === a.id : juSn(s.serial) === serial)) return '';
  if (a) {
    const why = juWhy(a);
    if (why) return `${a.serial || a.hostname}: ${why}`;
    const c = document.getElementById('f-jb-customer');
    if (!c.value && a.customer_id && !document.getElementById('ju-cust').value.trim()) c.value = a.customer_id;
  }
  juF.servers.push({ id: juNewId(), asset_id: a ? a.id : '', serial: a ? a.serial || '' : serial, host: a ? a.hostname || '' : '', model: a ? a.model || '' : '' });
  return '';
}
function juAdd() {
  const box = document.getElementById('ju-q'), bad = [], left = [];
  // 표에서 복사한 줄은 S/N으로 보이는 첫 칸만 (모델명·대수가 S/N으로 들어가지 않게)
  const words = box.value.split(/\n/).flatMap(l => l.includes('\t') ? l.split('\t').map(x => x.trim()).filter(x => jbAssets.some(a => juSn(a.serial) === juSn(x)) || /^(?=.*\d)(?=.*[A-Z])[A-Z0-9-]{6,20}$/i.test(x)).slice(0, 1) : l.split(/[\s,;]+/)).map(juSn).filter(Boolean);
  if (!words.length) { box.focus(); return; }
  [...new Set(words)].forEach(w => {
    let hit = jbAssets.filter(a => juSn(a.serial) === w);
    if (!hit.length) hit = jbAssets.filter(a => juSn(a.hostname) === w);
    if (hit.length > 1) { bad.push(`${w}: 같은 서버가 ${hit.length}대라 아래 목록에서 고르세요`); left.push(w); return; }
    if (!hit.length && !/^(?=.*\d)[A-Z0-9-]{5,30}$/.test(w)) { bad.push(`${w}: S/N이 아닌 것으로 보입니다`); left.push(w); return; }
    const why = juPut(hit[0], w);
    if (why) { bad.push(why); left.push(w); }
  });
  box.value = left.join(' ');
  juSuggest(); juRender();
  if (bad.length) Toast.warn(bad.slice(0, 3).join(' / ') + (bad.length > 3 ? ` 외 ${bad.length - 3}건` : ''), 7000);
}
function juSuggest() {
  const box = document.getElementById('ju-sug'), q = document.getElementById('ju-q').value.trim().toLowerCase(), cid = document.getElementById('f-jb-customer').value;
  const has = v => String(v ?? '').toLowerCase().includes(q);
  const list = !q || /[\n\t,]/.test(q) ? [] : jbAssets.filter(a => (!cid || a.customer_id === cid) && !juF.servers.some(s => s.asset_id === a.id) && [a.hostname, a.serial, a.ip_address, a.work_name, a.model].some(has))
    .sort((a, b) => (a.hostname || '').localeCompare(b.hostname || '', 'ko', { numeric: true }) || (a.serial || '').localeCompare(b.serial || ''));
  box.style.display = list.length ? '' : 'none';
  box.innerHTML = list.slice(0, 8).map(a => `<button type="button" class="ju-sug" onclick="juPick('${a.id}')"><b class="mono">${FS.esc(a.serial || '-')}</b> <span>${FS.esc([a.hostname !== a.serial && a.hostname, a.work_name, a.model, cid ? '' : jbCustName(a.customer_id)].filter(Boolean).join(' · '))}</span></button>`).join('')
    + (list.length > 8 ? `<div class="ju-empty">외 ${list.length - 8}대 — 더 입력해서 좁히세요</div>` : '');
}
function juPick(id) {
  const a = jbAssets.find(x => x.id === id), why = a && juPut(a);
  if (why) { Toast.warn(why, 5000); return; }
  document.getElementById('ju-q').value = '';
  juSuggest(); juRender();
  document.getElementById('ju-q').focus();
}
function juKey(e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); juAdd(); } }

// 저장할 값 → { data: 작업에 함께 쓸 칸, whole: 새 작업의 upgrade, patch: 수정 때 쓸 경로 }. 잘못된 것이 있으면 안내하고 null
function juValue(old) {
  const fail = m => { Toast.error(m, 5000); return null; };
  const was = juIs(old) ? old : null;
  if ((!!was && was.status === '완료') !== juF.locked) return fail('그사이 다른 곳에서 작업 상태가 바뀌었습니다 — 창을 닫고 다시 여세요');
  const cid = document.getElementById('f-jb-customer').value, base = { customer_name: cid ? '' : document.getElementById('ju-cust').value.trim() };
  if (juF.locked) return { data: { ...base, asset_host: was.asset_host || '' }, patch: {} };
  if (document.getElementById('ju-q').value.trim()) { document.getElementById('ju-q').focus(); return fail('대상 서버 칸에 추가하지 않은 글자가 있습니다 — [추가]를 누르거나 지우세요'); }
  if (!juF.servers.length) return fail('대상 서버를 추가하세요');
  const clash = juF.servers.map(juAsset).find(a => a && juWhy(a));
  if (clash) return fail(`${clash.serial || clash.hostname}: ${juWhy(clash)}`);
  const parts = juF.parts.filter(p => p.pn.trim() || p.desc.trim() || String(p.qty).trim());
  if (!parts.length) return fail('증설할 부품을 적으세요');
  const bad = parts.find(p => !(p.pn.trim() || p.desc.trim()) || !spQty(p.qty));
  if (bad) return fail(bad.desc || bad.pn ? `'${bad.desc || bad.pn}'의 수량을 1 이상의 숫자로 적으세요` : '설명이나 P/N이 없는 부품이 있습니다');
  const P = {}, S = {}, patch = {}, del = firebase.firestore.FieldValue.delete();
  parts.forEach((p, order) => { P[p.id] = { key: p.key, cat: p.key === 'etc' ? spText(p.cat) || '기타' : '', pn: spText(p.pn), desc: spTrim(p.desc), qty: spQty(p.qty), mode: p.rep ? 'replace' : 'add', rep: p.rep || '', order }; });
  juF.servers.forEach((s, order) => { const a = juAsset(s); S[s.id] = { asset_id: s.asset_id || '', serial: (a && a.serial) || s.serial || '', host: (a && a.hostname) || s.host || '', model: (a && a.model) || spTrim(s.model), order }; });
  // 수정: 서버는 칸마다 써서 그사이 폰에서 누른 체크를 지우지 않음
  const now = was ? juServers(was) : [];
  Object.entries(S).forEach(([id, s]) => { const o = now.find(x => x.id === id); Object.entries(s).forEach(([k, v]) => { if (!o || o[k] !== v) patch[`upgrade.servers.${id}.${k}`] = v; }); });
  now.filter(s => !S[s.id]).forEach(s => { patch[`upgrade.servers.${s.id}`] = del; });
  patch['upgrade.parts'] = P;
  return { data: { ...base, asset_host: juHostText(juF.servers), asset_ids: Object.values(S).map(s => s.asset_id).filter(Boolean) }, whole: { servers: S, parts: P }, patch };
}

// ── 작업 상세 (PC·폰) ── 부품 → 서버마다 장착·인식 확인
function juHtml(j) {
  if (!juIs(j)) return '';
  const servers = juServers(j), parts = juParts(j), open = (j.status || '예정') === '예정', n = servers.length;
  return `<div class="ju-box"><div class="ju-h">증설 부품 <small>서버 1대 기준</small></div>
    ${parts.map(p => `<div class="ju-pv"><span class="ju-tag">${FS.esc(juKind(p))}</span><span class="ju-pv-t">${FS.esc(p.desc || p.pn)}${p.desc && p.pn ? `<small class="mono">P/N ${FS.esc(p.pn)}</small>` : ''}${
      p.mode === 'replace' ? `<small>기존 ${FS.esc(juRepText(p))} 교체</small>` : ''}</span><b>${p.qty}개</b>${n > 1 ? `<small class="ju-total">총 ${p.qty * n}개</small>` : ''}</div>`).join('')}
    <div class="ju-h">대상 서버 ${n}대 <small>${JU_CHECKS.map(([k, l]) => `${l} ${servers.filter(s => (s.checks || {})[k]).length}/${n}`).join(' · ')}</small></div>
    ${servers.map(s => {
      const a = juAsset(s), name = juName(s), sn = (a && a.serial) || s.serial;
      return `<div class="ju-sv"><div class="ju-sv-n">${a ? `<span class="jb-link${FS.isKo(name) ? '' : ' mono'}" onclick="jbOpenAsset('${a.id}')">${FS.esc(name)}</span>` : `<b class="mono">${name === sn ? 'S/N ' : ''}${FS.esc(name)}</b>`}
        <small>${FS.esc([sn && sn !== name && 'S/N ' + sn, (a && a.model) || s.model, a && FS.placeText(a), a && a.ip_address, !a && '앱에 없는 서버'].filter(Boolean).join(' · '))}</small></div>
        <div class="ju-cks">${JU_CHECKS.map(([k, l]) => { const c = (s.checks || {})[k];
          return `<button type="button" class="ju-ck${c ? ' on' : ''}" data-ju="${s.id}-${k}" aria-pressed="${!!c}"${open ? '' : ' disabled'} onclick="juToggle('${j.id}','${s.id}','${k}')"${c ? ` title="${FS.esc([c.by, c.at].filter(Boolean).join(' · '))}"` : ''}><span class="ju-ck-b">${c ? FS.icon('check', 14) : ''}</span>${l}</button>`; }).join('')}</div></div>`;
    }).join('')}</div>`;
}
function juToggle(id, sid, k) {
  const j = jbJobs.find(x => x.id === id), s = j && juServers(j).find(x => x.id === sid);
  if (!s || (j.status || '예정') !== '예정') return;
  const on = !!(s.checks || {})[k];
  FS.updateNow('jobs', id, { [`upgrade.servers.${sid}.checks.${k}`]: on ? firebase.firestore.FieldValue.delete() : { at: FS.localDate(), by: jbMe() } });
}

// ── 완료·되돌리기 ── 서버 하나의 구성이 어떻게 바뀌는지 { spec, keys, miss: 바꿀 기존 부품을 못 찾은 것 }
function juPlan(j, a) {
  const spec = spOf(a), keys = new Set(), miss = [], parts = juParts(j);
  parts.filter(p => p.mode === 'replace').forEach(p => {
    const all = (spec[p.key] || []).filter(r => r.up !== j.id && (!r.removed || r.upOff === j.id) && (p.rep === '*' || juRowId(p.key, r) === p.rep)), hit = p.rep === '*' ? all : all.filter(r => !r.removed).slice(0, 1);   // 하나를 고른 교체는 똑같은 줄이 둘이어도 한 줄만
    if (!hit.length) { miss.push(juRepText(p)); return; }
    hit.forEach(r => { r.removed = true; r.upOff = j.id; });
    keys.add(p.key);
  });
  parts.forEach(p => {
    const row = (sbSpecRows([{ key: p.key, cat: p.cat, pn: p.pn, desc: p.desc, qty: p.qty }])[p.key] || [])[0];
    if (!row) return;
    spec[p.key] = [...(spec[p.key] || []), { ...row, up: j.id }];
    keys.add(p.key);
  });
  return { spec: spClean(spec), keys: [...keys], miss };
}
// 완료 창에 보일 안내
function juPreview(j) {
  const servers = juServers(j), known = servers.filter(juAsset), miss = known.map(s => [juName(s), juPlan(j, juAsset(s)).miss]).filter(([, m]) => m.length);
  return `<div class="ju-note">${known.length ? `체크하지 않은 서버도 포함해 <b>${FS.esc(known.slice(0, 10).map(juName).join(', '))}${known.length > 10 ? ` 외 ${known.length - 10}대` : ''}</b>의 하드웨어 구성에 증설 부품을 넣습니다.` : ''}${known.length < servers.length ? ` 앱에 없는 서버 ${servers.length - known.length}대는 이 작업에만 기록이 남습니다.` : ''}
    ${miss.length ? `<div class="ju-warn">기존 부품을 찾지 못해 교체 없이 추가만 하는 서버: ${FS.esc(miss.map(([n, m]) => `${n} (${m.join(', ')})`).join(' / '))}</div>` : ''}</div>`;
}
const juLeft = j => juServers(j).filter(s => JU_CHECKS.some(([k]) => !(s.checks || {})[k])).map(juName);
function juApply(j, date) {
  let n = 0;
  juServers(j).forEach(s => {
    const a = juAsset(s);
    if (!a || juOwn(a, j.id)) return;   // 이미 넣은 서버에 두 번 넣지 않음
    const pl = juPlan(j, a);
    if (!pl.keys.length) return;
    FS.updateNow('assets', a.id, spPatch(a, pl.spec, pl.keys));
    FS.audit('수정', '장비', a.id, a.hostname, `파트 증설 (${date}): ${juParts(j).map(p => `${p.desc || p.pn} ×${p.qty}${p.mode === 'replace' ? ' (교체)' : ''}`).join(', ')}`);
    n++;
  });
  return n;
}
// 이 작업이 넣은 부품을 다른 증설 작업이 다시 교체했으면 그 작업부터 되돌려야 함 (순서가 바뀌면 이미 뺀 부품이 되살아남)
function juUndoBlocked(j) {
  const by = new Set(jbAssets.flatMap(a => a.spec ? Object.values(spOf(a)).flat().filter(r => r.up === j.id && r.upOff && r.upOff !== j.id).map(r => r.upOff) : []));
  if (!by.size) return false;
  const t = [...by].map(id => (jbJobs.find(x => x.id === id) || {}).title).filter(Boolean).join(', ');
  Toast.error(`이 작업에서 넣은 부품을 나중 증설 작업${t ? ` '${t}'` : ''}에서 교체했습니다 — 그 작업을 먼저 '예정'으로 되돌리세요`, 7000);
  return true;
}
const juInSpec = j => jbAssets.some(a => a.spec && Object.values(spOf(a)).some(l => l.some(r => r.up === j.id || r.upOff === j.id)));
function juUndo(j) {   // 이 작업이 넣은 줄만 빼고, 이 작업이 바꾼 기존 줄은 되살림
  let n = 0;
  jbAssets.forEach(a => {
    if (!a.spec) return;
    const spec = spOf(a), keys = [];
    Object.keys(spec).forEach(k => {
      if (!spec[k].some(r => r.up === j.id || r.upOff === j.id)) return;
      keys.push(k);
      spec[k] = spec[k].filter(r => r.up !== j.id).map(r => { if (r.upOff !== j.id) return r; const { removed, upOff, ...rest } = r; return rest; });
    });
    if (!keys.length) return;
    FS.updateNow('assets', a.id, spPatch(a, spClean(spec), keys));
    FS.audit('수정', '장비', a.id, a.hostname, `파트 증설 되돌림: ${j.title || ''}`);
    n++;
  });
  return n;
}
