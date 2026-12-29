// 운영 Hosting 도메인에서는 authDomain을 현재 도메인으로 맞춤
// (iOS Safari 등 서드파티 저장소 차단 환경에서 리다이렉트 로그인이 동작하도록)
// 미리보기 채널(프로젝트--채널-xxxx.web.app)은 OAuth 리디렉션 URI에 등록되어 있지 않아
// redirect_uri_mismatch가 나므로 기본 authDomain(firebaseapp.com) 사용
if (/^[^.]+\.(web\.app|firebaseapp\.com)$/.test(location.hostname) && !location.hostname.includes('--')) {
  firebaseConfig.authDomain = location.hostname;
}

firebase.initializeApp(firebaseConfig);

function _writeFailed(e) {
  console.error('[FS] write failed', e);
  if (window.Toast) Toast.error('저장 실패: ' + (e.code || e.message));
}

// FS.icon()용 SVG 경로 (24×24, stroke)
const _ICONS = {
  home:     '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  server:   '<rect x="3" y="4" width="18" height="7" rx="1"/><rect x="3" y="13" width="18" height="7" rx="1"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  building: '<path d="M4 21V5a1 1 0 011-1h9a1 1 0 011 1v16"/><path d="M15 9h4a1 1 0 011 1v11"/><path d="M8 8h3M8 12h3M8 16h3M3 21h18"/>',
  alert:    '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17h.01"/>',
  shield:   '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  book:     '<path d="M4 4h6a2 2 0 012 2v14a2 2 0 00-2-2H4z"/><path d="M20 4h-6a2 2 0 00-2 2v14a2 2 0 012-2h6z"/>',
  notes:    '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  clipboard:'<rect x="5" y="4" width="14" height="17" rx="1"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
  user:     '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  users:    '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14.5c2.4.6 4 2.4 4 5.5"/>',
  phone:    '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A17 17 0 014 5a1 1 0 011-1z"/>',
  mail:     '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 7l9 6 9-6"/>',
  pin:      '<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  edit:     '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  trash:    '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  close:    '<path d="M6 6l12 12M18 6L6 18"/>',
  plus:     '<path d="M12 5v14M5 12h14"/>',
  check:    '<path d="M5 12.5l4.5 4.5L19 7"/>',
  search:   '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  scan:     '<path d="M4 7V5a1 1 0 011-1h2M17 4h2a1 1 0 011 1v2M20 17v2a1 1 0 01-1 1h-2M7 20H5a1 1 0 01-1-1v-2"/><path d="M8 8v8M11 8v8M14 8v8M17 8v8"/>',
  menu:     '<path d="M4 6h16M4 12h16M4 18h16"/>',
  more:     '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  logout:   '<path d="M15 4h4a1 1 0 011 1v14a1 1 0 01-1 1h-4"/><path d="M10 8l-4 4 4 4M6 12h11"/>',
  sun:      '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon:     '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
  refresh:  '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/>',
  lock:     '<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V7a4 4 0 018 0v4"/>',
  printer:  '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="1"/><path d="M7 14h10v7H7z"/>',
  eye:      '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  box:      '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  flag:     '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  wrench:   '<path d="M14.5 6.5a4 4 0 00-5.4 5.2L3 17.8V21h3.2l6.1-6.1a4 4 0 005.2-5.4l-2.6 2.6-2.4-2.4z"/>',
  bolt:     '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  qr:       '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3M21 14v7h-4M17 21h.01"/>',
  chevron:  '<path d="M9 6l6 6-6 6"/>',
  back:     '<path d="M15 6l-6 6 6 6"/>',
  tasks:    '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M7.5 8.5l1.5 1.5 2.5-2.5M7.5 15l1.5 1.5 2.5-2.5M14 9h3M14 15.5h3"/>',
  copy:     '<rect x="9" y="9" width="11" height="11" rx="1"/><path d="M5 15V5a1 1 0 011-1h10"/>',
};

const _auth = firebase.auth();
const _db   = firebase.firestore();

// 오프라인 캐시 (탭 간 동기화). 지원하지 않는 브라우저면 무시
let _persistenceOn = false;
_db.enablePersistence({ synchronizeTabs: true }).then(() => { _persistenceOn = true; }).catch(() => {});

// 로그아웃 때 서버에 못 올린 쓰기가 남은 계정 (이 기기 기준). 이 목록이 비어 있지 않으면 캐시를 지우지 않음
// — 오프라인 캐시는 계정 구분 없이 통째로 지워지므로, B가 로그아웃할 때 A가 남긴 쓰기까지 사라지지 않도록
const _PENDING_KEY = 'hw-pending-uids';
function _pendingUids() { try { return JSON.parse(localStorage.getItem(_PENDING_KEY) || '[]'); } catch (e) { return []; } }
function _setPendingUid(uid, on) {
  const s = new Set(_pendingUids());
  on ? s.add(uid) : s.delete(uid);
  try { s.size ? localStorage.setItem(_PENDING_KEY, JSON.stringify([...s])) : localStorage.removeItem(_PENDING_KEY); } catch (e) {}
}
// 표시된 계정으로 다시 로그인하면 남은 쓰기가 모두 올라간 뒤 표시를 지움
_auth.onAuthStateChanged(u => {
  if (u && _pendingUids().includes(u.uid)) {
    _db.waitForPendingWrites().then(() => { if (_auth.currentUser?.uid === u.uid) _setPendingUid(u.uid, false); }).catch(() => {});
  }
});

// 로그인 허용 계정은 Firestore config/access(emails)에서 관리 — 보안 규칙이 이 목록으로 접근을 막음.
// 앱은 그 문서를 읽어 보고(허용 계정만 읽기 가능) 허용 여부를 판단

// 기본 권한(이메일·프로필)만 요청 — Google 캘린더 연동은 2026-10 제거 (민감 권한 때문에 앱이 테스트 모드에 묶였음)
const _googleProvider = new firebase.auth.GoogleAuthProvider();
_googleProvider.setCustomParameters({ prompt: 'select_account' });
try { localStorage.removeItem('gAccessToken'); } catch (e) {}   // 예전 캘린더 토큰 정리

// 모바일·홈 화면 앱(PWA)은 팝업이 불안정하므로 리다이렉트 방식 사용
function _useRedirectLogin() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    navigator.standalone === true ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

// 저장 대기 추적: FS 쓰기 함수가 보낸 쓰기 중 서버 확인을 못 받은 건수 (헤더 배지 — index.html)
// 오프라인이면 확인이 올 때까지 대기 상태로 남음. 변할 때마다 window에 'hw-sync' 이벤트
let _pendingWrites = 0;
function _track(p) {
  _pendingWrites++;
  window.dispatchEvent(new Event('hw-sync'));
  const done = () => { _pendingWrites--; window.dispatchEvent(new Event('hw-sync')); };
  p.then(done, done);
  return p;
}

// 페이지 단위 실시간 구독 목록 (페이지 전환 시 unwatchAll로 해제)
const _watchers = new Set();

window.FS = {

  onAuthChanged(cb) {
    return _auth.onAuthStateChanged(cb);
  },
  getCurrentUser() {
    return _auth.currentUser;
  },
  // 반환값: { keptCache: true } = 서버에 올라가지 않은 쓰기가 있어 로컬 캐시를 남김
  async logout() {
    FS._loggingOut = true;   // signOut 직후 onAuthChanged(null)이 캐시 삭제 전에 페이지를 떠나지 않도록
    FS.unwatchAll();
    try { if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {}); } catch (e) {}
    // 오프라인(전산실 등)에서 남긴 기록이 아직 서버에 없으면 캐시를 지우지 않음 — 지우면 그 기록이 사라짐.
    // Firestore는 대기 쓰기를 계정별로 보관하므로 같은 계정으로 다시 로그인하면 이어서 올라감
    const pending = await FS.hasPendingWrites();
    const uid = _auth.currentUser?.uid;
    if (uid) _setPendingUid(uid, pending);
    await _auth.signOut();
    if (pending || _pendingUids().length) {
      console.warn('[FS] 저장 대기 중인 쓰기가 있어 오프라인 캐시를 유지합니다');
      return { keptCache: true };
    }
    // 공용 기기 대비: 로그아웃 시 로컬 캐시 삭제
    try { await _db.terminate(); await _db.clearPersistence(); }
    catch (e) { console.warn('오프라인 캐시 삭제 실패 (다른 탭이 열려 있으면 실패할 수 있음)', e); }
    return { keptCache: false };
  },

  // 로그인 화면으로 이동 (앱 화면 기록을 남기지 않음)
  // index.html은 기록마다 state.n(첫 기록 0부터)을 둠 → 첫 기록까지 되감은 뒤 그 자리를 /login으로 교체
  // 그래야 로그인 화면에서 뒤로가기로 로그인 상태 화면이 다시 보이지 않음
  toLogin() {
    if (FS._leaving) return;
    FS._leaving = true;
    document.documentElement.style.visibility = 'hidden';   // 뒤로가기 캐시(bfcache)에 화면이 남지 않도록
    const go = () => location.replace('/login');
    const n = (history.state && history.state.n) || 0;
    if (n > 0) {
      window.addEventListener('popstate', go, { once: true });
      setTimeout(go, 800);   // popstate가 오지 않는 경우 대비
      history.go(-n);
    } else {
      go();
    }
  },
  // true: 허용 / false: 목록에 없음 / null: 확인 불가(오프라인 등 — 로그아웃시키지 않음)
  async checkAccess() {
    try {
      await _db.collection('config').doc('access').get({ source: 'server' });
      return true;
    } catch (e) {
      if (e.code === 'permission-denied') return false;
      return null;
    }
  },

  // 데스크톱은 팝업 → 결과 반환, 모바일은 리다이렉트 → 페이지 이동 (결과는 handleRedirectResult에서)
  async loginWithGoogle() {
    if (_useRedirectLogin()) {
      await _auth.signInWithRedirect(_googleProvider);
      return null;
    }
    return _auth.signInWithPopup(_googleProvider);
  },
  async handleRedirectResult() {
    return _auth.getRedirectResult();
  },
  // 로그인 결과 후처리: 허용 계정 확인, 신규 사용자 등록
  async completeLogin(result) {
    const user = result.user;
    if (await FS.checkAccess() === false) {
      if (result.additionalUserInfo?.isNewUser) await user.delete();
      else await _auth.signOut();
      throw Object.assign(new Error('not allowed'), { code: 'app/email-not-allowed' });
    }

    const ref = _db.collection('users').doc(user.uid);
    const snap = await ref.get();
    if (!snap.exists) {
      await ref.set({
        displayName: user.displayName || '',
        email:       user.email || '',
        photoURL:    user.photoURL || '',
        role:        'user',
        created_at:  firebase.firestore.FieldValue.serverTimestamp(),
      });
    } else if (snap.data().name_custom) {
      // 앱에서 이름을 직접 정했으면 Google 이름으로 덮어쓰지 않고, 로그인 프로필을 그 이름으로 맞춤
      await FS.syncMyName(snap.data());
    } else if (user.displayName && snap.data().displayName !== user.displayName) {
      // Google 이름이 처음 로그인 때 비어 있었거나 바뀐 경우 (담당자 목록 등에 사용)
      await ref.update({ displayName: user.displayName, photoURL: user.photoURL || '' }).catch(() => {});
    }
    localStorage.setItem('hw-last-active', Date.now());
  },

  // ── 앱에서 쓸 이름 ──
  // Google 이름이 'KIM'처럼 성만 있거나 영문이면 홈 인사·담당자·기록 작성자에 그대로 쓰이므로 직접 고칠 수 있게 함.
  // 이름은 로그인 프로필(user.displayName — 화면 곳곳이 읽음)과 users 문서(담당자 목록) 두 곳에 두고,
  // name_custom: true면 로그인 때 Google 이름으로 되돌리지 않음. 온라인 전용(프로필 변경은 서버가 필요)
  MY_NAME_MAX: 20,
  async setMyName(name) {
    const u = _auth.currentUser;
    name = String(name || '').replace(/\s+/g, ' ').trim();
    if (!u || !name || name.length > FS.MY_NAME_MAX) throw Object.assign(new Error('bad name'), { code: 'app/bad-name' });
    await u.updateProfile({ displayName: name });   // 먼저: 오프라인이면 여기서 실패해 아무것도 바뀌지 않음
    await FS.update('users', u.uid, { displayName: name, name_custom: true });
    window.dispatchEvent(new Event('hw-name'));
    return name;
  },
  // 이름을 바꾼 뒤: 예전 이름으로 담당된 미완료 장애·예정 작업 (홈 '내 작업'은 담당자 이름으로 고르므로).
  // 같은 이름(예: 'KIM')을 쓰는 다른 사람 것이 섞일 수 있어 자동으로 바꾸지 않고 목록을 보여 준 뒤 확인받아 바꿈
  async findAssigned(name) {
    if (!name) return [];
    const [tickets, jobs] = await Promise.all([
      FS.getAll('tickets', [['assignee', '==', name]]),
      FS.getAll('jobs', [['assignee', '==', name]]),
    ]);
    return [
      ...tickets.filter(t => (t.status || '접수') !== '완료')
        .map(t => ({ col: 'tickets', entity: '티켓', id: t.id, label: t.title || '(제목 없음)' })),
      ...jobs.filter(j => (j.status || '예정') === '예정')
        .map(j => ({ col: 'jobs', entity: '작업', id: j.id, label: j.title || '(제목 없음)', date: j.date || '' })),
    ];
  },
  reassign(items, from, to) {
    for (const it of items) {
      FS.updateNow(it.col, it.id, { assignee: to });
      FS.audit('수정', it.entity, it.id, it.label, `담당 ${from} → ${to} (이름 변경)`);
    }
  },
  // 다른 기기에서 바꾼 이름(users 문서)을 이 기기의 로그인 프로필에 맞춤. 바뀌었으면 true. 실패해도 조용히(다음 로그인 때 다시)
  async syncMyName(userDoc) {
    const u = _auth.currentUser;
    const name = userDoc && userDoc.name_custom && String(userDoc.displayName || '').trim();
    if (!u || !name || u.displayName === name) return false;
    try {
      // 약한 신호에서 앱 시작이 멈추지 않도록 3초까지만 기다림
      await Promise.race([u.updateProfile({ displayName: name }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000))]);
    } catch (e) { return false; }
    window.dispatchEvent(new Event('hw-name'));
    return true;
  },

  async getAll(collection, conditions = []) {
    let ref = _db.collection(collection);
    for (const [field, op, value] of conditions) {
      ref = ref.where(field, op, value);
    }
    const snap = await ref.get();
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
  },
  async getOne(collection, id) {
    const doc = await _db.collection(collection).doc(id).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() };
  },
  async add(collection, data) {
    const now = firebase.firestore.FieldValue.serverTimestamp();
    const ref = await _track(_db.collection(collection).add({
      ...data,
      created_at: now,
      updated_at: now,
    }));
    return ref.id;
  },
  // 변경 이력 (누가·언제·무엇을). 추가 전용 — 규칙상 수정·삭제 불가. 서버 응답을 기다리지 않음
  // action: '등록'|'수정'|'삭제', entity: '티켓'|'장비'|'고객사'|'프로젝트', label: 화면 표시용 이름
  audit(action, entity, entityId, label, detail = '') {
    const u = _auth.currentUser;
    if (!u) return;
    _track(_db.collection('audit_logs').add({
      action, entity, entity_id: entityId || '', label: String(label || '').slice(0, 200),
      detail: String(detail || '').slice(0, 500),
      by: u.uid, by_name: u.displayName || u.email || '',
      at: firebase.firestore.Timestamp.now(),   // 작업한 순간 (오프라인이어도 정확)
      created_at: firebase.firestore.FieldValue.serverTimestamp(),
    })).catch(e => console.warn('변경 이력 기록 실패', e));
  },
  // 등록자 정보 (문서에 함께 저장)
  creator() {
    const u = _auth.currentUser;
    return u ? { created_by: u.uid, created_by_name: u.displayName || u.email || '' } : {};
  },

  // 서버 응답을 기다리지 않는 쓰기 (전산실 등 오프라인에서도 화면이 멈추지 않도록).
  // 로컬 캐시에 즉시 반영되고 연결되면 동기화. 실패는 토스트로 알림. 새 문서 id를 바로 반환
  addNow(collection, data) {
    const now = firebase.firestore.FieldValue.serverTimestamp();
    const ref = _db.collection(collection).doc();
    _track(ref.set({ ...data, created_at: now, updated_at: now })).catch(_writeFailed);
    return ref.id;
  },
  // 정해진 id로 한 번만 만들기 (두 사람이 동시에 같은 기록을 만들어도 한 건만 — 예: DOA 재요청 'doa-<부품id>').
  // 트랜잭션이라 온라인에서만: 이미 있으면 건드리지 않음 (그사이 진행된 단계·RMA 번호를 되돌리지 않도록).
  // 결과 Promise: true = 만듦, false = 이미 있음. 오프라인·연결 실패는 reject → 호출한 쪽이 addNow 등으로 대체
  addOnce(collection, id, data) {
    const now = firebase.firestore.FieldValue.serverTimestamp();
    const ref = _db.collection(collection).doc(id);
    if (!navigator.onLine) return Promise.reject(Object.assign(new Error('offline'), { code: 'unavailable' }));
    return _track(_db.runTransaction(async tx => {
      const cur = await tx.get(ref);
      if (!cur.exists) tx.set(ref, { ...data, created_at: now, updated_at: now });
      return !cur.exists;
    }));
  },
  // 정해진 id 문서에 바꾼 칸만 쓰기 (없으면 만듦, 서버 응답을 기다리지 않음). 예: 업무일지 하루 메모 worklogs/<uid>_<날짜>
  setNow(collection, id, data) {
    const now = firebase.firestore.FieldValue.serverTimestamp();
    // Promise: 서버가 받으면 true, 거절되면 false(토스트). 오프라인이면 연결될 때까지 끝나지 않음 — 기다리지 말 것
    return _track(_db.collection(collection).doc(id).set({ ...data, updated_at: now }, { merge: true }))
      .then(() => true, e => { _writeFailed(e); return false; });
  },
  updateNow(collection, id, data) {
    const now = firebase.firestore.FieldValue.serverTimestamp();
    _track(_db.collection(collection).doc(id).update({ ...data, updated_at: now })).catch(_writeFailed);
  },
  // 이름이 바뀌면 연결 문서에 남겨 둔 이름(asset_host·ticket_title 등)도 갱신 — 화면·검색이 옛 이름으로 남지 않도록
  // cols: 대상 컬렉션, field: 연결 필드(asset_id·ticket_id), patch: 바꿀 값. 바꾼 문서 수를 돌려줌
  async relinkName(cols, field, id, patch) {
    let n = 0;
    for (const c of cols) {
      const snap = await _db.collection(c).where(field, '==', id).get();
      snap.docs.forEach(d => { this.updateNow(c, d.id, patch); n++; });
    }
    return n;
  },
  async update(collection, id, data) {
    const now = firebase.firestore.FieldValue.serverTimestamp();
    await _track(_db.collection(collection).doc(id).update({
      ...data,
      updated_at: now,
    }));
  },
  async remove(collection, id) {
    await _track(_db.collection(collection).doc(id).delete());
  },
  // 기다리지 않는 삭제 (오프라인에서도 화면이 멈추지 않게). Promise: 서버가 받으면 true, 거절되면 false(토스트)
  removeNow(collection, id) {
    return _track(_db.collection(collection).doc(id).delete()).then(() => true, e => { _writeFailed(e); return false; });
  },

  // 저장 대기 상태 (헤더 배지용)
  // pendingCount: 이 화면에서 FS 함수로 보낸 쓰기 중 미확인 건수
  // hasPendingWrites(): 페이지 코드가 직접 쓴 것·이전 실행에서 남은 것까지 포함해 대기 중인지 (300ms 안에 확인 안 되면 true)
  get pendingCount() { return _pendingWrites; },
  // 오프라인 캐시(IndexedDB)가 켜져 있는지 — 꺼져 있으면 대기 쓰기는 메모리에만 있어 로그아웃·종료 시 사라짐
  get persistenceOn() { return _persistenceOn; },
  hasPendingWrites() {
    return new Promise(resolve => {
      const t = setTimeout(() => resolve(true), 300);
      _db.waitForPendingWrites().then(() => { clearTimeout(t); resolve(false); }, () => { clearTimeout(t); resolve(false); });
    });
  },

  listen(collection, callback, conditions = []) {
    let ref = _db.collection(collection);
    for (const [field, op, value] of conditions) {
      ref = ref.where(field, op, value);
    }
    return ref.onSnapshot(snap => {
      const docs = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      callback(docs);
    });
  },

  // 여러 컬렉션 실시간 구독. 모든 컬렉션의 첫 데이터가 도착한 뒤,
  // 이후 어느 쪽이든 변경될 때마다 cb([docs, docs, ...]) 호출.
  // specs: [['customers'], ['kb_articles', [['user_id', '==', uid]]], ...]
  //   컬렉션 그룹(모든 티켓의 logs 등): ['logs', 조건, { group: true }] — 문서마다 _parent(부모 문서 id, 예: 티켓 id)를 붙임
  // 반환값(stop)으로 개별 해제 가능. 페이지 전환 시 index.html이 unwatchAll() 호출.
  watch(specs, cb) {
    const results = new Array(specs.length);
    const loaded  = new Array(specs.length).fill(false);
    let scheduled = false;

    const emit = () => {
      if (scheduled || loaded.includes(false)) return;
      // 같은 틱에 여러 컬렉션이 바뀌어도 한 번만 렌더링
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        try { cb(results.slice()); } catch (e) { console.error('[FS.watch] render error', e); }
      });
    };
    const unsubs = specs.map(([collection, conditions = [], opt = {}], i) => {
      let ref = opt.group ? _db.collectionGroup(collection) : _db.collection(collection);
      for (const [field, op, value] of conditions) {
        ref = ref.where(field, op, value);
      }
      // opt.meta: 캐시에서 온 결과인지(fromCache)도 알려 줌 — 서버 확인 전 빈 목록을 '없음'으로 믿으면 안 되는 화면용(업무일지 메모)
      return ref.onSnapshot(opt.meta ? { includeMetadataChanges: true } : {}, snap => {
        // 로컬 쓰기 직후 serverTimestamp가 null이 되지 않도록 추정값 사용
        results[i] = snap.docs.map(doc => ({ id: doc.id, ...doc.data({ serverTimestamps: 'estimate' }),
          ...(opt.group ? { _parent: doc.ref.parent.parent ? doc.ref.parent.parent.id : '' } : {}) }));
        if (opt.meta) results[i].fromCache = snap.metadata.fromCache;
        loaded[i] = true;
        emit();
      }, err => {
        console.error(`[FS.watch] ${collection}`, err);
        if (window.Toast) Toast.error('데이터 동기화 오류: ' + (err.code || err.message));
        // 오류 난 컬렉션은 빈 목록으로 보고 나머지라도 그림 (기다리다 화면이 로딩 상태로 멈추지 않도록).
        // 목록에 failed 표시 — '없음'과 '못 읽음'을 구분해야 하는 화면용 (예: 업무일지 메모를 빈 칸으로 보고 덮어쓰지 않게)
        // 첫 데이터 뒤의 오류면 마지막 값은 그대로 두고 failed만 붙여 알림 (구독은 끝났으므로 화면이 쓰기를 막을 수 있게)
        if (!loaded[i]) { results[i] = Object.assign([], { failed: true }); loaded[i] = true; emit(); }
        else { results[i] = Object.assign(results[i].slice(), { failed: true }); emit(); }
      });
    });

    const stop = () => {
      unsubs.forEach(u => u());
      _watchers.delete(stop);
    };
    _watchers.add(stop);
    return stop;
  },
  unwatchAll() {
    [..._watchers].forEach(stop => stop());
  },

  // 클립보드 복사 (현장에서 IP·시리얼을 터미널 앱으로 옮길 때 등). 권한이 없으면 선택 영역 복사로 대체. 성공 여부 반환
  async copyText(text, okMsg = '복사했습니다') {
    text = String(text ?? '');
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.readOnly = true; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select(); ta.setSelectionRange(0, text.length);   // iOS
      try { ok = document.execCommand('copy'); } catch (e2) {}
      ta.remove();
    }
    if (window.Toast) ok ? Toast.success(okMsg) : Toast.error('복사하지 못했습니다. 브라우저 권한을 확인하세요');
    return ok;
  },
  // 값 옆에 붙이는 복사 버튼 HTML (부모 카드의 클릭으로 번지지 않음). 값은 data-v에 이스케이프해 넣음
  copyBtn(value, label) {
    if (!value) return '';
    return `<button type="button" class="copy-btn" data-v="${FS.esc(value)}" aria-label="${FS.esc(label)} 복사" title="${FS.esc(label)} 복사"`
      + ` onclick="event.stopPropagation();FS.copyText(this.dataset.v, this.getAttribute('aria-label').replace(/ 복사$/, '') + ' 복사됨')">${FS.icon('copy', 14)}</button>`;
  },

  // 폰 = 현장 도구 (조회 + 메모 + 작업 완료 기록). 폭 기준은 CSS와 같은 768px
  // 화면은 폰일 때 PC 전용 버튼을 그리지 않고(FS.isField()), 편집을 여는 함수·저장 함수는 입구에서 FS.pcOnly()로 한 번 더 막음
  // (안내 버튼·카드 누르기·뒤로가기 복원 등 다른 길로 들어와도 쓰지 않도록). 권한 문제가 아니라 화면 정책 — PC에서는 그대로
  isField() { return window.matchMedia('(max-width:768px)').matches; },
  // 폰에서 남긴 현장 메모 중 아직 PC에서 정리를 시작하지 않은 것 — 홈·장애 목록의 '정리 전 현장 메모'.
  // 메모를 남길 때 field_note_open: true, PC에서 수정·정리 칸 저장·상태 변경을 하면 false (tickets.html tkPickup)
  fieldNotePending(t) {
    return !!t && t.field_note_open === true && t.status !== '완료';
  },
  // 설치 전 서버인지 (지역에 있거나 컨사인먼트·설치 체크가 있고 아직 설치 완료 안 함) — 폰에서 누르면 상세 대신 설치 확인으로
  installPending(a, projects) {
    if (!a || (a.install || {}).done_at) return false;
    const p = a.group_id && (projects || []).find(x => x.id === a.project_id);
    return !!((p && p.groups && p.groups[a.group_id]) || (a.consign || []).length || a.install);
  },
  pcOnly(what) {
    if (!FS.isField()) return false;
    if (window.Toast) Toast.info(`${what || '이 작업'}은(는) PC에서 할 수 있습니다`);
    return true;
  },

  // innerHTML 템플릿에 사용자 입력값을 넣을 때 사용 (<bond0> 같은 표기가 태그로 해석되지 않도록)
  esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  },
  // 장비 자리 한 줄: '전산실 2F · Rack B-07 · Unit 21-22' (위치·Rack·Unit 중 있는 것만)
  placeText(a) {
    if (!a) return '';
    const u = String(a.rack_unit || '').trim().replace(/^(unit|u)\s*(?=\d)/i, '');
    return [a.location, a.rack && 'Rack ' + a.rack, u && 'Unit ' + u].filter(Boolean).join(' · ');
  },
  // 한글이 들어간 호스트명('이름 미정' 등)에는 고정폭 글꼴을 쓰지 않음 (§11)
  isKo(value) {
    return /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(String(value ?? ''));
  },

  // <select>의 동적 옵션만 교체 (HTML에 있던 고정 옵션은 유지, 기존 선택값 복원)
  setOptions(sel, items) {
    if (!sel) return;
    const prev = sel.value;
    sel.querySelectorAll('option[data-dyn]').forEach(o => o.remove());
    items.forEach(({ value, label }) => {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = label;
      o.dataset.dyn = '1';
      sel.appendChild(o);
    });
    if ([...sel.options].some(o => o.value === prev)) sel.value = prev;
  },

  // 선 아이콘 (이모지 대신 사용 — OS마다 모양이 달라지지 않도록). 색은 currentColor
  // 템플릿: ${FS.icon('edit')} / 정적 HTML: <i data-icon="edit"></i> (loadPage가 FS.hydrateIcons로 변환)
  icon(name, size = 18) {
    const p = _ICONS[name];
    if (!p) return '';
    return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  },
  hydrateIcons(root = document) {
    root.querySelectorAll('i[data-icon]').forEach(el => {
      el.outerHTML = FS.icon(el.dataset.icon, parseInt(el.dataset.size || '18'));
    });
  },

  // 프로젝트 워런티 기간 목록 [{type:'기본'|'연장', start, end, memo}] (시작일순)
  // 예전 데이터(warranty_expire만 있음)는 설치일~만료일 '기본' 1건으로 간주
  warrantyPeriods(p) {
    const str = v => !v ? '' : (typeof v === 'string' ? v : FS.localDate(v.toDate ? v.toDate() : new Date(v)));
    let list = Array.isArray(p.warranty_periods)
      ? p.warranty_periods.map(x => ({ type: x.type || '연장', start: str(x.start), end: str(x.end), memo: x.memo || '' }))
      : [];
    if (!list.length && p.warranty_expire) list = [{ type: '기본', start: str(p.install_date), end: str(p.warranty_expire), memo: '' }];
    return list.sort((a, b) => (a.start || a.end).localeCompare(b.start || b.end));
  },
  // '기본 3년 + 연장 2회' 형태 요약
  warrantySummary(periods) {
    if (!periods.length) return '';
    const base = periods.find(x => x.type === '기본');
    const ext = periods.filter(x => x.type !== '기본').length;
    let years = '';
    if (base && base.start && base.end) {
      const y = Math.round((new Date(base.end) - new Date(base.start)) / (365.25 * 86400000));
      if (y > 0) years = ` ${y}년`;
    }
    return (base ? `기본${years}` : '') + (ext ? `${base ? ' + ' : ''}연장 ${ext}회` : '');
  },

  // 엑셀 라이브러리(SheetJS): 쓸 때만 불러옴. 0.20.2 미만은 파일을 읽을 때 취약점이 있어 저장소에 둔 0.20.3을 씀 (cdnjs에는 0.18.5까지만 있음)
  async loadXlsx() {
    if (window.XLSX) return;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = '/static/vendor/xlsx-0.20.3.mini.min.js';
      s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  },

  // 엑셀 내보내기 (PC). sheets: [{ name, rows: [[머리글...], [값...], ...] }]
  // SheetJS는 누를 때만 불러옴. 못 불러오면(오프라인 등) 첫 시트를 엑셀에서 열리는 CSV(UTF-8 BOM)로 저장
  async exportXlsx(filename, sheets) {
    try {
      await this.loadXlsx();
      const wb = XLSX.utils.book_new();
      sheets.forEach(({ name, rows, filter = true }) => {
        const ws = XLSX.utils.aoa_to_sheet(rows);
        // 열 너비: 내용 길이 기준 (한글은 2칸으로 계산)
        const w = v => [...String(v ?? '')].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2 : 1), 0);
        ws['!cols'] = (rows[0] || []).map((_, i) => ({ wch: Math.min(50, Math.max(6, ...rows.slice(0, 300).map(r => w(r[i])))) + 1 }));
        if (filter) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, rows.length - 1), c: Math.max(0, (rows[0] || []).length - 1) } }) };
        XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
      });
      XLSX.writeFile(wb, filename + '.xlsx');
    } catch (e) {
      console.warn('[FS.exportXlsx] SheetJS 사용 불가 → CSV', e);
      const csv = sheets[0].rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
      a.download = filename + '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      if (window.Toast) Toast.info('엑셀 라이브러리를 불러오지 못해 CSV로 저장했습니다');
    }
  },

  // 로컬(KST) 기준 'YYYY-MM-DD' (toISOString은 UTC라 오전 9시 전에는 하루 전 날짜가 됨)
  localDate(d = new Date()) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  },

  // #page-content 안에서만 스크롤 (scrollIntoView는 overflow:hidden인 상위 요소까지 밀어
  // 모바일에서 화면 위쪽이 잘린 채 되돌릴 수 없게 됨)
  // block: 'start' = 요소를 맨 위로, 'nearest' = 가려진 만큼만 이동
  scrollToEl(el, block = 'start') {
    const box = document.getElementById('page-content');
    if (!el || !box) return;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    let delta;
    if (block === 'nearest') {
      if (r.top < b.top) delta = r.top - b.top;
      else if (r.bottom > b.bottom) delta = Math.min(r.bottom - b.bottom, r.top - b.top);
      else return;
    } else {
      delta = r.top - b.top - 8;
    }
    box.scrollTo({ top: box.scrollTop + delta, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  },
  // 목록 상자(box) 안에서만 el이 보이도록 스크롤 (자동완성·검색 결과 키보드 이동용 — scrollIntoView 대신)
  scrollWithin(box, el) {
    if (!box || !el) return;
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (r.top < b.top) box.scrollTop += r.top - b.top;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
  },
  requireAuth() {
    _auth.onAuthStateChanged(async user => {
      if (!user) {
        if (!FS._loggingOut) FS.toLogin();
        return;
      }
      // 허용 도메인 아닌 계정은 강제 로그아웃
      if (await FS.checkAccess() === false) {
        await FS.logout();
        FS.toLogin();
      }
    });
  },
  formatDate(timestamp) {
    if (!timestamp) return '';
    if (typeof timestamp === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(timestamp)) {
      return timestamp.replace(/-/g, '.');
    }
    const d = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}.${m}.${day}`;
  },
  formatDateTime(timestamp) {
    if (!timestamp) return '';
    const d = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const h = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${y}.${m}.${day} ${h}:${min}`;
  },
};
