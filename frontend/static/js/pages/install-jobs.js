// 설치 예정일(지역) ↔ 작업 일정 — 장비·고객사와 작업 일정 화면이 같이 씀
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 ij (jb·ig로 시작하는 것은 두 화면에서 옮겨 온 공용 함수)
//
// 지역의 설치 예정일(projects.groups.<id>.install_date)을 넣으면 그 지역의 '신규 설치' 작업을 하나 만들고, 날짜를 바꾸면 같이 옮김.
// 지역 작업 = 같은 project_id·group_id의 '신규 설치' 중 장비·장애 티켓을 고르지 않은 것 (서버 하나만 따로 잡은 작업은 옮기지 않음)
const IJ_TYPE = '신규 설치';
let ijJobs = [], ijTpls = [];   // 장비·고객사 화면이 구독한 작업·준비 템플릿
let ijLast = Promise.resolve();   // 앞의 등록이 끝난 뒤 다음 변경을 처리 (날짜를 연달아 바꿔도 두 건이 되지 않게)

// 처음 쓸 때의 기본 템플릿 (준비 템플릿에서 고치면 팀 공용으로 저장됨)
const IJ_TEMPLATES = [
  { name: '부품 교체', items: [
    ['출입 신청', 3], ['교체 부품 수령 · P/N 확인', 2], ['작업계획서 · 작업 승인', 2],
    ['고객 담당자 일정 · 작업 시간 확인', 1], ['공구 · 정전기 방지 밴드', 0] ] },
  { name: '펌웨어 업데이트', items: [
    ['대상 버전 · 릴리스 노트 확인', 5], ['출입 신청', 3], ['작업계획서 · 롤백 계획', 2],
    ['서비스 중단 시간 고객 확인', 2], ['펌웨어 파일 USB 준비', 1] ] },
  { name: '신규 설치', items: [
    ['반입 장비 · 수량 확인', 3], ['출입 · 장비 반입 신청', 3], ['랙 위치 · 전원 · 케이블 확인', 2],
    ['IP · hostname 정보 받기', 2], ['납품확인서 준비', 1] ] },
  { name: '정기 점검', items: [
    ['출입 신청', 3], ['이전 점검 이슈 확인', 1], ['점검표 준비', 1] ] },
].map((t, i) => ({ id: null, idx: i, name: t.name, order: i, items: t.items.map(([text, due_days]) => ({ text, due_days })) }));
function jbNewItemId() { return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function jbItemsFromTemplate(tpl) {
  const out = {};
  (tpl?.items || []).forEach((it, i) => {
    if (!String(it.text || '').trim()) return;
    out[jbNewItemId() + i] = { text: it.text.trim(), due_days: it.due_days ?? null, done: false, order: i };
  });
  return out;
}

// 지역의 대수 합·가장 이른 설치 예정일 → 프로젝트의 대수·설치일 (값이 있을 때만, 바뀐 것만 — 지역에 값이 없던 예전 프로젝트는 그대로)
function igRollup(groups) {
  const list = Object.values(groups || {}).filter(Boolean), out = {};
  const qty = list.reduce((s, g) => s + (Number(g.count) || 0), 0);
  const dates = list.map(g => g.install_date).filter(Boolean).sort();
  if (qty) out.quantity = qty;
  if (dates.length) out.install_date = dates[0];
  return out;
}
function igRollupPatch(p, groups) {
  const r = igRollup(groups), out = {};
  Object.entries(r).forEach(([k, v]) => { if (p[k] !== v) out[k] = v; });
  Object.keys(igRollup(p.groups)).forEach(k => { if (!(k in r)) out[k] = k === 'quantity' ? 0 : ''; });   // 지역에 있던 값이 없어짐 → 프로젝트도 비움
  return out;
}

const ijOpen = j => (j.status || '예정') === '예정';
const ijWhole = j => j.type === IJ_TYPE && !j.asset_id && !j.ticket_id;
const ijOf = (jobs, pid, gid) => jobs.filter(j => j.project_id === pid && j.group_id === gid && j.type === IJ_TYPE);
const ijDay = d => FS.formatDate(d);
// 설치 예정일이 to로 바뀔 때 할 일: { create } | { move: 작업 } | { cancel: [작업] } | { many: 건수 } | {}
function ijPlan(p, gid, to, jobs, assets) {
  const mine = ijOf(jobs, p.id, gid), open = mine.filter(ijOpen), whole = open.filter(ijWhole);
  const hit = whole.length === 1 ? whole[0] : null;   // 여러 번에 나눠 설치하는 지역은 사람이 정함
  if (!to) return !(p.groups || {})[gid] ? (whole.length ? { cancel: whole } : {}) : hit ? { cancel: [hit] } : whole.length ? { many: whole.length } : {};
  if (hit) return hit.date === to ? {} : { move: hit };
  if (whole.length) return { many: whole.length };
  if (to < FS.localDate() || mine.some(j => j.status === '완료' && ijWhole(j))) return {};   // 지난 설치를 나중에 적는 경우
  const servers = assets.filter(a => a.project_id === p.id && a.group_id === gid);
  if (servers.length && servers.every(a => (a.install || {}).done_at || open.some(j => j.asset_id === a.id))) return {};   // 모두 설치했거나 서버마다 따로 잡음
  return { create: true };
}
// 만들기 전에 서버에서 한 번 더 확인 (화면 목록을 못 불러왔을 때 같은 작업을 또 만들지 않게). 확인하지 못했으면 false, 오프라인은 아는 만큼으로
async function ijLook(gid) {
  try {
    const list = await FS.getAll('jobs', [['group_id', '==', gid]]);
    ijJobs = [...ijJobs.filter(j => !list.some(x => x.id === j.id)), ...list];
    return true;
  } catch (e) { console.warn('[ijLook]', e); return !navigator.onLine || e.code === 'unavailable'; }
}
// 작업 제목: 같은 날 같은 지역에 프로젝트가 여럿일 수 있어 프로젝트 제목으로 (지역이 여럿이면 지역도)
const ijTitle = (p, g) => [p.name, Object.keys(p.groups || {}).length > 1 && (g.site || g.name), IJ_TYPE].filter(Boolean).join(' ');
async function ijCreate(p, gid, date) {
  const g = p.groups[gid], tpl = (ijTpls.length ? ijTpls : IJ_TEMPLATES).find(t => t.name === IJ_TYPE);
  const data = { title: ijTitle(p, g), type: IJ_TYPE, date, time: '', customer_id: p.customer_id || '', asset_id: '', asset_host: '', project_id: p.id, group_id: gid,
    group_name: [g.batch, g.site, g.name].filter(Boolean).join(' · '), ticket_id: '', ticket_title: '', assignee: '', memo: '', status: '예정', items: jbItemsFromTemplate(tpl), ...FS.creator() };
  let n = 0, id;
  do id = `install-${gid}-${n++}`; while (ijJobs.some(j => j.id === id));   // 두 사람이 동시에 저장해도 한 건
  try { if (!await FS.addOnce('jobs', id, data)) return false; }
  catch (e) {
    if (e.code !== 'unavailable') { console.warn('[ijCreate]', e); Toast.error('설치 작업을 작업 일정에 등록하지 못했습니다 — 작업 일정에서 직접 등록하세요', 6000); return false; }
    id = FS.addNow('jobs', data);   // 오프라인
  }
  if (!ijJobs.some(j => j.id === id)) ijJobs.push({ id, ...data });
  FS.audit('등록', '작업', id, data.title, `${date} · 설치 예정일에서 자동 등록`);
  return true;
}
function ijCancel(list, why) {   // 그사이 완료·취소했거나 날짜·지역·장비·티켓을 바꾼 작업은 건드리지 않음
  const now = list.map(j => { const x = ijJobs.find(y => y.id === j.id); return x && ijOpen(x) && ['date', 'project_id', 'group_id', 'asset_id', 'ticket_id'].every(k => (x[k] || '') === (j[k] || '')) ? x : null; }).filter(Boolean);
  now.forEach(j => {
    FS.updateNow('jobs', j.id, { status: '취소', completed_at: null, completed_ts: null });
    FS.audit('수정', '작업', j.id, j.title, `예정 → 취소 (${why})`);
    j.status = '취소';
  });
  return now.length;
}
// 지역을 저장한 뒤 부름. was = 저장 전 groups (프로젝트는 이미 새 값)
function ijSync(pid, was) { return ijLast = ijLast.then(() => ijRun(pid, was)).catch(e => console.warn('[ijSync]', e)); }
async function ijRun(pid, was, now = (allProjects.find(p => p.id === pid) || {}).groups || {}) {
  const p = { ...(allProjects.find(x => x.id === pid) || {}), id: pid, groups: now }, made = [], moved = [], off = [];
  let many = 0;
  for (const gid of new Set([...Object.keys(was || {}), ...Object.keys(now)])) {
    const from = ((was || {})[gid] || {}).install_date || '', to = (now[gid] || {}).install_date || '';
    if (from === to && now[gid]) continue;
    let x = ijPlan(p, gid, to, ijJobs, allAssets);
    if (x.create) {
      if (!await ijLook(gid)) { Toast.error('작업 일정을 확인하지 못해 설치 작업을 등록하지 않았습니다 — 작업 일정에서 직접 등록하세요', 6000); continue; }
      x = ijPlan(p, gid, to, ijJobs, allAssets);
    }
    if (x.create && await ijCreate(p, gid, to)) made.push(to);
    if (x.move) {
      const old = x.move.date;
      FS.updateNow('jobs', x.move.id, { date: to });
      FS.audit('수정', '작업', x.move.id, x.move.title, `${old} → ${to} (설치 예정일 변경)`);
      x.move.date = to; moved.push(to);
    }
    if (x.cancel) off.push(...x.cancel);
    if (x.many) many++;
  }
  const days = l => [...new Set(l)].sort().map(ijDay).join(', ');
  if (made.length) Toast.success(`작업 일정에 설치 작업 ${made.length}건을 등록했습니다 (${days(made)}) — 담당자는 작업 일정에서 정하세요`, 6000);
  if (moved.length) Toast.success(`작업 일정의 설치 작업 ${moved.length}건도 ${days(moved)}(으)로 옮겼습니다`, 5000);
  if (many) Toast.warn('설치 작업이 여러 건 잡힌 지역이 있어 작업 날짜는 바꾸지 않았습니다 — 작업 일정에서 확인하세요', 6000);
  if (off.length && await Dialog.confirm(`설치 예정일이 없어진 지역의 작업이 작업 일정에 남아 있습니다.\n${off.slice(0, 5).map(j => `${ijDay(j.date)} ${j.title || ''}`).join('\n')}${off.length > 5 ? `\n외 ${off.length - 5}건` : ''}\n\n이 작업을 취소로 바꿀까요?`) && !FS.pcOnly('작업 취소')) {
    const n = ijCancel(off, '설치 예정일 없어짐');
    if (n) Toast.success(`설치 작업 ${n}건을 취소했습니다`);
  }
}
// 프로젝트를 지울 때 같이 취소할 설치 작업 (서버도 지워지므로 서버 하나만 잡은 것도. 장애 티켓의 작업은 남김)
const ijLeft = pids => ijJobs.filter(j => pids.includes(j.project_id) && j.type === IJ_TYPE && !j.ticket_id && ijOpen(j));
// 작업 일정에서 지역 작업의 날짜를 바꿨을 때: 설치 예정일이 예전 작업일과 같았으면 같이 옮김. 옮겼으면 true
function ijBack(old, data, jobs, projects) {
  const p = projects.find(x => x.id === old.project_id), g = p && (p.groups || {})[old.group_id];
  if (!g || !ijOpen(old) || !ijWhole(old) || !ijWhole(data) || data.group_id !== old.group_id || data.project_id !== old.project_id || data.date === old.date || g.install_date !== old.date) return false;
  if (ijOf(jobs, p.id, old.group_id).some(j => j.id !== old.id && ijOpen(j) && ijWhole(j))) return false;   // 여러 번에 나눠 설치하는 지역
  const groups = { ...p.groups, [old.group_id]: { ...g, install_date: data.date } }, patch = { [`groups.${old.group_id}.install_date`]: data.date }, day = igRollup(groups).install_date;
  if (day !== p.install_date) patch.install_date = day;   // 대수는 건드리지 않음
  FS.updateNow('projects', p.id, patch);
  FS.audit('수정', '프로젝트', p.id, p.name, `설치 예정일 ${old.date} → ${data.date} (작업 일정에서 변경)`);
  if ('install_date' in patch) p.install_date = patch.install_date;
  p.groups = groups;
  return true;
}
