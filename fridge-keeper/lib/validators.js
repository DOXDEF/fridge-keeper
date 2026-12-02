/**
 * lib/validators.js
 * ------------------------------------------------------------
 * [R6] 서버 측 입력 검증.
 *
 * 프론트엔드에도 required 같은 검사가 있지만, 브라우저 검사는 개발자 도구나
 * fetch() 직접 호출로 얼마든지 우회할 수 있다. 그래서 "모든 필드"를
 * 서버에서 다시 검사하고, 문제가 있으면 400 과 이유를 돌려준다.
 *
 * 각 함수는 { error, value } 를 반환한다.
 *   - error 가 있으면: { field, key, params } → 라우트에서 400 + req.t(key) 로 응답
 *   - error 가 없으면: value 에 정리된(공백 제거, 기본값 채운) 데이터
 */
const db = require('../database');
const { CATEGORIES, CATEGORY_KEYS, ZONES, ZONE_KEYS } = require('./catalog');
const { clean, nameKey } = require('./text');
const { today, isValidDateStr, addDays } = require('./dates');
const { matchGuide } = require('./guides');

// 길이 제한을 상수로 모아 두면 프론트엔드·README 와 맞추기 쉽다.
const LIMITS = {
  userName: 30,
  email: 100,
  passwordMin: 8,
  passwordMax: 72, // bcrypt 는 72바이트까지만 해시에 반영하므로 그 이상은 막는다
  fridgeName: 20,
  foodName: 40,
  unit: 10,
  memo: 200,
  quantityMax: 9999,
};

// 아주 엄격하진 않지만 실수로 잘못 입력한 이메일은 걸러내는 정규식
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const fail = (field, key, params) => ({ error: { field, key, params } });

/* ---------------- 회원가입 ---------------- */
function validateRegister(body = {}) {
  const name = clean(body.name);
  const email = clean(body.email).toLowerCase(); // 대소문자만 다른 이메일 중복 가입 방지
  const password = typeof body.password === 'string' ? body.password : ''; // 비밀번호는 trim 하지 않는다

  if (!name) return fail('name', 'name_required');
  if (name.length > LIMITS.userName) return fail('name', 'name_too_long', { max: LIMITS.userName });
  if (!EMAIL_RE.test(email) || email.length > LIMITS.email) return fail('email', 'email_invalid');
  if (password.length < LIMITS.passwordMin || Buffer.byteLength(password) > LIMITS.passwordMax) {
    return fail('password', 'password_length', { min: LIMITS.passwordMin, max: LIMITS.passwordMax });
  }
  return { value: { name, email, password } };
}

/* ---------------- 냉장고 이름 ---------------- */
function validateFridgeName(body = {}) {
  const name = clean(body.name);
  if (!name) return fail('name', 'fridge_name_required');
  if (name.length > LIMITS.fridgeName) return fail('name', 'fridge_name_too_long', { max: LIMITS.fridgeName });
  return { value: { name } };
}

/**
 * 유통기한 "기본값 제안" 계산.
 *  1순위: 채소·과일 보관 방법(method)을 골랐으면 그 방법의 기한
 *  2순위: 카테고리 + 보관 위치의 온도 그룹(냉장/냉동/실온) 기본 기한
 *  둘 다 없으면 null (사용자가 직접 입력해야 함)
 */
function suggestExpiry({ category, zone, purchasedAt, method }) {
  if (method) return addDays(purchasedAt, method.days);
  const temp = ZONES[zone]?.temp;
  const days = CATEGORIES[category]?.days?.[temp];
  return days ? addDays(purchasedAt, days) : null;
}

/* ---------------- 음식 (생성·수정 공통) ---------------- */
function validateItem(body = {}) {
  const name = clean(body.name);
  if (!name) return fail('name', 'food_name_required');
  if (name.length > LIMITS.foodName) return fail('name', 'food_name_too_long', { max: LIMITS.foodName });

  const category = clean(body.category) || 'etc';
  if (!CATEGORY_KEYS.includes(category)) return fail('category', 'category_invalid');

  // 보관 위치를 안 보냈으면 카테고리의 기본 위치 사용 (예: 채소 → 채소칸)
  const zone = clean(body.zone) || CATEGORIES[category].defaultZone;
  if (!ZONE_KEYS.includes(zone)) return fail('zone', 'zone_invalid');

  // 수량: 숫자 문자열("2")도 허용, 소수점 둘째 자리까지
  const rawQty = body.quantity === undefined || body.quantity === '' ? 1 : Number(body.quantity);
  if (!Number.isFinite(rawQty) || rawQty <= 0 || rawQty > LIMITS.quantityMax) {
    return fail('quantity', 'quantity_invalid', { max: LIMITS.quantityMax });
  }
  const quantity = Math.round(rawQty * 100) / 100;

  const unit = clean(body.unit);
  if (unit.length > LIMITS.unit) return fail('unit', 'unit_too_long', { max: LIMITS.unit });

  const purchasedAt = clean(body.purchased_at) || today();
  if (!isValidDateStr(purchasedAt)) return fail('purchased_at', 'date_invalid', { fieldKey: 'field_purchased' });

  // 보관 방법(선택 사항). DB 에 실제로 있는 방법인지 + 보관 위치와 맞는지 검사.
  // (예: "바나나 냉동" 방법을 고르고 위치는 "실온" 으로 보내는 모순된 요청을 막는다)
  let method = null;
  if (body.method_id !== undefined && body.method_id !== null && body.method_id !== '') {
    const methodId = Number(body.method_id);
    method = Number.isInteger(methodId)
      ? db.prepare('SELECT id, zone, days FROM storage_methods WHERE id = ?').get(methodId)
      : null;
    if (!method || method.zone !== zone) return fail('method_id', 'method_invalid');
  } else if (body.method_id === undefined && (category === 'vegetable' || category === 'fruit')) {
    // 보관 방법을 따로 고르지 않은 채소·과일이면, 이름으로 가이드를 찾아
    // "지금 고른 보관 위치" 에 해당하는 방법을 자동으로 연결한다.
    // (예: 양파 + 실온 → "실온 (망에 걸어서)" 30일. 카테고리 기본값 3일보다 정확함)
    // ※ method_id: null 을 명시적으로 보내면 "가이드 사용 안 함" 으로 보고 건너뛴다.
    const guide = matchGuide(name);
    const candidates = guide ? guide.methods.filter((m) => m.zone === zone) : [];
    const picked = candidates.find((m) => m.recommended) || candidates[0];
    if (picked) method = { id: picked.id, zone: picked.zone, days: picked.days };
  }

  let expiresAt = clean(body.expires_at);
  if (expiresAt) {
    if (!isValidDateStr(expiresAt)) return fail('expires_at', 'date_invalid', { fieldKey: 'field_expires' });
  } else {
    // 유통기한을 비워서 보내면 서버가 기본값을 채운다 (프론트의 "제안값"과 같은 규칙)
    expiresAt = suggestExpiry({ category, zone, purchasedAt, method });
    if (!expiresAt) return fail('expires_at', 'expires_required');
  }
  if (expiresAt < purchasedAt) return fail('expires_at', 'expires_before_purchase');

  const memo = clean(body.memo);
  if (memo.length > LIMITS.memo) return fail('memo', 'memo_too_long', { max: LIMITS.memo });

  return {
    value: {
      name, name_key: nameKey(name), category, zone, quantity, unit,
      purchased_at: purchasedAt, expires_at: expiresAt,
      method_id: method ? method.id : null, memo,
    },
  };
}

/* ---------------- 장보기 항목 ---------------- */
function validateShopping(body = {}) {
  const name = clean(body.name);
  if (!name) return fail('name', 'food_name_required');
  if (name.length > LIMITS.foodName) return fail('name', 'food_name_too_long', { max: LIMITS.foodName });
  const rawQty = body.quantity === undefined || body.quantity === '' ? 1 : Number(body.quantity);
  if (!Number.isFinite(rawQty) || rawQty <= 0 || rawQty > LIMITS.quantityMax) {
    return fail('quantity', 'quantity_invalid', { max: LIMITS.quantityMax });
  }
  const unit = clean(body.unit);
  if (unit.length > LIMITS.unit) return fail('unit', 'unit_too_long', { max: LIMITS.unit });
  const category = clean(body.category) || 'etc';
  if (!CATEGORY_KEYS.includes(category)) return fail('category', 'category_invalid');
  return { value: { name, name_key: nameKey(name), quantity: Math.round(rawQty * 100) / 100, unit, category } };
}

/**
 * 검증 실패를 400 응답으로 보내는 공통 함수.
 * date_invalid 처럼 메시지 안에 "필드 이름"이 들어가는 경우 그 이름도 번역한다.
 */
function sendValidationError(req, res, error) {
  const params = { ...(error.params || {}) };
  if (params.fieldKey) params.field = req.t(params.fieldKey);
  return res.status(400).json({ error: req.t(error.key, params), field: error.field });
}

/** URL 의 :id 같은 값을 양의 정수로 변환. 아니면 null */
function toId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

module.exports = {
  LIMITS, validateRegister, validateFridgeName, validateItem, validateShopping,
  suggestExpiry, sendValidationError, toId,
};
