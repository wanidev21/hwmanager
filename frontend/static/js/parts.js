// 부품·RMA 공용 (티켓 상세·부품 화면·홈에서 사용)
// parts 문서: { name, pn, fru, qty, case_no, new_sn, old_sn, return_required, return_days, tracking, memo,
//              status: 요청|입고|교체|반납|종결, dates: {요청,입고,교체,판정,반납,종결: 'YYYY-MM-DD'},
//              kind: used|unused|doa (없으면 used), doa_of: DOA로 다시 요청한 경우 이전 부품 id,
//              ticket_id, ticket_title, customer_id, asset_id, asset_host }
// 구분: Used = 교체 후 떼어낸 불량 부품 반납 / Unused = 교체 안 함, 받은 새 부품을 그대로 반납 /
//       DOA = 받은 새 부품이 불량 → 그 부품 반납 + 새 부품 다시 요청. Unused·DOA는 '교체' 단계 없이 입고 → 반납
// 반납 기한 = 교체일(Unused·DOA는 판정일) + return_days
// 단계가 바뀌면 연결된 티켓의 진행 기록에 자동으로 남김
window.Parts = (() => {
  const STAGES = ['요청', '입고', '교체', '반납', '종결'];
  const STAGE_HINT = { '요청': '벤더 RMA 접수', '입고': '새 부품 받음', '교체': '현장 교체 완료', '반납': '불량 부품 발송', '종결': '처리 끝' };
  const DEFAULT_RETURN_DAYS = 10;
  const KINDS = { used: 'Used', unused: 'Unused', doa: 'DOA' };
  const KIND_HINT = { used: '교체 후 불량 부품 반납', unused: '교체 안 함 — 받은 부품 미사용 반납', doa: '받은 부품 불량 — 반납 후 다시 요청' };
  const kindOf = p => KINDS[p.kind] ? p.kind : 'used';

  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const addDays = (ds, n) => { const d = new Date(ds + 'T00:00:00'); d.setDate(d.getDate() + n); return FS.localDate(d); };
  const dayDiff = ds => Math.round((new Date(ds + 'T00:00:00') - today()) / 86400000);

  // 이 부품의 다음 단계 (반납 불필요면 교체 → 종결, Unused·DOA는 입고 → 반납)
  function next(p) {
    const st = p.status || '요청';
    if (kindOf(p) !== 'used') return { '요청': '입고', '입고': '반납', '반납': '종결' }[st] || null;
    if (st === '교체' && p.return_required === false) return '종결';
    const i = STAGES.indexOf(st);
    return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : null;
  }
  function deadline(p) {
    const used = kindOf(p) === 'used';
    const base = p.dates && (used ? p.dates['교체'] : (p.dates['판정'] || p.dates['입고']));
    if ((used && p.return_required === false) || !base) return null;
    return addDays(base, Number(p.return_days ?? DEFAULT_RETURN_DAYS));
  }
  // 반납 대기(교체 끝 또는 Unused·DOA 판정, 아직 발송 전) 상태의 기한 표시. {d, cls:'over'|'soon'|'', text}
  function due(p) {
    const st = p.status || '요청';
    if (kindOf(p) === 'used' ? st !== '교체' : st !== '입고') return null;
    const dl = deadline(p);
    if (!dl) return null;
    const d = dayDiff(dl);
    return { d, date: dl, cls: d < 0 ? 'over' : d <= 3 ? 'soon' : '',
             text: d < 0 ? `반납 ${-d}일 지남` : d === 0 ? '오늘 반납' : `반납 D-${d}` };
  }
  const isOpen = p => (p.status || '요청') !== '종결';
  // 화면에 보일 단계 이름 (Unused·DOA는 구분을 붙여서)
  const label = p => (p.status || '요청') + (kindOf(p) !== 'used' ? ' · ' + KINDS[kindOf(p)] : '');
  // DOA로 다시 요청한 부품 표시 (원래 부품과 이름·P/N이 같아 구분이 안 되므로)
  const redoTag = p => p.doa_of ? '<span class="pt-redo">DOA 재요청</span>' : '';
  const hint = (p, n) => n === '반납' && kindOf(p) !== 'used' ? `${KINDS[kindOf(p)]} 부품 발송` : STAGE_HINT[n];

  // 카드 아래 버튼: 다음 단계 한 번에. 입고된 부품은 교체 대신 Unused·DOA로도 처리 가능
  // listName: 화면의 부품 배열 변수 이름 (onclick 안에서 사용)
  function actionsHtml(p, listName) {
    if (FS.isField()) return '';   // 폰(현장)은 보기만 — 교체·판정은 작업 완료 창, 나머지 단계는 PC
    const n = next(p);
    if (!n) return '';
    const main = `<button class="pt-next" onclick="Parts.advance('${p.id}', ${listName})">${FS.icon('check', 16)} ${n} 처리 <span class="text-hint" style="font-weight:600;">— ${hint(p, n)}</span></button>`;
    if ((p.status || '요청') !== '입고' || kindOf(p) !== 'used') return main;
    // 입고된 부품의 교체·Unused·DOA는 보통 작업 당일 현장에서 정해짐 → 작업 완료 때 입력. 여기 버튼은 예외용(입고 검수 불량 등)
    return `<div class="pt-next-row">
      <span class="pt-wait">작업 완료 때 결과 입력 (교체·미사용·DOA)</span>
      <button class="pt-alt" onclick="Parts.advance('${p.id}', ${listName})" title="현장 교체 완료">교체</button>
      <button class="pt-alt" onclick="Parts.judge('${p.id}', 'unused', ${listName})" title="${KIND_HINT.unused}">Unused</button>
      <button class="pt-alt" onclick="Parts.judge('${p.id}', 'doa', ${listName})" title="${KIND_HINT.doa}">DOA</button></div>`;
  }

  // 연결된 티켓의 진행 기록에 자동으로 남김 (부품 화면에서 바꿔도 티켓 이력에 보이도록)
  function logTicket(p, text) {
    const u = FS.getCurrentUser();
    if (!p || !p.ticket_id || !u) return;
    firebase.firestore().collection('tickets').doc(p.ticket_id).collection('logs').add({
      type: '부품', text, pn: p.pn || '', fru: p.fru || '',
      at: firebase.firestore.Timestamp.now(), by: u.uid, by_name: u.displayName || u.email || '', auto: true,
      created_at: firebase.firestore.FieldValue.serverTimestamp(),
    }).catch(e => console.warn('부품 기록 실패', e));
  }

  // 단계 점 5개 (지난 단계 채움)
  function stepsHtml(p) {
    const st = p.status || '요청';
    const cur = STAGES.indexOf(st);
    return `<span class="pt-steps" aria-label="단계 ${FS.esc(st)}">${STAGES.map((s, i) => {
      const skip = (s === '반납' && p.return_required === false && kindOf(p) === 'used') || (s === '교체' && kindOf(p) !== 'used');
      return `<span class="pt-step${i <= cur ? ' on' : ''}${i === cur ? ' cur' : ''}${skip ? ' skip' : ''}" title="${s}${p.dates?.[s] ? ' ' + FS.esc(p.dates[s]) : ''}"></span>`;
    }).join('')}</span>`;
  }

  // 한 단계 진행 (날짜 자동 기록). 오프라인이어도 바로 반영
  async function advance(id, list) {
    if (FS.pcOnly('부품 단계 진행')) return;
    const p = (list || []).find(x => x.id === id);
    if (!p) return;
    const n = next(p);
    if (!n) return;
    if (n === '교체' && !p.old_sn && !p.new_sn && p.return_required !== false) {
      // S/N은 선택이지만 반납 라벨 확인에 필요하니 한 번 상기
      if (!await Dialog.confirm('불량·새 부품 S/N이 비어 있습니다.\n그대로 교체 완료로 표시할까요? (나중에 수정에서 입력 가능)')) { openModal(id, null, list); return; }
    }
    const date = FS.localDate();
    FS.updateNow('parts', id, { status: n, [`dates.${n}`]: date });
    FS.audit('수정', '부품', id, p.name, `${p.status || '요청'} → ${n}${p.asset_host ? ' · ' + p.asset_host : ''}`);
    p.status = n; p.dates = { ...(p.dates || {}), [n]: date };
    const dl = n === '교체' ? deadline(p) : null;
    logTicket(p, `${p.name} — ${n}${n === '반납' && p.tracking ? ' · 운송장 ' + p.tracking : ''}${dl ? ` · 반납 기한 ${FS.formatDate(dl)}` : ''}`);
    Toast.success(`'${p.name}' ${n}${dl ? ` — 반납 기한 ${FS.formatDate(dl)}` : ''}`);
    document.dispatchEvent(new CustomEvent('parts-changed'));
  }

  // 입고된 부품을 Unused·DOA로 판정 → 반납 대기. DOA는 같은 부품을 새로 요청한 기록을 만듦
  async function judge(id, kind, list) {
    if (FS.pcOnly('부품 판정')) return;
    const p = (list || []).find(x => x.id === id);
    if (!p || !KINDS[kind]) return;
    const msg = kind === 'doa'
      ? `'${p.name}'을(를) DOA(받은 부품 불량)로 처리할까요?\n이 부품은 반납 대상이 되고, 같은 부품을 새로 요청합니다.`
      : `'${p.name}'을(를) 교체하지 않고 미사용(Unused) 반납할까요?`;
    if (!await Dialog.confirm(msg) || FS.pcOnly('부품 판정')) return;   // 확인하는 사이 폰 폭이 됐으면 쓰지 않음
    setKind(p, kind);
    Toast.success(kind === 'doa' ? `'${p.name}' DOA — 반납 대기, 새 부품 요청 추가` : `'${p.name}' 미사용 반납 대기`);
    document.dispatchEvent(new CustomEvent('parts-changed'));
  }
  function setKind(p, kind, sn = {}, when, extra) {
    const date = when || FS.localDate();   // 판정일 (작업 완료 때는 실제 작업일 — 반납 기한 기준)
    const patch = { ...(extra || {}), kind, return_required: true, 'dates.판정': date };
    if (sn.new_sn) patch.new_sn = sn.new_sn;   // 반납할 부품(미사용·DOA) S/N
    FS.updateNow('parts', p.id, patch);
    p.kind = kind; p.return_required = true; p.dates = { ...(p.dates || {}), '판정': date };
    if (sn.new_sn) p.new_sn = sn.new_sn;
    const id = p.id;
    FS.audit('수정', '부품', id, p.name, `${KINDS[kind]} 판정${p.asset_host ? ' · ' + p.asset_host : ''}`);
    logTicket(p, `${p.name} — ${KINDS[kind]} 판정 (${KIND_HINT[kind]}) · 반납 기한 ${FS.formatDate(deadline(p))}`);
    if (kind === 'doa') requestAgain(p, FS.localDate());   // 재요청은 실제로 요청하는 오늘
  }
  // DOA: 같은 부품을 새로 요청한 기록 (doa_of = DOA 판정된 부품)
  function requestAgain(p, date) {
    const again = {
      name: p.name, pn: p.pn || '', fru: p.fru || '', qty: p.qty || 1, case_no: '',
      new_sn: '', old_sn: p.old_sn || '',   // 장비의 원래 불량 부품은 아직 그대로
      return_required: true, return_days: p.return_days ?? DEFAULT_RETURN_DAYS, tracking: '',
      memo: `DOA 재요청 — 이전 부품${p.new_sn ? ' S/N ' + p.new_sn : ''}${p.case_no ? ' · RMA ' + p.case_no : ''}`,
      status: '요청', dates: { '요청': date }, kind: 'used', doa_of: p.id,
      ticket_id: p.ticket_id || '', ticket_title: p.ticket_title || '', customer_id: p.customer_id || '',
      asset_id: p.asset_id || '', asset_host: p.asset_host || '',
    };
    const record = nid => {
      FS.audit('등록', '부품', nid, p.name, 'DOA 재요청');
      logTicket(p, `${p.name} — DOA로 다시 요청 (새 RMA 번호를 입력하세요)`);
    };
    // 오프라인(전산실): 바로 기록 (같은 부품을 동시에 오프라인 DOA 판정하면 두 건이 될 수 있으나, 남이 진행한 재요청을 덮어쓰지는 않음)
    const offline = () => record(FS.addNow('parts', { ...again, ...FS.creator() }));
    if (!navigator.onLine) { offline(); return; }
    // 온라인: 이미 재요청이 있으면(예전 방식의 무작위 id 포함) 만들지 않음. id를 'doa-<원래 부품>'으로 고정해 동시 판정도 한 건
    // 약한 신호에서 8초 안에 결론이 안 나면 바로 기록으로 전환 (앱을 닫아도 재요청이 사라지지 않도록 — 늦게 성공하면 중복 1건 가능)
    let settled = false;
    const timer = setTimeout(() => { if (!settled) { settled = true; offline(); } }, 8000);
    (async () => {
      // 서버에서 확인 (캐시만 보면 다른 기기가 만든 재요청을 놓침 — 연결이 안 되면 reject → 바로 기록)
      const prev = await firebase.firestore().collection('parts').where('doa_of', '==', p.id).limit(1).get({ source: 'server' });
      if (!prev.empty) return false;
      if (settled) return false;   // 이미 8초가 지나 바로 기록했으면 여기서 새로 만들지 않음
      return FS.addOnce('parts', 'doa-' + p.id, { ...again, ...FS.creator() });
    })().then(made => {
      clearTimeout(timer);
      if (settled) { if (made) record('doa-' + p.id); return; }
      settled = true;
      if (made) record('doa-' + p.id);
      else Toast.info(`'${p.name}'은(는) 이미 다시 요청한 기록이 있어 새로 만들지 않았습니다`);
    }, e => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      if (e && e.code === 'unavailable') offline(); else Toast.error('DOA 재요청 저장 실패: ' + (e.code || e.message));
    });
  }

  // 작업 완료 때 현장 결과 적용: 'used'(교체 완료) | 'unused' | 'doa'. sn: {new_sn, old_sn}
  // when: 실제 작업일 ('YYYY-MM-DD') — 결과를 며칠 뒤에 입력해도 교체·판정일(반납 기한 기준)이 작업일로
  function applyResult(p, result, sn = {}, when) {
    const date = when || FS.localDate();
    // 앱에 입고 처리 전이었지만 현장에서 받은 부품 → 입고(작업일)를 결과와 같은 쓰기에 함께 기록
    const arrive = (p.status || '요청') === '요청' ? { status: '입고', 'dates.입고': date } : null;
    if (arrive) {
      p.status = '입고'; p.dates = { ...(p.dates || {}), '입고': date };
      logTicket(p, `${p.name} — 입고 (작업 완료 때 현장에서 확인)`);
    }
    if (result !== 'used') { setKind(p, result, sn, date, arrive); return; }
    const patch = { ...(arrive || {}), status: '교체', kind: 'used', 'dates.교체': date };
    if (sn.new_sn) patch.new_sn = sn.new_sn;
    if (sn.old_sn) patch.old_sn = sn.old_sn;
    FS.updateNow('parts', p.id, patch);
    Object.assign(p, { status: '교체', kind: 'used' }, sn.new_sn ? { new_sn: sn.new_sn } : {}, sn.old_sn ? { old_sn: sn.old_sn } : {});
    p.dates = { ...(p.dates || {}), '교체': date };
    const dl = deadline(p);
    FS.audit('수정', '부품', p.id, p.name, `교체 완료${p.asset_host ? ' · ' + p.asset_host : ''}`);
    logTicket(p, `${p.name} — 교체 완료${p.new_sn ? ' · 새 S/N ' + p.new_sn : ''}${p.old_sn ? ' · 불량 S/N ' + p.old_sn : ''}${dl ? ' · 반납 기한 ' + FS.formatDate(dl) : ''}`);
  }

  // 완료했지만 부품 결과(교체·미사용·DOA)를 아직 넣지 않은 작업의 부품 (작업 화면·홈·티켓 공통 기준)
  // = 연결 티켓의 교체 대기(입고·used) 부품 중 그 작업일까지 입고된 것 (입고일 없으면 포함).
  // 같은 티켓에 그 뒤 작업이 있으면 그 작업 몫: 작업일이 이후인 예정 작업, 또는 더 나중에 완료한 작업
  // (같은 날이면 완료 처리한 순서 completed_ts, 그 값이 없는 예전 작업끼리는 id 순)
  // 날짜가 하나도 없는 예전 완료 작업은 입고일과 상관없이 포함 (누락보다 표시가 안전)
  function resultPending(j, jobs, parts) {
    if (!j || (j.status || '예정') !== '완료' || !j.ticket_id) return [];
    const at = j.completed_at || j.date || '9999-12-31';
    // 완료할 때 결과를 비워 둔 부품을 작업에 남겨 둔 경우(result_parts, 2026-12-08~): 그 부품만, 다음 일정을 잡아도 이 작업에서.
    // 같은 부품을 이 작업보다 나중에 완료한 작업도 비워 두었으면 그 작업 몫 (한 곳에만 표시)
    if (Array.isArray(j.result_parts)) {
      const laterDone = x => {
        const xa = x.completed_at || x.date || '';
        if (xa !== at) return xa > at;
        const xt = x.completed_ts || 0, jt = j.completed_ts || 0;
        return xt !== jt ? xt > jt : x.id > j.id;
      };
      const claimed = new Set((jobs || []).filter(x => x.id !== j.id && x.ticket_id === j.ticket_id && (x.status || '예정') === '완료'
        && Array.isArray(x.result_parts) && laterDone(x)).flatMap(x => x.result_parts));
      return (parts || []).filter(p => j.result_parts.includes(p.id) && !claimed.has(p.id)
        && p.ticket_id === j.ticket_id && (p.status || '요청') === '입고' && kindOf(p) === 'used');
    }
    // 예전 작업(result_parts 없음): 날짜로 추정. 단 다른 완료 작업이 result_parts로 맡은 부품은 그 작업 몫
    const assigned = new Set((jobs || []).filter(x => x.ticket_id === j.ticket_id && (x.status || '예정') === '완료' && Array.isArray(x.result_parts))
      .flatMap(x => x.result_parts));
    const later = (jobs || []).some(x => {
      if (x.id === j.id || x.ticket_id !== j.ticket_id) return false;
      const st = x.status || '예정';
      if (st === '예정') return !x.date || x.date >= at;
      if (st !== '완료') return false;
      const xa = x.completed_at || x.date || '';
      if (xa !== at) return xa > at;
      const xt = x.completed_ts || 0, jt = j.completed_ts || 0;
      return xt !== jt ? xt > jt : x.id > j.id;
    });
    if (later) return [];
    return (parts || []).filter(p => p.ticket_id === j.ticket_id && (p.status || '요청') === '입고' && kindOf(p) === 'used'
      && !assigned.has(p.id) && (!p.dates?.['입고'] || p.dates['입고'] <= at));
  }

  // ── 등록·수정 창 (body에 한 번 만들어 두고 재사용) ──
  let modal = null, editId = null, preset = null, editList = [];
  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'part-modal';
    modal.style.display = 'none';
    modal.innerHTML = `
      <div class="modal" style="max-width:560px;">
        <div class="modal-header"><h3 id="pt-m-title">부품 추가</h3><button class="modal-close" data-close>×</button></div>
        <div class="modal-body">
          <div id="pt-m-link" class="pt-m-link"></div>
          <div id="pt-m-ro" class="pt-m-ro" style="display:none;">보기 전용 — 부품 등록·수정·단계 진행은 PC에서 합니다 (현장의 교체·미사용·DOA 결과는 작업 완료 창에서)</div>
          <div class="form-group"><label class="form-label">부품 *</label><input type="text" class="form-input" id="pt-name" placeholder="예: 3.84TB NVMe SSD, PSU 2400W" autocomplete="off"></div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">P/N</label><input type="text" class="form-input pt-mono" id="pt-pn" data-ime="sn" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
            <div class="form-group"><label class="form-label">FRU</label><input type="text" class="form-input pt-mono" id="pt-fru" data-ime="sn" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">벤더 RMA 케이스번호</label><input type="text" class="form-input pt-mono" id="pt-case" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
            <div class="form-group"><label class="form-label">수량</label><input type="number" class="form-input" id="pt-qty" min="1" value="1" inputmode="numeric"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">새 부품 S/N</label><input type="text" class="form-input pt-mono" id="pt-new-sn" data-ime="sn" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
            <div class="form-group"><label class="form-label">불량 부품 S/N</label><input type="text" class="form-input pt-mono" id="pt-old-sn" data-ime="sn" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">불량 부품 반납</label>
              <select class="form-select" id="pt-return">
                <option value="1">반납 필요 (RMA)</option>
                <option value="0">반납 없음 (구매·재고)</option>
              </select>
            </div>
            <div class="form-group"><label class="form-label">반납 기한 (교체 후 일수)</label><input type="number" class="form-input" id="pt-return-days" min="0" inputmode="numeric"></div>
          </div>
          <div class="form-row">
            <div class="form-group"><label class="form-label">반납 운송장</label><input type="text" class="form-input pt-mono" id="pt-tracking" autocomplete="off"></div>
            <div class="form-group">
              <label class="form-label">단계</label>
              <select class="form-select" id="pt-status">${STAGES.map(s => `<option value="${s}">${s} — ${STAGE_HINT[s]}</option>`).join('')}</select>
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">구분</label>
              <select class="form-select" id="pt-kind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}">${v} — ${KIND_HINT[k]}</option>`).join('')}</select>
            </div>
            <div class="form-group"><label class="form-label">교체일</label><input type="date" class="form-input" id="pt-replaced"></div>
          </div>
          <div class="form-group"><label class="form-label">메모</label><textarea class="form-textarea" id="pt-memo" rows="2"></textarea></div>
        </div>
        <div class="modal-footer">
          <button class="btn btn-danger" id="pt-del" style="margin-right:auto;">삭제</button>
          <button class="btn" data-close id="pt-cancel">취소</button>
          <button class="btn btn-primary" id="pt-save">저장</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    const close = () => { modal.style.display = 'none'; editId = null; };
    modal.addEventListener('click', e => { if (e.target === modal || e.target.closest('[data-close]')) close(); });
    modal.querySelector('#pt-save').onclick = save;
    modal.querySelector('#pt-del').onclick = del;
    modal.querySelector('#pt-return').onchange = e => { modal.querySelector('#pt-return-days').disabled = e.target.value === '0'; };
    return modal;
  }
  const $ = id => modal.querySelector('#' + id);

  // id: 수정할 부품 (없으면 새로), link: 새 부품의 티켓·장비 연결 {ticket_id, ticket_title, customer_id, asset_id, asset_host}
  function openModal(id, link, list) {
    ensureModal();
    editList = list || editList;
    const p = id ? editList.find(x => x.id === id) : null;
    if (id && !p) { Toast.error('이미 삭제된 항목입니다'); return; }
    // 폰(현장): 새 부품은 PC에서, 기존 부품은 보기 전용 (홈·검색·장비 이력에서 와도 같은 창)
    const ro = FS.isField();
    if (ro && !p) { FS.pcOnly('부품 등록'); return; }
    editId = id || null;
    preset = p ? null : (link || {});
    const src = p || {};
    const L = p || preset;
    $('pt-m-title').textContent = p ? '부품 수정' : '부품 추가';
    $('pt-m-link').innerHTML = [L.ticket_title ? `티켓 <b>${FS.esc(L.ticket_title)}</b>` : '', L.asset_host ? `장비 <b class="mono">${FS.esc(L.asset_host)}</b>` : '']
      .filter(Boolean).join(' · ') || '<span class="text-hint">연결된 티켓 없음</span>';
    $('pt-name').value = src.name || '';
    $('pt-pn').value = src.pn || '';
    $('pt-fru').value = src.fru || '';
    $('pt-case').value = src.case_no || '';
    $('pt-qty').value = src.qty || 1;
    $('pt-new-sn').value = src.new_sn || '';
    $('pt-old-sn').value = src.old_sn || '';
    $('pt-return').value = src.return_required === false ? '0' : '1';
    $('pt-return-days').value = src.return_days ?? DEFAULT_RETURN_DAYS;
    $('pt-return-days').disabled = src.return_required === false;
    $('pt-tracking').value = src.tracking || '';
    $('pt-status').value = src.status || '요청';
    $('pt-replaced').value = src.dates?.['교체'] || '';
    $('pt-kind').value = kindOf(src);
    $('pt-memo').value = src.memo || '';
    $('pt-del').style.display = p && !ro ? '' : 'none';
    $('pt-save').style.display = ro ? 'none' : '';
    $('pt-cancel').textContent = ro ? '닫기' : '취소';
    $('pt-m-ro').style.display = ro ? '' : 'none';
    if (ro) $('pt-m-title').textContent = '부품 보기';
    modal.querySelectorAll('.modal-body input, .modal-body select, .modal-body textarea').forEach(el => {
      el.disabled = ro || (el.id === 'pt-return-days' && src.return_required === false);
    });
    modal.style.display = 'flex';
    if (!p) $('pt-name').focus();
  }

  function save() {
    if (FS.pcOnly('부품 저장')) return;
    const name = $('pt-name').value.trim();
    if (!name) { Toast.error('부품을 입력하세요'); $('pt-name').focus(); return; }
    const status = $('pt-status').value;
    const old = editId ? editList.find(x => x.id === editId) : null;
    // Unused·DOA는 받은 부품을 그대로 반납 — 교체 단계가 없고, 입고 전에는 판정할 수 없음
    if ($('pt-kind').value !== 'used' && (status === '교체' || status === '요청')) {
      Toast.error('Unused·DOA는 입고·반납·종결 단계에서만 고를 수 있습니다'); $('pt-status').focus(); return;
    }
    const dates = { ...(old?.dates || {}) };
    // 단계를 직접 바꾼 경우(또는 새로 등록)에만 날짜 남김 — 메모만 고쳤는데 예전 단계에 오늘 날짜가 생기지 않도록
    if (!dates[status] && (!old || (old.status || '요청') !== status)) dates[status] = FS.localDate();
    const kind = $('pt-kind').value;
    const replaced = $('pt-replaced').value;
    if (replaced) dates['교체'] = replaced; else if (STAGES.indexOf(status) < 2) delete dates['교체'];
    // 반납 기한 기준. 새로 등록하거나 구분을 바꾼 경우에만 (메모만 고쳤는데 오늘 판정일이 생기지 않도록)
    if (kind !== 'used' && !dates['판정'] && STAGES.indexOf(status) >= 1 && (!old || kindOf(old) !== kind)) dates['판정'] = FS.localDate();
    const data = {
      name, pn: $('pt-pn').value.trim(), fru: $('pt-fru').value.trim(), case_no: $('pt-case').value.trim(),
      qty: Math.max(1, parseInt($('pt-qty').value) || 1),
      new_sn: $('pt-new-sn').value.trim(), old_sn: $('pt-old-sn').value.trim(),
      return_required: $('pt-return').value === '1',
      return_days: Math.max(0, parseInt($('pt-return-days').value) || 0),
      tracking: $('pt-tracking').value.trim(), memo: $('pt-memo').value.trim(),
      status, dates, kind,
    };
    if (editId) {
      // 고친 칸만 저장 — 창을 연 사이 다른 기기가 처리한 단계·날짜를 통째로 덮어쓰지 않도록 (날짜도 단계별로)
      const patch = {};
      Object.keys(data).filter(k => k !== 'dates').forEach(k => {
        if (JSON.stringify(old?.[k] ?? null) !== JSON.stringify(data[k] ?? null)) patch[k] = data[k];
      });
      const od = old?.dates || {};
      new Set([...Object.keys(od), ...Object.keys(dates)]).forEach(k => {
        if (od[k] !== dates[k]) patch['dates.' + k] = k in dates ? dates[k] : firebase.firestore.FieldValue.delete();
      });
      if (Object.keys(patch).length) FS.updateNow('parts', editId, patch);
      FS.audit('수정', '부품', editId, name, old?.asset_host || '');
      const changed = [(old?.status || '요청') !== status && `${old?.status || '요청'} → ${status}`,
                       kindOf(old || {}) !== kind && KINDS[kind]].filter(Boolean).join(' · ');
      if (changed) logTicket({ ...old, ...data }, `${name} — ${changed}`);
      // 수정 창에서 DOA로 바꾼 경우에도 재요청 기록 (이미 있으면 다시 만들지 않음)
      const newDoa = kind === 'doa' && kindOf(old || {}) !== 'doa' && !editList.some(x => x.doa_of === editId);
      Object.assign(old, data);
      if (newDoa) requestAgain(old, FS.localDate());
    } else {
      const id = FS.addNow('parts', { ...data, ...preset, ...FS.creator() });
      FS.audit('등록', '부품', id, name, preset.asset_host || '');
      logTicket({ ...data, ...preset }, `부품 ${status}: ${name}${data.qty > 1 ? ' ×' + data.qty : ''}${data.case_no ? ' · RMA ' + data.case_no : ''}`);
      // 처음부터 DOA로 등록한 경우에도 같은 부품 재요청 기록 (수정에서 DOA로 바꾼 경우와 같게)
      if (kind === 'doa') requestAgain({ ...data, ...preset, id }, dates['판정'] || FS.localDate());
    }
    modal.style.display = 'none';
    Toast.success(editId ? '저장되었습니다' : '부품을 추가했습니다');
    editId = null;
    document.dispatchEvent(new CustomEvent('parts-changed'));
  }

  async function del() {
    if (FS.pcOnly('부품 삭제')) return;
    const p = editList.find(x => x.id === editId);
    if (!p || !await Dialog.confirm(`'${p.name}' 부품 기록을 삭제하시겠습니까?`, true)) return;
    FS.remove('parts', p.id).catch(e => Toast.error('삭제 실패: ' + (e.code || e.message)));
    FS.audit('삭제', '부품', p.id, p.name, p.asset_host || '');
    modal.style.display = 'none';
    editId = null;
    Toast.success('삭제되었습니다');
  }

  return { STAGES, STAGE_HINT, KINDS, KIND_HINT, kindOf, next, deadline, due, isOpen, label, redoTag, stepsHtml, actionsHtml, advance, judge, applyResult, resultPending, openModal };
})();
