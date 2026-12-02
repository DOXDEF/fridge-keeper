/**
 * routes/fridges.js
 * ------------------------------------------------------------
 * 냉장고 + 공유 냉장고(멤버) 관리  [확장: 역할 기반 권한 Role-based access]
 *
 * 역할(role) 두 가지
 *   owner  : 냉장고를 만든 사람. 이름 변경·삭제·멤버 초대/내보내기 가능
 *   member : 초대받은 사람. 음식 보기·넣기·수정·먹음/버림 처리 가능
 *
 * 상태 코드 원칙
 *   404 : 내가 멤버가 아닌 냉장고 → "존재하는지조차" 알려주지 않는다
 *   403 : 멤버는 맞지만 주인 전용 작업을 시도 → "권한 없음"
 *
 *  GET    /api/fridges                       내가 속한 냉장고 목록
 *  POST   /api/fridges                       새 냉장고 만들기
 *  PUT    /api/fridges/:id                   이름 변경 (owner)
 *  DELETE /api/fridges/:id                   삭제 (owner, 남은 음식 없을 때만)
 *  GET    /api/fridges/:id/members           멤버 목록 (member 이상)
 *  POST   /api/fridges/:id/members           이메일로 초대 (owner)
 *  DELETE /api/fridges/:id/members/:userId   내보내기(owner) / 스스로 나가기(member)
 */
const express = require('express');
const db = require('../database');
const { requireAuth, getFridgeRole } = require('../middleware/auth');
const { validateFridgeName, sendValidationError, toId } = require('../lib/validators');
const { clean } = require('../lib/text');

const router = express.Router();
router.use(requireAuth); // [R9] 이 라우터의 모든 경로는 로그인 필수

/**
 * 공통: URL 의 냉장고 id 를 확인하고 내 역할을 구한다.
 * 멤버가 아니면 404 를 보내고 null 반환.
 */
function loadAccess(req, res) {
  const fridgeId = toId(req.params.id);
  const role = fridgeId ? getFridgeRole(fridgeId, req.session.userId) : null;
  if (!role) {
    res.status(404).json({ error: req.t('fridge_not_found') });
    return null;
  }
  return { fridgeId, role };
}

/* ---------------- GET /api/fridges ---------------- */
router.get('/', (req, res) => {
  // fridge_members 를 기준으로 JOIN → "내가 멤버인 냉장고" 만 나온다. [R10]
  const fridges = db.prepare(`
    SELECT f.id, f.name, f.created_at, m.role,
           u.name AS owner_name,
           (SELECT COUNT(*) FROM fridge_members WHERE fridge_id = f.id) AS member_count,
           (SELECT COUNT(*) FROM food_items WHERE fridge_id = f.id AND status = 'active') AS item_count
      FROM fridge_members m
      JOIN fridges f ON f.id = m.fridge_id
      JOIN users   u ON u.id = f.owner_id
     WHERE m.user_id = ?
     ORDER BY (m.role = 'owner') DESC, f.created_at ASC
  `).all(req.session.userId);
  res.json({ fridges });
});

/* ---------------- POST /api/fridges ---------------- */
router.post('/', (req, res) => {
  const { error, value } = validateFridgeName(req.body);
  if (error) return sendValidationError(req, res, error);

  const userId = req.session.userId; // owner_id 는 세션에서만 가져온다 [R10]
  try {
    const create = db.transaction(() => {
      const { lastInsertRowid } = db.prepare('INSERT INTO fridges (owner_id, name) VALUES (?, ?)').run(userId, value.name);
      db.prepare("INSERT INTO fridge_members (fridge_id, user_id, role) VALUES (?, ?, 'owner')").run(lastInsertRowid, userId);
      return lastInsertRowid;
    });
    const id = create();
    return res.status(201).json({ message: req.t('fridge_created', { name: value.name }), fridge: { id: Number(id), name: value.name, role: 'owner' } });
  } catch (e) {
    // UNIQUE(owner_id, name) 위반 → 같은 이름 냉장고가 이미 있음
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: req.t('fridge_name_taken'), field: 'name' });
    throw e;
  }
});

/* ---------------- PUT /api/fridges/:id ---------------- */
router.put('/:id', (req, res) => {
  const access = loadAccess(req, res);
  if (!access) return;
  if (access.role !== 'owner') return res.status(403).json({ error: req.t('owner_only') });

  const { error, value } = validateFridgeName(req.body);
  if (error) return sendValidationError(req, res, error);

  try {
    // WHERE 에 owner_id 도 넣어서 이중으로 막는다 (role 검사가 실수로 빠져도 남의 것은 안 바뀜)
    db.prepare('UPDATE fridges SET name = ? WHERE id = ? AND owner_id = ?').run(value.name, access.fridgeId, req.session.userId);
    return res.json({ message: req.t('fridge_renamed', { name: value.name }) });
  } catch (e) {
    if (e.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: req.t('fridge_name_taken'), field: 'name' });
    throw e;
  }
});

/* ---------------- DELETE /api/fridges/:id ---------------- */
router.delete('/:id', (req, res) => {
  const access = loadAccess(req, res);
  if (!access) return;
  if (access.role !== 'owner') return res.status(403).json({ error: req.t('owner_only') });

  // 아직 먹지도 버리지도 않은 음식이 있으면 실수로 지우지 않도록 409
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM food_items WHERE fridge_id = ? AND status = 'active'").get(access.fridgeId);
  if (n > 0) return res.status(409).json({ error: req.t('fridge_has_items', { count: n }) });

  // ON DELETE CASCADE 로 멤버십·지난 기록도 함께 삭제된다
  db.prepare('DELETE FROM fridges WHERE id = ? AND owner_id = ?').run(access.fridgeId, req.session.userId);
  return res.json({ message: req.t('fridge_deleted') });
});

/* ---------------- GET /api/fridges/:id/members ---------------- */
router.get('/:id/members', (req, res) => {
  const access = loadAccess(req, res);
  if (!access) return;
  const members = db.prepare(`
    SELECT u.id, u.name, u.email, m.role, m.joined_at
      FROM fridge_members m JOIN users u ON u.id = m.user_id
     WHERE m.fridge_id = ?
     ORDER BY (m.role = 'owner') DESC, m.joined_at ASC
  `).all(access.fridgeId);
  res.json({ role: access.role, members });
});

/* ---------------- POST /api/fridges/:id/members ---------------- */
router.post('/:id/members', (req, res) => {
  const access = loadAccess(req, res);
  if (!access) return;
  if (access.role !== 'owner') return res.status(403).json({ error: req.t('owner_only') });

  const email = clean(req.body?.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ error: req.t('email_invalid'), field: 'email' });

  const user = db.prepare('SELECT id, name FROM users WHERE email = ?').get(email);
  if (!user) return res.status(404).json({ error: req.t('member_user_not_found'), field: 'email' });

  try {
    db.prepare("INSERT INTO fridge_members (fridge_id, user_id, role) VALUES (?, ?, 'member')").run(access.fridgeId, user.id);
  } catch (e) {
    // PRIMARY KEY(fridge_id, user_id) 중복 → 이미 멤버 (자기 자신 초대 포함)
    if (e.code === 'SQLITE_CONSTRAINT_PRIMARYKEY' || e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: req.t('already_member'), field: 'email' });
    }
    throw e;
  }
  return res.status(201).json({ message: req.t('member_added', { name: user.name }) });
});

/* ---------------- DELETE /api/fridges/:id/members/:userId ---------------- */
router.delete('/:id/members/:userId', (req, res) => {
  const access = loadAccess(req, res);
  if (!access) return;
  const targetId = toId(req.params.userId);
  const me = req.session.userId;
  const isSelf = targetId === me;

  // 남을 내보내는 건 주인만, 자기 자신은 누구나(=나가기)
  if (!isSelf && access.role !== 'owner') return res.status(403).json({ error: req.t('owner_only') });

  const target = targetId && db.prepare(`
    SELECT u.name, m.role FROM fridge_members m JOIN users u ON u.id = m.user_id
     WHERE m.fridge_id = ? AND m.user_id = ?`).get(access.fridgeId, targetId);
  if (!target) return res.status(404).json({ error: req.t('member_not_found') });

  // 주인이 빠지면 냉장고에 주인이 없어지므로 막는다
  if (target.role === 'owner') return res.status(400).json({ error: req.t('owner_cannot_leave') });

  db.prepare('DELETE FROM fridge_members WHERE fridge_id = ? AND user_id = ?').run(access.fridgeId, targetId);
  if (isSelf) {
    const fridge = db.prepare('SELECT name FROM fridges WHERE id = ?').get(access.fridgeId);
    return res.json({ message: req.t('left_fridge', { name: fridge.name }) });
  }
  return res.json({ message: req.t('member_removed', { name: target.name }) });
});

module.exports = router;
