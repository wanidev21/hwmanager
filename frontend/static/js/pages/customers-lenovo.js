// 장비·고객사 — 레노버 부품 엑셀(support.lenovo.com에서 S/N으로 받은 PartsExport_Serial-….xlsx) → 스펙 표 (PC)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 lv. 스펙 표는 customers-sheet.js, 부품 해석은 customers-bom.js, 구성 모양은 customers-spec.js
//
// 파일 이름의 S/N으로 서버를 찾고, 쓸 부품만 골라 스펙 표에 넣음 (저장은 스펙 표의 [저장]). 여러 서버의 파일은 같은 부품끼리 한 줄로 모아 한 번만 고름
// 넣을지와 종류를 정하는 순서: Commodity Type → 설명 → '확인 필요'. 저장된 같은 P/N에서는 이름만. P/N 옆 [검색]은 제조사와 P/N만 보냄
const LV_HEAD = { desc: 'description', type: 'commodity type', pn: 'part number', qty: 'installed qty' };
let lvFiles = [];   // [{ id: 서버, rows: 부품 줄, sn: 맞춘 S/N, at: 파일로 넣었을 때만 파일 이름의 시각, raw: 이미 표에 붙은 줄(고른 것으로 바꿈) }]
let lvParts = [];   // [{ pn, src: 엑셀의 설명, desc, on, key, cat, flag, known, tier, qty: { 서버 id: 수량 } }]
let lvNotes = [], lvMore = false, lvEdited = false, lvBusy = false;

// Commodity Type 값이 든 열 (머리글 없이 복사한 표를 알아봄). 없으면 -1
const LV_TYPE = /^(PROCESSORS|MEMORY|DRIVES AND STORAGE|TRANSCEIVERS|LINE CORDS|CHASSIS|ADAPTERS|POWER AND COOLING|CABLES|ELECTRONIC CARDS|MECHANICAL( PART| ASSEMBLY)?|LABELS|ACCKIT|CAPACITORS|SYSTEM BOARDS)( - .+)?$/;
const LV_PN = /^\d{2}[A-Z]{1,2}\d{3,4}$/i;   // 레노버 부품 번호 (03NY513·46M6205)
function lvTypeCol(rows) {
  for (let c = 0, w = Math.max(0, ...rows.map(r => r.length)); c < w; c++) {
    const v = rows.map(r => sbCell(r[c])).filter(Boolean), hit = v.filter(x => LV_TYPE.test(x));
    // 몇 줄만 복사했어도 모든 줄이 'Commodity Type · 레노버 P/N · 수량'이면 맞음
    if (c && v.length && rows.filter(r => r.some(x => sbCell(x))).every(r => LV_TYPE.test(sbCell(r[c])) && LV_PN.test(sbCell(r[c + 1])) && spQty(r[c + 2]))) return c;
    if (hit.length > 2 && hit.length >= v.length * .8 && hit.some(x => x.includes(' - '))) return c;
  }
  return -1;
}
// 엑셀의 칸들 → [{ pn, desc, type, qty }]. 머리글이 없으면 엑셀의 열 순서(설명 · Commodity Type · P/N · 수량)로 봄. 레노버 부품 표가 아니면 null
function lvRows(rows) {
  const low = r => r.map(c => sbCell(c).toLowerCase()), at = rows.findIndex(r => { const h = low(r); return Object.values(LV_HEAD).every(n => h.includes(n)); });
  const t = at < 0 ? lvTypeCol(rows) : -1;
  if (at < 0 && (t < 1 || !rows.some(r => sbCell(r[t + 1])) || !rows.some(r => spQty(r[t + 2])))) return null;
  const h = at < 0 ? [] : low(rows[at]), col = at < 0 ? { desc: t - 1, type: t, pn: t + 1, qty: t + 2 } : Object.fromEntries(Object.entries(LV_HEAD).map(([k, n]) => [k, h.indexOf(n)]));
  return rows.slice(at + 1).map(r => Object.fromEntries(Object.entries(col).map(([k, i]) => [k, sbCell(r[i])]))).filter(r => (r.pn || r.desc) && r.qty !== '0');
}
// Commodity Type과 설명으로 본 종류. tier 1 = 넣음, 2 = 보이되 끔, 3 = 접어 둠(더미·라벨·나사 등). sure: false = 확인 필요
function lvKind(type, desc) {
  const T = type.toUpperCase(), has = re => re.test(desc), k = (key, cat = '', tier = 1, sure = true) => ({ key, cat, tier, sure });
  const etc = (cat, tier) => k('etc', cat, tier), g = sbGuess(desc);
  if (has(/\b(dummy|filler|blank|label)\b/i)) return etc('기타', 3);
  if (/^PROCESSORS/.test(T)) return k('cpu');
  if (/^MEMORY/.test(T)) return k('memory');
  if (/^DRIVES/.test(T)) return has(/back\s*plane|\bcage\b|\btray\b/i) ? etc(g.cat || '기타', 3) : k('disks');
  if (/^TRANSCEIVERS/.test(T)) return etc('Transceiver', 1);
  if (/^LINE CORDS/.test(T)) return k('power_cable');
  if (/^CHASSIS/.test(T)) return etc('Chassis', 2);
  if (/^ADAPTERS/.test(T)) {
    if (has(/\briser\b/i)) return etc(g.cat || 'Riser', 2);
    if (has(/\bhba\b|host\s*bus\s*adapter|fib(re|er)\s*channel|\bfc\b/i)) return k('hba');
    if (/RAID/.test(T)) return k('raid_ctrl');
    if (/NETWRK|NETWORK/.test(T)) return k('nic');
    if (['nic', 'raid_ctrl', 'gpu'].includes(g.key)) return k(g.key, '', 1, false);
    return k('etc', '기타', 2, false);
  }
  if (/^POWER AND COOLING/.test(T)) return /PWR_SUPPLY/.test(T) ? k('psu') : /HEATSINK/.test(T) ? etc('Heatsink', 2) : /FAN/.test(T) ? etc('Fan Module', 2) : etc('기타', 3);
  if (/^CABLES/.test(T)) return etc('케이블', has(/\binternal\b/i) ? 3 : 2);
  if (/^ELECTRONIC CARDS/.test(T)) return g.key === 'gpu' ? k('gpu', '', 1, false) : has(/back\s*plane/i) ? etc('Backplane', 2) : etc('기타', 3);
  if (/^MECHANICAL/.test(T)) return has(/\brails?\b/i) && !has(/\bCMA\s+for\b|cable\s*management/i) ? k('rail') : etc('기타', 3);
  if (/^(LABELS|ACCKIT|CAPACITORS|SYSTEM BOARDS)/.test(T)) return etc('기타', 3);
  // 분류 없이 P/N·설명만 있는 표: 껍데기·고정 부품과 내부 케이블·메인보드·CMA는 접고, 설명으로 모르는 것은 보이게
  if (!T && (['메인보드', 'CMA'].includes(g.cat) || has(/^mechanical\b|\bmiscellaneous\b|\bfasteners?\b|^super\s*cap|\bEIA\b|\bcable,?\s*internal\b/i))) return etc(g.cat || '기타', 3);
  if (!T && g.cat === 'Transceiver') return k('etc', g.cat, 1, false);
  return g.sure && g.key !== 'etc' ? k(g.key, '', 1, false) : k('etc', g.cat, 2, false);   // 처음 보는 종류: 버리지 않고 확인
}
// Commodity Type 없이 P/N·설명만 옮긴 레노버 부품 목록인지: 레노버 P/N이 대부분이고 더미·라벨 같은 부속이 섞여 있음 (쓸 부품만 추린 표는 아님)
const lvRaw = items => items.length > 4 && items.filter(r => LV_PN.test(r.pn) && r.desc).length >= items.length * .8 && items.some(r => lvKind('', r.desc).tier === 3);
// 디스크는 모델만으로 용량·종류가 안 읽히면 '종류 · 용량 · 모델'로
const lvDisk = t => { const x = spParseDisk(t); return x.capacity + '|' + x.type; };
const lvName = (key, r) => key !== 'disks' || lvDisk(r.model) === r.capacity + '|' + r.type ? r.model : [r.type, r.capacity, r.model].map(x => x || '-').join(' · ');
// 앱에 저장된 P/N → { name } (나중에 고친 서버의 이름)
function lvKnown() {
  const map = new Map(), time = a => a.updated_at && a.updated_at.toMillis ? a.updated_at.toMillis() : +new Date(a.updated_at || 0) || 0;
  allAssets.filter(a => a.spec).sort((a, b) => time(a) - time(b)).forEach(a => Object.entries(spClean(a.spec)).forEach(([key, rows]) => rows.filter(r => r.pn && !icHas([r])).forEach(r => {
    const name = lvName(key, r);
    if (name) map.set(r.pn.toUpperCase(), { name });
  })));
  return map;
}
// 저장된 이름이 엑셀 설명과 같은 부품을 말하는지 (숫자가 든 낱말이나 4글자 넘는 낱말이 하나라도 같으면). 줄이 밀려 저장된 기록이 다른 서버로 퍼지지 않게
const lvWords = t => new Set((String(t).toLowerCase().match(/[a-z0-9가-힣.]+/g) || []).filter(w => (/\d/.test(w) ? w.length > 2 : w.length > 3) && !/^(thinksystem|lenovo)$/.test(w)));
const lvSame = (a, b) => { const x = lvWords(a), y = [...lvWords(b)]; return !x.size || !y.length || y.some(w => x.has(w)); };
// 부품 한 줄을 넣을지·종류·이름. 넣을지와 종류는 엑셀의 분류로만 정하고(부속까지 저장한 적이 있어도 기준이 흔들리지 않게), 저장된 P/N에서는 고쳐 둔 이름만 가져옴
function lvPick(r, known) {
  const k = lvKind(r.type, r.desc), w = r.pn && known.get(r.pn.toUpperCase()), name = (w && w.name) || '';
  // 디스크 이름은 엑셀과 용량·종류가 같게 읽힐 때만 (이름에 용량이 없거나 잘못 저장된 값이 퍼지지 않게)
  const use = name && (!r.desc || (lvSame(name, r.desc) && (k.key !== 'disks' || lvDisk(name) === lvDisk(r.desc))));
  return { on: k.tier === 1, tier: k.tier, key: k.key, cat: k.cat, desc: use ? name : r.desc, flag: k.sure ? '' : '종류 확인', known: !!use };
}

async function lvFilesIn(list) {   // 고르거나 끌어다 놓은 파일들
  const files = [...list], session = ssEdit;   // ssEdit은 스펙 표를 열고 닫을 때마다 새것
  if (FS.pcOnly('레노버 엑셀 넣기') || !ssPid || !files.length || lvBusy) return;
  lvBusy = true;
  const got = new Map(), notes = [];
  try {
    await FS.loadXlsx();
    for (const f of files) {
      const skip = m => notes.push(`${f.name}: ${m}`);
      if (!/\.xlsx$/i.test(f.name) || f.size > 5e6) { skip('레노버에서 받은 xlsx 파일이 아닙니다'); continue; }
      let rows = [];
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
        for (const n of wb.SheetNames) if (!rows.length) rows = lvRows(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' })) || [];
      } catch (e) { console.warn('[lvFilesIn]', e); }
      if (ssEdit !== session) return;   // 읽는 사이 창을 닫거나 다시 엶
      if (!rows.length) { skip('부품 표를 찾지 못했습니다'); continue; }
      // 받은 시각과 내려받기 번호 '(1)'만 떼고 나머지는 모두 S/N으로 봄 (앞부분만 같은 다른 서버에 들어가지 않게)
      const sn = (f.name.match(/Serial-(.+?)(?:_\d{4}(?:-\d\d){5})?(?:\s*\(\d+\))?\.xlsx$/i) || [])[1];
      if (!sn) { skip('파일 이름에 S/N이 없습니다 — 엑셀의 표를 복사해 그 서버의 스펙 표에 붙여 넣으세요'); continue; }
      const S = sn.trim().toUpperCase(), same = a => ssSn(a) === S, hit = ssServers().filter(same);
      if (hit.length !== 1) { skip(hit.length ? `S/N ${S} 서버가 ${hit.length}대라 넣지 않았습니다` : allAssets.some(same) ? `S/N ${S}은(는) 다른 프로젝트의 서버입니다` : `S/N ${S} 서버가 없습니다 — 서버 표에서 먼저 등록하세요`); continue; }
      if (ssLock(hit[0])) { skip('설치 완료한 서버라 넣지 않았습니다'); continue; }
      // 같은 서버의 파일이 여럿이면 파일 이름의 받은 시각이 늦은 것
      const at = (f.name.match(/\d{4}(-\d\d){5}/) || [''])[0], was = got.get(hit[0].id);
      if (was) notes.push(`S/N ${S}의 파일이 여럿이라 하나만 씁니다 (파일 이름의 시각이 늦은 것)`);
      if (!was || at >= was.at) got.set(hit[0].id, { id: hit[0].id, rows, at, sn: S });
    }
  } catch (e) { console.warn('[lvFilesIn]', e); Toast.error('엑셀을 읽는 기능을 불러오지 못했습니다 — 연결을 확인하고 다시 시도하세요'); return; }
  finally { lvBusy = false; }
  if (ssEdit !== session) return;
  if (lvFiles.length) { Toast.warn('부품을 고르는 중이라 새 파일은 넣지 않았습니다 — 마친 뒤 다시 넣으세요', 5000); return; }
  if (!got.size) { Toast.warn(notes.join(' / '), 8000); return; }
  lvOpen([...got.values()], notes);
}
function lvDrop(e) {
  if (!e.dataTransfer || !e.dataTransfer.files.length) return;
  e.preventDefault();
  lvFilesIn(e.dataTransfer.files);
}
function lvOpen(files, notes = []) {
  const known = lvKnown(), by = new Map();
  files.forEach(f => { const a = ssAsset(f.id); ssStart(a); f.sn = f.sn ?? ssSn(a); });   // 고르는 사이 바뀐 구성을 저장 때 알아채도록 지금 구성을 기준으로
  files.forEach(f => f.rows.forEach(r => {
    const id = r.pn + '|' + r.desc, p = by.get(id) || { pn: r.pn, src: r.desc, ...lvPick(r, known), qty: {}, bad: {} };
    by.set(id, p);
    const q = spQty(r.qty);
    if (!q) p.bad[f.id] = p.bad[f.id] || r.qty;   // 빈 값이나 숫자가 아닌 수량
    p.qty[f.id] = (p.qty[f.id] || 0) + (q || 0);   // 같은 부품이 여러 줄이면 합침
  }));
  const order = p => p.tier * 100 + SP_PARTS.findIndex(x => x.key === p.key);
  lvFiles = files; lvNotes = notes; lvMore = lvEdited = false;
  lvParts = [...by.values()].sort((a, b) => order(a) - order(b));
  document.getElementById('lv-cats').innerHTML = [...SP_CATS, 'Transceiver', '케이블'].map(v => `<option value="${FS.esc(v)}">`).join('');
  document.getElementById('lv-modal').style.display = 'flex';
  lvRender();
}
async function lvClose(force) {
  if (force !== true && lvEdited && !await Dialog.confirm('고른 내용을 넣지 않고 닫으시겠습니까?', true)) return;
  document.getElementById('lv-modal').style.display = 'none';
  lvFiles = []; lvParts = []; lvNotes = [];
}
function lvSet(i, k, v) {
  const p = lvParts[i];
  p[k] = k === 'desc' || k === 'cat' ? v.trim() : v;
  lvEdited = true;
  if (k === 'desc') return;
  if (k === 'key' || k === 'cat') { p.flag = ''; p.on = true; }
  if (k === 'key' && v === 'etc' && !p.cat) p.cat = '기타';
  setTimeout(() => {   // 다시 그려도 Tab으로 옮긴 칸의 포커스 유지
    const el = document.activeElement, label = el && el.closest('#lv-table') && el.getAttribute('aria-label');
    lvRender();
    if (label) [...document.querySelectorAll('#lv-table [aria-label]')].find(x => x.getAttribute('aria-label') === label)?.focus();
  }, 0);
}
// 표에 적을 수량. 빈 칸과 숫자가 섞였으면 '4+?'로 적어 저장 전에 고치게 함 (빈 수량은 저장이 됨)
const lvNum = (p, id) => id in p.bad ? p.bad[id] || (p.qty[id] ? p.qty[id] + '+?' : '') : String(p.qty[id]);
function lvQty(p) {   // 서버마다 같으면 숫자 하나, 다르면 서버별로
  const q = lvFiles.map(f => !(f.id in p.qty) ? '없음' : lvNum(p, f.id) || '(빈 칸)');
  return q.every(n => n === q[0]) ? q[0] : lvFiles.map((f, i) => `${ssName(ssAsset(f.id) || {})}: ${q[i]}`).join('\n');
}
const lvFlag = p => [p.flag, Object.keys(p.bad).length && '수량 확인'].filter(Boolean).join(' · ');
function lvRender() {
  if (!lvFiles.length) return;
  const rest = lvParts.filter(p => p.tier === 3 && !p.on).length, on = lvParts.filter(p => p.on), ask = lvParts.filter(p => lvFlag(p) && (p.on || p.tier < 3)).length;
  document.getElementById('lv-info').innerHTML = `<b>${lvFiles.map(f => FS.esc(ssName(ssAsset(f.id) || {}))).join(', ')}</b>${lvFiles.length > 1 ? ` (${lvFiles.length}대 — 고른 내용이 모두에 들어갑니다)` : ''}`;
  const had = lvFiles.filter(f => lvNow(f.id).some(r => (r.pn || r.desc) && !(f.raw || []).includes(r))).map(f => ssName(ssAsset(f.id) || {}));
  document.getElementById('lv-note').textContent = lvNotes.join('\n');
  document.getElementById('lv-had').textContent = had.length ? `이미 스펙이 있는 서버(${had.join(', ')})는 여기서 고른 부품 종류만 바뀌고 나머지는 남습니다` : '';
  document.getElementById('lv-table').innerHTML = `<table class="sb-table"><thead><tr><th>넣기</th><th>구분</th><th>P/N</th><th>설명</th><th>수량</th><th>참고</th></tr></thead><tbody>${lvParts.map((p, i) => p.tier === 3 && !p.on && !lvMore ? '' :
    `<tr class="${p.on ? '' : 'off'}"><td><input type="checkbox"${p.on ? ' checked' : ''} onchange="lvSet(${i}, 'on', this.checked)" aria-label="${i + 1}번째 부품 넣기"></td>
      <td><div class="sb-sec"><select class="form-select" onchange="lvSet(${i}, 'key', this.value)" aria-label="${i + 1}번째 부품 종류">${SP_PARTS.map(x => `<option value="${x.key}"${x.key === p.key ? ' selected' : ''}>${x.label}</option>`).join('')}</select>${
        p.key === 'etc' ? `<input type="text" class="form-input" list="lv-cats" value="${FS.esc(p.cat)}" onchange="lvSet(${i}, 'cat', this.value)" aria-label="${i + 1}번째 부품 구분">` : ''}</div></td>
      <td class="lv-pn"><span class="mono">${FS.esc(p.pn || '-')}</span>${p.pn ? ` <a href="https://www.google.com/search?q=${FS.esc(encodeURIComponent('Lenovo ' + p.pn))}" target="_blank" rel="noopener noreferrer" aria-label="${FS.esc(p.pn)} 검색 (새 탭)">검색 ↗</a>` : ''}</td>
      <td class="lv-desc"><input type="text" class="form-input" value="${FS.esc(p.desc)}" oninput="lvSet(${i}, 'desc', this.value)" aria-label="${i + 1}번째 부품 설명" autocomplete="off" spellcheck="false">${p.known && p.desc !== p.src ? `<div class="text-hint">엑셀: ${FS.esc(p.src)}</div>` : ''}</td>
      <td class="lv-q">${FS.esc(lvQty(p))}</td>
      <td>${lvFlag(p) ? `<span class="sb-flag">${FS.esc(lvFlag(p))}</span>` : p.known && p.desc !== p.src ? '<span class="text-hint">저장된 이름</span>' : ''}</td></tr>`).join('')}</tbody></table>`;
  const more = document.getElementById('lv-more');
  more.style.display = rest || lvMore ? '' : 'none';
  more.textContent = lvMore ? '더미·라벨 등 접기' : `더미·라벨·내부 케이블 등 ${rest}줄 보기`;
  document.getElementById('lv-ask').textContent = ask ? `확인이 필요한 부품 ${ask}줄` : '';
  const btn = document.getElementById('lv-apply');
  btn.disabled = !on.length; btn.textContent = on.length ? `부품 ${on.length}줄 넣기` : '넣기';
}
function lvToggle() { lvMore = !lvMore; lvRender(); }
const lvNow = id => ssEdit[id] ? ssEdit[id].rows : ssAsset(id) ? ssLoad(ssAsset(id)) : [];
// 부품 종류. 기타 부품은 구분까지 (라이저는 슬롯이 달라도 하나로)
const lvCat = v => spText(v).replace(/[[\]]/g, '') || '기타';   // spClean과 같은 모양
const lvGroup = (key, cat) => key === 'etc' ? 'etc:' + (/^riser/i.test(cat) ? 'riser' : String(cat).toLowerCase()) : key;

function lvApply() {
  const on = lvParts.filter(p => p.on);
  if (!on.length || FS.pcOnly('레노버 엑셀 넣기')) return;
  const bare = on.find(p => !p.pn && !p.desc);
  if (bare) { Toast.error('설명이 비어 있는 부품이 있습니다'); return; }
  const done = [], gone = [];
  lvFiles.forEach(f => {
    const a = ssAsset(f.id), mine = on.filter(p => f.id in p.qty);
    if (!a || a.project_id !== ssPid || ssLock(a) || ssSn(a) !== f.sn || (f.at !== undefined && ssServers().filter(x => ssSn(x) === f.sn).length > 1)) { gone.push(f.id); return; }
    if (!mine.length) return;
    const e = ssStart(a), kinds = new Set(mine.map(p => { const c = lvCat(p.cat), k = p.key === 'etc' ? sbKind(c, '').key : p.key; return lvGroup(k, c); }));
    const stay = e.rows.filter(r => { if ((f.raw || []).includes(r)) return false; const [k, l] = Object.entries(ssSpec([r]))[0] || []; return k ? !kinds.has(lvGroup(k, l[0].cat)) : r.qty || r.cat; });   // 적다 만 줄은 남겨 저장할 때 알림
    e.undo.push(e.rows.map(r => ({ ...r })));
    if (e.undo.length > 50) e.undo.shift();
    e.rows = [...mine.map(p => ({ ...ssBlank(), pn: p.pn, desc: p.desc, qty: lvNum(p, f.id), cat: p.key === 'etc' ? lvCat(p.cat) : SP_PARTS.find(x => x.key === p.key).label })), ...stay];
    done.push(f.id);
  });
  lvClose(true);
  if (done.length) ssPick(done.includes(ssId) ? ssId : done[0]); else ssList();
  if (done.length) Toast.success(`서버 ${done.length}대에 넣었습니다 — 아직 저장 전입니다`);
  if (gone.length) Toast.warn(`그사이 삭제·이동·설치 완료되었거나 S/N이 바뀐 서버 ${gone.length}대에는 넣지 않았습니다`, 6000);
}
