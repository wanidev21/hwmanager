// 납품확인서 — 인쇄·미리보기·서명 캔버스
// pages/delivery.html의 일부를 기능별로 나눈 파일. 화면 조각 스크립트와 같은 전역 스코프에서 실행되고,
// 조각의 <script> 보다 먼저 불러온다(loadPage). 불러올 때는 선언만 하고, 조각의 변수는 함수 안에서만 쓴다.
// 함수 이름은 다른 화면과 겹치지 않게(페이지 접두어) — 화면을 다시 열 때 복원 대상(_pageGlobals)이 아님

/* ── 인쇄 ──────────────────────────────── */
async function waitForPrintImages() {
  const imgs = [...document.querySelectorAll('#print-doc img')];
  if (!imgs.length) return;
  await Promise.all(imgs.map(img => new Promise(resolve => {
    if (img.complete && img.naturalWidth > 0) resolve();
    else { img.onload = resolve; img.onerror = resolve; }
  })));
}

async function printById(id) {
  const note = deliveryNotes.find(n=>n.id===id);
  if (!note) return;
  const items = await FS.getAll('delivery_items',[['delivery_id','==',id]]);
  items.sort((a,b)=>(a.seq||0)-(b.seq||0));
  const cName = deliveryCusts.find(c=>c.id===note.customer_id)?.name || note.customer_name || '';
  buildPrint(note, items, cName);
  await waitForPrintImages();
  dnPrint();
}

// #print-doc을 인쇄 동안만 body 바로 아래로 옮겨 인쇄 (앱 레이아웃에 잘리지 않고 여러 장 인쇄)
function dnPrint() {
  const doc = document.getElementById('print-doc');
  if (!doc) return;
  const home = doc.parentNode, next = doc.nextSibling;
  // 여러 장일 때: 2쪽부터 위·아래 여백 (1쪽은 상단 장식 바가 끝에 붙도록 위 여백 0)
  let pageStyle = null;
  if (!doc.classList.contains('pd-one-page')) {
    pageStyle = document.createElement('style');
    pageStyle.textContent = '@page { size:A4 portrait; margin:12mm 0 12mm; } @page :first { margin-top:0; }';
    document.head.appendChild(pageStyle);
  }
  document.body.appendChild(doc);
  document.body.classList.add('dn-printing');
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    document.body.classList.remove('dn-printing');
    if (pageStyle) pageStyle.remove();
    // 그 사이 다른 페이지로 이동했으면 원래 자리가 없으므로 제거
    if (home && home.isConnected) home.insertBefore(doc, next && next.parentNode === home ? next : null);
    else doc.remove();
  };
  window.addEventListener('afterprint', restore, { once:true });
  window.print();
  // afterprint가 오지 않아 body에 남아도 인라인 display:none으로 화면엔 안 보이고, init()에서 정리됨
}

// 편집 화면 입력값으로 문서 생성 (미리보기·인쇄 공용)
function buildPrintFromEditor() {
  const items = getItemRows();
  const cName = useCustomerText
    ? document.getElementById('h-customer-text').value
    : (deliveryCusts.find(c=>c.id===document.getElementById('h-customer').value)?.name||'');
  buildPrint({
    doc_number:    document.getElementById('h-docno').value,
    delivery_date: document.getElementById('h-date').value,
    project_name:  document.getElementById('h-project').value,
    note:           document.getElementById('h-note').value,
    contact_mobile: document.getElementById('h-contact-mobile').value,
    contact_tel:    document.getElementById('h-contact-tel').value,
    contact_fax:    document.getElementById('h-contact-fax').value,
    contact_email:  document.getElementById('h-contact-email').value,
    supplier_name:  document.getElementById('sig-supplier-name').value,
    receiver_name:  document.getElementById('sig-receiver-name').value,
    supplier_sig:   document.getElementById('canvas-supplier').toDataURL(),
    receiver_sig:   document.getElementById('canvas-receiver').toDataURL(),
  }, items, cName);
}
async function printFromEditor() {
  buildPrintFromEditor();
  await waitForPrintImages();
  dnPrint();
}

// ── 미리보기 ───────────────────────────────────────────────
// @media print 안의 인쇄 양식 CSS를 화면용으로 추출 (body 숨김·@page 규칙 제외)
function getPrintCss() {
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (r.type === CSSRule.MEDIA_RULE && r.media.mediaText === 'print' &&
          [...r.cssRules].some(x => x.selectorText === '.print-doc')) {
        return [...r.cssRules]
          .filter(x => x.selectorText && x.selectorText !== 'body *')
          .map(x => x.cssText).join('\n');
      }
    }
  }
  return '';
}

// #print-doc에 그려진 문서를 iframe으로 띄우고 화면 폭에 맞춰 축소
// (iframe은 sandbox="allow-same-origin": 스크립트 실행 불가, 높이 측정을 위해 문서 접근만 허용)
function showPreview(actionsHtml) {
  const src = document.getElementById('print-doc');
  const frame = document.getElementById('preview-frame');
  frame.style.height = '1123px';
  frame.onload = () => fitPreview();   // 문서 길이(여러 장)에 맞춰 높이 조정
  frame.srcdoc =
    `<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;background:#fff;}
      ${getPrintCss()}
      .print-doc{position:relative !important;inset:auto !important;}
    </style></head><body><div class="${FS.esc(src.className)}">${src.innerHTML}</div></body></html>`;
  document.getElementById('preview-actions').innerHTML = actionsHtml;
  document.getElementById('preview-modal').style.display = 'flex';
  fitPreview();
}
function fitPreview() {
  const box = document.getElementById('preview-box');
  const frame = document.getElementById('preview-frame');
  if (!box || !frame || !box.clientWidth) return;
  let h = 1123;   // A4 한 장 (794×1123px)
  try {
    const d = frame.contentDocument;
    if (d && d.body && d.body.firstElementChild) h = Math.max(1123, Math.ceil(d.body.firstElementChild.offsetHeight));
  } catch {}
  frame.style.height = h + 'px';
  const scale = Math.min(1, box.clientWidth / 794);
  frame.style.transform = `scale(${scale})`;
  box.style.height = Math.ceil(h * scale) + 'px';
}
window.addEventListener('resize', () => {
  if (document.getElementById('preview-modal')?.style.display === 'flex') fitPreview();
});
function closePreview() {
  document.getElementById('preview-modal').style.display = 'none';
}

async function openPreview(id) {
  const note = deliveryNotes.find(n=>n.id===id);
  if (!note) return;
  const items = await FS.getAll('delivery_items',[['delivery_id','==',id]]);
  items.sort((a,b)=>(a.seq||0)-(b.seq||0));
  const cName = deliveryCusts.find(c=>c.id===note.customer_id)?.name || note.customer_name || '';
  buildPrint(note, items, cName);
  showPreview(`
    <button class="btn" onclick="closePreview()">닫기</button>
    <button class="btn" onclick="closePreview();openEditor('${id}')">${FS.icon('edit', 16)} 수정·서명</button>
    <button class="btn btn-primary dn-pc-only" onclick="closePreview();printById('${id}')">${FS.icon('printer', 16)} 인쇄</button>`);
}

function previewFromEditor() {
  buildPrintFromEditor();
  showPreview(`
    <button class="btn" onclick="closePreview()">닫기</button>
    <button class="btn btn-primary" onclick="closePreview();printFromEditor()">${FS.icon('printer', 16)} 인쇄</button>`);
}

function buildPrint(note, items, cName) {
  // 빈 행을 최소 8행 확보 (테이블 고정감)
  const MIN_ROWS = 8;
  const rows = [...items];
  while (rows.length < MIN_ROWS) rows.push(null);

  const tableRows = rows.map((item, i) => {
    if (!item) return `<tr class="empty-row"><td class="c">　</td><td>　</td><td class="c">　</td><td class="c">　</td><td class="c">　</td><td>　</td></tr>`;
    return `<tr>
      <td class="c">${i+1}</td>
      <td class="desc">${FS.esc(item.description||'')}</td>
      <td class="c">${FS.esc(item.model||'')}</td>
      <td class="c">${FS.esc(item.qty||1)}</td>
      <td class="c">${FS.esc(item.unit||'EA')}</td>
      <td>${FS.esc(item.note||'')}</td>
    </tr>`;
  }).join('');

  // 서명은 캔버스가 만든 data:image(png/jpeg) base64만 허용 (그 외 값은 HTML·외부 URL 주입 위험 → 생략)
  const supOk = dnSafeSig(note.supplier_sig), recOk = dnSafeSig(note.receiver_sig);
  const supSig = supOk && !isBlank(supOk,400,110)
    ? `<img src="${supOk}">`
    : '<div class="sig-empty-line"></div>';
  const recSig = recOk && !isBlank(recOk,400,110)
    ? `<img src="${recOk}">`
    : '<div class="sig-empty-line"></div>';

  const doc = document.getElementById('print-doc');
  doc.className = 'print-doc' + (items.length <= DN_ONE_PAGE_MAX ? ' pd-one-page' : '');
  doc.innerHTML = `
    <div class="pd-topbar"></div>

    <div class="pd-header">
      <div class="pd-brand">
        <div class="pd-brand-name">xiilab</div>
        <div class="pd-brand-contact">${[
          note.contact_mobile ? `M. ${FS.esc(note.contact_mobile)}` : '',
          note.contact_tel    ? `T. ${FS.esc(note.contact_tel)}`    : '',
          note.contact_fax    ? `F. ${FS.esc(note.contact_fax)}`    : '',
          note.contact_email  ? `E. ${FS.esc(note.contact_email)}`  : '',
        ].filter(Boolean).join(' &nbsp; ')}</div>
      </div>
      <div class="pd-doc-title">납 품 확 인 서</div>
      <div class="pd-doc-meta">
        <div><span>문서번호</span>&ensp;<strong>${FS.esc(note.doc_number||'—')}</strong></div>
        <div><span>납품일자</span>&ensp;<strong>${FS.esc(note.delivery_date||'—')}</strong></div>
        <div><span>작성일자</span>&ensp;${new Date().toLocaleDateString('ko-KR')}</div>
      </div>
    </div>

    <div class="pd-recipient-block">
      <div class="pd-recipient">
        <div class="pd-recipient-label">수 신</div>
        <div>
          <span class="pd-recipient-name">${FS.esc(cName||'　')}</span>
          <span class="pd-recipient-suffix">귀중</span>
        </div>
      </div>
      <div class="pd-project-block">
        <div class="pd-project-label">프로젝트</div>
        <div class="pd-project-name">${FS.esc(note.project_name||'—')}</div>
      </div>
    </div>

    <div class="pd-intro">아래와 같이 물품을 납품하였음을 확인합니다.</div>

    <table class="pd-table">
      <thead>
        <tr>
          <th style="width:32px;">No.</th>
          <th>품목명 / Description</th>
          <th style="width:72px;">모델/규격</th>
          <th style="width:40px;">수량</th>
          <th style="width:40px;">단위</th>
          <th style="width:100px;">비고</th>
        </tr>
      </thead>
      <tbody>${tableRows}</tbody>
    </table>

    <div class="pd-confirm">
      상기 물품이 정상적으로 납품 완료되었음을 확인합니다.
    </div>

    <div class="pd-sigs">
      <div class="pd-sig">
        <div class="pd-sig-head">공 급 자</div>
        <div class="pd-sig-name">${FS.esc(note.supplier_name||'　')}</div>
        <div class="pd-sig-canvas">${supSig}</div>
        <div class="pd-sig-date">${FS.esc(note.delivery_date||'　　　　')}</div>
      </div>
      <div class="pd-sig">
        <div class="pd-sig-head">인 수 자</div>
        <div class="pd-sig-name">${FS.esc(note.receiver_name||'　')}</div>
        <div class="pd-sig-canvas">${recSig}</div>
        <div class="pd-sig-date">${FS.esc(note.delivery_date||'　　　　')}</div>
      </div>
    </div>

    ${note.note ? `<div style="margin-top:5mm;font-size:8pt;color:#666;padding:2mm 0;border-top:1px solid #eee;">※ 비고: ${FS.esc(note.note)}</div>` : ''}

    <div class="pd-footer">
      <span class="pd-footer-left">본 문서는 xiilab에서 발행한 납품확인서입니다.</span>
      <span class="pd-footer-right">${FS.esc(note.doc_number||'')}</span>
    </div>

    <div class="pd-bottombar"></div>
  `;
}

/* ── 캔버스 서명 ────────────────────────── */
// 서명 값 검증: data:image/png|jpeg;base64 만 통과, 아니면 ''
function dnSafeSig(v) {
  return (typeof v === 'string' && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(v)) ? v : '';
}

// 캔버스 요소마다 한 번만 리스너 등록 (openEditor 때마다 중복 등록되지 않도록)
function initCanvases() {
  ['canvas-supplier','canvas-receiver'].forEach(id => {
    const canvas = document.getElementById(id);
    if (!canvas || canvas.dataset.bound) return;
    canvas.dataset.bound = '1';
    const ctx = canvas.getContext('2d');
    let drawing = false;
    function pos(e) {
      const r = canvas.getBoundingClientRect();
      const sx = canvas.width/r.width, sy = canvas.height/r.height;
      const s = e.touches ? e.touches[0] : e;
      return [(s.clientX-r.left)*sx, (s.clientY-r.top)*sy];
    }
    function start(e) { e.preventDefault(); drawing=true; dnDirty=true; dnSigToken[id]=(dnSigToken[id]||0)+1; const [x,y]=pos(e); ctx.beginPath(); ctx.moveTo(x,y); }
    function move(e)  { if(!drawing) return; e.preventDefault(); const [x,y]=pos(e); ctx.lineTo(x,y); ctx.strokeStyle='#111'; ctx.lineWidth=2; ctx.lineCap='round'; ctx.lineJoin='round'; ctx.stroke(); }
    function end()    { drawing=false; }
    canvas.addEventListener('mousedown',start);
    canvas.addEventListener('mousemove',move);
    canvas.addEventListener('mouseup',end);
    canvas.addEventListener('mouseleave',end);
    canvas.addEventListener('touchstart',start,{passive:false});
    canvas.addEventListener('touchmove',move,{passive:false});
    canvas.addEventListener('touchend',end);
  });
}

// 서명 이미지가 비어 있는지 (값 없음 또는 같은 크기의 빈 캔버스와 동일)
function isBlank(dataUrl, w, h) {
  if (!dataUrl) return true;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return dataUrl === c.toDataURL();
}

function clearCanvas(id) {
  dnSigToken[id] = (dnSigToken[id]||0) + 1;   // 로딩 중인 서명 이미지가 나중에 그려지지 않도록
  const c=document.getElementById(id); c.getContext('2d').clearRect(0,0,c.width,c.height);
}
function drawSig(id, dataUrl) {
  const safe = dnSafeSig(dataUrl);
  if (!safe) return;
  const tok = dnSigToken[id] = (dnSigToken[id]||0) + 1;
  const img = new Image();
  img.onload = () => {
    if (tok !== dnSigToken[id]) return;   // 그 사이 다른 문서를 열었거나 지움·새로 서명함
    const c = document.getElementById(id);
    if (c) c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  };
  img.src = safe;
}
