// 장비·고객사 — 지역 표 (설치 그룹 = 지역 단위: 지역·대수·담당자를 한 표에서 추가·빼기·수정. 업무명은 서버마다 적음)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 gt. 그룹 데이터 모양은 customers-groups.js
//
// 프로젝트 창(추가·수정) 안에 그림. 저장은 프로젝트의 다른 칸과 함께 saveProject가 한 번에
const GT_COLS = [['site', '지역', 150], ['count', '대수', 64], ['contact', '현장 담당자', 130], ['phone', '현장 연락처', 120], ['install_date', '설치 예정일', 136]];
let gtRows = [];    // [{ id, isNew, base, site, name, count, …, removed, move }]  move = 뺀 그룹의 서버를 옮길 그룹 id ('' = 그룹 없음)
let gtHost = '';    // 표를 그린 자리
let gtPid = null;   // 등록된 프로젝트를 고치는 중이면 그 id

const gtQty = v => spQty(String(v ?? '').trim().replace(/\s*대$/, ''));   // '3대'도 받음
const gtFilled = r => !r.isNew || GT_COLS.some(([f]) => f !== 'site' && r[f]);
// 빈 줄: 아무것도 없거나, 앞줄 지역만 자동으로 채워진 줄 (그 지역의 다른 줄이 빠졌으면 '지역만' 있는 그룹으로 봄)
const gtBlank = r => !gtFilled(r) && (!r.site || (r.auto && gtRows.some(x => x !== r && !x.removed && igKey(x.site) === igKey(r.site) && (gtFilled(x) || !x.auto))));
const gtServers = r => r.isNew ? [] : allAssets.filter(a => a.project_id === gtPid && a.group_id === r.id);
const gtLabel = r => igLabel(r) || '(이름 없음)';
const gtNew = site => ({ id: igNewId(gtRows.length), isNew: true, site: site || '', auto: !!site, name: '', count: '', contact: '', phone: '', install_date: '' });

function gtStart(host, pid) {
  if (gtHost && gtHost !== host) document.getElementById(gtHost).innerHTML = '';
  gtHost = host; gtPid = pid || null;
  const p = pid && allProjects.find(x => x.id === pid);
  gtRows = igList(p).map(g => { const r = { id: g.id, batch: g.batch || '', name: g.name || '', specN: igSpecRows(g) };   // name: 예전 그룹 이름(표에서는 고치지 않음, 같은 지역 구분용)
   GT_COLS.forEach(([f]) => { r[f] = String(g[f] || ''); }); return { ...r, base: { ...r } }; });
  if (!gtRows.length) gtRows.push(gtNew());
  gtRender();
}
function gtEnd() { if (gtHost) document.getElementById(gtHost).innerHTML = ''; gtRows = []; gtHost = ''; gtPid = null; }
function gtDirty() { return gtRows.some(r => r.isNew ? !gtBlank(r) : r.removed || GT_COLS.some(([f]) => r[f] !== r.base[f])); }

function gtRender(focus) {
  const edit = !!gtPid;
  const body = gtRows.map((r, i) => {
    const n = gtServers(r).length;
    if (r.removed) {
      const opts = gtRows.filter(x => x !== r && !x.removed && !gtBlank(x)).map(x => `<option value="${x.id}"${r.move === x.id ? ' selected' : ''}>${FS.esc(gtLabel(x))}(으)로 옮김</option>`).join('');
      return `<tr class="gt-off"><td colspan="${GT_COLS.length + (edit ? 1 : 0)}"><s>${FS.esc(gtLabel(r))}</s> — 저장하면 빠집니다${r.specN ? ' · 넣어 둔 스펙도 지워집니다' : ''}${
        n ? ` · 서버 ${n}대는 <select class="form-select" aria-label="서버 옮길 곳" onchange="gtRows[${i}].move=this.value"><option value="">지우지 않고 '지역 없음'으로 옮김</option>${opts}</select>` : ''}</td>
        <td><button type="button" class="btn btn-ghost btn-sm" onclick="gtUndo(${i})">되돌리기</button></td></tr>`;
    }
    const over = n - (gtQty(r.count) || Infinity);
    return `<tr>${GT_COLS.map(([f, l]) => `<td><input class="form-input" type="${f === 'install_date' ? 'date' : 'text'}"${f === 'count' ? ' inputmode="numeric" placeholder="미정"' : ''}${f === 'site' ? ' autocomplete="off"' : ''}${{ site: ' data-ime="ko"', contact: ' data-ime="ko"', phone: ' data-ime="tel" inputmode="tel"' }[f] || ''} data-gt="${i}-${f}" value="${FS.esc(r[f])}" aria-label="${i + 1}번째 줄 ${l}" oninput="gtSet(${i},'${f}',this.value)" onkeydown="gtKey(event,${i})"></td>`).join('')}${
      edit ? `<td class="gt-n">${r.isNew ? '<span class="text-hint">저장 후 입력</span>' : `${n}대${over > 0 ? `<div class="sb-flag">${over}대 초과</div>` : ''}<button type="button" class="btn btn-sm" onclick="gtSpec(${i})">스펙·상세</button>`}</td>` : ''}
      <td><button type="button" class="btn btn-ghost btn-sm" onclick="gtRemove(${i})" aria-label="${i + 1}번째 줄 빼기">빼기</button></td></tr>`;
  }).join('');
  document.getElementById(gtHost).innerHTML = `<div class="gt-wrap"><table class="gt-table"><thead><tr>${GT_COLS.map(([, l, w]) => `<th style="min-width:${w}px">${l}</th>`).join('')}${edit ? '<th style="min-width:110px">서버 · 스펙</th>' : ''}<th></th></tr></thead><tbody>${body}</tbody></table></div>
    <div class="gt-foot"><button type="button" class="btn btn-sm" onclick="gtAdd()">+ 지역 추가</button><span class="gt-sum" id="gt-sum"></span></div>`;
  gtSum();
  if (focus) document.querySelector(`#${gtHost} [data-gt="${focus}"]`)?.focus();
}
function gtSum() {
  const on = gtRows.filter(r => !r.removed && !gtBlank(r)), n = on.reduce((s, r) => s + (gtQty(r.count) || 0), 0), unk = on.filter(r => !r.count.trim()).length;
  document.getElementById('gt-sum').textContent = on.length ? `지역 ${on.length}개 · ${n}대${unk ? ` (대수 미정 ${unk}개)` : ''}` : '';
}
function gtSet(i, f, v) { gtRows[i][f] = v; if (f === 'site') gtRows[i].auto = false; gtSum(); }
function gtKey(e, i) {   // 마지막 줄에서 Enter → 다음 줄
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  if (i === gtRows.length - 1) gtAdd(); else document.querySelector(`#${gtHost} [data-gt="${i + 1}-site"]`)?.focus();
}
function gtAdd() {   // 그룹 = 지역 하나
  gtRows.push(gtNew());
  gtRender(`${gtRows.length - 1}-site`);
}
function gtDrop(i) {
  const r = gtRows[i];
  if (r.isNew) { gtRows.splice(i, 1); gtRows.forEach(x => { if (x.move === r.id) x.move = ''; }); return; }
  r.removed = true; r.move = '';
  gtRows.forEach(x => { if (x.move === r.id) x.move = ''; });   // 여기로 옮기려던 서버는 다시 '그룹 없음'
}
function gtRemove(i) { gtDrop(i); if (!gtRows.length) gtRows.push(gtNew()); gtRender(); }
function gtUndo(i) { gtRows[i].removed = false; gtRender(); }

// 확인: 문제가 있으면 알리고 null, 아니면 쓸 줄 (빈 줄은 뺌)
function gtCheck() {
  const on = gtRows.filter(r => !r.removed && !gtBlank(r)), seen = new Map();
  const bad = (r, f, msg) => { Toast.error(msg); document.querySelector(`#${gtHost} [data-gt="${gtRows.indexOf(r)}-${f}"]`)?.focus(); return null; };
  for (const r of on) {
    if (!r.site.trim() && !(r.name || '').trim()) return bad(r, 'site', '지역을 입력하세요');
    if (r.count.trim() && !gtQty(r.count)) return bad(r, 'count', '대수는 1 이상의 정수로 입력하세요 (모르면 비워 두세요)');
    const k = igKey(gtLabel({ batch: r.batch, site: r.site.trim(), name: (r.name || '').trim() }));
    if (seen.has(k)) return bad(r, 'site', `'${gtLabel(r)}' 이(가) 두 번 있습니다 — 같은 지역은 한 줄로 적어 주세요`);
    seen.set(k, r);
  }
  return on;
}
const gtValue = (r, f) => f === 'count' ? gtQty(r.count) || 0 : r[f].trim();
// 새 프로젝트에 넣을 groups 맵
function gtMap(rows) {
  return Object.fromEntries(rows.map((r, i) => {
    const g = { count: 0, spec: {}, order: Date.now() + i };
    IG_FIELDS.forEach(f => { g[f] = ''; });
    GT_COLS.forEach(([f]) => { g[f] = gtValue(r, f); });
    return [r.id, g];
  }));
}

async function gtSpec(i) {   // 지역 하나의 스펙·상세 — 고친 것이 있으면 물어보고 프로젝트 창을 먼저 저장한 뒤 엶
  const id = gtRows[i].id, pid = gtPid, out = gtRows.filter(r => r.removed).length;
  if (projDirty() && !await Dialog.confirm(`고친 내용을 저장하고 이 지역의 스펙·상세를 열까요?${out ? `\n\n빼기로 한 지역 ${out}개도 빠집니다.` : ''}`, out > 0)) return;
  if (gtPid !== pid) return;
  if (await saveProject()) igOpen(id, pid);
}
// 등록된 프로젝트에서 바꾼 지역만: { patch: 쓸 칸, groups: 저장 뒤의 지역, moves: 옮길 서버, log, gone } — 쓰기는 saveProject가 한 번에
function gtPatch(p, rows) {
  const live = p.groups || {}, patch = {}, del = firebase.firestore.FieldValue.delete(), log = [], moves = [];
  let gone = 0;
  const local = { ...live };
  const fresh = gtMap(rows.filter(r => r.isNew));
  Object.entries(fresh).forEach(([id, g]) => { patch['groups.' + id] = g; local[id] = g; log.push('추가 ' + igLabel(g)); });
  rows.filter(r => !r.isNew).forEach(r => {   // 바꾼 칸만. 그사이 다른 곳에서 지운 그룹은 되살리지 않음
    const ch = GT_COLS.filter(([f]) => r[f].trim() !== r.base[f]);
    if (!ch.length) return;
    if (!live[r.id]) { gone++; return; }
    ch.forEach(([f]) => { patch[`groups.${r.id}.${f}`] = gtValue(r, f); local[r.id] = { ...local[r.id], [f]: gtValue(r, f) }; });
    log.push(`수정 ${igLabel(local[r.id])}`);
  });
  gtRows.filter(r => r.removed && live[r.id]).forEach(r => {
    const to = r.move && local[r.move] ? r.move : '';
    gtServers(r).forEach(a => moves.push([a.id, to]));
    patch['groups.' + r.id] = del; delete local[r.id];
    log.push(`뺌 ${igLabel(live[r.id])}`);
  });
  return { patch, groups: local, moves, log, gone };
}
