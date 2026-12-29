// 장비·고객사 — 엑셀처럼 쓰는 표의 공통 동작: 여러 칸 선택·복사·잘라내기·붙여넣기·지우기·되돌리기 (서버 표 customers-grid.js, 스펙 표 customers-sheet.js)
// 선언만 하는 파일 (CLAUDE.md §7.1). 접두어 ce
//
// 선택: 끌기·Shift+클릭·Shift+화살표, 줄 번호(.gr-no) = 줄 전체, 열 이름 = 열 전체. 칸은 <td><input 또는 select data-ce="줄-열"></td>, 첫 열은 줄 번호
// o = { wrap: 감싼 상자 선택자, rows(), cols(): 개수, first(): 처음 적을 열, get(i, c): 글자, put(i, c, v): 넣기(못 넣으면 false), clear(i, c): 비우기,
//       addRow(): 줄 하나 추가(못 하면 false), snap(), restore(s): 되돌리기용 저장·복원, render(): 다시 그리기,
//       copied(s): 복사한 뒤, table(plain, html): 머리글이 있는 표를 직접 처리했으면 true, blank: 빈 칸도 덮어쓸지 }
function ceGrid(o) {
  let sel = null, drag = null, undo = [], edit = '';   // 고른 범위 { a: 시작 [줄, 열], b: 끝 } · 끄는 중('cell'|'row') · 되돌리기 · 고치고 있는 칸
  const box = () => document.querySelector(o.wrap), table = () => box().querySelector('table');
  const at = el => { const v = el && el.dataset && el.dataset.ce; return v ? v.split('-').map(Number) : null; };
  const cell = (i, c) => box().querySelector(`[data-ce="${i}-${c}"]`);
  const hit = e => { const td = e.target.closest('td'); return td ? at(td.querySelector('[data-ce]')) : null; };
  const near = (n, max) => Math.max(0, Math.min(max - 1, n));
  function range() {   // 한 칸뿐이면 null
    if (!sel) return null;
    const { a, b } = sel, r = { i0: Math.min(a[0], b[0]), i1: Math.max(a[0], b[0]), c0: Math.min(a[1], b[1]), c1: Math.max(a[1], b[1]) };
    return r.i0 === r.i1 && r.c0 === r.c1 ? null : r;
  }
  function select(a, b) {   // b 없이 부르면 선택 해제
    sel = b ? { a, b } : null;
    box().querySelectorAll('td.gr-on').forEach(td => td.classList.remove('gr-on'));
    const r = range(), body = table().tBodies[0];
    if (!r || !body) return;
    for (let i = r.i0; i <= r.i1; i++) for (let c = r.c0; c <= r.c1; c++) { const td = body.rows[i] && body.rows[i].cells[c + 1]; if (td) td.classList.add('gr-on'); }
    // 끌거나 화살표로 넓힐 때 끝 칸이 보이게
    const end = cell(b[0], b[1]), w = box().getBoundingClientRect();
    if (!end) return;
    const x = end.getBoundingClientRect(), top = w.top + table().tHead.offsetHeight, right = w.left + box().clientWidth + 2, low = w.top + box().clientHeight + 2;
    // 왼쪽에 고정된 열(줄 번호, 있으면 .gr-key) 밑에 가리지 않게
    const ths = table().tHead.rows[0].cells, key = [...ths].findIndex(h => h.classList.contains('gr-key'));
    const left = w.left + ths[0].offsetWidth + (key > 0 && b[1] + 1 > key ? ths[key].offsetWidth : 0);
    if (x.bottom > low) box().scrollTop += x.bottom - low; else if (x.top < top) box().scrollTop -= top - x.top;
    if (x.right > right) box().scrollLeft += x.right - right; else if (x.left < left) box().scrollLeft -= left - x.left;
  }
  function focus(i, c) { const el = cell(i, c); if (el) { el.focus(); if (el.select) el.select(); } }
  // 되돌리기: 칸 하나를 고치기 시작할 때, 붙여넣기·지우기·줄과 열 추가 전에 그때의 표를 담아 둠
  function keep(key) {
    if (key && edit === key) return;
    edit = key || '';
    undo.push(o.snap());
    if (undo.length > 50) undo.shift();
  }
  function back() {
    const was = undo.pop(), p = at(document.activeElement) || [0, o.first()];
    if (!was) { Toast.info('되돌릴 것이 없습니다'); return; }
    edit = ''; select();
    o.restore(was); o.render();
    focus(near(p[0], o.rows()), near(p[1], o.cols()));
  }
  function redraw(s) {   // 다시 그린 뒤 선택·커서를 되돌림
    const keepSel = range() ? sel : { a: [s.i0, s.c0], b: [s.i1, s.c1] };
    o.render(); focus(...keepSel.a); select(keepSel.a, keepSel.b);
  }
  function erase(s) {
    keep();
    for (let i = s.i0; i <= s.i1; i++) for (let c = s.c0; c <= s.c1; c++) o.clear(i, c);
    redraw(s);
  }
  function addRow() {
    keep();
    if (o.addRow() === false) { undo.pop(); return; }
    select(); o.render(); focus(o.rows() - 1, o.first());
  }
  function touch(i, c) { keep(`${i}-${c}`); if (range()) select(); }   // 칸에 글자를 넣기 직전

  function onCopy(e) {   // 복사·잘라내기 (엑셀에도 그대로 붙음)
    const p = at(e.target), r = range(), el = e.target;
    if (!p || !e.clipboardData || (!r && el.tagName !== 'SELECT' && el.selectionStart !== el.selectionEnd)) return;   // 한 칸 안에서 글자를 골랐으면 보통 복사
    const s = r || { i0: p[0], i1: p[0], c0: p[1], c1: p[1] }, out = [];
    for (let i = s.i0; i <= s.i1; i++) { const line = []; for (let c = s.c0; c <= s.c1; c++) line.push(o.get(i, c)); out.push(line.join('\t')); }
    e.preventDefault();
    e.clipboardData.setData('text/plain', out.join('\r\n'));
    if (o.copied) o.copied(s);
    if (e.type === 'cut') erase(s);
  }
  function onPaste(e) {
    const p = at(e.target), s = range();
    if (!p || !e.clipboardData) return;
    const plain = (e.clipboardData.getData('text/plain') || '').replace(/(\r?\n)+$/, '');
    if (!plain || (!/[\t\n]/.test(plain) && !s && e.target.tagName !== 'SELECT')) return;   // 한 칸에 한 값은 보통 붙여넣기
    e.preventDefault();
    const rows = sbTsv(plain, true);
    if (o.table && o.table(rows, sbTsv(sbHtmlToTsv(e.clipboardData.getData('text/html'), true)))) return;
    keep();
    const [i, c] = s ? [s.i0, s.c0] : p;
    // 고른 범위가 복사한 것의 배수면 되풀이해 채움 (한 값 → 고른 칸 모두)
    const h = rows.length, w = Math.max(...rows.map(r => r.length)), sh = s ? s.i1 - s.i0 + 1 : 1, sw = s ? s.c1 - s.c0 + 1 : 1;
    const ny = sh % h ? 1 : sh / h, nx = sw % w ? 1 : sw / w;
    let cut = 0, miss = 0;
    for (let y = 0; y < h * ny; y++) {
      while (o.rows() <= i + y && o.addRow() !== false);
      if (o.rows() <= i + y) { cut++; continue; }
      for (let x = 0; x < w * nx; x++) {
        const v = rows[y % h][x % w] || '';
        if (!v && !o.blank) continue;   // 서버 표: 빈 칸은 있던 값을 지우지 않음
        if (c + x >= o.cols() ? v : o.put(i + y, c + x, v) === false) miss++;
      }
    }
    sel = null;
    redraw({ i0: i, c0: c, i1: near(i + h * ny - 1, o.rows()), c1: near(c + w * nx - 1, o.cols()) });
    if (o.pasted) o.pasted({ i0: i, c0: c, i1: near(i + h * ny - 1, o.rows()), c1: near(c + w * nx - 1, o.cols()) });
    if (cut || miss) Toast.warn([cut && `줄 한도를 넘는 ${cut}줄`, miss && `맞는 칸이 없는 값 ${miss}개`].filter(Boolean).join(', ') + '는 넣지 않았습니다', 5000);
  }
  function onFocusin(e) {   // 커서가 고른 범위 밖으로 가면 선택을 풂 (붙여넣기가 예전 선택 자리로 가지 않게)
    const p = at(e.target), r = range();
    if (r && !(p && p[0] >= r.i0 && p[0] <= r.i1 && p[1] >= r.c0 && p[1] <= r.c1)) select();
  }
  function onMousedown(e) {
    if (e.button || e.target.closest('th select, th button')) return;
    const th = e.target.closest('th'), no = e.target.closest('.gr-no');
    if (th) {
      if (!th.cellIndex || !o.rows()) return;
      e.preventDefault(); focus(0, th.cellIndex - 1); select([0, th.cellIndex - 1], [o.rows() - 1, th.cellIndex - 1]);
      return;
    }
    if (no) {
      e.preventDefault();
      const i = no.parentNode.sectionRowIndex, from = e.shiftKey && sel ? sel.a[0] : i;
      focus(from, o.first()); select([from, 0], [i, o.cols() - 1]); drag = 'row';
    } else {
      const p = hit(e);
      if (!p) return;
      const now = at(document.activeElement);
      if (e.shiftKey && (sel || now)) { e.preventDefault(); select(sel ? sel.a : now, p); return; }
      select(); sel = { a: p, b: p }; drag = 'cell';
      const el = cell(...p), first = document.activeElement !== el;
      if (el.tagName === 'SELECT') { drag = null; return; }   // 눌러서 고르는 칸
      // 처음 누른 칸은 글자를 모두 잡아 바로 덮어쓰거나 붙일 수 있게. 한 번 더 누르면 글자 사이에 커서
      document.addEventListener('mouseup', () => { if (range() || (first && el.selectionStart === el.selectionEnd)) el.select(); }, { once: true });
    }
    document.addEventListener('mouseup', () => { drag = null; const b = box(); if (b) b.classList.remove('gr-drag'); }, { once: true });
  }
  function onMouseover(e) {
    if (!drag || !sel || !(e.buttons & 1)) return;
    const p = hit(e) || (drag === 'row' && e.target.closest('.gr-no') ? [e.target.closest('tr').sectionRowIndex, 0] : null);
    if (!p || (drag === 'cell' && !range() && p[0] === sel.a[0] && p[1] === sel.a[1])) return;
    box().classList.add('gr-drag');
    select(sel.a, drag === 'row' ? [p[0], o.cols() - 1] : p);
  }
  function onKeydown(e) {   // Enter·↓ 아래 칸, ↑ 위 칸, Shift+화살표 = 선택 넓히기, Delete = 선택한 칸 비우기, Ctrl+Z = 되돌리기
    const p = at(e.target), el = e.target;
    if (!p || e.isComposing || e.keyCode === 229) return;
    const r = range(), pick = el.tagName === 'SELECT';
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); back(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (r && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); erase(r); return; }
    if (r && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); select(); return; }
    const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (move && e.shiftKey) {
      // 옆으로는 칸 안의 글자를 고르는 중이 아닐 때만
      if (!r && move[1] && !pick && el.value && !(el.selectionStart === 0 && el.selectionEnd === el.value.length)) return;
      e.preventDefault();
      const s = r ? sel : { a: p, b: p };
      select(s.a, [near(s.b[0] + move[0], o.rows()), near(s.b[1] + move[1], o.cols())]);
      return;
    }
    if (pick && r && e.key.length === 1) { e.preventDefault(); return; }   // 여러 칸을 고른 채 글자를 쳐서 목록 값이 바뀌지 않게
    if (pick || !['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) { if (e.key === 'Tab' || (move && r)) select(); return; }
    e.preventDefault(); select();
    const n = p[0] + (e.key === 'ArrowUp' ? -1 : 1);
    if (n < o.rows()) focus(n, p[1]); else if (e.key === 'Enter') { addRow(); focus(n, p[1]); }
  }
  function open(hist) {   // 창을 열 때: 상태를 비우고 이벤트를 붙임 (같은 함수라 여러 번 불러도 한 번만). hist = 이어서 쓸 되돌리기 기록
    sel = drag = null; undo = hist || []; edit = '';
    Object.entries({ copy: onCopy, cut: onCopy, paste: onPaste, focusin: onFocusin, mousedown: onMousedown, mouseover: onMouseover, keydown: onKeydown }).forEach(([k, f]) => box().addEventListener(k, f));
  }
  return { open, range, select, focus, keep, touch, addRow };
}
