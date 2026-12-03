# 🧊 냉장고 지킴이 (FridgeKeeper)

> 자취생이 냉장고 속 음식의 유통기한을 놓쳐 버리는 일을 줄여 주는 웹앱.
> 보관 방법에 따라 달라지는 소비기한을 알려 주고, 자주 버리는 음식은 미리 경고한다.

Advanced Web Programming 기말 프로젝트 (개인 프로젝트)

| 항목 | 내용 |
|---|---|
| 이름 / 학번 | 김동원 / 20101202 |
| 저장소 | https://github.com/DOXDEF/fridge-keeper/tree/main |
| 실행 환경 | Node.js 18 이상 (GitHub Codespaces 기본 Node 에서 동작) |

---

## 1. 누가, 왜 쓰나요?

- **사용자**: 혼자 장 보고 요리하는 자취생, 기숙사생, 룸메이트와 냉장고를 같이 쓰는 셰어하우스 거주자
- **문제**: 장을 본 뒤 냉장고 안쪽에 들어간 음식을 잊어버려서 결국 버린다. 지금은 기억, 포스트잇, 메모장으로 버틴다.
- **해결**: 음식을 넣을 때 기한을 자동으로 계산해 주고, 냉장고 모양 화면에서 임박한 음식을 색으로 강조한다. 먹었는지 버렸는지 기록이 쌓이면 "자주 사는데 자주 버리는 음식"을 찾아내 경고한다.

## 2. 기능

### 핵심 흐름 (데모 2분)
로그인(냉장고 문이 열림) → 음식 넣기(보관법 선택 → 기한 자동 계산) → 임박 음식 빨갛게 표시 → 먹음/버림 처리 → 낭비 리포트 반영 → 로그아웃(문이 닫힘) → 다른 사용자로 로그인하면 앞 사용자의 냉장고가 보이지 않음

### 기능 목록
| 구분 | 기능 |
|---|---|
| 냉장고 화면 | 냉동실 / 냉장 선반 / 채소칸 / 도어 포켓 / 실온 바구니에 음식 배치 |
| D-day 강조 | 지남(회색, 취소선) · 0~2일(빨강) · 3~6일(주황) · 7일 이상(초록) |
| 오늘 먹어야 할 것 | 기한이 지났거나 2일 이내인 음식을 오른쪽 문 스마트 화면에 표시 |
| 먹음 / 버림 / 되돌리기 | 삭제 대신 상태를 바꿔 기록을 남김 (낭비 분석의 재료) |
| 수량 -1 | "1개 먹기" 버튼. 0이 되면 자동으로 먹음 처리 |
| 기본 유통기한 제안 | 카테고리 + 보관 온도(냉장/냉동/실온)로 날짜 자동 입력 |
| **채소·과일 보관법 가이드** | 22가지 채소·과일. 이름을 입력하면 대중적인 보관법 카드가 나오고, 고른 방법에 따라 보관 위치와 소비기한이 바뀜 (예: 바나나 실온 4일 / 냉장 7일 / 냉동 60일) |
| **낭비 경향 경고** | 최근 60일 동안 2번 이상 사고, 2번 이상 버렸으며, 낭비율 50% 이상인 음식을 경고. 원인별 맞춤 조언 3종 (양 조절 / 추천 보관법 / 기한 확인) |
| 낭비 리포트 | 30/60/90일 요약, 월별 먹음·버림 그래프, 자주 사는 음식, 카테고리별 폐기 |
| 장보기 목록 | 직접 추가, 다 먹은 음식에서 "장보기 목록에 담기", 장 본 뒤 "냉장고에 넣기" (폼 자동 채움), 자주 버린 음식 배지 |
| **공유 냉장고** | 이메일로 룸메이트 초대. 주인/멤버 역할에 따라 권한이 다름 |
| **검색 + 페이지네이션** | 이름·메모 검색, 상태·카테고리·위치·냉장고 필터, 4가지 정렬, 10개씩 페이지 |
| 한국어 / English | 화면 문구와 서버 메시지 모두 전환 (기본값 한국어) |

## 3. 기술 스택

| 영역 | 사용 기술 |
|---|---|
| 프론트엔드 | HTML, CSS, 바닐라 JavaScript (ES Modules), `fetch()` |
| 백엔드 | Node.js, Express 4 |
| 데이터베이스 | SQLite (better-sqlite3) |
| 인증 | express-session (httpOnly, sameSite 쿠키), bcrypt (cost 12) |
| 기타 | dotenv, 나눔스퀘어라운드 웹폰트 (npm 패키지로 로컬 제공) |

## 4. 실행 방법

```bash
npm install
npm run seed     # (선택) 데모 계정과 샘플 데이터 만들기
npm start        # http://localhost:3000
```

- `npm start` 를 처음 실행하면 `.env` 가 없을 때 `scripts/setup-env.js` 가 `.env.example` 을 복사하고 `SESSION_SECRET` 에 무작위 48바이트 값을 자동으로 넣는다. 그래서 추가 설정 없이 바로 실행된다.
- 직접 만들고 싶다면: `cp .env.example .env` 후 `SESSION_SECRET` 에 32자 이상의 값을 넣는다.
- Codespaces 에서는 3000 포트가 자동으로 포워딩된다.

### 데모 계정 (`npm run seed`)
| 이메일 | 비밀번호 | 설명 |
|---|---|---|
| alice@test.com | alice1234 | 메인 데모. 지난 기록이 있어 낭비 경고(양파, 상추)가 바로 보임. 셰어하우스 냉장고의 주인 |
| bob@test.com | bob12345 | 셰어하우스 냉장고의 멤버 (룸메이트) |

`npm run seed` 를 다시 실행하면 두 계정의 데이터가 처음 상태로 초기화된다. 모두 지어낸 테스트 데이터다.

## 5. 보안 테스트

```bash
npm test                 # 3개 모두 실행
npm run test:login       # 1. 잘못된 로그인 → 401 + 동일한 메시지
npm run test:isolation   # 2. 사용자 B 는 A 의 음식을 보기/수정/삭제할 수 없음 (+ 공유 냉장고 역할 검사)
npm run test:logout      # 3. 로그아웃 후 예전 세션 쿠키 → 401
```

테스트는 매번 `tests/tmp/` 에 임시 DB 를 만들고 임의의 포트에 서버를 띄운 뒤 끝나면 지운다. 개발용 DB 에는 영향이 없다.

## 6. API

| Method | Path | 인증 | 설명 |
|---|---|---|---|
| POST | /api/register | 아니오 | 회원가입 (+ 자동 로그인, "내 냉장고" 생성) |
| POST | /api/login | 아니오 | 로그인 (세션 재발급) |
| POST | /api/logout | 예 | 로그아웃 (세션 파기) |
| GET | /api/me | 예 | 현재 사용자 |
| GET | /api/fridges | 예 | 내가 속한 냉장고 목록 |
| POST | /api/fridges | 예 | 냉장고 만들기 |
| PUT | /api/fridges/:id | 예, 주인만 | 이름 바꾸기 |
| DELETE | /api/fridges/:id | 예, 주인만 | 삭제 (남은 음식이 있으면 409) |
| GET | /api/fridges/:id/members | 예, 멤버 | 멤버 목록 |
| POST | /api/fridges/:id/members | 예, 주인만 | 이메일로 초대 |
| DELETE | /api/fridges/:id/members/:userId | 예 | 내보내기(주인) / 나가기(본인) |
| GET | /api/items | 예, 멤버 | 음식 목록 (`q, status, category, zone, fridge, sort, page, limit`) |
| GET | /api/items/:id | 예, 멤버 | 음식 상세 |
| POST | /api/items | 예, 멤버 | 음식 넣기 |
| PUT | /api/items/:id | 예, 멤버 | 음식 수정 |
| PATCH | /api/items/:id/status | 예, 멤버 | 먹음 / 버림 / 되돌리기 |
| PATCH | /api/items/:id/consume | 예, 멤버 | 수량 줄이기 |
| DELETE | /api/items/:id | 예, 넣은 사람 또는 주인 | 음식 삭제 |
| GET | /api/shopping | 예, 본인 | 장보기 목록 (+ 낭비 경고) |
| POST | /api/shopping | 예, 본인 | 장보기 항목 추가 |
| POST | /api/shopping/from-item/:id | 예, 멤버 | 음식에서 "다시 사기" |
| PUT | /api/shopping/:id | 예, 본인 | 수정 / 체크 |
| DELETE | /api/shopping/checked | 예, 본인 | 체크한 항목 정리 |
| DELETE | /api/shopping/:id | 예, 본인 | 삭제 |
| GET | /api/reports/summary?days=60 | 예, 본인 | 낭비 리포트 |
| GET | /api/reports/warnings | 예, 본인 | 낭비 경고 목록 |
| GET | /api/reports/warning?name= | 예, 본인 | 음식 하나의 낭비 경고 |
| GET | /api/guides/categories | 예 | 카테고리·보관 위치·기본 기한 |
| GET | /api/guides/match?name= | 예 | 채소·과일 보관법 가이드 |

### 사용하는 상태 코드
| 코드 | 언제 |
|---|---|
| 200 | 조회·수정·상태 변경 성공 |
| 201 | 회원가입, 음식·냉장고·멤버·장보기 추가 |
| 400 | 입력 검증 실패 (이름 없음, 날짜 형식, 유통기한이 구매일보다 빠름, 보관법과 위치 불일치, 잘못된 JSON 등) |
| 401 | 로그인 안 함, 로그인 실패, 로그아웃 후 예전 쿠키 |
| 403 | 멤버가 주인 전용 작업 시도, 남이 넣은 음식 삭제 시도 |
| 404 | 내가 접근할 수 없는(또는 없는) 음식·냉장고 |
| 409 | 이메일 중복, 냉장고 이름 중복, 음식이 남은 냉장고 삭제, 이미 처리한 음식, 장보기 중복, 이미 멤버 |
| 500 | 예상하지 못한 서버 오류 (상세 내용은 서버 로그에만) |

## 7. 데이터베이스

```
users ─┬─< fridges (owner_id)
       ├─< fridge_members >── fridges      공유 냉장고 (role: owner / member)
       ├─< food_items >────── fridges      음식 (owner_id = 넣은 사람)
       └─< shopping_items                  개인 장보기 목록

produce_guides ─< storage_methods ─< food_items.method_id
```

| 테이블 | 주요 컬럼 |
|---|---|
| users | id, email (UNIQUE), password_hash, name |
| fridges | id, owner_id → users, name, UNIQUE(owner_id, name) |
| fridge_members | fridge_id → fridges, user_id → users, role, PK(fridge_id, user_id) |
| food_items | id, fridge_id → fridges, owner_id → users, name, name_key, category, zone, quantity, initial_quantity, unit, purchased_at, expires_at, method_id → storage_methods, memo, status, finished_at |
| shopping_items | id, owner_id → users, name, name_key, quantity, unit, category, is_checked |
| produce_guides | id, key, name_ko, name_en, category, aliases, tip_ko, tip_en |
| storage_methods | id, guide_id → produce_guides, zone, days, recommended, title_ko/en, how_ko/en |

모든 외래키는 `PRAGMA foreign_keys = ON` 으로 실제로 검사된다.

## 8. 가이드라인 R1–R12 대응

| # | 요구사항 | 구현 위치 |
|---|---|---|
| R1 | 프론트 + Express API + DB 한 프로젝트 | `server.js` (public/ 정적 제공 + /api 라우터), `database.js` |
| R2 | 관계형 DB, FK 로 연결된 2개 이상 테이블 + users | `database.js` (fridges, fridge_members, food_items, shopping_items, produce_guides, storage_methods) |
| R3 | 모든 쿼리에 `?` 파라미터 | 모든 `db.prepare(...)`. 정렬은 허용 목록(`SORTS`), 검색은 `LIKE ? ESCAPE` |
| R4 | 메인 리소스 CRUD | `routes/items.js` |
| R5 | 200/201/400/401/403/404/409/500 | 위 상태 코드 표 |
| R6 | 서버 측 검증, 중복 이메일 409 | `lib/validators.js` `validateRegister`, `routes/auth.js` |
| R7 | bcrypt cost ≥ 10 | `routes/auth.js` `BCRYPT_COST = 12` |
| R8 | httpOnly·sameSite 쿠키, 로그인 시 regenerate, 로그아웃 시 destroy, 동일 에러 메시지 | `server.js` session 설정, `routes/auth.js` |
| R9 | requireAuth 로 모든 비공개 경로 보호 | `middleware/auth.js`, 각 라우터의 `router.use(requireAuth)` |
| R10 | 세션 userId 로만 필터, owner_id 는 브라우저에서 받지 않음 | `routes/items.js` 의 멤버십 JOIN + `MEMBER_GUARD`, 나머지 라우터의 `WHERE owner_id = ?` |
| R11 | fetch() 사용, 서버 메시지 표시, textContent 로 삽입 | `public/js/api.js`, `public/js/dom.js` 의 `el()` / `toast()` |
| R12 | SESSION_SECRET 32자 이상, .gitignore | `server.js` 시작 시 검사, `.env.example`, `.gitignore` |

### 확장 기능 (Extra techniques)
- **역할 기반 권한 (공유 냉장고)**: 주인/멤버. 404(존재 숨김)와 403(권한 부족)을 구분해서 응답
- **검색 + 필터 + 페이지네이션**: `GET /api/items`
- 채소·과일 보관법 가이드와 낭비 경향 분석 (이 프로젝트의 고유 기능)
- 한국어/영어 다국어 (서버 메시지 포함)

## 9. 알려진 한계

- 세션 저장소가 기본 MemoryStore 라서 서버를 재시작하면 모두 로그아웃된다.
- HTTPS, CSRF 토큰, 로그인 시도 횟수 제한(rate limit)은 아직 없다. (sameSite=lax 쿠키로 CSRF 위험만 줄인 상태)
- 보관법 기한은 널리 알려진 가정용 보관 팁을 바탕으로 정리한 대략적인 참고값이다. 식품 상태와 냉장고 온도에 따라 달라질 수 있다.
- 알림(푸시·이메일)이 없어서 앱을 열어야 임박 음식을 확인할 수 있다.
- 냉장고 화면에는 보관 중인 음식을 최대 100개까지 보여 준다. 나머지는 전체 목록에서 확인한다.

## 10. 앞으로 할 일

- 바코드 스캔, 영수증 사진(OCR)으로 음식 자동 입력
- 유통기한 하루 전 푸시·이메일 알림
- 실제 서비스 전 보강: HTTPS, CSRF 토큰, 로그인 rate limit, 세션 저장소(DB), DB 백업
- 가족 단위, 소규모 식당 재고 관리로 확장

## 11. 사용한 도구와 출처

- **AI 도구**: Claude (Anthropic) — 프로젝트 구조 설계, 코드 초안 작성, 주석 작성, README 작성에 사용. 모든 코드는 직접 읽고 설명할 수 있도록 검토함.
- **수업 자료**: Week 11 Research Portal 의 인증·세션·소유권 검사 패턴을 참고함.
- **폰트**: 나눔스퀘어라운드 (네이버, SIL Open Font License) — npm 패키지 `typeface-nanum-square-round`
- **보관법 데이터**: 널리 알려진 가정용 식품 보관 팁을 정리한 값. 발표 전 식품의약품안전처 등 공식 자료로 한 번 더 확인할 것.

## 12. 폴더 구조

```
fridge-keeper/
├─ server.js              Express 앱, 세션, 라우터 연결, 에러 처리
├─ database.js            SQLite 연결, 테이블 생성, 보관법 가이드 시드
├─ middleware/auth.js     requireAuth, 냉장고 역할 조회
├─ routes/                auth, fridges, items, shopping, reports, guides
├─ lib/                   catalog(카테고리·보관법 데이터), validators, waste(낭비 분석), guides, i18n, dates, text
├─ public/                index.html, css/style.css, js/(app, api, dom, i18n, state, auth, fridge, itemForm, itemDetail, panels/)
├─ scripts/               setup-env.js(.env 자동 생성), seed-demo.js(데모 데이터)
├─ tests/                 보안 테스트 3개 + helpers + run-all
└─ docs/CODE_GUIDE.md     발표·질문 대비 코드 설명서
```
