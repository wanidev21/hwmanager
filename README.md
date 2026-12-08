# HW Manager

서버 H/W 엔지니어를 위한 업무 관리 웹앱입니다.
장애 티켓, 부품·RMA, 작업 일정과 준비 체크리스트, 고객사·프로젝트·장비, 워런티, 납품확인서를 한곳에서 관리합니다.
**현장에서는 휴대폰(PWA)으로, 사무실에서는 PC 웹으로** 같은 데이터를 실시간으로 읽고 씁니다.
폰은 **조회 · 현장 메모 · 작업 완료 기록**에 집중하고, 등록·수정·정리는 PC에서 합니다.

- 서버 없이 동작합니다. 화면은 **Firebase Hosting**, 데이터는 **Firestore**, 로그인은 **Google 계정**을 씁니다. 무료 요금제(Spark)로 충분합니다.
- 휴대폰에서는 앱스토어 없이 **홈 화면에 추가(PWA)** 해서 앱처럼 씁니다.
- 한 기기에서 수정하면 다른 기기 화면에 **새로고침 없이 바로** 반영됩니다. 신호가 약한 전산실에서도 화면이 열리고, 그곳에서 남긴 기록은 기기에 보관했다가 연결되면 올라갑니다.

> 개발에 참여하는 사람(또는 AI 에이전트)은 [`CLAUDE.md`](CLAUDE.md)의 작업 원칙·코드 규칙·데이터 모델을 먼저 읽으세요.

---

## 목차

1. [주요 기능](#1-주요-기능)
2. [어떻게 동작하나요](#2-어떻게-동작하나요)
3. [준비물](#3-준비물)
4. [설치 가이드 (처음 한 번)](#4-설치-가이드-처음-한-번)
5. [사용 방법](#5-사용-방법)
6. [사용자 추가하기](#6-사용자-추가하기)
7. [코드 수정 후 다시 배포하기](#7-코드-수정-후-다시-배포하기)
8. [로컬에서 개발하고 테스트하기](#8-로컬에서-개발하고-테스트하기)
9. [관리 스크립트](#9-관리-스크립트)
10. [문제 해결](#10-문제-해결)
11. [보안 참고 사항](#11-보안-참고-사항)
12. [프로젝트 구조](#12-프로젝트-구조)

---

## 1. 주요 기능

| 메뉴 | 하는 일 | 폰 | PC |
|---|---|:-:|:-:|
| **홈** | 오늘의 이슈 수(긴급 장애·오늘/지난 작업·반납 임박 부품). 폰은 '내 작업 · 오늘/내일'과 장비 검색(급한 일이 있을 때만 '먼저 확인'), PC는 미완료 장애 표·다가오는 작업·고객사별 현황표·현장 메모 이어받기·완료 보고 대기 | ● | ● |
| **장애 티켓** | 접수 → 로그 수집·케이스 → 분석·조치 계획 → 부품·작업 일정 → 완료 단계 표시, 진행 기록(자동·직접), 연결 부품·작업. 조치 결과가 있어야 완료. 폰은 보기(증상 → 조치 계획 → 작업 → 부품 → 조치 결과)와 진행 기록만 | 보기·기록 | ● |
| **작업 일정** | 팀 공용 작업 일정과 준비 체크리스트(기한 포함). 작업 완료 시 부품 결과(교체·미사용·DOA)와 펌웨어(BIOS·BMC·RAID) 기록, 비워 둔 부품 결과는 그 작업에 '결과 입력 대기'로 남음. 폰은 체크·작업 완료(화면 아래 고정 버튼)만 | 체크·완료 | ● |
| **부품·RMA** | 요청 → 입고 → 교체 → 반납 → 종결, 반납 기한순 정렬, DOA 재요청 자동 생성 | 보기 | ● |
| **장비·고객사** | 고객사 → 프로젝트 → 장비(호스트명·시리얼·IP·BMC IP·펌웨어 버전 등), 장비 이력·납품 구성, CSV 일괄 등록. 폰은 위치·IP·BMC·S/N을 위에, 사양·펌웨어는 접어서 | 보기 | ● |
| **워런티 현황** | 프로젝트별 워런티 기간(기본·연장)과 남은 기간 | ● | ● |
| **납품확인서** | 품목·P/N 입력, 장비 연결, 공급자·인수자 서명, A4 인쇄(PDF 저장) | | ● |
| **캘린더** | 내 일정 + 팀 작업 일정 (작업 일정 화면의 '캘린더' 버튼) | | ● |
| **지식베이스 · 기술 학습** | 본인만 보는 장애 조치 문서, 기술 토픽·노트·벤더 릴리스 (기술 학습은 PC 메뉴에만) | 보기 | ● |
| **회원 관리 · 변경 이력** | 관리자 전용. 역할·로그인 허용 계정 관리 / 누가·언제·무엇을 바꿨는지 | | ● |
| **전체 검색** | 장비·고객사·프로젝트·티켓·작업 (PC는 `Ctrl+K` 또는 `/`) | ● | ● |
| **엑셀 내보내기** | 고객사·자산, 워런티, 장애 티켓(목록·진행 기록·요약) | | ● |

폰 화면 오른쪽 아래의 **현장 메모** 버튼으로 장비를 검색해(또는 장비 없이) 본 것을 바로 남깁니다. 메모는 접수 상태의 장애로 저장되고, PC에서 이어받아 정리합니다.

---

## 2. 어떻게 동작하나요

```
 [PC 브라우저]          [휴대폰 (홈 화면 앱)]
       │                        │
       └──────────┬─────────────┘
                  │  https://<프로젝트ID>.web.app
                  ▼
        ┌──────────────────────┐
        │   Firebase Hosting   │  ← 화면 파일(HTML/CSS/JS)만 전달
        └──────────────────────┘
                  │  브라우저가 직접 접속
        ┌─────────┴──────────┐
        ▼                    ▼
 ┌──────────────┐    ┌───────────────┐
 │ Firebase Auth│    │   Firestore   │  ← 모든 데이터, 실시간 동기화, 오프라인 캐시
 │ (Google 로그인)│    │ + 보안 규칙     │  ← 허용된 계정만 읽기/쓰기
 └──────────────┘    └───────────────┘
```

- **Firebase**는 Google의 앱 개발 플랫폼입니다. 이 프로젝트는 Hosting(웹 호스팅), Authentication(로그인), Firestore(데이터베이스)를 씁니다.
- **Google Cloud**는 Firebase 프로젝트의 뒷단입니다. Google 로그인 화면(OAuth 동의 화면) 설정은 Google Cloud 콘솔에서 합니다.
- 별도 서버가 없습니다. `main.py`(FastAPI)는 **내 PC에서 미리 보기용**으로만 씁니다.
- 로그인 허용 계정은 코드가 아니라 **Firestore의 `config/access` 문서**에 보관합니다. 보안 규칙이 이 목록으로 접근을 막습니다.

---

## 3. 준비물

| 준비물 | 용도 | 확인 방법 |
|---|---|---|
| **Google 계정** | Firebase·Google Cloud 콘솔, 앱 로그인 | — |
| **Node.js 18 이상** | Firebase CLI(배포 도구), 보안 규칙 테스트 | `node -v` |
| **Python 3.10 이상** | 로컬 미리 보기, 관리 스크립트 | `python --version` |
| **Git** | 코드 내려받기 | `git --version` |
| (선택) **Java 21** | 보안 규칙 테스트용 Firestore 에뮬레이터 | `java -version` |

---

## 4. 설치 가이드 (처음 한 번)

> 각 단계 끝의 **✅ 확인** 항목을 하나씩 체크하면서 넘어가세요. Google 콘솔의 메뉴 이름은 가끔 바뀝니다.

### Step 1. 코드 내려받기

```bash
git clone https://github.com/wanidev21/hwmanager.git
cd hwmanager
pip install -r requirements.txt
npm install -g firebase-tools
```

✅ 확인: `frontend`, `firebase.json`, `firestore.rules`가 보이면 OK.

### Step 2. Firebase 프로젝트 만들기

1. https://console.firebase.google.com → **프로젝트 만들기**
2. 프로젝트 이름 입력 → 자동으로 만들어지는 **프로젝트 ID**를 메모 (웹 주소 `https://프로젝트ID.web.app`에 쓰임)
3. Google 애널리틱스는 꺼도 됩니다.

### Step 3. 웹 앱 등록하고 설정값 넣기

1. 프로젝트 개요에서 **`</>` (웹)** 아이콘 → 앱 닉네임 입력 → 앱 등록
2. 나오는 `firebaseConfig` 값으로 **`frontend/firebase-config.js`** 를 덮어씁니다.
3. **`.firebaserc`** 의 `default`를 내 프로젝트 ID로 바꿉니다.

✅ 확인: 두 파일의 프로젝트 ID가 같으면 OK. (`apiKey`는 공개되어도 되는 값입니다 — [11. 보안](#11-보안-참고-사항))

### Step 4. Google 로그인 켜기

Firebase 콘솔 → **Authentication** → 시작하기 → **로그인 방법** → **Google** 사용 설정 → 지원 이메일 선택 → 저장.
**설정 → 승인된 도메인**에 `localhost`, `프로젝트ID.firebaseapp.com`, `프로젝트ID.web.app`이 있는지 확인합니다.

### Step 5. Firestore 만들기

Firebase 콘솔 → **Firestore Database** → 데이터베이스 만들기 → 위치 **`asia-northeast3 (서울)`** 권장(나중에 못 바꿈) → **프로덕션 모드**.

### Step 6. 서비스 계정 키 받기 (관리 스크립트용)

1. Firebase 콘솔 → ⚙️ 프로젝트 설정 → **서비스 계정** → **새 비공개 키 생성**
2. 받은 JSON 파일을 **`firebase-credentials.json`** 이름으로 프로젝트 루트에 둡니다.

> 🔒 데이터베이스 전체 관리 권한을 가진 열쇠입니다. **절대 GitHub에 올리거나 남에게 보내지 마세요.** (`.gitignore`에 등록되어 있음)

### Step 7. 로그인 허용 계정 등록하기

이 앱은 **허용 목록에 있는 Google 계정만** 쓸 수 있습니다. 처음 한 명은 스크립트로 넣습니다.

```bash
python scripts/access.py add 내이메일@gmail.com
python scripts/access.py list      # 목록 확인
```

✅ 확인: `list` 결과에 내 이메일이 보이면 OK. 이후 사용자는 앱의 **회원 관리** 화면에서도 추가할 수 있습니다.

### Step 8. Google Cloud OAuth 동의 화면 설정

1. https://console.cloud.google.com → 맨 위에서 **Firebase와 같은 프로젝트** 선택
2. **Google 인증 플랫폼(Google Auth Platform)** → 시작하기 → 앱 이름·지원 이메일 입력
3. **대상(Audience)**: 사용자 유형 **외부**, 게시 상태 **테스트**
4. **테스트 사용자**에 로그인할 Gmail 추가 → 저장
5. **API 및 서비스 → 사용자 인증 정보** → `Web client (auto created by Google Service)` → **승인된 리디렉션 URI**에 아래 두 줄이 모두 있어야 합니다 (없으면 **새 줄로** 추가)

   ```
   https://프로젝트ID.firebaseapp.com/__/auth/handler
   https://프로젝트ID.web.app/__/auth/handler
   ```

> ❓ **왜 '테스트' 상태인가요?** 이 앱은 기본 권한(이메일·프로필)만 요청하므로 '프로덕션'으로 게시해도 심사는 필요 없습니다. 다만 게시하려면 홈페이지·개인정보처리방침 주소 등록이 필요해 지금은 테스트 상태로 둡니다. 테스트 상태에서는 **테스트 사용자에 없는 계정은 로그인이 차단**됩니다.

### Step 9. 보안 규칙과 사이트 배포

```bash
firebase login
firebase deploy --only firestore:rules
firebase deploy --only hosting
```

✅ 확인: `Hosting URL: https://프로젝트ID.web.app` 이 나오고, 열었을 때 로그인 화면이 보이면 OK.

### Step 10. 첫 로그인 + 관리자 지정

1. 사이트에서 **Google로 로그인** (처음 로그인하면 일반 사용자 `user`로 등록)
2. 관리자로 올리기:

   ```bash
   python scripts/set_admin.py 내이메일@gmail.com
   ```

3. 새로고침하면 사이드바에 **회원 관리 · 변경 이력** 메뉴가 나타납니다.

### Step 11. (주소가 바뀐 경우만) 설치용 QR 다시 만들기

PC 사이드바 **모바일 설치**의 QR은 `frontend/static/icons/install-qr.svg`입니다. 내 주소로 다시 만듭니다.

```bash
pip install segno
python -c "import segno; segno.make('https://내-프로젝트-ID.web.app', error='m').save('frontend/static/icons/install-qr.svg', scale=8, border=2, dark='#1a1a1a', light='#ffffff', xmldecl=False, omitsize=True)"
```

`frontend/index.html`의 QR 아래 주소 문구도 바꾼 뒤 다시 배포합니다. 🎉 **설치 끝!**

---

## 5. 사용 방법

### 5-1. PC에서 쓰기
- 브라우저로 `https://프로젝트ID.web.app` 접속 → Google 로그인
- **30분 동안 조작이 없으면 자동 로그아웃**됩니다(5분 전 경고). 단, 아직 서버에 올라가지 않은 기록이 있으면 올라갈 때까지 로그아웃을 미룹니다.
- 상단의 저장 대기 배지가 보이면 아직 서버에 올라가지 않은 변경이 있다는 뜻입니다.

### 5-2. 휴대폰에 설치하기 (아이폰·안드로이드)
- **QR**: PC 사이드바 **모바일 설치** → 휴대폰으로 QR을 읽어 링크 열기
- **아이폰**: **Safari**로 열기 → 공유(□↑) → **홈 화면에 추가**
- **안드로이드**: **Chrome**으로 열기 → ⋮ → **앱 설치**

> ⚠️ 카카오톡·문자 앱 안에서 링크를 열면 Google 로그인이 차단됩니다. Chrome·Safari에서 직접 여세요.

### 5-3. 현장(폰)에서 자주 쓰는 흐름
1. **홈**에서 오늘·내일 내 작업 확인 → 장비 IP·BMC IP·위치·다음 준비 항목 (IP 옆 복사 버튼으로 터미널·BMC 웹에 바로 붙여 넣기. 장비 상세의 S/N·IP·BMC IP도 같음)
2. 이상을 발견하면 오른쪽 아래 **현장 메모** → 장비 검색 → 본 것을 적어 남김 (쓰던 메모는 기기에 임시 저장, 신호가 없어도 기기에 보관했다가 올림)
3. 장애 상세에서 증상·조치 계획·작업·부품 확인, **진행 기록**(점검·고객 연락·메모) 남기기. 케이스·분석은 '케이스·분석 보기'로 펼침
4. **작업 일정**에서 준비 항목 체크 → 화면 아래 **작업 완료** → 작업한 날·부품 결과(교체·미사용·DOA, S/N)·펌웨어 버전·결과 메모 입력. 부품 결과를 비워 두면 그 작업에 '결과 입력 대기'로 남아 나중에 입력

### 5-4. 사무실(PC)에서 자주 쓰는 흐름
- 홈의 미완료 장애 표·고객사별 현황표로 전체 상황 확인, **현장 메모 이어받기**(장애로 정리)와 **완료 보고 대기**(작업은 끝났는데 조치 결과가 없는 장애) 처리
- 장애 티켓 정리(케이스·분석·조치 계획·조치 결과), 부품 단계 진행, 작업 일정 등록·수정
- **장비·고객사**에서 장비 정보 정리, CSV로 일괄 등록 — 적용 전에 기존 장비와 비교한 미리보기(S/N·호스트명 일치, 바뀌는 칸)가 나오고 행마다 등록·갱신·건너뛰기를 고릅니다. 같은 파일을 다시 가져와도 중복으로 등록되지 않습니다
- **납품확인서** 작성·서명·인쇄 — 견적서·엑셀의 품목 표를 복사해 **표 붙여넣기**로 한 번에 넣을 수 있습니다 (열 자동 지정, 분류 추정)
- 장애 티켓·워런티·자산 **엑셀 내보내기**
- 해결한 티켓의 조치 결과 칸에서 **지식베이스로 정리** → 증상·원인·조치가 채워진 KB 초안 (고객사명·호스트명·S/N·IP는 가려짐, 확인 후 저장)

### 5-5. 여러 기기에서 동시에 쓰기
- 한쪽에서 저장하면 다른 기기 화면에 바로 반영됩니다.
- 납품확인서는 편집을 시작한 뒤 다른 곳에서 수정되면 **저장할 때 덮어쓸지 묻습니다**.
- 로그아웃하면 기기에 남은 임시 데이터를 지웁니다. 단, 서버에 올라가지 않은 기록이 있으면 남겨 두었다가 같은 계정으로 다시 로그인하면 이어서 올립니다.

---

## 6. 사용자 추가하기

| # | 위치 | 빠뜨리면 |
|---|---|---|
| 1 | 앱 **회원 관리 → 로그인 허용 계정** (또는 `python scripts/access.py add <email>`) | "등록되지 않은 계정입니다" |
| 2 | Google Cloud 콘솔 → Google 인증 플랫폼 → 대상 → **테스트 사용자** | "액세스 차단됨: … 인증 절차를 완료하지 않았습니다" |

코드 수정이나 배포는 필요 없습니다. 관리자로 만들려면 그 사람이 한 번 로그인한 뒤 `python scripts/set_admin.py <email>`.

---

## 7. 코드 수정 후 다시 배포하기

```bash
firebase deploy --only hosting            # 화면
firebase deploy --only firestore:rules    # 보안 규칙
```

- 배포 전에 [8. 테스트](#8-로컬에서-개발하고-테스트하기)를 실행하세요.
- 휴대폰 앱은 **완전히 종료했다가 다시 열면** 새 버전이 적용됩니다.
- 문제가 있으면 Firebase 콘솔 → Hosting → 출시 기록에서 **롤백**할 수 있습니다.

---

## 8. 로컬에서 개발하고 테스트하기

```bash
python -m uvicorn main:app --host 0.0.0.0 --port 8471 --reload
```

http://localhost:8471 접속 (데이터는 **실제 Firestore**를 그대로 씁니다).

| 테스트 | 명령 | 내용 |
|---|---|---|
| 스모크 테스트 | 서버 실행 후 `python scripts/smoke_test.py` | 관리자 화면을 뺀 화면을 PC·폰 크기로(폰은 PC 전용 화면도 제외) 열어 오류·가로 넘침 확인 (약 1분). 처음 실행 때 테스트 계정을 만들고 허용 목록에 추가합니다(운영 DB에 씀) |
| 보안 규칙 테스트 | `cd tests/rules && npm install && npm test` | Firestore 에뮬레이터에서 권한 규칙 확인 (실제 DB와 무관, Java 필요) |
| 폰 테스트 | `firebase hosting:channel:deploy test` | 임시 미리보기 주소 (로컬·LAN IP로는 폰 Google 로그인 불가) |

코드 규칙(이스케이프, 실시간 구독, 페이지 조각 등)은 [`CLAUDE.md`](CLAUDE.md) §6·§7을 따르세요.

---

## 9. 관리 스크립트

`firebase-credentials.json`이 있어야 실행되며, **보안 규칙을 거치지 않고 운영 데이터베이스를 직접 바꿉니다.** 지우거나 덮어쓰는 스크립트는 먼저 백업하세요.

| 명령 | 하는 일 |
|---|---|
| `python scripts/backup.py` | 전체 데이터를 `backups/날짜.json`으로 백업 (읽기 전용) |
| `python scripts/access.py list\|add\|remove <email>` | 로그인 허용 계정 관리 |
| `python scripts/set_admin.py <email> [--role user]` | 관리자 지정·해제 |
| `python scripts/reassign_owner.py <from> <to> [--execute]` | 개인 데이터 소유자 이전 (기본은 미리보기) |
| `python scripts/demo_data.py --owner <email> --yes` | ⚠️ 공용 업무 데이터를 백업 후 **비우고** 시연용 가상 데이터로 채움 |

---

## 10. 문제 해결

| 증상 | 해결 |
|---|---|
| "액세스 차단됨: … Google 인증 절차를 완료하지 않았습니다" | OAuth **테스트 사용자**에 그 계정 추가 ([Step 8](#step-8-google-cloud-oauth-동의-화면-설정)) |
| "400 오류: redirect_uri_mismatch" | 오류 세부정보의 `redirect_uri` 값을 승인된 리디렉션 URI에 **새 줄로** 추가 (미리보기 채널은 기본 도메인으로 로그인) |
| "등록되지 않은 계정입니다" | 로그인 허용 계정에 없음 → [6. 사용자 추가](#6-사용자-추가하기) |
| 로그인은 되는데 데이터가 안 보임 / `permission-denied` | 허용 목록 확인, `firebase deploy --only firestore:rules` |
| 휴대폰에서 계정 선택 후 반응 없음 | 앱을 완전히 종료 후 다시 열기. 다른 앱 안 브라우저면 Chrome·Safari로 |
| `disallowed_useragent` | 카카오톡 등 앱 안 브라우저 → Chrome·Safari에서 직접 열기 |
| 배포했는데 예전 화면 | 앱 완전 종료 후 다시 열기, 계속되면 사이트 데이터 삭제 후 재설치 |
| 저장 대기 배지가 사라지지 않음 | 신호가 약한 상태. 연결되면 자동으로 올라갑니다. 앱을 지우거나 사이트 데이터를 삭제하지 마세요 |

---

## 11. 보안 참고 사항

- **`firebase-config.js`의 `apiKey`는 공개되어도 괜찮습니다.** 데이터 보호는 Firestore 보안 규칙이 담당합니다.
- **`firebase-credentials.json`은 절대 공개하면 안 됩니다.** 유출되면 즉시 Google Cloud 콘솔에서 키를 삭제하고 새로 발급하세요.
- 공개 저장소이므로 이메일·전화번호·고객사 정보를 코드나 커밋에 넣지 않습니다. 허용 계정은 Firestore에만 둡니다.
- 보안 규칙 요약
  - 로그인 + 이메일 인증 + 허용 목록에 있는 계정만 접근
  - 지식베이스·기술 학습·캘린더 일정은 **본인 데이터만**
  - 허용 목록·사용자 역할 변경은 **관리자만**
  - 티켓 진행 기록은 작성자만 수정, 변경 이력은 **추가만** 가능(수정·삭제 불가)
  - 규칙에 없는 컬렉션은 모두 차단

---

## 12. 프로젝트 구조

```
hwmanager/
├── README.md · CLAUDE.md        # 사용 설명 · 개발 기준 문서
├── firebase.json · .firebaserc  # Hosting·에뮬레이터 설정, 배포 대상 프로젝트
├── firestore.rules              # 보안 규칙
├── main.py · requirements.txt   # 로컬 미리 보기 서버
├── scripts/                     # 관리 스크립트·스모크 테스트
├── tests/rules/                 # 보안 규칙 테스트
└── frontend/                    # 배포되는 화면 전체
    ├── index.html · login.html · privacy.html
    ├── firebase-config.js · manifest.json · sw.js
    ├── static/css/app.css
    ├── static/js/firebase-service.js · parts.js
    ├── static/js/pages/         # 큰 화면의 기능별 스크립트 (붙여넣기·인쇄·엑셀 등)
    ├── static/icons/
    └── pages/                   # 메뉴별 화면 조각
        overview · tickets · jobs · parts · customers · warranty
        delivery · calendar · kb · tech · users · audit
```

컬렉션과 업무 규칙은 [`CLAUDE.md` §9](CLAUDE.md#9-데이터-모델)를 참고하세요.

**기술 스택**: HTML/CSS/JavaScript(빌드 도구 없음) · Firebase JS SDK 10.8 (compat) · Cloud Firestore · Firebase Authentication · Firebase Hosting · PWA(manifest + Service Worker) · Python(FastAPI, firebase-admin)
