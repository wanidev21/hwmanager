// 입력 칸에 맞춘 한/영·전화번호 도움 (index.html 셸에서 한 번 불러옴). 접두어 ime
// 브라우저는 한/영 상태를 바꿀 수 없어서, 잘못된 상태로 친 글자를 칸의 종류에 맞게 고침. 칸에 data-ime를 붙이면 됨:
//   tel = 전화번호: 치는 대로 하이픈 · en = 영문·숫자(IP·이메일), sn = 영문 대문자(S/N·P/N): 한글 상태로 친 글자를 칸을 떠날 때 영문으로
//   ko = 한글 이름: 영문 상태로 친 글자를 한글로 바꿀지 제안 (KT·IBK 같은 이름이 있어 자동으로 바꾸지 않음)
// 직접 고친 칸만 바꿈 — 저장돼 있던 값은 눌러 보기만 해서는 그대로
const IME_CHO = 'r R s e E f a q Q t T d w W c z x v g'.split(' ');
const IME_JUNG = 'k o i O j p u P h hk ho hl y n nj np nl b m ml l'.split(' ');
const IME_JONG = ' r R rt s sw sg e f fr fa fq ft fx fv fg a q qt t T d w c z x v g'.split(' ');
const IME_JAMO = [...'r R rt s sw sg e E f fr fa fq ft fx fv fg a q Q qt t T d w W c z x v g'.split(' '), ...IME_JUNG];   // ㄱ(U+3131)부터

function imeToEn(text) {   // 'ㅓ30ㅁ' → 'j30a'
  return String(text).replace(/[ㄱ-ㅣ가-힣]/g, ch => {
    const n = ch.charCodeAt(0);
    if (n < 0xAC00) return IME_JAMO[n - 0x3131];
    const s = n - 0xAC00;
    return IME_CHO[Math.floor(s / 588)] + IME_JUNG[Math.floor(s % 588 / 28)] + IME_JONG[s % 28];
  });
}
const imeAlt = list => [...list].filter(Boolean).sort((a, b) => b.length - a.length).join('|');
const IME_SYL = new RegExp(`(${imeAlt(IME_CHO)})(${imeAlt(IME_JUNG)})((?:${imeAlt(IME_JONG)})(?!${imeAlt(IME_JUNG)}))?`, 'y');
function imeToKo(text) {   // 'rkskwmdrnjs' → '가나증권'. 온전한 글자로만 되지 않으면 '' (KT·DELL 등)
  const t = String(text).trim();
  if (!/[a-z]/i.test(t) || /[^a-z0-9 ()·.,&#-]/i.test(t)) return '';
  let bad = false, n = 0;
  const out = t.replace(/[a-z]+/gi, w => {
    const k = w === w.toUpperCase() ? w.toLowerCase() : w.replace(/[^RETQWOP]/g, c => c.toLowerCase());   // Caps Lock
    let s = '', i = 0;
    while (i < k.length) {
      IME_SYL.lastIndex = i;
      const m = IME_SYL.exec(k);
      if (!m) { bad = true; return w; }
      s += String.fromCharCode(0xAC00 + IME_CHO.indexOf(m[1]) * 588 + IME_JUNG.indexOf(m[2]) * 28 + IME_JONG.indexOf(m[3] || ''));
      i = IME_SYL.lastIndex; n++;
    }
    return s;
  });
  return bad || n < 2 ? '' : out;
}
function imeTel(text) {   // 숫자만 있는 국내 번호에 하이픈. 내선·국제번호·두 개를 적은 칸은 그대로
  const t = String(text), d = t.replace(/[\s-]/g, '');
  if (!/^[\d\s-]+$/.test(t)) return t;
  const cut = (...n) => { let i = 0; return n.map(x => d.slice(i, i += x)).filter(Boolean).join('-'); };
  if (/^1[5-9]\d\d/.test(d)) return d.length <= 8 ? cut(4, 4) : t;
  if (/^02/.test(d)) return d.length <= 10 ? cut(2, d.length > 9 ? 4 : 3, 4) : t;
  if (/^050\d/.test(d)) return d.length <= 12 ? cut(4, d.length > 11 ? 4 : 3, 4) : t;
  if (/^0\d/.test(d)) return d.length <= 11 ? cut(3, /^010/.test(d) || d.length > 10 ? 4 : 3, 4) : t;
  return t;
}

let imeWas = '', imeTip = null;   // 칸에 들어올 때의 값 · 한글 제안 단추
function imePut(el, v) {
  if (v === el.value) return;
  el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));   // 화면 쪽 oninput이 새 값을 받게
}
function imeHide() { if (imeTip) imeTip.style.display = 'none'; }
function imeSuggest(el) {
  const ko = imeToKo(el.value);
  if (!ko) { imeHide(); return; }
  if (!imeTip) {
    imeTip = document.createElement('button');
    imeTip.type = 'button'; imeTip.className = 'ime-tip'; imeTip.tabIndex = -1;
    imeTip.addEventListener('mousedown', e => e.preventDefault());   // 커서는 입력 칸에 그대로
    document.body.appendChild(imeTip);
  }
  const r = el.getBoundingClientRect();
  imeTip.textContent = `한글로 바꾸기: ${ko}`;
  imeTip.onclick = () => { imeHide(); if (el.isConnected) { imePut(el, ko); el.focus(); imeHide(); } };
  imeTip.style.display = 'block';
  imeTip.style.left = Math.max(8, Math.min(r.left, window.innerWidth - imeTip.offsetWidth - 8)) + 'px';
  imeTip.style.top = (r.bottom + imeTip.offsetHeight + 4 > window.innerHeight ? r.top - imeTip.offsetHeight - 2 : r.bottom + 2) + 'px';
}
document.addEventListener('focusin', e => { imeHide(); if (e.target.dataset && e.target.dataset.ime) imeWas = e.target.value; });
document.addEventListener('input', e => {
  const el = e.target, kind = el.dataset && el.dataset.ime;
  if (!kind || e.isComposing) return;
  if (kind === 'ko') { if (el === document.activeElement) imeSuggest(el); }
  else if (kind === 'tel' && /^insert/.test(e.inputType || '') && el.selectionStart === el.value.length) imePut(el, imeTel(el.value));   // 가운데를 고칠 때는 커서가 튀지 않게 떠날 때
});
document.addEventListener('focusout', e => {
  const el = e.target, kind = el.dataset && el.dataset.ime, was = imeWas;
  imeHide();
  if (!kind || kind === 'ko' || el.readOnly || el.value === was) return;
  setTimeout(() => {   // 한글 조합이 끝난 뒤. 그사이 다시 그려져 없어진 칸은 건너뜀
    if (!el.isConnected) return;
    if (kind === 'tel') imePut(el, imeTel(el.value));
    else if (/[ㄱ-ㅣ]/.test(el.value)) imePut(el, kind === 'sn' ? imeToEn(el.value).toUpperCase() : imeToEn(el.value));   // 낱자가 섞인 것만 — '미정'처럼 일부러 적은 한글은 그대로
  }, 0);
});
document.addEventListener('scroll', imeHide, true);
