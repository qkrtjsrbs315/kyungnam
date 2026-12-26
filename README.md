# 경남산업 재고관리 시스템

안전화·용품 재고를 관리하는 웹 애플리케이션.
입고/출고/반품, 사이즈별 재고, 거래처별 단가·매출, 일별/월별 출고 통계, 재고 부족 푸시 알림을 지원한다.

## 기술 스택

| 구분 | 기술 |
|---|---|
| 프론트엔드 | Next.js (App Router) + React + TypeScript + TailwindCSS |
| 프론트 배포 | Vercel |
| 백엔드 | FastAPI (Python) |
| DB | PostgreSQL (Neon) — 미설정 시 로컬 SQLite로 동작 |
| 알림 | ntfy.sh 무료 푸시 / 이메일(SMTP) |

## 폴더 구조

```
kyungnam/
├── frontend/          # Next.js 앱
│   └── src/
│       ├── app/       # 페이지 (대시보드, 제품, 입출고, 내역, 거래처, 통계)
│       ├── components/
│       └── lib/api.ts # 백엔드 API 클라이언트
└── backend/           # FastAPI 앱
    ├── app/
    │   ├── main.py    # 앱 진입점 (테이블 생성 + 기본 브랜드 시드)
    │   ├── models.py  # SQLAlchemy 모델
    │   ├── schemas.py # Pydantic 스키마
    │   ├── notify.py  # 재고 부족 알림 (ntfy/이메일)
    │   └── routers/   # brands, products, movements, clients, stats
    ├── kyungnam/      # 파이썬 가상환경 (git 제외)
    └── .env           # DATABASE_URL 등 (git 제외, .env.example 참고)
```

## 로컬 실행

### Neon으로 실행 (기존 Next.js + FastAPI 구조 유지)

루트의 `neon.ts`는 Postgres와 비공개 `assets` 버킷을 사용한다. `neon deploy`는
인프라를 준비하고 루트 `.env.local`에 연결 변수를 저장하며, 웹앱 자체를 호스팅하지 않는다.
프로젝트 연결은 Git에서 제외한 `.neon`에 저장된다.

```powershell
npm install
npm --prefix frontend install
backend\kyungnam\Scripts\python.exe -m pip install -r backend/requirements.txt
neon deploy
npm run db:migrate
npm run build
npm start
```

`npm start`는 프론트엔드(http://localhost:3000)와 API(http://127.0.0.1:8000)를 함께 실행한다.
Python 가상환경이 다른 위치라면 `PYTHON` 환경변수로 Python 실행 파일을 지정한다.
API는 `backend/.env` → 루트 `.env` → 루트 `.env.local` 순서로 읽고, 프로세스 환경변수가
최우선이다. 프론트엔드에는 `frontend/.env.local`의 공개 설정만 전달한다.
DB 연결 문자열과 저장소 자격증명은 `NEXT_PUBLIC_*` 변수로 만들지 않는다.

- API 요청: 기존 SQLAlchemy + psycopg를 유지하고 pooled `DATABASE_URL` 사용.
- 스키마 변경: `DATABASE_URL_UNPOOLED`로 추가형 마이그레이션 적용. 기존 데이터 삭제 없음.
- 제품 이미지: 새 업로드는 Neon 비공개 버킷에 저장하고 DB에는 키만 기록. 기존 DB 이미지도 계속 조회.
- 검증: 실행 중인 앱에 `npm run test:neon`. 별도 서버를 자동 실행/종료하려면 `npm run test:neon -- --start-app`.
  이 검증은 실제 DB·스토리지에 임시 테스트 데이터를 만들고 삭제하며 기존 행이 그대로인지 검사한다.
- 단위·호환성 테스트: `npm run test:backend` (메모리 SQLite 사용).
- 초기 SQLite 이전: API 최초 실행 전에 `node scripts/backend.mjs import_sqlite.py <백업.sqlite>`.
  대상 Postgres가 비어 있을 때만 가능하며 ID·이미지·계정 해시를 포함해 원본 값을 검증한다.

Vercel에서는 frontend/backend 두 프로젝트를 유지하고, DB·S3 변수와 `SECRET_KEY`는
백엔드 프로젝트에만 설정한다. 프론트에는 API의 배포 URL을 `NEXT_PUBLIC_API_URL`로,
백엔드에는 프론트 배포 URL을 `FRONTEND_ORIGINS`로 설정한다.

### 백엔드 (FastAPI)

```powershell
cd backend
# 가상환경이 없다면: python -m venv kyungnam
.\kyungnam\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

- `backend/.env` 가 없으면 로컬 SQLite(`dev.db`)로 동작한다.
- API 문서: http://localhost:8000/docs

### 프론트엔드 (Next.js)

```powershell
cd frontend
npm install
npm run dev
```

- http://localhost:3000 접속
- 백엔드 주소는 `frontend/.env.local` 의 `NEXT_PUBLIC_API_URL` 로 지정

## Neon (PostgreSQL) 연결

1. https://neon.tech 에서 무료 프로젝트 생성
2. 대시보드 > **Connect** 에서 연결 문자열 복사
3. `backend/.env` 생성 (`.env.example` 복사) 후 아래처럼 입력:

```
DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST/DBNAME?sslmode=require
```

> 접두어를 `postgresql://` 이 아니라 `postgresql+psycopg://` 로 맞춰야 한다.
> 서버 재시작 시 테이블이 자동 생성된다.

## 배포 - Vercel 프로젝트 2개 + Neon

별도 서버 호스팅 없이 Vercel(프론트 + 백엔드 서버리스)과 Neon(DB)만 사용한다.

### 프론트엔드 프로젝트

1. Vercel 에서 저장소 Import, **Root Directory = `frontend`**
2. 환경 변수 `NEXT_PUBLIC_API_URL` = 백엔드 프로젝트 주소 (아래에서 발급)

### 백엔드 프로젝트 (FastAPI 서버리스)

1. Vercel 에서 **같은 저장소를 한 번 더 Import** (New Project),
   프로젝트명 예: `kyungnam-api`, **Root Directory = `backend`**
   - `backend/api/index.py` 와 `backend/vercel.json` 이 진입점이다 (자동 인식)
2. 환경 변수:
   - `DATABASE_URL` = Neon 연결 문자열 (**pooled** 주소 권장 - 호스트에 `-pooler` 가 붙은 것)
   - `FRONTEND_ORIGINS` = 프론트 Vercel 주소 (쉼표 구분, 예: `https://kyungnam.vercel.app,http://localhost:3000`)
   - (FCM 사용 시) `FIREBASE_CREDENTIALS_JSON` = 서비스 계정 json 내용 전체 한 줄
3. Deploy 후 `https://kyungnam-api.vercel.app/docs` 가 열리면 성공.
   첫 요청(콜드 스타트) 시 Neon 에 테이블이 자동 생성된다.

마지막으로 프론트 프로젝트의 `NEXT_PUBLIC_API_URL` 에 백엔드 주소를 넣고 **Redeploy** 한다.

## 로그인

모든 페이지와 API 는 로그인 후에만 사용할 수 있다 (제품 이미지 조회는 `<img>` 태그 특성상 공개).

- 최초 계정: **admin / kyungnam1234** (`ADMIN_INITIAL_PASSWORD` 환경변수로 변경 가능, users 테이블이 비어있을 때 1회 적용)
- 로그인 후 사이드바의 **비밀번호 변경**으로 즉시 바꿀 것
- 배포 시 백엔드 환경변수 **`SECRET_KEY`** 를 긴 무작위 문자열로 반드시 설정 (토큰 서명 키)

## 출고 순위와 브랜드 선택

- `/stats`에서 조회 월과 품목별·사이즈별·품목/사이즈별 순위를 선택한다. 출고 수량 내림차순이며 같은 수량은 공동 순위다. 반품은 차감하지 않는다.
- 제품 등록/수정에서 신발과 용품 모두 브랜드를 선택하거나 새 브랜드를 추가할 수 있다. 입고·출고·반품은 브랜드 → 제품 → 사이즈 순으로 선택한다.
- 기존 `엘에이기어` 브랜드는 API에서 `LA기어`로 표시하며 DB의 브랜드 ID와 제품 연결은 유지한다. 브랜드가 없는 제품은 `브랜드 미지정`에서 선택한다.
- 이번 변경은 새 DB 컬럼이나 데이터 재입력을 요구하지 않는다. 프론트엔드와 백엔드를 함께 배포한다. 이전 DB의 `base_price`/`memo` 컬럼은 기존 서버 시작 로직이 없을 때만 추가한다.
- 호환성 테스트: `cd backend` 후 `python -m unittest test_inventory_compatibility` (별도 메모리 DB 사용).

## 제품 수정·거래처·그래프

- **제품·재고 → 수정:** 사이즈는 버튼(끌면 여러 개)으로 고르고 재고는 −/+ 로 맞춘다. 여기서 바꾼 재고는 입출고 내역·통계에 남지 않는다.
  재고나 입출고 내역이 있는 사이즈는 뺄 수 없다.
- **홈페이지 상품:** 공개/BEST/NEW 를 목록에서 바로 켜고 끄며, 상품 순서·BEST 순위·이미지 순서는 끌어서 바꾼다.
  순서 저장은 홈페이지 API 의 `PUT /api/admin/product-order` 를 쓰므로 `kyungnam_order` 를 먼저 배포한다.
- **거래처:** 검색(거래처명·연락처·메모), 가나다순/출고 많은 순 정렬, 거래처별 제품·사이즈 수량 그래프와 목록.
- **입고·출고 / 입출고 내역:** 상품을 고르면 그 상품의 사이즈별 입고·출고·반품·현재 재고와 기간별 추이를 보여준다
  (`GET /stats/flow?product_id=`, 한국시간 기준). 전체 상품 합계도 볼 수 있다.
- **대시보드:** 매출·재고 지표와 그래프를 한 화면에 보여준다. `GET /stats/overview` 가 제품별 집계를 주고 브랜드·제품 필터는 화면에서 계산한다.
- **제품·재고:** 제품×사이즈 재고 표와 그래프를 최근 30일 출고순으로 보여준다. 대시보드는 핵심 지표와 자주 나가는 제품 5개의 재고만 먼저 보이고, 나머지는 "그래프 더 보기"로 연다 (`lib/stock.ts`).
- **홈페이지 미리보기·변경사항:** 제품·재고의 제품 등록·수정, 배너·회사정보, 홈페이지 상품·순서, 공지, 카탈로그를 저장하기 전에 바뀔 내용과 실제 홈페이지 화면을 확인한다.
  홈페이지(`NEXT_PUBLIC_HOMEPAGE_URL`)를 `?preview=<재고관리 주소>` 로 띄우고 `postMessage` 로 저장 전 데이터를 전달한다. 상품은 홈페이지 API 의
  `POST /api/admin/preview/product-groups` 가 저장 없이 계산하므로 `kyungnam_order` 를 먼저 배포한다. 허용할 재고관리 주소는 홈페이지 `src/lib/preview.ts` 에 있다.
- **배너·회사정보, 카탈로그:** 홈페이지 배너·회사 정보·기능 소개·카탈로그를 수정한다.

## 매출 현황

`/sales` 페이지에서 판매(출고) 품목·매출액을 **일별/주별/월별 × 품목별/사이즈별/색깔별**로 조회한다.
매출액은 단가가 입력된 출고 건 기준이며 반품액이 차감된 순매출도 함께 표시된다.
(단가는 거래처별 단가 자동 적용 또는 입출고 등록 시 직접 입력)

## 재고 부족 푸시 알림 (Firebase FCM)

출고 후 재고가 기준 수량 이하로 떨어지면 등록된 기기로 푸시 알림을 보낸다.

### Firebase 설정 절차

1. https://console.firebase.google.com 에서 프로젝트 생성 (무료 Spark 요금제면 충분)
2. **웹 앱 추가** (프로젝트 설정 > 일반 > 내 앱 > 웹) → SDK 구성값을
   `frontend/.env.local` 의 `NEXT_PUBLIC_FIREBASE_*` 에 입력
3. 프로젝트 설정 > **클라우드 메시징** > 웹 푸시 인증서에서 키 쌍 생성 →
   `NEXT_PUBLIC_FIREBASE_VAPID_KEY` 에 입력
4. 프로젝트 설정 > **서비스 계정** > 새 비공개 키 생성 → 다운로드한 json 을
   `backend/serviceAccountKey.json` 으로 저장하고 `backend/.env` 에
   `FIREBASE_CREDENTIALS=serviceAccountKey.json` 설정 (git 에는 올라가지 않음)
5. 프론트 왼쪽 메뉴의 **"푸시 알림 켜기"** 버튼 → 권한 허용 → "테스트 발송"으로 확인

> 아이폰은 Safari 에서 **홈 화면에 추가**한 뒤에만 웹 푸시를 받을 수 있다(iOS 16.4+).
> 안드로이드 Chrome 은 바로 동작한다.

### 보조 채널 (선택)

- **ntfy 푸시**: 핸드폰에 ntfy 앱 설치 → 토픽 구독 → `backend/.env` 에 `NTFY_TOPIC=토픽명`. 가입·비용 없음.
- **이메일**: `.env` 에 SMTP 정보 입력 (Gmail 앱 비밀번호 사용 가능).

## 제품 이미지

Neon Object Storage가 설정되면 새 이미지는 **비공개 `assets` 버킷**에 저장하고,
DB에는 객체 키만 기록한다. 기존 DB 바이너리 이미지도 계속 읽을 수 있으며,
스토리지를 설정하지 않은 로컬 환경에서는 기존 DB 저장 방식을 사용한다.
업로드 전에 프론트에서 긴 변 1000px JPEG로 리사이즈한다.
`GET /products/{id}/image` 로 서빙되며 외부 이미지 URL 입력도 계속 지원한다.

## 데모 데이터

로컬에서 화면을 채워 보고 싶다면:

```powershell
cd backend
.\kyungnam\Scripts\python.exe seed_demo.py   # 12개월치 입출고 데모 데이터 생성
```

Neon 연결이 설정되어 있으면 데모 스크립트는 실행을 거부한다. 데모에는 별도 SQLite
`DATABASE_URL`과 같은 값의 `DATABASE_URL_UNPOOLED`를 사용한다.
