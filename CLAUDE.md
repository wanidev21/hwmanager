# HW Manager — 작업 가이드 (Claude · Codex 공용)

> **응답 언어: 항상 한국어.** 도구 출력이 영어여도 사용자에게 보내는 모든 답변은 한국어로 작성한다.

이 문서는 이 저장소에서 일하는 AI 에이전트(Claude Code, Codex)와 사람이 **가장 먼저 읽는 단일 기준 문서**다.
사용자용 설치·사용 설명은 `README.md`에 둔다. 두 문서가 충돌하면 이 문서가 우선한다.

| 목차 | |
|---|---|
| [1. 작업 원칙](#1-작업-원칙) | 검토 → Step 진행 → 검수, Codex 협업 |
| [2. 절대 규칙](#2-절대-규칙-guardrails) | 운영 데이터·비밀·개인정보·비용 |
| [3. 제품과 판단 기준](#3-제품과-판단-기준) | 폰 = 현장 도구, PC = 관리 도구 |
| [4. 아키텍처](#4-아키텍처) | 정적 SPA + Firestore |
| [5. 개발 환경과 명령어](#5-개발-환경과-명령어) | 실행·테스트·배포 |
| [6. 완료 기준](#6-완료-기준-definition-of-done) | 배포 전 체크리스트 |
| [7. 프론트엔드 규칙](#7-프론트엔드-규칙) | 페이지 조각·FS 헬퍼·실시간 구독 |
| [8. 인증과 보안](#8-인증과-보안) | 로그인 흐름·보안 규칙 |
| [9. 데이터 모델](#9-데이터-모델) | 컬렉션과 업무 규칙 |
| [10. 화면 지도](#10-화면-지도) | 페이지별 역할 |
| [11. 디자인 시스템](#11-디자인-시스템-시그널-절제판) | 색·글꼴·강조 규칙 |
| [12. 운영 스크립트](#12-운영-스크립트) | 백업·권한·시연 데이터 |
| [13. 알려진 이슈와 결정 기록](#13-알려진-이슈와-결정-기록) | |

---

## 1. 작업 원칙

### 1.1 먼저 검토하고, 그다음 진행 (2026-10-28)
요청을 그대로 실행하지 않는다. 먼저 아래를 확인한다.
- 요청이 목적에 맞는가, 잘못된 전제·오타·누락은 없는가
- 기존 기능·데이터·보안 규칙·개인정보 규칙과 충돌하지 않는가

문제가 없으면 검토 결과를 한두 줄로 밝히고 진행한다. 문제가 있으면 **진행 전에** 짚고 더 나은 방법을 제안한다. 되돌리기 어려운 작업은 확인을 받은 뒤 진행한다.

### 1.2 Step 단위로 진행하고 검수
작업을 Step 1, 2, 3…으로 나눈다. Step마다 바뀐 내용을 다시 확인하고, 가능하면 스모크·규칙 테스트를 돌려 결과를 적은 뒤 다음 Step으로 넘어간다. **검수하지 못한 Step은 못 했다고 명시한다.**

### 1.3 Codex 협업 (2026-11-29 ~, 모든 작업)
검토·수정·기능 추가·문서 작업 모두 Codex와 함께 진행한다. 목적은 **독립된 두 번째 검토**다.

| 단계 | Claude | Codex |
|---|---|---|
| 검토·진단 | 자체 검토 | 같은 범위를 **독립적으로** 검토 (Claude의 결론을 미리 알려 주지 않음) |
| 구현 | 계획 수립, 구현 또는 구현 지시 | 두 번째 구현·diff 리뷰 |
| 마무리 | Codex 지적을 **코드로 확인**한 뒤 반영, 테스트 실행, 누가 무엇을 찾았는지 보고 | — |

- 호출: Codex 플러그인 — `codex:codex-rescue` 에이전트(백그라운드 실행) 또는 `/codex:rescue`. 준비 상태 확인은 `/codex:setup`
- Codex에게 줄 지시에는 항상 [2. 절대 규칙](#2-절대-규칙-guardrails)을 포함한다. 특히 `scripts/` 실행 금지, 배포·커밋·푸시 금지(사용자가 해당 단계를 지시한 경우만 허용), 비밀 파일 읽기 금지
- Codex 결과는 그대로 믿지 않는다. 파일:줄을 직접 열어 확인하고, 확인하지 못한 항목은 "미확인"으로 표시한다

### 1.4 용어: 커밋 · 푸시 · 배포
| 사용자 표현 | 의미 | 명령 |
|---|---|---|
| 커밋 | 로컬 git 커밋만 | `git commit` |
| 푸시 | GitHub 반영 | `git push` |
| 배포 | 사이트 반영 | `firebase deploy --only hosting` (규칙은 `--only firestore:rules`) |

사용자가 말한 단계만 수행한다. 커밋해 달라는 요청에 푸시·배포까지 하지 않는다.

---

## 2. 절대 규칙 (Guardrails)

| 규칙 | 이유 · 세부 |
|---|---|
| **운영 Firestore에는 실제 고객 데이터가 있다** (2026-11-04~) | 지우거나 덮어쓰는 작업(`demo_data.py`, 마이그레이션 등)은 반드시 `scripts/backup.py`로 백업하고 사용자 확인을 받은 뒤 실행 |
| **비밀 파일은 커밋·공유·출력 금지** | `firebase-credentials.json`(서비스 계정 키), `.env`. `.gitignore`로 제외되어 있음 |
| **공개 저장소** (github.com/wanidev21/hwmanager) | 전화번호·이메일·실명·고객사 정보를 코드·문서·커밋에 넣지 않는다. 허용 계정 이메일은 Firestore `config/access`에만 둔다. `backups/`, `output/`, `tmp/`, `issue/`, `portfolio/`는 gitignore |
| **무료 요금제만** | Blaze 요금제·Cloud Functions·유료 푸시 등 비용이 드는 서비스 제안 금지 |
| **카메라 기능 금지** | 고객사 현장은 카메라 반입 금지. 바코드·QR 스캔·사진 첨부 기능을 만들지 않는다 |
| **포트 8000 사용 금지** | 로컬 서버는 **8471** |
| **외부 원본 사이트는 읽기 전용** | 장비 목록 원본(사내 헬프데스크)에는 쓰지 않고, 로그인 정보를 저장하지 않는다 |
| **OAuth 앱은 '테스트' 상태 유지** | 사용자 추가 시 Google Cloud 콘솔 OAuth 테스트 사용자에도 등록 필요 (게시는 사용자 결정 전까지 보류) |

---

## 3. 제품과 판단 기준

서버 H/W 엔지니어의 업무(장애 티켓, 부품·RMA, 작업 일정, 장비·고객사, 워런티, 납품확인서)를 관리하는 도구다.

> **개발 원칙** — 현장의 엔지니어가 **폰(PWA)으로 정말 편하게** 쓰고, 사무실·집에서는 **같은 데이터를 PC 웹으로 편하게** 수정·추가한다.
> 모든 수정·기능 추가·점검은 이 관점으로 판단한다.

| | 폰 = 현장 도구 | PC = 관리 도구 |
|---|---|---|
| 질문 | "나 · 오늘 · 이 장비" | "전체 · 기간 · 고객사별" |
| 기준 | 한 손 조작, 빠른 조회, 적은 터치, 약한 신호(전산실)에서도 동작 | 많은 정보를 한 화면에, 키보드·일괄 편집, 엑셀 내보내기 |
| 홈 | 내 작업 · 오늘/내일(담당자 = 로그인 이름, 없으면 팀 작업: 장비 IP·BMC IP·위치·다음 준비 항목), 먼저 확인, 장비 검색 | 미완료 장애 표(보류 포함·경과일), 다가오는 작업, 고객사별 현황표(장비·미완료 장애·RMA·7일 내 작업·워런티 만료) |
| 고유 기능 | 오른쪽 아래 '+ 장애' 버튼(홈·장비·장애 화면 → `qi-modal`에서 장비 검색 또는 '장비 없이 등록' → 티켓 등록 창). 폰의 장애 등록 진입점은 이것 하나(장애 목록의 '+ 티켓 등록'은 PC 전용, 장비 상세의 '장애 등록'은 그 장비로 바로). 전체 메뉴는 하단 '더보기' 시트(상단 ≡ 버튼은 '더보기'와 중복이라 숨김) | 납품확인서·캘린더(PC 전용), 엑셀 내보내기, Ctrl+K·`/` 검색 |

- 모바일은 **PWA로 통일**(2026-10). 예전 Capacitor 앱(`C:\waniwani\Claude\HWManagerMobile`)은 개발 중단
- 사용자는 이 앱을 서버 H/W 서비스 회사 면접에서 시연할 예정이다. 시연 품질(첫 화면, 오류 없는 흐름)도 고려한다

---

## 4. 아키텍처

```
 PC 브라우저 ─┐                        ┌─ Firebase Auth (Google 로그인)
              ├─ Firebase Hosting ──── │
 폰 PWA ──────┘  (frontend/ 정적 파일)  └─ Firestore (모든 데이터, 오프라인 캐시)
```

- **서버 데이터 API 없음.** 브라우저가 Firebase SDK로 Firestore에 직접 접근하고, 권한은 `firestore.rules`가 강제한다
- Firebase 프로젝트: `hwmanager-593ba` → https://hwmanager-593ba.web.app
- SDK: Firebase **compat 10.8.0** (`type="module"` 사용 안 함). `index.html`·`login.html`의 `<head>`에서만 아래 순서로 로드
  1. `firebase-app-compat.js` → 2. `firebase-auth-compat.js` → 3. `firebase-firestore-compat.js` (gstatic 10.8.0)
  4. `/firebase-config.js` → 5. `/static/js/firebase-service.js`
- `main.py`(FastAPI)는 **로컬 미리보기용 정적 서빙**만 한다 (예전 Docker 서버 배포 파일은 2026-12-07 삭제)

### 파일 구조
```
hwmanager/
├── CLAUDE.md · README.md
├── main.py · requirements.txt · .env(.example)      # 로컬 미리보기 서버 (HOST, PORT)
├── firebase.json · .firebaserc · firestore.rules    # Hosting·에뮬레이터·보안 규칙
├── scripts/            # 관리 스크립트 (firebase-admin, 운영 DB에 직접 접근 — §12)
├── tests/rules/        # 보안 규칙 테스트 (에뮬레이터)
└── frontend/           # = Hosting public
    ├── index.html      # SPA 셸: 사이드바·상단 바·하단 탭·전체 검색·급한 일 배지·자동 로그아웃
    ├── login.html · privacy.html
    ├── firebase-config.js · manifest.json · sw.js
    ├── static/css/app.css            # 디자인 토큰(:root)과 공통 스타일
    ├── static/js/firebase-service.js # window.FS — 모든 Firestore 접근의 공통 헬퍼
    ├── static/js/parts.js            # window.Parts — 부품 등록·단계 진행·반납 기한 (티켓 상세와 공용)
    ├── static/js/pages/              # 큰 화면 조각을 기능별로 나눈 스크립트 (§7.1) — <화면>-<기능>.js
    ├── static/icons/                 # PWA 아이콘, install-qr.svg
    └── pages/*.html                  # 화면 조각 (§10)
```

### 로컬 라우팅 (main.py)
| 경로 | 대상 |
|---|---|
| `/` · `/login` | `frontend/index.html` · `frontend/login.html` |
| `/static/*` · `/pages/*` | `frontend/static/` · `frontend/pages/` |
| `/firebase-config.js` · `/manifest.json` · `/sw.js` | `frontend/` 해당 파일 |
| `/api/health` | `{"success": true}` |

Hosting은 `firebase.json`의 rewrite(`/login` → `/login.html`)와 `no-cache` 헤더를 쓴다. 로컬에는 `/privacy.html` 라우트가 없다.

---

## 5. 개발 환경과 명령어

- 경로는 PC마다 다르다(작업 PC 2대). 명령은 모두 저장소 루트 기준. Windows 11, 브랜치 `main`
- Python 3.10, Node(firebase-tools), Java(Microsoft OpenJDK 21, 규칙 테스트용)

| 할 일 | 명령 | 비고 |
|---|---|---|
| 의존성 | `pip install -r requirements.txt` | |
| 로컬 실행 | `python -m uvicorn main:app --host 0.0.0.0 --port 8471 --reload` | 확인: http://localhost:8471/api/health |
| 스모크 테스트 | 서버 실행 후 `python scripts/smoke_test.py` | 약 1분, 실패 시 종료 코드 1 |
| 규칙 테스트 | `cd tests/rules && npm install && npm test` | 에뮬레이터 포트 8085, 운영 DB와 무관 |
| 폰 테스트 | `firebase hosting:channel:deploy test` | 로컬 http·LAN IP로는 Google 로그인 불가 → 미리보기 채널 사용 |
| 배포 | `firebase deploy --only hosting` | 규칙: `firebase deploy --only firestore:rules` |

**스모크 테스트** — agent-browser(헤드리스 Chrome)로 일반 권한 화면(관리자 화면 `users`·`audit` 제외, 폰은 PC 전용 화면 제외)을 PC(1366)·폰(390) 크기로 열어 로드 실패·콘솔 오류·가로 넘침·오류 토스트를 확인하고 검색 → 장비 상세 흐름을 따라간다. 스크린샷은 `smoke-results/`(gitignore). 로그인은 테스트 전용 계정 `smoke@hwmanager.test`(일반 권한, 비밀번호 없음)에 커스텀 토큰으로 한다(차단: `--remove`). **운영 DB에 쓰는 부분이 있다**: 처음 실행 시 이 계정을 만들고 `config/access` 허용 목록에 추가한다(화면 점검 자체는 읽기만). 새 화면을 만들면 스크립트의 `PAGES`에, PC 전용이면 `PC_ONLY`에도 추가한다.

---

## 6. 완료 기준 (Definition of Done)

변경을 "끝났다"고 보고하기 전에 해당 항목을 모두 확인한다.

- [ ] 폰(390px)과 PC(1366px) 양쪽에서 화면을 확인했다 (가로 넘침 없음, 한 손 조작 가능)
- [ ] 사용자 입력을 innerHTML에 넣는 곳은 모두 `FS.esc()`로 감쌌다
- [ ] 목록은 `FS.watch`로 구독한다 (`getAll` 목록 로딩 금지)
- [ ] 새 쓰기 헬퍼는 `_track()`으로 감쌌다 (저장 대기 배지)
- [ ] 기능 변경 → `scripts/smoke_test.py` 통과 / `firestore.rules` 변경 → `tests/rules` 통과
- [ ] 새 컬렉션 → `firestore.rules`·규칙 테스트·이 문서 §9에 추가 / 새 화면 → 스모크 `PAGES`·`sw.js` `PAGES`·§10에 추가 / `static/js/pages/` 파일 추가·삭제 → `sw.js` `PAGE_JS`
- [ ] 캐시할 정적 파일이 바뀌었거나 추가되었으면 `sw.js`의 `CACHE` 버전을 올렸다
- [ ] Codex 두 번째 검토를 거쳤다 (§1.3)
- [ ] 이 문서의 설명이 바뀐 동작과 맞다

---

## 7. 프론트엔드 규칙

### 7.1 SPA 페이지 조각
- `index.html`이 셸이다. 메뉴를 누르면 `loadPage(page)`가 `/pages/{page}.html`을 fetch해 `<style>`·`<script>`를 꺼내 `#page-content`에 주입한다. 기본 페이지는 `overview`
- `pages/*.html`은 **완전한 HTML 문서가 아닌 조각**이다. `<head>`나 Firebase SDK 스크립트를 넣지 않는다
- **화면 스크립트 나누기** (2026-12-07~): 큰 조각의 독립된 기능(붙여넣기·인쇄·일괄 등록·임시 저장·KB 초안·엑셀/CSV·템플릿)은 `static/js/pages/<화면>-<기능>.js`로 두고, 조각에서 인라인 `<script>`보다 **앞에** `<script src>`로 부른다. `loadPage`가 조각 HTML을 넣기 전에(스켈레톤 유지) 한 번만 불러오며(진행 중인 요청은 공유, `_loadPageScript`), 못 불러오면 화면 오류(다시 누르면 재시도). 기다리는 사이 다른 이동이 오면 그 요청은 멈춘다(`_navSeq`). 규칙:
  - 파일은 **선언만** 한다(함수·상수·상태 변수, 이벤트 등록 정도). 조각 쪽 변수는 함수 안에서만 쓴다(불러오는 순간엔 아직 없음)
  - 함수 이름은 다른 화면과 겹치지 않게 페이지 접두어를 붙인다. 외부 파일 함수는 화면 재방문 때 복원하는 `_pageGlobals` 대상이 아니라서, 겹치면 다른 화면 함수로 바뀐 채 남는다
  - 파일을 추가·삭제하면 `sw.js` `PAGE_JS`도 고친다(오프라인 미리 저장)
  - 현재: delivery(paste·print·bulk), tickets(draft·kb·export), customers(io), jobs(templates)
- 페이지 스크립트는 **전역(window) 스코프**에서 실행된다. 함수·변수 이름에 페이지 접두어(예: `td`, `au`)를 붙여 충돌을 피한다
- PC 전용 화면은 `index.html`의 `PC_ONLY_PAGES`(현재 `delivery`, `calendar`)에 등록한다. 폰(768px 이하)에서 열면 홈으로 보낸다. 메뉴·버튼에는 `.pc-only` 클래스를 붙인다
- 다른 화면으로 특정 항목을 열 때: `hwPageFilter` 설정 후 `loadPage(page, { force: true })` (같은 화면이어도 다시 연다)

### 7.2 Firestore 접근 — `window.FS` (`firebase-service.js`)
| 헬퍼 | 용도 |
|---|---|
| `watch([[컬렉션, 조건], …], cb)` | **목록의 기본.** 모든 컬렉션 첫 데이터 도착 후, 변경마다 `cb([docs…])`. `serverTimestamps: 'estimate'` |
| `listen` | 단일 구독 (전체 검색처럼 페이지 전환과 무관하게 유지할 때) |
| `getAll` · `getOne` | **1회성 조회만** (편집 창 열 때 등) |
| `add` · `update` · `remove` | 서버 확인을 기다리는 쓰기 (`created_at`·`updated_at` 자동) |
| `addNow` · `updateNow` | 기다리지 않는 쓰기 — 전산실 등 오프라인에서도 화면이 멈추지 않게. 실패는 토스트 |
| `audit(action, entity, id, label, detail)` | 변경 이력 (추가 전용) |
| `relinkName(cols, field, id, patch)` | 장비 이름·티켓 제목 변경 시 연결 문서의 `asset_host`·`ticket_title` 갱신 |
| `copyText(text, msg)` · `copyBtn(value, label)` | 클립보드 복사(권한 없으면 선택 복사로 대체) · 값 옆 복사 버튼 HTML(카드 클릭으로 번지지 않음, 폰 44px). 장비 상세 S/N·IP·BMC IP, 홈 작업 카드 IP·BMC, 티켓 보고 복사 |
| `esc` · `setOptions` · `icon` · `localDate` · `formatDate(Time)` · `exportXlsx` · `scrollToEl` | 화면 유틸 |

- **실시간 동기화**: 모든 페이지 `init()`은 `FS.watch`로 구독하고 콜백에서 다시 그린다. `loadPage()`가 화면 전환 시 `FS.unwatchAll()`로 해제한다. 저장 직후 로컬 배열을 고치는 코드는 남아 있어도 된다(스냅샷이 덮어씀)
- **이스케이프**: innerHTML 템플릿에 사용자 입력을 넣을 때는 반드시 `${FS.esc(값)}` (`<bond0>` 같은 표기가 태그로 사라지는 것과 XSS 방지). 문서 ID·고정 상수는 예외
- **동적 `<select>`**: `FS.setOptions()` (중복 방지·선택값 유지)
- **저장 대기 배지**: FS 쓰기 함수는 `_track()`으로 미확인 건수를 센다. `FS.hasPendingWrites()`는 페이지가 직접 쓴 것까지 확인한다. 새 쓰기 헬퍼는 `_track()`으로 감싼다
- **날짜**: 'YYYY-MM-DD' 문자열은 `FS.localDate()`로 만든다 (`toISOString()`은 UTC라 오전 9시 전 하루 밀림)
- **스크롤**: `scrollIntoView` 대신 `FS.scrollToEl()` (모바일에서 상위 요소가 밀려 화면이 잘림). 자동완성·검색 결과 같은 목록 상자 안에서는 `FS.scrollWithin(box, el)`
- **watch 오류**: 첫 데이터가 오기 전에 한 컬렉션이 오류(권한 거부 등)면 그 컬렉션을 빈 목록으로 보고 화면을 그린다(오류 토스트 표시, 로딩 상태로 멈추지 않도록). 첫 데이터 이후 오류면 마지막 값이 남는다. 따라서 화면 목록이 비어 있다고 하위 문서가 없다고 판단하지 말 것 — 연쇄 삭제는 직접 조회로 확인(`customers.html` `csLinked`)
- **아이콘**: 이모지 대신 `FS.icon(name)` / 정적 HTML은 `<i data-icon="name">`

### 7.3 셸(index.html) 공통 기능
- **전체 검색**: 상단 검색 버튼, PC는 Ctrl+K·`/`. 장비·고객사·프로젝트·티켓·작업. 처음 열 때 `FS.listen`으로 구독을 시작해 계속 유지한다(`unwatchAll` 대상 아님)
- **급한 일 배지** (`_renderTodayBadges`): 메뉴 옆 숫자·하단 탭 '홈'·탭 제목·설치 앱 아이콘(`navigator.setAppBadge`). 합계 = 긴급 미완료 장애 + 오늘/지난 예정 작업·준비 기한 도래 작업 + 반납 기한 3일 이내 부품. 워런티 30일 내는 메뉴에만. 홈의 'OOO님, 오늘의 이슈 N건'도 같은 기준
- **엑셀 내보내기** (PC 전용): `FS.exportXlsx(파일명, [{name, rows, filter}])` — SheetJS(cdnjs xlsx 0.18.5)를 누를 때만 불러오고, 실패하면 첫 시트를 CSV(UTF-8 BOM)로 저장. 고객사·자산(장비+고객사 시트), 워런티(보이는 목록), 장애 티켓(고객사·연도 필터 → 장애 목록·진행 기록·요약 시트, 진행 기록은 누를 때 1회 조회)
- **뒤로가기·종료** (안드로이드): 뒤로가기는 창·메뉴·상세 → 이전 화면 순으로 닫고, 처음 기록(`guard`)에 닿으면 홈을 보여 주며 '2초 안에 한 번 더 누르면 종료됩니다' 안내. 2초 안에 다시 누르면 종료. 2초가 지나거나 그사이 화면을 누르거나 앱을 다녀오면 개요 기록을 다시 쌓아(`_rearmBack`) 다음 뒤로가기는 다시 창 닫기·안내부터
- **모바일 설치 안내**: PC 사이드바 '모바일 설치' → `static/icons/install-qr.svg`(배포 주소 QR, segno로 생성 — 주소가 바뀌면 재생성). 폰·설치된 앱에서는 숨김

### 7.4 PWA · 오프라인
- `manifest.json` + `sw.js` (캐시 이름은 `sw.js`의 `CACHE` — 캐시할 파일이 바뀌면 숫자를 올린다)
- `sw.js`: 설치 때 셸과 화면 조각(`PAGES` — `pages/*.html` 전부)을 미리 저장해 업데이트 직후 오프라인에서도 모든 화면이 열린다. Firebase SDK는 캐시 우선, 같은 출처 파일은 **네트워크 우선**(배포 즉시 반영), 응답이 4초 넘게 없으면 캐시로 응답. `/__/`(Hosting 예약 경로)는 우회
- Firestore 오프라인 캐시(`enablePersistence`, 탭 간 동기화) 사용. `FS.persistenceOn`으로 켜졌는지 확인
- **로그아웃과 대기 쓰기** (2026-11-29): `FS.logout()`은 보통 캐시를 지우지만, 서버에 못 올린 쓰기가 있으면 캐시를 남긴다. 그 계정 uid를 `localStorage` `hw-pending-uids`에 표시하고, 표시가 하나라도 있으면 다른 계정이 로그아웃해도 지우지 않는다(캐시는 계정 구분 없이 통째로 지워지므로). 표시된 계정으로 다시 로그인해 쓰기가 다 올라가면 표시를 지운다. Firestore는 대기 쓰기를 uid별 큐로 보관해 같은 계정이 다시 로그인하면 이어서 보낸다

---

## 8. 인증과 보안

### 8.1 로그인 흐름
1. `login.html` → `FS.loginWithGoogle()`: PC는 팝업, 모바일·PWA는 리다이렉트(`FS.handleRedirectResult()`로 결과 처리). Hosting 도메인(web.app)에서는 authDomain을 현재 도메인으로 바꿔 iOS Safari 리다이렉트 문제를 피한다(미리보기 채널 `--` 도메인은 제외)
2. `FS.completeLogin()`: `FS.checkAccess()`(규칙상 허용 계정만 `config/access`를 읽을 수 있음)로 확인 → 목록에 없으면 거부. 신규 사용자는 `users/{uid}` 생성(`role: 'user'`)
3. `index.html`: `onAuthStateChanged`로 확인, 미로그인 → `/login`
4. **30분 미사용 시 자동 로그아웃** (`localStorage` `hw-last-active`, 5분 전 경고). 서버에 못 올린 쓰기가 있으면 미루되 최대 12시간(`hw-logout-deferred`, 대기가 모두 올라가면 초기화). 수동 로그아웃은 대기 쓰기가 있으면 확인 창에 알림
5. `users.role === 'admin'`이면 관리자 메뉴(회원 관리·변경 이력) 표시

- Google 로그인 단일, 도메인 제한 없음, 기본 스코프(이메일·프로필)만. Google 캘린더 연동은 2026-10 제거
- 사용자 추가: 회원 관리 화면의 '로그인 허용 계정' 또는 `python scripts/access.py add <email>` (+ OAuth 테스트 사용자 등록, §2)
- 관리자 지정: `python scripts/set_admin.py <email>`

### 8.2 Firestore 보안 규칙 (`firestore.rules`)
| 대상 | 읽기 | 쓰기 |
|---|---|---|
| `config/access` | 허용 계정 | 관리자 |
| `users/{uid}` | 허용 계정 | 생성: 본인(`role:'user'`만) / 수정: 본인(role 변경 불가)·관리자 / 삭제: 관리자 |
| 개인 데이터 (`kb_articles`, `tech_*`, `releases`, `calendar_events`) | `user_id == uid` | `user_id == uid` (소유자 변경 불가) |
| 공용 업무 데이터 (customers, projects, assets, tickets, jobs, parts, job_templates, internal_assets, delivery_*) | 허용 계정 | 허용 계정 |
| `tickets/*/logs` | 허용 계정 | 생성·수정: 작성자 본인(`by == uid`) / 삭제: 허용 계정 |
| `audit_logs` | 허용 계정 | 생성만 (`by == uid`), 수정·삭제 불가 |
| 그 외 | 차단 | 차단 |

"허용 계정" = 로그인 + 이메일 인증 + `config/access.emails`에 포함. 규칙을 고치면 배포 전에 `tests/rules`를 돌리고, 새 컬렉션은 테스트에도 추가한다.

---

## 9. 데이터 모델

### 9.1 계층
```
customers ─┬─ projects (customer_id)        ← 워런티는 프로젝트 단위 (warranty_periods / 예전 warranty_expire)
           └─ assets (customer_id, project_id)
                 ├─ tickets (asset 연결) ── logs (진행 기록)
                 ├─ parts (ticket_id · customer_id · asset_id)
                 ├─ jobs (customer / asset / ticket 연결)
                 └─ delivery_items.asset_ids (납품 구성)
```

### 9.2 컬렉션
| 컬렉션 | 구분 | 핵심 필드 · 규칙 |
|---|---|---|
| `customers` · `projects` | 공용 | |
| `assets` | 공용 | hostname, serial, ip_address, bmc_ip(BMC 관리 IP), os, cpu, memory, gpu, disk, bios/bmc/raid/driver_version 등. 예전 `status` 필드는 화면에서 제거 |
| `tickets` (+`logs`) | 공용 | §9.3 |
| `parts` | 공용 | §9.4 |
| `jobs` | 공용 | date·time·customer/asset/ticket 연결·status(예정/완료/취소), `items` 맵 `{id:{text,due_days,done,order}}` — 체크는 `items.<id>.done` 필드 단위 갱신, 완료 시 `fw_changes` 기록 |
| `job_templates` | 공용 | name, items[{text, due_days}]. 비어 있으면 jobs.html 기본 템플릿 사용, 첫 저장 시 함께 저장 |
| `delivery_notes` | 공용 | asset_ids·asset_items: 연결 장비 색인 (장비 이력에서 array-contains 조회). `rev`(수정 번호): 편집을 연 뒤 다른 곳에서 저장되면(rev 또는 품목 id 구성 변경) 저장 시 덮어쓸지 확인. 품목을 다 불러오기 전·불러오기 실패 시 저장 차단 |
| `delivery_items` | 공용 | description(품목명=모델명)·pn(P/N, 화면 전용 — 인쇄 양식에는 없음)·model(실제로는 분류: SSD·Memory 등)·qty·unit·note, asset_ids·asset_hosts(품목이 들어간 장비) |
| `internal_assets` | 공용 | 예전 사내 인프라 화면(`infra.html`, 2026-12-07 삭제)의 데이터. 화면은 없고 데이터·규칙만 남겨 둠 |
| `audit_logs` | 공용·추가 전용 | action·entity·entity_id·label·detail·by·by_name·at |
| `config/access` | 관리 | emails (허용 계정) |
| `users` | 관리 | displayName·email·photoURL·role(user/admin) |
| `kb_articles` · `tech_domains` · `tech_topics` · `tech_notes` · `releases` · `calendar_events` | **개인** | `user_id`(작성자 uid)로 필터 — 클라이언트 쿼리와 규칙 모두 |

### 9.3 장애 티켓 처리 흐름
- **등록 창** (2026-12-07): 제목 → 증상 → 장비(고르면 고객사 자동) → 담당(기본 = 로그인 이름)·우선순위. 새 등록에는 상태 칸이 없다(항상 '접수', 수정 창에서만 상태 변경). 입력한 채 닫으면 확인. '+ 장애'·장비 상세의 '장애 등록'은 장비·고객사 이름을 함께 넘겨(`newFor`의 `customer_name`·`asset_host` 등) 구독 데이터를 기다리지 않고 창을 바로 연다
- 필드: `symptom`(증상) · `log_note`(로그 수집 메모 — 케이스 없이도 기록, 바뀌면 '점검' 자동 기록) · `case_no`/`case_opened`/`case_vendor`(벤더 케이스. **번호를 처음 입력할 때** '케이스 오픈' 기록·'접수'→'진행중'. 번호 없이 벤더·로그 메모만으로는 열린 것으로 보지 않음) · `analysis`(분석 결과) · `action_plan`(조치 계획) · `action`(조치 결과)
- 상세 화면의 **단계 표시**: 접수 → 로그 수집·케이스 → 분석·조치 계획 → 부품·작업 일정(동시 진행, 한 단계) → 완료. 위 필드와 연결된 parts·jobs로 계산한다. `status` 값(접수/진행중/보류/완료)은 그대로 둔다. 케이스 없이 분석을 정리하면 케이스 단계는 '건너뜀'
- **자동 기록**: 정리 칸 저장·부품 단계(parts.js)·연결 작업 등록/변경/완료(jobs.html)는 티켓 logs에 내용까지 자동 기록한다. 직접 남기는 기록 종류는 점검·고객연락·메모만
- **완료 조건**: 조치 결과(`action`)가 있어야 한다. 비어 있으면(수정 창에서 '완료'를 골라도) 조치 결과를 입력받은 뒤 이어서 완료한다. 완료 티켓의 조치 결과는 비울 수 없다
- **완료 전 확인** (`tkConfirmClose`): 예정 작업·끝나지 않은 부품(단계 표시와 같은 기준)이 있으면 목록을 보여 주고 확인. 확인한 목록은 기억해 조치 결과 정리 후 이어서 완료할 때 다시 묻지 않되, 그사이 항목이 바뀌면 다시 묻는다. 완료 예약(`tdCompleteAfter`)은 다른 티켓·다른 칸으로 가거나 상세를 닫으면 취소
- **정리 칸 임시 저장**: 입력 중인 내용은 이 기기 `localStorage` `hw-draft:<uid>:<티켓>:<칸>`(7일)에 저장 → 화면 이동·앱 종료·자동 로그아웃 뒤에도 그 칸을 열면 이어서 쓰기(닫힌 칸에는 '이어서 쓰기' 버튼). 저장·취소 시 삭제. 임시 저장에는 쓰기 시작할 때의 저장값(`base`)을 함께 두어, 그사이 다른 기기가 같은 칸을 저장했으면 복원 전에 어느 쪽을 쓸지 확인. **수동 로그아웃 때 전부 삭제**(공용 기기 대비), 자동 로그아웃 때는 유지, 기한 지난 것은 앱 시작 시 정리. 기록 입력칸(`tl-text`)·등록 창은 임시 저장 없이 `beforePageLeave` 확인만
- 케이스 오픈 기준은 `tdCaseOpen` (번호가 없으면 오픈일을 저장하지 않음. 예전 규칙으로 번호 없이 오픈일이 저장된 티켓은 그대로 둠)
- 상세 위쪽 '기록: 고객 연락·메모' 버튼 → 진행 기록 입력칸을 그 종류로 열고 이동 (폰에서는 진행 기록이 정리 칸 아래에 있음)
- **지식베이스로 정리**: 조치 결과가 있는 티켓의 ⑦칸 버튼 → `hwPageFilter.kbDraft`(한 번만, 1분 유효, 기록에 남기지 않음)로 KB 등록 창을 채워 엶. 고객사명·호스트명·S/N·케이스 번호·IPv4/IPv6는 `tkKbMask`가 [고객사]·[호스트] 등으로 가림(시각·MAC·버전은 유지). 저장은 사용자가 확인 후
- 티켓 삭제 시 연결 부품·작업은 남기고 `ticket_id`만 비운다
- 장비 이름·티켓 제목 변경 → `FS.relinkName`으로 연결 문서 갱신

### 9.4 부품 · RMA (`parts`, 로직은 `static/js/parts.js`)
- `status`: 요청 → 입고 → 교체 → 반납 → 종결. `dates{단계: 날짜}`
- `kind`: **used**(교체 후 불량 반납) / **unused**·**doa**(입고 후 교체 없이 반납, `dates.판정` 기준 기한). DOA는 같은 부품 재요청 기록(`doa_of`)을 자동 생성
- 판정 시점은 보통 작업 당일: jobs.html에서 작업 완료 시 **한 창**(`jb-pr-modal`)에서 연결 티켓의 입고 부품마다 '부품 결과'(교체 완료·미사용·DOA + S/N, `Parts.applyResult`)와 펌웨어 버전(BIOS·BMC·RAID 갱신, 작업 문서에 `fw_changes`)을 함께 입력. 입고 부품이 없으면 펌웨어 창(`jb-fw-modal`)만. '나중에 입력'으로 닫으면 둘 다 건너뛰고, 완료된 작업 상세의 버튼으로 따로 입력
- 부품 카드의 입고 단계 버튼(교체·Unused·DOA)은 예외용(입고 검수 불량 등)
- 반납 기한 = `dates.교체`(또는 판정) + `return_days`. `return_required=false`면 교체 → 종결
- 작업 상세에 연결 부품·미입고 경고 표시. 단계가 바뀌면 연결 티켓 logs에 자동 기록

---

## 10. 화면 지도

| 페이지 | 메뉴 | 역할 |
|---|---|---|
| `overview` | 홈 (기본) | 'OOO님, 오늘의 이슈 N건'(아래 줄에 팀 전체 기준 내역) · 신호 3칸 · 먼저 확인 / 다가오는 작업 (PC 2단). 날짜가 지난 미완료 작업은 'N일 지남'으로 표시하고 제목에 '지난'을 붙임 |
| `tickets` | 장애 티켓 | 목록·상세(단계 표시·진행 기록·연결 부품/작업), 엑셀. 폰: 선택 상자(상태·우선순위·고객사·기간)는 '필터' 버튼으로 펼침. 상태는 보통 위 상태 칸으로 고름(필터 값 `처리중` = 화면 표시 '미완료'이면 접수·진행중·보류 칸이 함께 켜짐). 용어: 등록·수정은 '장애 등록/수정', 완료 제외는 '미완료' |
| `jobs` | 작업 일정 (하단 탭 '작업') | 일정 + 준비 체크리스트(팀 공용), 완료 시 부품 결과·펌웨어 확인 |
| `parts` | 부품·RMA | 반납 기한순 현황. 등록·단계 로직은 `parts.js` |
| `customers` | 장비·고객사 | 고객사·프로젝트·장비, 장비 상세(이력·'납품 구성'), 엑셀. 폰 장비 목록에는 줄마다 수정·삭제 버튼이 없음(줄 → 상세 → 수정, 삭제는 PC). CSV 가져오기(PC 전용, 미리보기: S/N 전체 일치 → 없으면 프로젝트 내 호스트명(S/N 빈 장비). 행마다 등록·갱신·건너뛰기, 갱신은 값 있는 칸만, 한 장비엔 한 행만, 일치 장비가 여러 대면 '모호'로 건너뛰기. 가져올 고객사·프로젝트는 파일 선택 시점으로 고정하고 적용 전 존재 확인, 적용 중 잠금) |
| `warranty` | 워런티 현황 | 프로젝트별 만료·남은 기간, 엑셀 |
| `delivery` | 납품확인서 (**PC 전용**) | 품목·서명·A4 인쇄. **표 붙여넣기**: 엑셀 표(탭 구분)를 품목명 칸에 붙여 넣거나 버튼으로 → 미리보기에서 열 지정(머리글은 서로 다른 열 이름 2개 이상 정확히 맞을 때 자동, 체크박스로 변경), 분류는 품목명·P/N 단어로 추정, 정수가 아닌 수량·목록에 없는 단위는 비고로 |
| `calendar` | (**PC 전용**, 작업 일정의 '캘린더' 버튼) | 내 일정(개인 `calendar_events`) + 팀 작업 일정 |
| `kb` · `tech` | 지식베이스 · 기술 학습 (개인) | 본인 데이터만 |
| `users` · `audit` | 회원 관리 · 변경 이력 (**관리자**) | 역할·허용 계정 관리 / 등록·수정·삭제 이력 |

PC는 사이드바 220px 고정, 768px 이하는 하단 탭 바 + 더보기 시트(사이드바를 CSS로 변환, 하단 탭과 겹치는 메뉴는 숨김).

---

## 11. 디자인 시스템 (시그널 절제판, 2026-10-26)

현장 장비 라벨 느낌. 토큰은 `app.css :root`.

| 요소 | 규칙 |
|---|---|
| 색 | 콘크리트 바탕 `#ECEAE4`, 잉크 `#111111`, 안전 주황 `#FF5A1F`, 신호 노랑 `#FFD23F`, 각진 모서리 |
| **강조는 급한 것에만** | 주황 채움 = 긴급·D-DAY / 검정 + 주황 글자 = 기한 지남 / 노랑 = 임박. 나머지 배지·태그는 옅은 바탕·테두리만. 경고 줄무늬는 기한 지난 부품 카드 등 일부만 |
| 선 | 테두리 1px (2px 굵은 선은 상단 바 아래만). 표·캘린더 머리줄은 옅은 바탕 (검정 띠 금지) |
| 글꼴 | Pretendard(본문·제목), Space Mono(호스트명·날짜·큰 숫자, 보통 굵기). **굵기 최대 700**. 한글이 들어가는 태그에는 고정폭 글꼴 금지 |
| 메뉴 숫자 | 사각 배지 대신 숫자만 (급한 것은 주황) |

---

## 12. 운영 스크립트

`scripts/`의 스크립트는 `firebase-credentials.json`(서비스 계정)으로 **운영 DB에 규칙을 우회해 직접 접근**한다. 실행 전 §2를 다시 확인한다.

| 스크립트 | 용도 | 위험 |
|---|---|---|
| `backup.py` | 전체 읽기 → `backups/날짜.json` (gitignore) | 읽기 전용 |
| `access.py add\|remove <email>` | 허용 계정 관리 | 낮음 |
| `set_admin.py <email>` | 관리자 지정 | 낮음 |
| `reassign_owner.py <from> <to> [--execute]` | 개인 데이터 소유자 이전 (기본은 미리보기) | 중간 |
| `demo_data.py --owner <email> --yes` | 공용 업무 데이터를 **백업 후 비우고** 가상 현장 데이터로 채움 (고객사 5·장비 24·티켓 8·부품·작업·납품, 실행일 기준 날짜 → 시연 전날 실행). 허용 계정·회원·개인 데이터는 유지 | **높음** — 실제 데이터 삭제 |
| `smoke_test.py` | 스모크 테스트 (§5) | 읽기 위주 |

---

## 13. 알려진 이슈와 결정 기록

### 알려진 이슈 (2026-11-29 Claude·Codex 검토)
미해결 항목이다. 고치면 이 목록에서 지운다. (2026-11-29 수정 완료: 오프라인 쓰기 유실, 납품 품목 덮어쓰기·로딩 실패 후 저장, 준비 항목 기한 이스케이프, 오프라인 화면 조각 미리 저장, IP·S/N 복사 버튼, 티켓 정리 칸 임시 저장, CSV 가져오기 미리보기·중복 처리, 납품 품목 표 붙여넣기, 티켓 → 지식베이스 초안)
- **[중간] 납품확인서 동시 저장 경합**: rev 비교는 확인용이라 두 사람이 거의 동시에 저장하면 둘 다 통과할 수 있다 (트랜잭션은 오프라인에서 실패해 쓰지 않음). 완전히 막으려면 품목을 담은 버전 문서 방식이 필요
- **[중간] DOA 중복 재요청**: `parts.js` `setKind` → `requestAgain`이 무작위 ID로 문서를 만든다. 두 사람이 동시에 DOA를 판정하면 재요청이 두 건 생긴다
- **[중간] 티켓 장비 변경 시 연결 문서 미갱신**: 제목만 `relinkName`으로 갱신하고, 연결 부품·작업의 장비·고객사는 예전 값으로 남는다 (`tickets.html` 저장)
- **[중간] 규칙의 데이터 검증 없음**: 공용 컬렉션은 허용 계정이면 어떤 형태로든 쓸 수 있다 (필드 타입·상태값·완료 조건은 클라이언트에서만 검사)
- **[중간] 구독 범위**: 셸이 로그인 시 6개 컬렉션 전체를 구독하고 화면마다 겹쳐 구독한다. 데이터가 쌓이면 무료 할당량·속도에 영향
- 개선 후보 (현장): 상태 버튼 44px 이상, 진행 기록 입력칸 임시 저장 / (PC): 장애 티켓 일괄 편집(담당자·상태)
- 저장소 이력(초기 커밋)과 `scripts/set_admin.py` 예시에 개인 이메일이 남아 있었다 (예시는 2026-11-29 `<email>`로 교체, git 이력은 그대로)

### 결정 기록
| 날짜 | 결정 |
|---|---|
| 2026-10 | 모바일은 PWA로 통일, Capacitor 앱 중단 · Google 캘린더 연동 제거(민감 스코프) |
| 2026-10-21 | 개선 로드맵 10개 항목 완료 (전체 검색, 저장 대기 배지, 타임라인, RMA, 펌웨어 버전, 배지, 엑셀, 스모크·규칙 테스트) |
| 2026-10-26 | 디자인 '시그널 절제판' 채택, 굵기 최대 700 |
| 2026-10-28 | 작업 원칙(검토 → Step → 검수) · PC와 폰의 역할 분리 |
| 2026-11-04 | 운영 DB에 실제 고객 데이터 입력 시작 |
| 2026-11-19 | 납품확인서·캘린더를 PC 전용으로 |
| 2026-11-29 | 모든 작업을 Codex와 함께 진행 · CLAUDE.md·README 재작성 · 오프라인 쓰기 보존(로그아웃), 납품확인서 동시 편집 확인(rev), 화면 조각 미리 저장, IP·S/N 복사 버튼, 티켓 정리 칸 임시 저장, CSV 가져오기 미리보기, 납품 품목 표 붙여넣기, 티켓 → KB 초안(고객 정보 가림) |
| 2026-12-07 | Claude·Codex 전체 점검 후 수정: 확인 창 Enter, watch 오류 시 멈춤, 장비·고객사 저장 오프라인 대응(addNow), 부품 결과·펌웨어·부품 수정의 덮어쓰기 방지, 신규 DOA 재요청, 납품 저장 중 문서 전환·장비만 연결된 행·삭제 장비 이름·삭제 원자성, 티켓 장비 해제·삭제 실패 처리·완료일, X-Frame-Options |
| 2026-12-07 | 번잡한 부분 정리(Claude·Codex 검토): 폰 장애 등록 진입점 '+ 장애'로 일원화, 폰 상단 ≡ 숨김(더보기와 중복), 폰 장애 목록 필터 접기('필터' 버튼), 폰 장비 목록 줄 버튼·중복 뒤로·CSV 버튼 숨김, 홈 '지난 작업' 표시와 이슈 내역, 작업 완료 시 부품 결과·펌웨어 한 창으로. Docker 파일·`infra.html`·개발 초기 스크립트(reset·seed·migrate·test_*) 삭제(git 이력에 있음) |
| 2026-12-07 | 장애 접수 흐름 개선(Claude·Codex 검토): 등록 창 순서·상태 숨김·담당 기본값·닫기 확인, 빠른 등록(데이터를 기다리지 않고 창 열기, '+ 장애' 고객사 이름 검색·불러오는 중 표시), 로그 수집(`log_note`)과 벤더 케이스 분리, 완료 전 남은 부품·작업 확인, 상세 위 고객 연락·메모, 용어(장애 등록·미완료) |
| 2026-12-07 | 큰 화면 파일 분리: delivery·tickets·customers·jobs의 독립 기능 8개를 `static/js/pages/`로 (코드 변경 없이 이동, 약 1,100줄). `loadPage`는 외부 스크립트를 한 번만·실패 시 화면 오류로 |
