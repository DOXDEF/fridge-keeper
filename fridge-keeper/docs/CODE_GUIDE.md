# 냉장고 지킴이 코드 설명서 (발표·질문 대비)

이 문서는 "이 코드가 무엇을, 왜 하는지"를 발표와 질의응답에서 설명할 수 있도록 정리한 것이다.
파일 안의 주석에도 같은 내용이 `[R1]` ~ `[R12]` 표시와 함께 자세히 적혀 있다.

---

## 1. 요청 하나가 처리되는 흐름

"음식 넣기" 버튼을 눌렀을 때를 예로 들면:

```
[브라우저] itemForm.js
   └ api('POST', '/api/items', body)          ← public/js/api.js : fetch + X-Lang 헤더 + 쿠키
        │
[서버] server.js 미들웨어 체인
   ├ express.json()                           ← JSON 본문 파싱 (잘못된 JSON → 400)
   ├ session()                                ← 쿠키(fk.sid)로 세션을 찾아 req.session 에 붙임
   ├ i18nMiddleware                           ← req.t() 번역 함수
   └ /api/items → routes/items.js
        ├ requireAuth                         ← req.session.userId 없으면 401
        ├ validateItem(req.body)              ← lib/validators.js : 검증 실패 → 400
        ├ getFridgeRole(fridge_id, 세션 userId) ← 멤버가 아니면 404
        └ INSERT ... VALUES (?, ?, ...)       ← owner_id = req.session.userId
             │
[응답] 201 { message: "대파를 냉장고에 넣었어요.", item }
   └ 브라우저: toast(data.message) → refresh() → 냉장고 다시 그리기
```

---

## 2. R1–R12 를 코드에서 가리키는 법

| # | 보여 줄 파일 | 핵심 한 줄 |
|---|---|---|
| R1 | `server.js` | `app.use(express.static('public'))` 와 `app.use('/api/...', router)` 가 한 서버에 있음 |
| R2 | `database.js` | `fridge_id INTEGER NOT NULL REFERENCES fridges(id)` + `PRAGMA foreign_keys = ON` |
| R3 | `routes/items.js` | `db.prepare('... WHERE i.id = ?').get(userId, itemId)` / 정렬은 `SORTS[sort]` 허용 목록 |
| R4 | `routes/items.js` | GET / GET :id / POST / PUT / DELETE 전부 |
| R5 | `README.md` 상태 코드 표 | 각 라우트의 `res.status(...)` |
| R6 | `lib/validators.js` | `validateRegister` + `routes/auth.js` 의 409 |
| R7 | `routes/auth.js` | `const BCRYPT_COST = 12;` `bcrypt.hash(password, BCRYPT_COST)` |
| R8 | `server.js` / `routes/auth.js` | `httpOnly: true, sameSite: 'lax'` / `regenerateSession` / `req.session.destroy` |
| R9 | `middleware/auth.js` | `requireAuth` + 각 라우터 맨 위 `router.use(requireAuth)` |
| R10 | `routes/items.js` | `JOIN fridge_members m ON ... AND m.user_id = ?` 와 `MEMBER_GUARD` |
| R11 | `public/js/dom.js` | `el()` 이 항상 `textContent` 사용, `api.js` 가 서버 메시지를 그대로 전달 |
| R12 | `server.js`, `.gitignore`, `.env.example` | `if (SECRET.length < 32) process.exit(1)` |

---

## 3. 예상 질문과 답

### Q. "이 라우트에서 owner_id 는 어디서 오나요?"
`routes/items.js` 의 POST 핸들러를 보여 준다.

```js
db.prepare(`INSERT INTO food_items (fridge_id, owner_id, name, ...) VALUES (?, ?, ?, ...)`)
  .run(
    fridgeId,
    req.session.userId, // ← owner_id 는 세션에서. 브라우저가 owner_id 를 보내도 사용하지 않는다.
    value.name, ...
  );
```
- `req.session.userId` 는 로그인 성공 때 **서버가** 세션에 저장한 값이다.
- 브라우저는 세션 ID 쿠키만 갖고 있고, 그 쿠키는 SESSION_SECRET 으로 서명되어 있어서 위조할 수 없다.
- `tests/test-isolation.js` 에 body 에 `owner_id: 1` 을 넣어 보내도 무시되는지 확인하는 테스트가 있다.

### Q. "다른 사람의 음식 id 를 URL 에 넣으면요?"
모든 음식 조회가 이 SELECT 를 거친다.

```js
SELECT i.* ... FROM food_items i
  JOIN fridge_members m ON m.fridge_id = i.fridge_id AND m.user_id = ?   -- 세션 userId
 WHERE i.id = ?
```
내가 멤버가 아닌 냉장고의 음식은 JOIN 결과에서 빠지므로 행이 없고 → **404**.
403 이 아니라 404 를 쓰는 이유: "그 id 의 음식이 존재한다"는 사실조차 알려주지 않기 위해서.
수정·삭제 SQL 에도 `MEMBER_GUARD` 조건을 한 번 더 붙여서, 검사 코드를 실수로 빠뜨려도 남의 데이터가 바뀌지 않게 했다.

### Q. "403 은 언제 나오나요?"
**멤버는 맞지만 권한이 부족할 때.** 공유 냉장고에서
- 멤버가 남이 넣은 음식을 삭제하려 할 때 (`routes/items.js` DELETE)
- 멤버가 초대·이름 변경·냉장고 삭제를 하려 할 때 (`routes/fridges.js`)

### Q. "왜 SHA-256 이 아니라 bcrypt 인가요?"
- SHA-256 은 **빠르게** 계산하도록 만든 해시라서, GPU 로 1초에 수십억 개를 시도할 수 있다. 비밀번호 해시가 유출되면 무차별 대입으로 금방 풀린다.
- bcrypt 는 **일부러 느리게** 만든 해시다. cost 12 는 해시 한 번에 수백 ms 가 걸리고, cost 가 1 오를 때마다 2배 느려진다.
- bcrypt 는 사용자마다 **솔트(salt)** 를 자동으로 넣어서, 같은 비밀번호라도 해시가 다르다 → 미리 계산한 표(레인보우 테이블) 공격이 안 된다.
- DB 를 열어 보면 `$2b$12$...` 로 시작한다 (`$2b$` = bcrypt, `12` = cost).

### Q. "로그아웃하면 세션은 어떻게 되나요?"
```js
req.session.destroy((err) => {          // 서버 저장소에서 세션 데이터 삭제
  res.clearCookie('fk.sid', ...);       // 브라우저 쿠키도 삭제
  res.status(200).json({ message });
});
```
쿠키를 지우는 것만으로는 부족하다. 누군가 쿠키 값을 미리 복사해 뒀다면 그 값으로 계속 접근할 수 있기 때문이다.
`destroy()` 로 **서버 쪽 세션 자체를 없애면** 예전 쿠키를 보내도 해당 세션이 없으므로 `requireAuth` 가 401 을 돌려준다.
→ `tests/test-logout.js` 가 바로 이 상황을 테스트한다.

### Q. "로그인할 때 regenerate 는 왜 하나요?"
세션 고정(Session Fixation) 공격 방지. 공격자가 피해자 브라우저에 자기가 아는 세션 ID 를 심어 둔 상태에서 피해자가 로그인하면,
세션 ID 가 그대로일 경우 공격자도 로그인된 세션을 쓰게 된다. 로그인 성공 시 **새 세션 ID** 를 발급하면 심어 둔 ID 는 쓸모가 없어진다.

### Q. "이메일이 없을 때와 비밀번호가 틀렸을 때 메시지가 왜 같나요?"
메시지가 다르면 공격자가 "이 이메일은 가입돼 있다"는 걸 알아낼 수 있다(계정 열거).
게다가 이메일이 없을 때도 `DUMMY_HASH` 와 `bcrypt.compare` 를 실행해서 **응답 시간까지** 비슷하게 맞췄다.

### Q. "SQL 인젝션은 어떻게 막았나요?"
- 모든 값은 `?` 자리표시자로 전달 → DB 가 값을 "데이터"로만 취급한다. 검색창에 `' OR 1=1 --` 를 넣어도 그 글자를 찾을 뿐이다.
- `ORDER BY` 에는 `?` 를 쓸 수 없어서, 사용자 입력을 SQL 에 넣지 않고 **미리 정해 둔 정렬 SQL 중 하나를 고르는** 방식(`SORTS` 허용 목록)을 썼다.
- LIKE 검색은 `%`, `_` 를 이스케이프하고 `ESCAPE '\'` 를 지정했다.

### Q. "XSS 는요?"
- 화면에 사용자 데이터를 넣을 때 `innerHTML` 을 한 번도 쓰지 않았다. `public/js/dom.js` 의 `el()` 함수가 항상 `textContent` 로 넣는다.
- 음식 이름을 `<img src=x onerror=alert(1)>` 로 저장해도 태그가 실행되지 않고 글자로 보인다 (데모에서 직접 보여 줄 수 있음).
- 세션 쿠키는 `httpOnly` 라서 혹시 스크립트가 실행되더라도 `document.cookie` 로 읽을 수 없다.

### Q. "SESSION_SECRET 은 어디에 있고 왜 32자 이상인가요?"
`.env` 파일에만 있고 `.gitignore` 로 Git 에서 제외된다. 저장소에는 이름만 적힌 `.env.example` 이 있다.
세션 쿠키 서명에 쓰이므로 짧으면 추측·대입으로 서명을 위조할 수 있다. `server.js` 는 32자 미만이면 아예 실행되지 않는다.
처음 `npm start` 할 때 `scripts/setup-env.js` 가 `crypto.randomBytes(48)` 로 안전한 값을 만들어 준다.

---

## 4. 고유 기능 설명

### 4-1. 보관법에 따라 달라지는 소비기한 (`lib/catalog.js`, `lib/guides.js`)
- 채소·과일 22종마다 대중적인 보관법 1~3가지와 각 방법의 기한(일)을 정리했다. 가장 많이 쓰는 방법은 `rec: true`.
- 서버 시작 시 `produce_guides` / `storage_methods` 테이블에 들어가고, 음식은 `method_id` 로 어떤 방법을 골랐는지 기록한다.
- 이름 매칭은 **"키워드로 끝나는가"** 로 판단한다: 팽이버섯 → 버섯 ✅ / 청양고추 → 고추 ✅ / 고추장 → ❌ / 사과즙 → ❌.
- 폼에서 보관법 카드를 고르면 보관 위치와 유통기한이 자동으로 바뀐다. 서버(`lib/validators.js` `suggestExpiry`)도 같은 규칙으로 기한을 계산하고, 보관법과 위치가 안 맞으면 400 을 돌려준다.

### 4-2. 낭비 경향 경고 (`lib/waste.js`)
```sql
SELECT name_key, COUNT(*) AS bought,
       SUM(status = 'eaten') AS eaten,         -- 조건식을 SUM → 참=1, 거짓=0 → 개수
       SUM(status = 'discarded') AS discarded,
       AVG(CASE WHEN status = 'discarded' THEN quantity END) AS avg_left
  FROM food_items
 WHERE owner_id = ? AND purchased_at >= ?      -- 내 기록, 최근 60일
 GROUP BY name_key                             -- "대파" 와 "대 파" 를 같은 음식으로
```
- 경고 조건: 2번 이상 샀고 + 2번 이상 버렸고 + 낭비율(버림 ÷ (먹음+버림)) 50% 이상.
- 원인별 맞춤 조언:
  1. 버릴 때 평균 남은 양 → "다음엔 N개만 사 보세요" (처음 산 양 `initial_quantity` − 남은 양)
  2. 추천 보관법이 아닌 방법으로 보관하다 버렸으면 → 추천 보관법 안내
  3. 대부분 기한이 지난 뒤 버렸으면 → "오늘 먹어야 할 것" 확인 권유
- 경고는 세 곳에 나온다: 냉장고 문 스마트 화면, 음식 넣기 폼(그 음식을 입력하는 순간), 장보기 목록 배지.

### 4-3. 공유 냉장고 (`routes/fridges.js`)
- `fridge_members` 다대다 테이블에 `role` 을 둔다. 냉장고를 만들면 만든 사람도 `owner` 로 들어간다.
- "접근 가능한가" 는 항상 이 테이블로 판단 → 개인 냉장고와 공유 냉장고를 같은 코드로 처리할 수 있다.

### 4-4. 화면 (`public/`)
- 로그인: 양문형 냉장고. CSS `perspective` + `rotateY(±108deg)` 로 문이 경첩을 기준으로 열린다 (`.fridge.opening`).
- 로그아웃: 문이 열린 상태로 즉시 세팅한 뒤 클래스를 빼서 닫히는 애니메이션.
- `prefers-reduced-motion` 을 켠 사용자에게는 애니메이션을 생략한다.
- 냉장 선반의 유리판은 `repeating-linear-gradient` 로 카드 줄 높이에 맞춰 그렸다.

---

## 5. 발표 영상 구성 제안 (10분 이내)

공지에서 요구한 6가지 항목 + 가이드라인 7개 섹션을 합친 순서:

| 순서 | 내용 | 시간 |
|---|---|---|
| 1 | 제목 (프로젝트명, 이름, 학번, 저장소 링크) | 0:15 |
| 2 | Idea: 한 줄 소개, 누구를 위한 앱인지 | 0:45 |
| 3 | Problem: 장 보고 잊어버려 버리는 문제, 지금의 해결 방식(기억·포스트잇) | 1:00 |
| 4 | Solution: 핵심 흐름 다이어그램 / 스크린샷 | 1:00 |
| 5 | Tools & Methods: 구조도(브라우저 → Express → SQLite), DB 스키마, R1–R12, 확장 기능 | 2:00 |
| 6 | Results: 데모 (alice 로그인 → 양파 넣기 시 경고·보관법 → 먹음/버림 → 리포트 → bob 으로 로그인해 격리 확인) + `npm test` 출력 | 3:00 |
| 7 | Challenges: 실제로 겪은 문제 2~3개 (예: 보관법과 위치 불일치 검증, 공유 냉장고에서 404/403 구분, 문 열림 3D 애니메이션) | 1:15 |
| 8 | Future: 바코드·알림, HTTPS·CSRF·rate limit, 확장 대상 | 0:45 |

영상과 슬라이드 모두에 **이름과 학번**을 꼭 넣을 것.
