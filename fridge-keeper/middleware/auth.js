/**
 * middleware/auth.js
 * ------------------------------------------------------------
 * [R9]  인증(Authentication): "로그인했는가?"
 * [R10] 인가(Authorization)  : "이 데이터에 접근할 권한이 있는가?"
 */
const db = require('../database');

/**
 * requireAuth 미들웨어 [R9]
 * 로그인 시 세션에 저장한 userId 가 없으면 401 로 즉시 응답하고
 * 뒤의 라우트 핸들러는 실행되지 않는다.
 *
 *   router.use(requireAuth)  처럼 라우터 전체에 걸어서
 *   "깜빡하고 보호 안 한 라우트" 가 생기지 않게 한다.
 */
function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({ error: req.t('auth_required') });
  }
  next();
}

/**
 * 공유 냉장고 접근 권한 조회 [R10]
 *
 * userId 는 반드시 req.session.userId (서버가 로그인 때 저장한 값) 를 넘긴다.
 * 브라우저가 보낸 body/query 의 사용자 ID 는 절대 신뢰하지 않는다.
 *
 * @returns 'owner' | 'member' | null(멤버 아님)
 */
function getFridgeRole(fridgeId, userId) {
  const row = db
    .prepare('SELECT role FROM fridge_members WHERE fridge_id = ? AND user_id = ?')
    .get(fridgeId, userId);
  return row ? row.role : null;
}

module.exports = { requireAuth, getFridgeRole };
