/**
 * routes/shopping.js
 * ------------------------------------------------------------
 * 개인 장보기 목록 (owner_id = 세션 userId 인 항목만) [R10]
 *
 *  GET    /api/shopping                  내 장보기 목록 (+ 낭비 경고 표시)
 *  POST   /api/shopping                  직접 추가
 *  POST   /api/shopping/from-item/:id    냉장고 음식에서 "다시 사기"
 *  PUT    /api/shopping/:id              수정 / 체크 토글
 *  DELETE /api/shopping/checked          체크한 항목 한꺼번에 정리
 *  DELETE /api/shopping/:id              삭제
 *
 * 연동 포인트
 *  - 다 먹었거나 버린 음식에서 "다시 사기" 버튼 → 이 목록으로 바로 추가
 *  - 장 본 뒤 "냉장고에 넣기" → 프론트에서 음식 추가 폼을 미리 채워 열고,
 *    음식 추가가 성공하면 이 항목을 삭제한다.
 *  - 최근 자주 버린 음식이 장보기 목록에 있으면 경고 배지를 붙인다.
 */
const express = require('express');
const db = require('../database');
const { requireAuth } = require('../middleware/auth');
const { validateShopping, sendValidationError, toId } = require('../lib/validators');
const { getWarnings } = require('../lib/waste');

const router = express.Router();
router.use(requireAuth); // [R9]

/** 아직 체크 안 한 같은 이름의 항목이 있는지 (중복 추가 방지 → 409) */
function findDuplicate(userId, nameKeyValue, exceptId = 0) {
  return db.prepare(`SELECT id FROM shopping_items
                      WHERE owner_id = ? AND name_key = ? AND is_checked = 0 AND id != ?`)
    .get(userId, nameKeyValue, exceptId);
}

/* ---------------- GET /api/shopping ---------------- */
router.get('/', (req, res) => {
  const userId = req.session.userId;
  const rows = db.prepare(`SELECT id, name, name_key, quantity, unit, category, is_checked, created_at
                             FROM shopping_items WHERE owner_id = ?
                            ORDER BY is_checked ASC, created_at DESC, id DESC`).all(userId);

  // 낭비 경고를 name_key 로 찾기 쉽게 Map 으로 만든다
  const warnings = new Map(getWarnings(userId, req.lang).map((w) => [w.name_key, w]));
  const items = rows.map((r) => ({
    id: r.id, name: r.name, quantity: r.quantity, unit: r.unit, category: r.category,
    is_checked: r.is_checked === 1, created_at: r.created_at,
    warning: warnings.get(r.name_key) || null,
  }));
  res.json({ items });
});

/* ---------------- POST /api/shopping ---------------- */
router.post('/', (req, res) => {
  const { error, value } = validateShopping(req.body);
  if (error) return sendValidationError(req, res, error);
  const userId = req.session.userId;

  if (findDuplicate(userId, value.name_key)) {
    return res.status(409).json({ error: req.t('shopping_duplicate', { name: value.name }), field: 'name' });
  }
  const { lastInsertRowid } = db.prepare(`INSERT INTO shopping_items (owner_id, name, name_key, quantity, unit, category)
                                          VALUES (?, ?, ?, ?, ?, ?)`)
    .run(userId, value.name, value.name_key, value.quantity, value.unit, value.category);
  return res.status(201).json({ message: req.t('shopping_added', { name: value.name }), id: Number(lastInsertRowid) });
});

/* ---------------- POST /api/shopping/from-item/:id ---------------- */
router.post('/from-item/:id', (req, res) => {
  const userId = req.session.userId;
  const itemId = toId(req.params.id);
  // 내가 멤버인 냉장고의 음식인지 확인 (공유 냉장고의 룸메이트 음식도 "다시 사기" 가능)
  const item = itemId && db.prepare(`
    SELECT i.name, i.name_key, i.initial_quantity, i.unit, i.category
      FROM food_items i
      JOIN fridge_members m ON m.fridge_id = i.fridge_id AND m.user_id = ?
     WHERE i.id = ?`).get(userId, itemId);
  if (!item) return res.status(404).json({ error: req.t('item_not_found') });

  if (findDuplicate(userId, item.name_key)) {
    return res.status(409).json({ error: req.t('shopping_duplicate', { name: item.name }) });
  }
  db.prepare(`INSERT INTO shopping_items (owner_id, name, name_key, quantity, unit, category)
              VALUES (?, ?, ?, ?, ?, ?)`)
    .run(userId, item.name, item.name_key, item.initial_quantity, item.unit, item.category);
  return res.status(201).json({ message: req.t('shopping_added', { name: item.name }) });
});

/* ---------------- PUT /api/shopping/:id ---------------- */
router.put('/:id', (req, res) => {
  const userId = req.session.userId;
  const id = toId(req.params.id);
  const current = id && db.prepare('SELECT * FROM shopping_items WHERE id = ? AND owner_id = ?').get(id, userId);
  if (!current) return res.status(404).json({ error: req.t('shopping_not_found') });

  // 체크만 바꾸는 요청({ is_checked: true }) 도 받을 수 있도록 기존 값과 합친다
  const merged = { name: current.name, quantity: current.quantity, unit: current.unit, category: current.category, ...req.body };
  const { error, value } = validateShopping(merged);
  if (error) return sendValidationError(req, res, error);
  const isChecked = merged.is_checked === undefined ? current.is_checked : (merged.is_checked ? 1 : 0);

  if (!isChecked && findDuplicate(userId, value.name_key, id)) {
    return res.status(409).json({ error: req.t('shopping_duplicate', { name: value.name }), field: 'name' });
  }
  db.prepare(`UPDATE shopping_items SET name = ?, name_key = ?, quantity = ?, unit = ?, category = ?, is_checked = ?
               WHERE id = ? AND owner_id = ?`)
    .run(value.name, value.name_key, value.quantity, value.unit, value.category, isChecked, id, userId);
  return res.json({ message: req.t('shopping_updated') });
});

/* ---------------- DELETE /api/shopping/checked ---------------- */
// 주의: '/:id' 보다 먼저 선언해야 "checked" 가 :id 로 해석되지 않는다.
router.delete('/checked', (req, res) => {
  const { changes } = db.prepare('DELETE FROM shopping_items WHERE owner_id = ? AND is_checked = 1').run(req.session.userId);
  return res.json({ message: req.t('shopping_cleared', { count: changes }) });
});

/* ---------------- DELETE /api/shopping/:id ---------------- */
router.delete('/:id', (req, res) => {
  const id = toId(req.params.id);
  // WHERE owner_id = ? 로 내 항목만 삭제. 남의 항목이면 changes 가 0 → 404
  const { changes } = id
    ? db.prepare('DELETE FROM shopping_items WHERE id = ? AND owner_id = ?').run(id, req.session.userId)
    : { changes: 0 };
  if (!changes) return res.status(404).json({ error: req.t('shopping_not_found') });
  return res.json({ message: req.t('shopping_deleted') });
});

module.exports = router;
