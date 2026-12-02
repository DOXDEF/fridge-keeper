/**
 * routes/auth.js
 * ------------------------------------------------------------
 * 회원가입 / 로그인 / 로그아웃 / 내 정보
 *
 *  POST /api/register   [R6][R7]  회원가입 (+ 자동 로그인, "내 냉장고" 자동 생성)
 *  POST /api/login      [R8]      로그인 (세션 재발급)
 *  POST /api/logout     [R8]      로그아웃 (세션 파기)
 *  GET  /api/me         [R9]      현재 로그인한 사용자
 */
const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../database');
const { requireAuth } = require('../middleware/auth');
const { validateRegister, sendValidationError } = require('../lib/validators');
const { clean } = require('../lib/text');

const router = express.Router();

/**
 * [R7] bcrypt cost(salt rounds).
 * 가이드라인 최소값은 10. 12 로 하면 해시 1번에 약 0.2~0.3초 → 무차별 대입 공격이
 * 훨씬 느려진다. (값이 1 오를 때마다 계산 시간이 2배)
 */
const BCRYPT_COST = 12;

/**
 * 존재하지 않는 이메일로 로그인 시도할 때 비교용으로 쓰는 "가짜 해시".
 * → 이메일이 없을 때도 bcrypt.compare 를 똑같이 실행해서 응답 시간을 비슷하게 만든다.
 *   (응답 속도 차이로 "가입된 이메일인지" 알아내는 타이밍 공격 방지)
 */
const DUMMY_HASH = bcrypt.hashSync('this-is-not-a-real-password', BCRYPT_COST);

/** 응답에 넣을 사용자 정보 (password_hash 는 절대 내보내지 않는다) */
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });

/**
 * req.session.regenerate 를 Promise 로 감싼 함수.
 * [R8] 로그인 성공 시 "새 세션 ID" 를 발급해서 세션 고정(Session Fixation) 공격을 막는다.
 *      공격자가 미리 심어 둔 세션 ID 가 로그인 후에도 유효하면 그 세션을 가로챌 수 있기 때문.
 */
function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });
}
function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((err) => (err ? reject(err) : resolve()));
  });
}

/* ------------------------------------------------------------------
 * POST /api/register
 * ------------------------------------------------------------------ */
router.post('/register', async (req, res, next) => {
  try {
    // 1) [R6] 모든 필드 서버 측 검증 → 실패 시 400
    const { error, value } = validateRegister(req.body);
    if (error) return sendValidationError(req, res, error);

    // 2) [R6] 중복 이메일 → 409 Conflict
    //    [R3] 사용자 입력은 항상 ? 자리표시자로 전달 (문자열 이어붙이기 금지)
    const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(value.email);
    if (exists) return res.status(409).json({ error: req.t('email_taken'), field: 'email' });

    // 3) [R7] 비밀번호는 bcrypt 해시로만 저장
    const passwordHash = await bcrypt.hash(value.password, BCRYPT_COST);

    // 4) 사용자 + 기본 냉장고 + 소유자 멤버십을 "한 트랜잭션"으로 생성
    //    (중간에 실패하면 셋 다 취소되어 냉장고 없는 사용자가 생기지 않는다)
    const createUser = db.transaction(() => {
      const { lastInsertRowid: userId } = db
        .prepare('INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)')
        .run(value.email, passwordHash, value.name);
      const { lastInsertRowid: fridgeId } = db
        .prepare('INSERT INTO fridges (owner_id, name) VALUES (?, ?)')
        .run(userId, req.t('default_fridge_name'));
      db.prepare("INSERT INTO fridge_members (fridge_id, user_id, role) VALUES (?, ?, 'owner')")
        .run(fridgeId, userId);
      return userId;
    });

    let userId;
    try {
      userId = createUser();
    } catch (e) {
      // 동시에 같은 이메일로 가입한 경우 UNIQUE 제약에 걸릴 수 있다 → 역시 409
      if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return res.status(409).json({ error: req.t('email_taken'), field: 'email' });
      }
      throw e;
    }

    // 5) 가입 직후 바로 사용할 수 있도록 자동 로그인 (로그인과 똑같이 세션 재발급)
    await regenerateSession(req);
    req.session.userId = Number(userId);
    await saveSession(req);

    const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(userId);
    // 201 Created: 새 리소스(사용자)가 만들어졌다
    return res.status(201).json({ message: req.t('registered', { name: user.name }), user: publicUser(user) });
  } catch (err) {
    next(err); // server.js 의 공통 에러 핸들러 → 500
  }
});

/* ------------------------------------------------------------------
 * POST /api/login
 * ------------------------------------------------------------------ */
router.post('/login', async (req, res, next) => {
  try {
    const email = clean(req.body?.email).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    // 빈 값은 400 (형식 오류). 이메일/비밀번호가 "틀린" 경우는 아래에서 401.
    if (!email || !password) return res.status(400).json({ error: req.t('login_failed') });

    const user = db.prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?').get(email);

    // [R8] 사용자가 없어도 가짜 해시와 비교 → 응답 시간 동일하게
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

    // [R8] "이메일 없음" 과 "비밀번호 틀림" 을 같은 메시지로 응답
    //      → 공격자가 어떤 이메일이 가입돼 있는지 알아낼 수 없다.
    if (!user || !ok) return res.status(401).json({ error: req.t('login_failed') });

    // [R8] 세션 재발급 후 userId 저장
    await regenerateSession(req);
    req.session.userId = user.id;
    await saveSession(req);

    return res.status(200).json({ message: req.t('logged_in', { name: user.name }), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

/* ------------------------------------------------------------------
 * POST /api/logout
 * ------------------------------------------------------------------ */
router.post('/logout', requireAuth, (req, res, next) => {
  const message = req.t('logged_out');
  // [R8] 서버 쪽 세션 저장소에서 세션을 완전히 삭제한다.
  //      → 브라우저가 예전 쿠키를 다시 보내도 해당 세션이 없으므로 401 이 된다.
  req.session.destroy((err) => {
    if (err) return next(err);
    // 브라우저에 남은 쿠키도 지운다 (이름은 server.js 의 session name 과 같아야 함)
    res.clearCookie('fk.sid', { httpOnly: true, sameSite: 'lax' });
    return res.status(200).json({ message });
  });
});

/* ------------------------------------------------------------------
 * GET /api/me
 * ------------------------------------------------------------------ */
router.get('/me', requireAuth, (req, res) => {
  const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(req.session.userId);
  // 세션은 있는데 사용자가 DB 에 없는 경우(예: DB 초기화) → 로그인 다시 하도록 401
  if (!user) return res.status(401).json({ error: req.t('auth_required') });
  return res.json({ user: publicUser(user) });
});

module.exports = router;
