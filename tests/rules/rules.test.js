// Firestore 보안 규칙 테스트 (에뮬레이터 — 실제 DB와 무관)
// 실행: cd tests/rules && npm install && npm test   (Java 필요)
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, collectionGroup, getDocs, query, where, serverTimestamp } from 'firebase/firestore';

let env;
const ALLOWED = 'member@example.com';
const ADMIN = 'admin@example.com';

// 로그인 상태별 DB 핸들
const member   = () => env.authenticatedContext('u-member',   { email: ALLOWED, email_verified: true }).firestore();
const member2  = () => env.authenticatedContext('u-member2',  { email: 'member2@example.com', email_verified: true }).firestore();
const admin    = () => env.authenticatedContext('u-admin',    { email: ADMIN, email_verified: true }).firestore();
const stranger = () => env.authenticatedContext('u-stranger', { email: 'stranger@example.com', email_verified: true }).firestore();
const unverified = () => env.authenticatedContext('u-unv',    { email: ALLOWED, email_verified: false }).firestore();
const anon     = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-hwmanager',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(async () => { await env?.cleanup(); });

// 매 테스트: 허용 목록·사용자·샘플 문서 (규칙 우회로 직접 넣음)
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'config/access'), { emails: [ALLOWED, 'member2@example.com', ADMIN] });
    await setDoc(doc(db, 'users/u-member'), { role: 'user', displayName: 'M' });
    await setDoc(doc(db, 'users/u-admin'), { role: 'admin', displayName: 'A' });
    await setDoc(doc(db, 'tickets/t1'), { title: '장애' });
    await setDoc(doc(db, 'tickets/t1/logs/l1'), { text: '기록', by: 'u-member' });
    await setDoc(doc(db, 'kb_articles/k1'), { title: '내 KB', user_id: 'u-member' });
    await setDoc(doc(db, 'audit_logs/a1'), { action: '등록', by: 'u-member' });
    await setDoc(doc(db, 'parts/p1'), { name: 'GPU', status: '요청' });
    await setDoc(doc(db, 'worklogs/u-member_2026-12-18'), { user_id: 'u-member', date: '2026-12-18', memo: '오늘' });
    await setDoc(doc(db, 'worklog_notes/n1'), { user_id: 'u-member', date: '2026-12-18', text: '메모', at: new Date() });
  });
});

// ── 접근 자격 ──
test('비로그인·허용 목록 밖·이메일 미인증 계정은 공용 데이터 읽기 불가', async () => {
  for (const db of [anon(), stranger(), unverified()]) {
    await assertFails(getDoc(doc(db, 'tickets/t1')));
    await assertFails(getDoc(doc(db, 'config/access')));
    await assertFails(setDoc(doc(db, 'customers/c1'), { name: 'x' }));
  }
});

test('허용 계정은 공용 업무 데이터 읽기·쓰기 가능 (부품·작업 포함)', async () => {
  const db = member();
  await assertSucceeds(getDoc(doc(db, 'tickets/t1')));
  for (const col of ['customers', 'projects', 'assets', 'tickets', 'jobs', 'parts', 'job_templates', 'delivery_notes', 'delivery_items']) {
    await assertSucceeds(setDoc(doc(db, `${col}/new1`), { name: 'x' }));
    await assertSucceeds(updateDoc(doc(db, `${col}/new1`), { name: 'y' }));
    await assertSucceeds(deleteDoc(doc(db, `${col}/new1`)));
  }
});

test('목록에 없는 컬렉션은 허용 계정도 차단', async () => {
  await assertFails(setDoc(doc(member(), 'secrets/s1'), { x: 1 }));
  await assertFails(getDoc(doc(admin(), 'secrets/s1')));
});

// ── 허용 목록·관리자 ──
test('허용 목록은 관리자만 수정', async () => {
  await assertSucceeds(getDoc(doc(member(), 'config/access')));
  await assertFails(updateDoc(doc(member(), 'config/access'), { emails: [ALLOWED, 'evil@example.com'] }));
  await assertSucceeds(updateDoc(doc(admin(), 'config/access'), { emails: [ALLOWED, ADMIN] }));
});

test('사용자 문서: 본인 생성은 role=user만, 본인 role 변경 불가, 관리자는 변경 가능', async () => {
  await assertFails(setDoc(doc(member2(), 'users/u-member2'), { role: 'admin' }));
  await assertSucceeds(setDoc(doc(member2(), 'users/u-member2'), { role: 'user' }));
  await assertFails(setDoc(doc(member2(), 'users/u-member'), { role: 'user' }));            // 남의 문서 생성
  await assertFails(updateDoc(doc(member(), 'users/u-member'), { role: 'admin' }));          // 셀프 승격
  await assertSucceeds(updateDoc(doc(member(), 'users/u-member'), { displayName: '새 이름' }));
  await assertFails(updateDoc(doc(member2(), 'users/u-member'), { displayName: '남이 바꿈' }));
  await assertFails(deleteDoc(doc(member(), 'users/u-admin')));
  await assertSucceeds(updateDoc(doc(admin(), 'users/u-member'), { role: 'admin' }));   // (이 뒤로 u-member는 관리자)
});

// ── 개인 데이터 ──
test('개인 데이터(KB 등)는 본인만 읽기·수정, 남의 이름으로 생성·소유자 바꾸기 불가', async () => {
  await assertSucceeds(getDoc(doc(member(), 'kb_articles/k1')));
  await assertFails(getDoc(doc(member2(), 'kb_articles/k1')));
  await assertFails(updateDoc(doc(member2(), 'kb_articles/k1'), { title: 'x' }));
  await assertFails(deleteDoc(doc(member2(), 'kb_articles/k1')));
  await assertFails(updateDoc(doc(member(), 'kb_articles/k1'), { user_id: 'u-member2' }));   // 소유자 넘기기
  await assertFails(addDoc(collection(member2(), 'kb_articles'), { title: 'x', user_id: 'u-member' }));
  await assertSucceeds(addDoc(collection(member2(), 'calendar_events'), { title: 'x', user_id: 'u-member2' }));
  // 목록 조회는 본인 것 조건이 있어야 함 (조건 없이 전체 조회 차단)
  await assertSucceeds(getDocs(query(collection(member(), 'kb_articles'), where('user_id', '==', 'u-member'))));
  await assertFails(getDocs(collection(member(), 'kb_articles')));
});

// ── 진행 기록·변경 이력 ──
test('티켓 진행 기록: 본인 이름으로만 작성·수정, 삭제는 팀 모두', async () => {
  await assertFails(addDoc(collection(member2(), 'tickets/t1/logs'), { text: 'x', by: 'u-member' }));
  await assertSucceeds(addDoc(collection(member2(), 'tickets/t1/logs'), { text: 'x', by: 'u-member2' }));
  await assertFails(updateDoc(doc(member2(), 'tickets/t1/logs/l1'), { text: '고침' }));
  await assertSucceeds(updateDoc(doc(member(), 'tickets/t1/logs/l1'), { text: '고침' }));
  await assertFails(updateDoc(doc(member(), 'tickets/t1/logs/l1'), { by: 'u-member2' }));
  await assertSucceeds(deleteDoc(doc(member2(), 'tickets/t1/logs/l1')));
});

test('변경 이력: 본인 이름으로 추가만, 수정·삭제는 관리자도 불가', async () => {
  await assertSucceeds(addDoc(collection(member(), 'audit_logs'), { action: '수정', by: 'u-member' }));
  await assertFails(addDoc(collection(member(), 'audit_logs'), { action: '수정', by: 'u-member2' }));
  await assertFails(updateDoc(doc(member(), 'audit_logs/a1'), { action: '삭제' }));
  await assertFails(deleteDoc(doc(admin(), 'audit_logs/a1')));
});

// ── 업무일지 (2026-12-18) ──
test('업무일지: 내 진행 기록을 모든 티켓에서 한 번에 조회 (컬렉션 그룹), 허용 계정만', async () => {
  await assertSucceeds(getDocs(query(collectionGroup(member(), 'logs'), where('by', '==', 'u-member'))));
  for (const db of [anon(), stranger(), unverified()]) {
    await assertFails(getDocs(query(collectionGroup(db, 'logs'), where('by', '==', 'u-member'))));
  }
  // 컬렉션 그룹으로는 내 기록만 (조건 없이 전부, 남의 기록 조회 불가 — 티켓 안의 기록은 위 규칙대로 팀 모두 읽음)
  await assertFails(getDocs(collectionGroup(member(), 'logs')));
  await assertFails(getDocs(query(collectionGroup(member2(), 'logs'), where('by', '==', 'u-member'))));
  await assertSucceeds(getDocs(collection(member2(), 'tickets/t1/logs')));
  // 읽기만 넓힘 — 쓰기 규칙은 그대로 (남의 이름으로 기록 불가)
  await assertFails(addDoc(collection(member2(), 'tickets/t1/logs'), { text: 'x', by: 'u-member' }));
});

test('업무일지 메모: 본인 것만, 문서 id는 <내 uid>_<날짜>, 메모는 글자(5000자 이내)', async () => {
  await assertSucceeds(getDoc(doc(member(), 'worklogs/u-member_2026-12-18')));
  await assertFails(getDoc(doc(member2(), 'worklogs/u-member_2026-12-18')));
  await assertSucceeds(setDoc(doc(member(), 'worklogs/u-member_2026-12-18'), { memo: '고침' }, { merge: true }));
  await assertSucceeds(setDoc(doc(member(), 'worklogs/u-member_2026-12-19'), { user_id: 'u-member', date: '2026-12-19', memo: '새 날' }));
  // 남의 uid 자리에 먼저 만들어 두기(그 사람이 그날 메모를 못 쓰게) 차단
  await assertFails(setDoc(doc(member2(), 'worklogs/u-member_2026-12-20'), { user_id: 'u-member2', date: '2026-12-20', memo: 'x' }));
  // id의 날짜와 date 칸이 다르면 차단
  await assertFails(setDoc(doc(member(), 'worklogs/u-member_2026-12-21'), { user_id: 'u-member', date: '2026-12-22', memo: 'x' }));
  await assertFails(setDoc(doc(member(), 'worklogs/u-member_2026-12-23'), { user_id: 'u-member', date: '2026-12-23', memo: 'x'.repeat(5001) }));
  await assertFails(updateDoc(doc(member(), 'worklogs/u-member_2026-12-18'), { user_id: 'u-member2' }));
  await assertFails(deleteDoc(doc(member2(), 'worklogs/u-member_2026-12-18')));
  await assertSucceeds(getDocs(query(collection(member(), 'worklogs'), where('user_id', '==', 'u-member'))));
  await assertFails(getDocs(collection(member(), 'worklogs')));
  await assertFails(getDocs(query(collection(member2(), 'worklogs'), where('user_id', '==', 'u-member'))));
});

test('업무일지 메모: 앱이 쓰는 merge 저장의 생성·수정 경계', async () => {
  const set = (db, id, d) => setDoc(doc(db, 'worklogs/' + id), d, { merge: true });
  // 처음 쓰는 날 (merge 생성) — 앱은 user_id·date·memo·updated_at을 함께 씀
  await assertSucceeds(set(member(), 'u-member_2026-12-24', { user_id: 'u-member', date: '2026-12-24', memo: 'a', updated_at: new Date() }));
  await assertFails(set(member(), 'u-member_2026-12-25', { memo: 'user_id·date 없음' }));
  // 남의 메모: 덮어쓰기·사칭 생성 불가
  await assertFails(set(member2(), 'u-member_2026-12-18', { memo: '덮어쓰기' }));
  await assertFails(updateDoc(doc(member2(), 'worklogs/u-member_2026-12-18'), { memo: '덮어쓰기' }));
  await assertFails(set(member2(), 'u-member_2026-12-26', { user_id: 'u-member', date: '2026-12-26', memo: '사칭' }));
  // 날짜 형식·실제 날짜
  await assertFails(set(member(), 'u-member_20261227', { user_id: 'u-member', date: '20261227', memo: 'x' }));
  await assertFails(set(member(), 'u-member_2026-99-99', { user_id: 'u-member', date: '2026-99-99', memo: 'x' }));
  // 수정 경로: 길이·형식·날짜 바꾸기
  await assertFails(updateDoc(doc(member(), 'worklogs/u-member_2026-12-18'), { memo: 'x'.repeat(5001) }));
  await assertFails(updateDoc(doc(member(), 'worklogs/u-member_2026-12-18'), { memo: 12 }));
  await assertFails(updateDoc(doc(member(), 'worklogs/u-member_2026-12-18'), { date: '2026-12-19' }));
  // updated_at은 시각만 (앱은 serverTimestamp)
  await assertSucceeds(set(member(), 'u-member_2026-12-18', { memo: 'b', updated_at: serverTimestamp() }));
  await assertFails(set(member(), 'u-member_2026-12-18', { memo: 'b', updated_at: 'x'.repeat(6000) }));
  await assertFails(set(member(), 'u-member_2026-12-18', { memo: 'b', updated_at: { a: 1 } }));
  // 정해진 칸 밖의 큰 값으로 글자 수 제한 우회 불가
  await assertFails(updateDoc(doc(member(), 'worklogs/u-member_2026-12-18'), { extra: 'x'.repeat(6000) }));
  for (const db of [anon(), stranger(), unverified()]) {
    await assertFails(getDoc(doc(db, 'worklogs/u-member_2026-12-18')));
  }
  await assertSucceeds(deleteDoc(doc(member(), 'worklogs/u-member_2026-12-24')));
});

test('업무일지 메모 기록(worklog_notes): 본인만, 날짜·글·시각 형식, 날짜는 바꿀 수 없음', async () => {
  const set = (db, id, d) => setDoc(doc(db, 'worklog_notes/' + id), d, { merge: true });
  const ok = { user_id: 'u-member', date: '2026-12-18', text: '남긴 메모', at: new Date(), updated_at: serverTimestamp() };
  await assertSucceeds(set(member(), 'n2', ok));
  await assertSucceeds(getDoc(doc(member(), 'worklog_notes/n1')));
  await assertFails(getDoc(doc(member2(), 'worklog_notes/n1')));
  await assertSucceeds(getDocs(query(collection(member(), 'worklog_notes'), where('user_id', '==', 'u-member'))));
  await assertFails(getDocs(collection(member(), 'worklog_notes')));
  // 남의 이름·남의 기록
  await assertFails(set(member2(), 'n3', ok));
  await assertFails(set(member2(), 'n1', { text: '덮어쓰기' }));
  await assertFails(deleteDoc(doc(member2(), 'worklog_notes/n1')));
  // 형식
  await assertFails(set(member(), 'n4', { ...ok, text: '' }));
  await assertFails(set(member(), 'n5', { ...ok, text: 'x'.repeat(5001) }));
  await assertFails(set(member(), 'n6', { ...ok, date: '2026-13-01' }));
  await assertFails(set(member(), 'n7', { ...ok, at: 'now' }));
  await assertFails(set(member(), 'n8', { ...ok, extra: 'x' }));
  await assertFails(set(member(), 'n9', { user_id: 'u-member', date: '2026-12-18', text: 'at 없음' }));
  // 고치기: 글만, 날짜·소유자는 그대로
  await assertSucceeds(set(member(), 'n1', { text: '고친 메모', updated_at: serverTimestamp() }));
  await assertFails(set(member(), 'n1', { date: '2026-12-17' }));
  await assertFails(set(member(), 'n1', { user_id: 'u-member2' }));
  await assertFails(set(member(), 'n1', { at: new Date(2020, 0, 1) }));   // 쓴 시각은 고칠 수 없음
  await assertFails(set(member2(), 'n1', { user_id: 'u-member2', text: '가로채기' }));   // 남의 메모를 내 것으로
  await assertSucceeds(deleteDoc(doc(member(), 'worklog_notes/n1')));
  for (const db of [anon(), stranger(), unverified()]) await assertFails(getDoc(doc(db, 'worklog_notes/n2')));
});
