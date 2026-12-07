// 장애 티켓 — 엑셀 내보내기 (PC)
// pages/tickets.html의 일부를 기능별로 나눈 파일. 화면 조각 스크립트와 같은 전역 스코프에서 실행되고,
// 조각의 <script> 보다 먼저 불러온다(loadPage). 불러올 때는 선언만 하고, 조각의 변수는 함수 안에서만 쓴다.
// 함수 이름은 다른 화면과 겹치지 않게(페이지 접두어) — 화면을 다시 열 때 복원 대상(_pageGlobals)이 아님

// ── 엑셀 내보내기 (PC): 지금 보이는 목록 → 장애 목록 · 진행 기록 · 요약 시트 ──
// 고객사가 연말에 '올해 장애 이력'을 요청할 때: 고객사·기간 필터를 고르고 내보내기
async function exportTicketsXlsx(btn) {
  const list = tkFiltered().sort((a, b) => (tlDate(a.created_at) || 0) - (tlDate(b.created_at) || 0));   // 오래된 것 먼저
  if (!list.length) { Toast.error('내보낼 티켓이 없습니다'); return; }
  btn.disabled = true;
  try {
    // 진행 기록은 화면에 구독해 두지 않으므로 내보낼 때 한 번 읽기
    const logsBy = {};
    await Promise.all(list.map(async t => {
      const snap = await tlLogsRef(t.id).get();
      logsBy[t.id] = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (tlDate(a.at) || 0) - (tlDate(b.at) || 0));
    }));
    const p = n => String(n).padStart(2, '0');
    const dt = d => d ? `${d.getFullYear()}.${p(d.getMonth()+1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` : '';
    const day0 = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
    const doneDate = t => { const v = toDateInputVal(t.completed_at); return v ? new Date(v + 'T00:00:00') : null; };
    const days = t => {
      const s = tlDate(t.created_at), e = t.status === '완료' ? doneDate(t) : null;
      return s && e ? Math.max(0, Math.round((e - day0(s)) / 86400000)) : '';
    };
    const texts = (t, type, legacy) => [legacy, ...logsBy[t.id].filter(l => l.type === type).map(l => l.text)]
      .map(v => String(v || '').trim()).filter(Boolean).join(' / ');
    const partsOf = t => ticketParts.filter(x => x.ticket_id === t.id)
      .map(x => `${x.name || ''}${x.qty > 1 ? ' ×' + x.qty : ''}${x.pn ? ' (P/N ' + x.pn + ')' : ''} [${x.status || '요청'}]`).join(' / ');

    const listRows = [['No', '등록일', '완료일', '처리일수', '고객사', '장비', 'S/N', '모델', '제목', '우선순위', '상태', '담당자', '증상', '로그 수집', '케이스 번호', '분석 결과', '조치 계획', '조치 내용', '교체 부품']];
    const logRows = [['No', '제목', '장비', '일시', '종류', '내용', 'P/N', 'FRU', '작성자']];
    list.forEach((t, i) => {
      const a = ticketAssets.find(x => x.id === t.asset_id);
      const host = tkHost(t.asset_id, t);
      listRows.push([i + 1, FS.formatDate(t.created_at), t.completed_at ? FS.formatDate(t.completed_at) : '', days(t),
        ticketCusts[t.customer_id] || '', host, a?.serial || t.asset_serial || '', a?.model || t.asset_model || '',
        t.title || '', t.priority || '', t.status || '접수', t.assignee || '',
        texts(t, '증상', t.symptom), t.log_note || '', t.case_no || '', t.analysis || '', t.action_plan || '', texts(t, '조치', t.action), partsOf(t)]);
      logRows.push([i + 1, t.title || '', host, dt(tlDate(t.created_at)), '등록', '장애 등록', '', '', t.created_by_name || '']);
      logsBy[t.id].forEach(l => logRows.push([i + 1, t.title || '', host, dt(tlDate(l.at)), l.type || '', l.text || '', l.pn || '', l.fru || '', l.by_name || '']));
    });

    // 요약: 건수 · 월별 · 우선순위별 · 장비별
    const cf = document.getElementById('filter-customer').value;
    const yf = document.getElementById('filter-year').value;
    const count = keyFn => list.reduce((m, t) => { const k = keyFn(t); m[k] = (m[k] || 0) + 1; return m; }, {});
    const done = list.filter(t => t.status === '완료');
    const doneDays = done.map(days).filter(v => v !== '');
    const byMonth = count(t => { const d = tlDate(t.created_at); return d ? `${d.getFullYear()}-${p(d.getMonth()+1)}` : '-'; });
    const months = yf ? Array.from({ length: 12 }, (_, m) => `${yf}-${p(m + 1)}`) : Object.keys(byMonth).sort();
    const byPri = count(t => t.priority || '보통');
    const byAsset = Object.entries(count(t => tkHost(t.asset_id, t) || '(장비 미지정)')).sort((a, b) => b[1] - a[1]);
    const sumRows = [
      ['장애 이력 요약'], [],
      ['고객사', cf ? (ticketCusts[cf] || '') : '전체'],
      ['기간', yf ? `${yf}년 (등록일 기준)` : `${FS.formatDate(list[0].created_at)} ~ ${FS.formatDate(list[list.length - 1].created_at)}`],
      ['총 장애', list.length], ['완료', done.length], ['미완료', list.length - done.length],
      ['평균 처리일 (완료 건)', doneDays.length ? Math.round(doneDays.reduce((s, v) => s + v, 0) / doneDays.length * 10) / 10 : ''],
      [], ['월별 발생', '건수'], ...months.map(m => [m.replace('-', '.'), byMonth[m] || 0]),
      [], ['우선순위', '건수'], ...['긴급', '높음', '보통', '낮음'].filter(k => byPri[k]).map(k => [k, byPri[k]]),
      [], ['장비', '건수'], ...byAsset,
      [], ['내보낸 날짜', FS.formatDate(FS.localDate())],
    ];

    const name = [ '장애이력', cf && ticketCusts[cf], yf && yf + '년', FS.localDate() ].filter(Boolean).join('_').replace(/[\\/:*?"<>|]/g, '');
    await FS.exportXlsx(name, [{ name: '장애 목록', rows: listRows }, { name: '진행 기록', rows: logRows }, { name: '요약', rows: sumRows, filter: false }]);
  } catch (e) {
    Toast.error('내보내기 실패: ' + (e.code || e.message));
  } finally {
    btn.disabled = false;
  }
}
