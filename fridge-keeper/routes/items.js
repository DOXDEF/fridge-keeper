/**
 * routes/items.js
 * ------------------------------------------------------------
 * [R4] 메인 리소스 "냉장고 속 음식(food_items)" 의 전체 CRUD + 부가 동작
 *
 *  GET    /api/items               목록 (검색·필터·정렬·페이지네이션)   200
 *  GET    /api/items/:id           상세                                  200 / 404
 *  POST   /api/items               추가                                  201 / 400 / 404
 *  PUT    /api/items/:id           수정                                  200 / 400 / 404
 *  PATCH  /api/items/:id/status    먹음·버림·되돌리기                    200 / 400 / 404 / 409
 *  PATCH  /api/items/:id/consume   수량 -1 (0 이 되면 자동으로 '먹음')   200 / 400 / 404 / 409
 *  DELETE /api/items/:id           삭제 (넣은 사람 또는 냉장고 주인)     200 / 403 / 404
 *
 * [R10] 인가 규칙
 *  - 모든 조회는 fridge_members 와 JOIN 해서 "내가 멤버인 냉장고의 음식" 만 보인다.
 *    → 남의 음식 ID 를 URL 에 넣어도 JOIN 결과가 없으므로 404.
 *  - owner_id(넣은 사람)는 항상 req.session.userId 로 채운다. body 의 값은 무시.
 */
const express = require('express');
const db = require('../database');
const { requireAuth, getFridgeRole } = require('../middleware/auth');
const { validateItem, sendValidationError, toId } = require('../lib/validators');
const { CATEGORY_KEYS, ZONE_KEYS } = require('../lib/catalog');
const { today, daysLeft } = require('../lib/dates');
const { clean } = require('../lib/text');

const router = express.Router();
router.use(requireAuth); // [R9]

/**
 * 모든 음식 조회의 공통 SELECT.
 * 첫 번째 JOIN 이 권한 검사 역할을 한다:
 *   JOIN fridge_members m ON m.fridge_id = i.fridge_id AND m.user_id = ?(세션 userId)
 * → 멤버가 아닌 냉장고의 음식 행은 결과에서 아예 빠진다.
 */
const BASE_SELECT = `
  SELECT i.*, m.role AS my_role, f.name AS fridge_name, u.name AS added_by,
         sm.title_ko, sm.title_en, sm.how_ko, sm.how_en,
         sm.days AS method_days, sm.recommended AS method_recommended
    FROM food_items i
    JOIN fridge_members m ON m.fridge_id = i.fridge_id AND m.user_id = ?
    JOIN fridges f        ON f.id = i.fridge_id
    JOIN users u          ON u.id = i.owner_id
    LEFT JOIN storage_methods sm ON sm.id = i.method_id`;

/**
 * 수정·삭제 SQL 에 붙이는 "이중 안전장치".
 * loadItem() 으로 이미 권한을 확인했지만, UPDATE/DELETE 문 자체에도
 * "세션 사용자가 멤버인 냉장고" 조건을 넣어서, 혹시 검사 코드를 빠뜨려도
 * 남의 데이터는 절대 바뀌지 않게 한다. [R10]
 */
const MEMBER_GUARD = 'AND fridge_id IN (SELECT fridge_id FROM fridge_members WHERE user_id = ?)';

/** DB 행 → API 응답 형태. 남은 일수(days_left)와 권한 플래그를 계산해서 붙인다 */
function serialize(row, req) {
  const en = req.lang === 'en';
  const me = req.session.userId;
  return {
    id: row.id,
    fridge_id: row.fridge_id,
    fridge_name: row.fridge_name,
    name: row.name,
    category: row.category,
    zone: row.zone,
    quantity: row.quantity,
    initial_quantity: row.initial_quantity,
    unit: row.unit,
    purchased_at: row.purchased_at,
    expires_at: row.expires_at,
    days_left: daysLeft(row.expires_at), // 음수 = 지남, 0 = 오늘까지
    method: row.method_id
      ? {
        id: row.method_id,
        title: en ? row.title_en : row.title_ko,
        how: en ? row.how_en : row.how_ko,
        days: row.method_days,
        recommended: row.method_recommended === 1,
      }
      : null,
    memo: row.memo,
    status: row.status,
    finished_at: row.finished_at,
    added_by: row.added_by,
    is_mine: row.owner_id === me,
    can_delete: row.owner_id === me || row.my_role === 'owner',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** 내가 접근할 수 있는 음식 하나 조회 (없거나 권한 없으면 undefined) */
function findAccessibleItem(itemId, userId) {
  return db.prepare(`${BASE_SELECT} WHERE i.id = ?`).get(userId, itemId);
}

/** 공통: URL 의 :id 로 음식을 찾고, 없으면 404 응답 후 null 반환 */
function loadItem(req, res) {
  const id = toId(req.params.id);
  const row = id ? findAccessibleItem(id, req.session.userId) : null;
  if (!row) {
    res.status(404).json({ error: req.t('item_not_found') });
    return null;
  }
  return row;
}

// 정렬 옵션은 "허용 목록(whitelist)" 에서만 고른다.
// ORDER BY 에는 ? 자리표시자를 쓸 수 없기 때문에, 사용자 입력을 SQL 에 넣지 않고
// 미리 정해 둔 SQL 조각 중 하나를 선택하는 방식으로 SQL 인젝션을 막는다. [R3]
const SORTS = {
  expires: 'i.expires_at ASC, i.id ASC',
  name: 'i.name COLLATE NOCASE ASC, i.id ASC',
  recent: 'i.created_at DESC, i.id DESC',
  finished: 'i.finished_at DESC, i.id DESC',
};

/* ------------------------------------------------------------------
 * GET /api/items?fridge=1&status=active&q=우유&category=dairy&zone=door&sort=expires&page=1&limit=10
 * [확장] 검색 + 필터 + 페이지네이션
 * ------------------------------------------------------------------ */
router.get('/', (req, res) => {
  const where = [];
  const params = [req.session.userId]; // BASE_SELECT 의 첫 번째 ? (멤버십 JOIN)

  // 냉장고 필터 (멤버십 JOIN 이 이미 있으므로 남의 냉장고 id 를 넣어도 결과가 비어 있을 뿐)
  const fridgeId = toId(req.query.fridge);
  if (fridgeId) { where.push('i.fridge_id = ?'); params.push(fridgeId); }

  // 상태 필터: 기본은 냉장고에 있는 것(active). 'all' 이면 전체.
  const status = clean(req.query.status) || 'active';
  if (!['active', 'eaten', 'discarded', 'finished', 'all'].includes(status)) {
    return res.status(400).json({ error: req.t('status_invalid') });
  }
  if (status === 'finished') where.push("i.status IN ('eaten','discarded')");
  else if (status !== 'all') { where.push('i.status = ?'); params.push(status); }

  const category = clean(req.query.category);
  if (category) {
    if (!CATEGORY_KEYS.includes(category)) return res.status(400).json({ error: req.t('category_invalid') });
    where.push('i.category = ?'); params.push(category);
  }

  const zone = clean(req.query.zone);
  if (zone) {
    if (!ZONE_KEYS.includes(zone)) return res.status(400).json({ error: req.t('zone_invalid') });
    where.push('i.zone = ?'); params.push(zone);
  }

  // 검색어: LIKE 패턴의 특수문자(%, _)를 이스케이프해서 "글자 그대로" 검색되게 한다.
  // 검색어 자체도 ? 로 전달 → 사용자가 ' OR 1=1 -- 를 입력해도 그냥 문자열로 취급된다.
  const q = clean(req.query.q).slice(0, 40);
  if (q) {
    const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push("(i.name LIKE ? ESCAPE '\\' OR i.memo LIKE ? ESCAPE '\\')");
    params.push(pattern, pattern);
  }

  const sort = SORTS[req.query.sort] ? req.query.sort : 'expires';

  // 페이지네이션: page 는 1 이상 정수, limit 은 1~100 (기본 10)
  const page = req.query.page === undefined ? 1 : Number(req.query.page);
  const limit = req.query.limit === undefined ? 10 : Number(req.query.limit);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    return res.status(400).json({ error: req.t('page_invalid') });
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  // 전체 개수 (총 페이지 수 계산용) — 같은 WHERE, 같은 params
  const { total } = db.prepare(`
    SELECT COUNT(*) AS total FROM food_items i
      JOIN fridge_members m ON m.fridge_id = i.fridge_id AND m.user_id = ?
    ${whereSql}`).get(...params);

  // 현재 페이지의 데이터. LIMIT/OFFSET 도 ? 로 전달.
  const rows = db.prepare(`${BASE_SELECT} ${whereSql} ORDER BY ${SORTS[sort]} LIMIT ? OFFSET ?`)
    .all(...params, limit, (page - 1) * limit);

  res.json({
    items: rows.map((r) => serialize(r, req)),
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});

/* ---------------- GET /api/items/:id ---------------- */
router.get('/:id', (req, res) => {
  const row = loadItem(req, res);
  if (!row) return;
  res.json({ item: serialize(row, req) });
});

/* ---------------- POST /api/items ---------------- */
router.post('/', (req, res) => {
  const { error, value } = validateItem(req.body);
  if (error) return sendValidationError(req, res, error);

  // 넣을 냉장고가 "내가 멤버인 냉장고" 인지 확인. 아니면 404. [R10]
  const fridgeId = toId(req.body?.fridge_id);
  if (!fridgeId || !getFridgeRole(fridgeId, req.session.userId)) {
    return res.status(404).json({ error: req.t('fridge_not_found'), field: 'fridge_id' });
  }

  const { lastInsertRowid } = db.prepare(`
    INSERT INTO food_items
      (fridge_id, owner_id, name, name_key, category, zone, quantity, initial_quantity, unit,
       purchased_at, expires_at, method_id, memo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    fridgeId,
    req.session.userId, // ← owner_id 는 세션에서. 브라우저가 owner_id 를 보내도 사용하지 않는다.
    value.name, value.name_key, value.category, value.zone,
    value.quantity, value.quantity, value.unit,
    value.purchased_at, value.expires_at, value.method_id, value.memo,
  );

  const item = serialize(findAccessibleItem(lastInsertRowid, req.session.userId), req);
  return res.status(201).json({ message: req.t('item_added', { name: item.name }), item });
});

/* ---------------- PUT /api/items/:id ---------------- */
router.put('/:id', (req, res) => {
  const row = loadItem(req, res);
  if (!row) return;

  const { error, value } = validateItem(req.body);
  if (error) return sendValidationError(req, res, error);

  // 다른 냉장고로 옮기는 경우: 옮길 냉장고에도 내가 멤버여야 한다
  let fridgeId = row.fridge_id;
  if (req.body?.fridge_id !== undefined) {
    fridgeId = toId(req.body.fridge_id);
    if (!fridgeId || !getFridgeRole(fridgeId, req.session.userId)) {
      return res.status(404).json({ error: req.t('fridge_not_found'), field: 'fridge_id' });
    }
  }

  // initial_quantity 는 "처음 산 양" 이므로 수량을 늘려 수정했을 때만 함께 늘린다
  db.prepare(`
    UPDATE food_items
       SET fridge_id = ?, name = ?, name_key = ?, category = ?, zone = ?,
           quantity = ?, initial_quantity = MAX(initial_quantity, ?), unit = ?,
           purchased_at = ?, expires_at = ?, method_id = ?, memo = ?,
           updated_at = datetime('now','localtime')
     WHERE id = ? ${MEMBER_GUARD}
  `).run(
    fridgeId, value.name, value.name_key, value.category, value.zone,
    value.quantity, value.quantity, value.unit,
    value.purchased_at, value.expires_at, value.method_id, value.memo, row.id, req.session.userId,
  );

  const item = serialize(findAccessibleItem(row.id, req.session.userId), req);
  return res.json({ message: req.t('item_updated', { name: item.name }), item });
});

/* ------------------------------------------------------------------
 * PATCH /api/items/:id/status   body: { status: 'eaten' | 'discarded' | 'active' }
 *  - eaten/discarded : 냉장고에서 빼고 finished_at 기록 → 낭비 리포트의 재료
 *  - active          : 실수로 누른 경우 되돌리기
 * ------------------------------------------------------------------ */
router.patch('/:id/status', (req, res) => {
  const row = loadItem(req, res);
  if (!row) return;

  const status = clean(req.body?.status);
  if (!['eaten', 'discarded', 'active'].includes(status)) {
    return res.status(400).json({ error: req.t('status_invalid'), field: 'status' });
  }
  // 이미 먹음/버림 처리된 음식을 또 처리하면 통계가 왜곡되므로 409 Conflict
  if (status !== 'active' && row.status !== 'active') {
    return res.status(409).json({ error: req.t('already_finished') });
  }

  if (status === 'active') {
    // 되돌릴 때 수량이 0 이면(수량 -1 로 다 먹은 경우) 1 로 복구
    db.prepare(`UPDATE food_items SET status = 'active', finished_at = NULL,
                quantity = CASE WHEN quantity <= 0 THEN 1 ELSE quantity END,
                updated_at = datetime('now','localtime') WHERE id = ? ${MEMBER_GUARD}`).run(row.id, req.session.userId);
  } else {
    db.prepare(`UPDATE food_items SET status = ?, finished_at = ?, updated_at = datetime('now','localtime')
                WHERE id = ? ${MEMBER_GUARD}`).run(status, today(), row.id, req.session.userId);
  }

  const messageKey = { eaten: 'item_eaten', discarded: 'item_discarded', active: 'item_restored' }[status];
  const item = serialize(findAccessibleItem(row.id, req.session.userId), req);
  return res.json({ message: req.t(messageKey, { name: item.name }), item });
});

/* ------------------------------------------------------------------
 * PATCH /api/items/:id/consume   body: { amount?: 1 }
 *  수량을 줄이고, 0 이하가 되면 자동으로 '먹음' 처리.
 * ------------------------------------------------------------------ */
router.patch('/:id/consume', (req, res) => {
  const row = loadItem(req, res);
  if (!row) return;
  if (row.status !== 'active') return res.status(409).json({ error: req.t('already_finished') });

  const amount = req.body?.amount === undefined ? 1 : Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 9999) {
    return res.status(400).json({ error: req.t('amount_invalid'), field: 'amount' });
  }

  const left = Math.round((row.quantity - amount) * 100) / 100;
  const unit = row.unit;

  if (left <= 0) {
    db.prepare(`UPDATE food_items SET quantity = 0, status = 'eaten', finished_at = ?,
                updated_at = datetime('now','localtime') WHERE id = ? ${MEMBER_GUARD}`).run(today(), row.id, req.session.userId);
    const item = serialize(findAccessibleItem(row.id, req.session.userId), req);
    return res.json({ message: req.t('item_consumed_all', { name: row.name }), item });
  }

  db.prepare(`UPDATE food_items SET quantity = ?, updated_at = datetime('now','localtime')
              WHERE id = ? ${MEMBER_GUARD}`).run(left, row.id, req.session.userId);
  const item = serialize(findAccessibleItem(row.id, req.session.userId), req);
  return res.json({ message: req.t('item_consumed', { name: row.name, amount, left, unit }), item });
});

/* ---------------- DELETE /api/items/:id ---------------- */
router.delete('/:id', (req, res) => {
  const row = loadItem(req, res);
  if (!row) return;

  // 공유 냉장고: 멤버는 "자기가 넣은 음식" 만 삭제 가능, 주인은 전부 가능 → 아니면 403
  const canDelete = row.owner_id === req.session.userId || row.my_role === 'owner';
  if (!canDelete) return res.status(403).json({ error: req.t('delete_forbidden') });

  db.prepare(`DELETE FROM food_items WHERE id = ? ${MEMBER_GUARD}`).run(row.id, req.session.userId);
  return res.json({ message: req.t('item_deleted', { name: row.name }) });
});

module.exports = router;
