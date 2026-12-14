// 장비·고객사 — 설치 건 엑셀: 프로젝트의 그룹·서버를 채운 양식 받기, 작성한 파일 올리기
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 ix. 파일은 이 브라우저에서만 만들고 읽음 (어디에도 올리지 않음)
//
// 받기: 바탕 파일(static/templates/install.xlsx, scripts/make_install_template.py로 생성)의 시트 내용만 갈아 끼움 → 서식·열 너비 유지
// 올리기: 시트를 탭 구분 글자로 바꿔 미리보기 창(customers-bom.js 스펙 → customers-servers.js 서버)에 넘김
// 숨긴 시트 '_hwm': 받을 때의 그룹·서버 값. 올릴 때 이 값과 다른 칸만 '고친 칸'으로 봄
//   → 그사이 앱에서 바뀐 내용을 오래된 파일이 되돌리지 않고, 그룹 이름이 바뀌어도 id로 찾음
let ixServers = null;   // 그룹을 처리한 뒤 이어서 확인할 서버 목록 { text, count }
let ixMeta = null;      // 올린 파일의 '_hwm' { pid, groups: { 번호: { id, label, spec } }, servers: { id: { f, c, g } } }
let ixSeq = 0;          // 마지막에 고른 파일만 반영

// 서버 목록 시트의 열 [SL_FIELDS 항목, 장비 문서의 칸] (바탕 파일의 열 순서, 서버ID·그룹 제외)
const IX_COLS = [['serial', 'serial'], ['work', 'work_name'], ['hostname', 'hostname'], ['model', 'model'], ['location', 'location'], ['facility', 'facility_no'], ['note', 'memo'],
  ['ip', 'ip_address'], ['bmc_ip', 'bmc_ip'], ['os', 'os'], ['bios', 'bios_version'], ['bmc', 'bmc_version'], ['raid', 'raid_version']];
const ixSig = rows => rows.map(r => [sbCell(r.text), sbCell(r.pn), Number(r.qty) || 0].join('|').toLowerCase()).sort().join('\n');

// ── 받기 ──
const ixXml = v => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function ixRowXml(r, vals, styles) {
  return `<row r="${r}">${vals.map((v, c) => {
    const at = `r="${XLSX.utils.encode_cell({ r: r - 1, c })}"${styles ? ` s="${styles[Math.min(c, styles.length - 1)]}"` : ''}`;
    return v === '' || v === null || v === undefined ? `<c ${at}/>` : typeof v === 'number' ? `<c ${at}><v>${v}</v></c>` : `<c ${at} t="inlineStr"><is><t xml:space="preserve">${ixXml(v)}</t></is></c>`;
  }).join('')}</row>`;
}
// 파일에 넣을 내용 { spec: [{ title, v }], server: [[…]], labels: 컨사인먼트 이름, meta: [[…]], groups }
function ixContent(p) {
  const groups = igList(p).map((g, i) => ({ ...g, no: i + 1, text: `${i + 1}. ${igLabel(g) || '그룹'}` }));
  const servers = allAssets.filter(a => a.project_id === p.id).sort((a, b) => (a.hostname || '').localeCompare(b.hostname || '', 'ko', { numeric: true }));
  const spec = [], meta = [['hwm', p.id, p.name || '']], server = [];
  groups.forEach(g => {
    const rows = spTableRows({ spec: g.spec || {} });
    spec.push({ title: true, v: [String(g.no), igLabel(g) || '그룹', g.count ? `${g.count}대` : ''] });
    rows.forEach(r => spec.push({ v: [r.pn, r.text, Number(r.qty) || ''] }));
    for (let i = 0; i < (rows.length ? 5 : 15); i++) spec.push({ v: ['', '', ''] });
    meta.push(['g', String(g.no), g.id, g.text, ixSig(rows)]);
  });
  if (!groups.length) for (let i = 0; i < 40; i++) spec.push({ v: ['', '', ''] });
  const labels = [...new Set(servers.flatMap(a => (a.consign || []).map(c => sbCell(c.label))))];
  const width = Math.max(6, labels.length);
  const add = (g, list, blanks) => {
    list.forEach(a => {
      const con = Object.fromEntries((a.consign || []).map(c => [sbCell(c.label), c.qty]));
      const vals = IX_COLS.map(([, f]) => sbCell(a[f]));
      server.push([a.id, g ? g.text : '', ...vals, ...Array.from({ length: width }, (_, i) => con[labels[i]] || '')]);
      meta.push(['s', a.id, g ? g.id : '', JSON.stringify({ f: Object.fromEntries(IX_COLS.map(([k], i) => [k, vals[i]])), c: con })]);
    });
    for (let i = 0; i < blanks; i++) server.push(['', g ? g.text : '', ...IX_COLS.map(([k]) => k === 'location' && g ? g.site || '' : ''), ...Array(width).fill('')]);
  };
  groups.forEach(g => { const list = servers.filter(a => a.group_id === g.id); add(g, list, g.count ? Math.min(300, Math.max(0, g.count - list.length)) : 1); });
  add(null, servers.filter(a => !igOf(a)), groups.length ? 0 : 20);
  return { spec, server, labels: Array.from({ length: width }, (_, i) => labels[i] || ''), meta, groups };
}
function ixBuild(base, p) {
  const z = XLSX.CFB.read(new Uint8Array(base), { type: 'array' }), c = ixContent(p);
  const edit = (n, fn) => {
    const f = XLSX.CFB.find(z, `/xl/worksheets/sheet${n}.xml`);
    f.content = new TextEncoder().encode(fn(new TextDecoder().decode(new Uint8Array(f.content))));
    f.size = f.content.length;
  };
  const rowOf = (xml, r) => xml.match(new RegExp(`<row r="${r}"[^>]*>.*?</row>`, 's'))[0];
  const styles = (xml, r) => [...rowOf(xml, r).matchAll(/<c r="[A-Z]+\d+" s="(\d+)"/g)].map(m => m[1]);
  const put = (xml, rows, ref) => xml.replace(/<sheetData>.*<\/sheetData>/s, () => `<sheetData>${rows.join('')}</sheetData>`).replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="${ref}"/>`);
  edit(1, xml => {
    const title = styles(xml, 2), body = styles(xml, 3);
    return put(xml, [rowOf(xml, 1), ...c.spec.map((r, i) => ixRowXml(i + 2, r.v, r.title ? title : body))], `A1:C${c.spec.length + 1}`);
  });
  edit(2, xml => {
    const head = styles(xml, 2), body = styles(xml, 3), n = 2 + IX_COLS.length, w = n + c.labels.length;
    // 머리글 이름은 바탕 파일의 것, 컨사인먼트 칸에는 이미 쓰는 부품 이름
    const plain = new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('row')[1];
    const names = [...plain.getElementsByTagName('c')].slice(0, n).map(x => x.textContent);
    const end = XLSX.utils.encode_cell({ r: c.server.length + 1, c: w - 1 });
    return put(xml, [rowOf(xml, 1), ixRowXml(2, [...names, ...c.labels], head), ...c.server.map((v, i) => ixRowXml(i + 3, v, body))], `A1:${end}`)
      .replace('$D$2:$D$2', () => `$D$2:$D$${Math.max(2, c.groups.length + 1)}`);
  });
  const meta = [...c.meta.filter(m => m[0] !== 's'), ...c.meta.filter(m => m[0] === 's')];   // 그룹 줄을 이어 둠 (그룹 칸의 선택 목록이 이 범위를 봄)
  edit(4, xml => put(xml, meta.map((v, i) => ixRowXml(i + 1, v)), `A1:E${meta.length}`));
  return new Uint8Array(XLSX.CFB.write(z, { type: 'array', fileType: 'zip', compression: true }));
}
async function ixDownload() {
  const p = igProject();
  if (!p || FS.pcOnly('엑셀 양식 받기')) return;
  try {
    const [, res] = await Promise.all([FS.loadXlsx(), fetch('/static/templates/install.xlsx')]);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const out = ixBuild(await res.arrayBuffer(), allProjects.find(x => x.id === p.id) || p);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = [(allCustomers.find(c => c.id === p.customer_id) || {}).name, p.name, FS.localDate()].filter(Boolean).join('_').replace(/[\\/:*?"<>|\s]+/g, ' ').trim() + '.xlsx';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) {
    console.warn('[엑셀 양식]', e);
    Toast.error('양식을 만들지 못했습니다 — 인터넷 연결을 확인하고 다시 눌러 주세요');
  }
}

// ── 올리기 ──
// 시트 → 탭 구분 글자. 세로로 병합된 칸은 fillDown이면 아래 줄에도 채움
function ixTsv(ws, fillDown) {
  if (!ws || !ws['!ref']) return '';
  const R = XLSX.utils.decode_range(ws['!ref']), rows = [];
  // 한도를 넘는 칸에 내용이 있으면 잘라 읽지 않고 멈춤 (빠진 줄을 '지운 줄'로 보지 않게)
  if ((R.e.r > 5000 || R.e.c > 80) && Object.keys(ws).some(k => { if (k[0] === '!' || !ixCell(ws[k])) return false; const a = XLSX.utils.decode_cell(k); return a.r > 5000 || a.c > 80; })) throw new Error('IX_LIMIT');
  R.e.r = Math.min(R.e.r, 5000); R.e.c = Math.min(R.e.c, 80);
  for (let r = 0; r <= R.e.r; r++) {
    rows.push([]);
    for (let c = 0; c <= R.e.c; c++) rows[r].push(ixCell(ws[XLSX.utils.encode_cell({ r, c })]));
  }
  if (fillDown) (ws['!merges'] || []).forEach(m => {
    for (let r = m.s.r + 1; r <= Math.min(m.e.r, R.e.r); r++) if (rows[r]) rows[r][m.s.c] = rows[m.s.r][m.s.c];
  });
  // 빈 줄·오른쪽 끝 빈 열은 뺌
  const used = rows.filter(r => r.some(Boolean)), w = Math.max(0, ...used.map(r => r.reduce((n, v, i) => v ? i + 1 : n, 0)));
  return used.map(r => r.slice(0, Math.max(w, 2)).join('\t')).join('\n');
}
function ixCell(c) {
  if (!c || c.v === undefined || c.t === 'e') return '';
  if (c.t === 'n') {
    if (c.z && XLSX.SSF.is_date(String(c.z))) { const d = XLSX.SSF.parse_date_code(c.v); return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : ''; }
    return /대\s*$/.test(c.w || '') ? sbCell(c.w) : String(c.v);   // 긴 숫자가 '1.2E+12'로 바뀌지 않게 값 그대로 ('0"대"' 서식은 보이는 글자)
  }
  return sbCell(c.v);
}
function ixReadMeta(ws) {
  if (!ws || !ws['!ref']) return null;
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
  if (!rows.length || rows[0][0] !== 'hwm' || !rows[0][1]) return null;
  const m = { pid: String(rows[0][1]), name: String(rows[0][2] || ''), groups: {}, servers: {} };
  rows.slice(1).forEach(r => {
    if (r[0] === 'g') m.groups[String(r[1])] = { id: String(r[2]), label: String(r[3]), spec: String(r[4] || '').replace(/\r/g, '') };
    else if (r[0] === 's') { try { m.servers[String(r[1])] = { g: String(r[2] || ''), ...JSON.parse(r[3]) }; } catch (e) { /* 비교값을 못 읽으면 빈 칸만 채우는 방식으로 */ } }
  });
  return m;
}
const ixServerHead = rows => rows.findIndex(r => new Set(r.map(slKnown).filter(Boolean)).size >= 2 && r.some(c => ['serial', 'work', 'hostname'].includes(slKnown(c))));
// 서버 목록에서 내용이 있는 줄 수 (양식의 빈 줄 — 그룹·위치만 채워진 줄 — 은 뺌)
function ixServerCount(text) {
  const rows = sbTsv(text), at = ixServerHead(rows);
  if (at < 0) return 0;
  const skip = rows[at].map((h, c) => ['gno', 'location', 'sid'].includes(slKnown(h)) ? c : -1);
  return rows.slice(at + 1).filter(r => ixServerHead([r]) < 0 && r.some((v, c) => v && !skip.includes(c))).length;
}

async function ixPick(input) {
  const file = input.files[0], seq = ++ixSeq;
  input.value = '';
  if (!file || FS.pcOnly('엑셀 올리기')) return;
  if (!/\.xlsx$/i.test(file.name)) { Toast.error('.xlsx 파일만 올릴 수 있습니다 (다른 형식은 엑셀에서 .xlsx로 저장하세요)'); return; }
  if (file.size > 5 * 1024 * 1024) { Toast.error('5MB 이하 파일만 올릴 수 있습니다'); return; }
  const pid = selectedProjectId;
  let spec = '', server = '', count = 0, meta = null;
  try {
    await FS.loadXlsx();
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellNF: true, cellFormula: false, cellHTML: false });
    meta = ixReadMeta(wb.Sheets._hwm);
    const sheets = wb.SheetNames.filter(n => n !== '_hwm' && !/작성\s*방법/.test(n)).map(n => ({ n, ws: wb.Sheets[n] }));
    const s = sheets.find(x => x.n.trim() === '스펙') || sheets.find(x => sbTsv(ixTsv(x.ws)).some(sbIsHead));
    spec = s ? ixTsv(s.ws) : '';
    if (sbTsv(spec).every(sbIsHead)) spec = '';   // 머리글만 있음
    server = sheets.filter(x => x !== s).map(x => ixTsv(x.ws, true)).find(t => ixServerHead(sbTsv(t)) >= 0) || '';
    count = server ? ixServerCount(server) : 0;
  } catch (e) {
    console.warn('[엑셀 올리기]', e);
    Toast.error(e.message === 'IX_LIMIT' ? '한 시트는 5,000줄·80열까지 읽을 수 있습니다 — 프로젝트를 나누거나 줄을 줄여 올려 주세요' : window.XLSX ? '엑셀 파일을 읽지 못했습니다 — 암호가 걸려 있거나 손상된 파일인지 확인하세요' : '엑셀 읽기 기능을 불러오지 못했습니다 — 인터넷 연결을 확인하세요');
    return;
  }
  // 읽는 사이 창을 닫았거나 다른 파일·프로젝트로 바뀌었으면 그만둠
  if (seq !== ixSeq || pid !== selectedProjectId || sbMode !== 'groups' || document.getElementById('sb-modal')?.style.display !== 'flex') return;
  if (meta && meta.pid !== pid) { Toast.error(`다른 프로젝트${meta.name ? ` '${meta.name}'` : ''}에서 받은 양식입니다 — 그 프로젝트를 열고 올리거나, 여기서 양식을 새로 받으세요`, 6000); return; }
  if (!meta && sbTsv(server).some(r => r.some(c => slKnown(c) === 'sid'))) { Toast.error("받은 양식의 숨긴 정보가 없습니다 — 시트를 새 파일로 옮기지 말고, 받은 파일에 적어 올려 주세요", 6000); return; }
  if (!spec && !count) { Toast.error('적은 내용이 없습니다 — 스펙이나 서버 목록을 채운 뒤 올려 주세요'); return; }
  ixMeta = meta;
  ixServers = count ? { text: server, count } : null;
  document.getElementById('sb-text').value = spec;
  sbParse();
  // 스펙은 바뀐 것이 없고 서버만 적었으면 바로 서버 확인으로
  if (sbGroups.every(g => g.state === 'same' && !g.flag)) {
    if (ixServers) sbApply(); else Toast.info('받은 양식에서 바뀐 내용이 없습니다');
  }
}
