// 납품확인서 — 파트 증설 작업에서 불러오기 (증설한 부품만 총수량으로)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 dnu. 증설 작업의 모양은 jobs-upgrade.js 머리글. 분류는 delivery-install.js(dniCat)
let dnuJobs = [];
const dnuList = m => Object.values(m || {}).filter(v => v && typeof v === 'object').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const dnuServers = j => dnuList((j.upgrade || {}).servers).filter(s => s.serial || s.asset_id);
const dnuCust = j => (deliveryCusts.find(c => c.id === j.customer_id) || {}).name || j.customer_name || '';
async function dnuOpen() {
  if (FS.pcOnly('납품확인서 작성') || dniBlocked()) return;
  const box = document.getElementById('dnu-list');
  box.innerHTML = '<span class="list-loading" role="status">불러오는 중…</span>';
  document.getElementById('dnu-modal').style.display = 'flex';
  try { dnuJobs = (await FS.getAll('jobs', [['type', '==', '파트 증설']])).filter(j => j.status !== '취소' && dnuServers(j).length); }
  catch (e) { box.innerHTML = '<div class="dap-row dni-empty">작업을 불러오지 못했습니다 — 연결을 확인하고 다시 여세요</div>'; return; }
  dnuJobs.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  box.innerHTML = !dnuJobs.length ? "<div class=\"dap-row dni-empty\">파트 증설 작업이 없습니다 — 작업 일정에서 '파트 증설'로 등록하세요</div>"
    : dnuJobs.map(j => `<button type="button" class="dap-row dnu-row" onclick="dnuApply('${j.id}')"><span><b>${FS.esc(j.title || '')}</b><br><span class="dap-meta">${
      [j.completed_at || j.date, dnuCust(j), `서버 ${dnuServers(j).length}대`, j.status || '예정'].filter(Boolean).map(FS.esc).join(' · ')}</span></span></button>`).join('');
}
function dnuClose() { document.getElementById('dnu-modal').style.display = 'none'; }
function dnuBuild(j) {
  const servers = dnuServers(j), ids = servers.map(s => s.asset_id).filter(id => id && dnAssets.some(a => a.id === id));
  const serials = [...new Set(servers.map(s => (dnAssets.find(a => a.id === s.asset_id) || {}).serial || s.serial).filter(Boolean))];
  return { serials: serials.join(', '), n: servers.length, items: dnuList((j.upgrade || {}).parts).map(p => ({
    description: p.desc || p.pn, pn: p.pn || '', model: dniCat(p.key, p.key === 'disks' ? spParseDisk(p.desc || '') : p), qty: (p.qty || 1) * servers.length, unit: 'EA', note: '', asset_ids: ids })) };
}
async function dnuApply(id) {
  if (FS.pcOnly('납품확인서 작성') || dniBlocked()) return;
  const j = dnuJobs.find(x => x.id === id);
  if (!j) return;
  const b = dnuBuild(j), rows = [...document.querySelectorAll('#item-tbody tr')].filter(tr => !dnRowBlank(tr));
  const now = dnSerials(document.getElementById('h-serials').value), lose = [rows.length && `품목 ${rows.length}줄`, now && now !== dnSerials(b.serials) && '적어 둔 S/N'].filter(Boolean);
  if (lose.length && !await Dialog.confirm(`지금 적힌 ${lose.join('과 ')}을 지우고 불러온 내용으로 바꿀까요?`, true)) return;
  if (FS.pcOnly('납품확인서 작성') || !dnItemsReady) return;
  const known = deliveryCusts.some(c => c.id === j.customer_id);
  if (useCustomerText === known) toggleCustomerInput();
  document.getElementById('h-customer').value = known ? j.customer_id : '';
  document.getElementById('h-customer-text').value = known ? '' : j.customer_name || '';
  document.getElementById('h-project').value = j.title || '';
  dnProjFill('');
  if (j.completed_at || j.date) document.getElementById('h-date').value = j.completed_at || j.date;
  document.getElementById('h-serials').value = b.serials;
  document.getElementById('item-tbody').innerHTML = '';
  b.items.forEach(addItemRow);
  dnDirty = true;
  dnuClose();
  Toast.success(`서버 ${b.n}대 · 증설 부품 ${b.items.length}줄 채움 — 확인 후 저장`);
}
