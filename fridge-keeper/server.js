/**
 * server.js
 * ------------------------------------------------------------
 * [R1] 하나의 프로젝트에서
 *        - 브라우저 프론트엔드 (public/ 정적 파일)
 *        - Node.js/Express JSON API (/api/...)
 *        - SQLite 데이터베이스 (database.js)
 *      를 함께 제공한다.
 *
 * 요청 처리 순서 (미들웨어 체인)
 *   express.json → JSON 파싱 오류 처리 → 세션 → 언어(i18n) → 정적 파일 → API 라우터
 *   → API 404 → 공통 500 에러 핸들러
 */

// .env 파일을 읽어 process.env 에 넣는다 (다른 모듈보다 먼저 실행되어야 함)
require('dotenv').config({ quiet: true });

const express = require('express');
const session = require('express-session');
const path = require('path');
const { i18nMiddleware } = require('./lib/i18n');

/* ------------------------------------------------------------------
 * [R12] SESSION_SECRET 검사
 * 비밀 키가 없거나 너무 짧으면 서버를 아예 시작하지 않는다.
 * (약한 키로 서명된 세션 쿠키는 위조될 수 있으므로)
 * ------------------------------------------------------------------ */
const SECRET = process.env.SESSION_SECRET || '';
if (SECRET.length < 32) {
  console.error('[오류] .env 의 SESSION_SECRET 이 없거나 32자 미만입니다.');
  console.error('       .env 파일을 지우고 npm start 를 다시 실행하면 자동으로 만들어집니다.');
  process.exit(1);
}

const app = express();

// JSON 요청 본문 파싱. 용량 제한으로 거대한 요청을 막는다.
app.use(express.json({ limit: '20kb' }));

// 잘못된 JSON(예: 따옴표 빠짐)이 오면 express.json 이 에러를 던진다 → 500 대신 400 으로 응답
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: req.get('X-Lang') === 'en' ? 'The request format is invalid.' : '요청 형식이 올바르지 않아요.' });
  }
  return next(err);
});

/* ------------------------------------------------------------------
 * [R8] 세션 설정
 *  - 세션 데이터(userId)는 "서버" 에 저장되고, 브라우저에는 서명된 세션 ID 쿠키만 간다.
 *  - httpOnly: true  → 자바스크립트(document.cookie)로 쿠키를 읽을 수 없음 → XSS 로 쿠키 탈취 방지
 *  - sameSite: 'lax' → 다른 사이트에서 보낸 POST 요청에는 쿠키가 안 붙음 → CSRF 위험 감소
 *  - saveUninitialized: false → 로그인 전에는 세션을 만들지 않음 (불필요한 쿠키 X)
 *  - maxAge: 2시간 후 자동 만료
 *  ※ 기본 MemoryStore 는 서버를 재시작하면 세션이 모두 사라진다 (수업용으로 충분).
 * ------------------------------------------------------------------ */
app.use(session({
  name: 'fk.sid', // 기본 이름(connect.sid)을 바꿔 어떤 프레임워크인지 덜 드러나게
  secret: SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: false, // HTTPS 로 배포할 땐 true 로 (Codespaces 데모는 http 로 서버 실행)
    maxAge: 1000 * 60 * 60 * 2,
  },
}));

// 요청마다 언어(ko/en)를 정하고 req.t() 번역 함수를 붙인다
app.use(i18nMiddleware);

// [R1] 프론트엔드 정적 파일 (index.html, css, js)
app.use(express.static(path.join(__dirname, 'public')));
// 웹폰트(나눔스퀘어라운드)는 npm 패키지 폴더에서 그대로 제공
app.use('/fonts', express.static(path.join(__dirname, 'node_modules', 'typeface-nanum-square-round')));

/* ------------------------------------------------------------------
 * API 라우터
 * ------------------------------------------------------------------ */
app.use('/api', require('./routes/auth'));            // /api/register, /api/login, /api/logout, /api/me
app.use('/api/fridges', require('./routes/fridges'));  // 냉장고·공유 멤버
app.use('/api/items', require('./routes/items'));      // 음식 CRUD (메인 리소스)
app.use('/api/shopping', require('./routes/shopping'));// 장보기 목록
app.use('/api/reports', require('./routes/reports'));  // 낭비 리포트·경고
app.use('/api/guides', require('./routes/guides'));    // 카테고리·보관법 가이드

// 정의되지 않은 /api/* 주소 → JSON 404 (HTML 404 페이지 대신)
app.use('/api', (req, res) => {
  res.status(404).json({ error: req.t('api_not_found') });
});

/* ------------------------------------------------------------------
 * [R5] 공통 500 에러 핸들러
 * 라우트에서 예상하지 못한 에러가 나면 여기로 온다.
 * 에러 상세(스택, SQL 등)는 서버 콘솔에만 남기고, 브라우저에는 일반 메시지만 보낸다.
 * (내부 구조가 공격자에게 노출되지 않게)
 * 비밀번호 같은 요청 본문은 로그에 찍지 않는다. [R7]
 * ------------------------------------------------------------------ */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(`[500] ${req.method} ${req.originalUrl}:`, err.message);
  const t = req.t || ((k) => k);
  res.status(500).json({ error: t('server_error') });
});

/* ------------------------------------------------------------------
 * 서버 시작
 * 테스트(tests/)에서는 app 만 가져다 임의 포트로 띄우기 때문에
 * "직접 실행했을 때(node server.js)" 만 listen 한다.
 * ------------------------------------------------------------------ */
if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, () => {
    console.log(`🧊 냉장고 지킴이 서버 실행 중: http://localhost:${PORT}`);
  });
}

module.exports = app;
