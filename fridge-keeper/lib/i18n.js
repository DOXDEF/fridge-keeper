/**
 * lib/i18n.js
 * ------------------------------------------------------------
 * 서버가 돌려주는 메시지의 한국어/영어 번역.
 *
 * [R11] 프론트엔드는 서버가 보낸 메시지를 그대로 화면에 보여준다.
 *       그래서 언어 설정도 서버가 알아야 한다.
 *       브라우저는 모든 요청에 "X-Lang: ko" 또는 "X-Lang: en" 헤더를 붙여 보내고,
 *       아래 middleware 가 그 값을 읽어 req.t() 번역 함수를 만들어 준다.
 *
 * 사용 예)  res.status(409).json({ error: req.t('email_taken') });
 *           req.t('item_added', { name: '우유' })  →  "우유을(를) ..." 이 아니라
 *           {name|을} 문법으로 받침에 맞는 조사(을/를)를 자동으로 붙인다.
 */

const MESSAGES = {
  ko: {
    // ---- 공통 ----
    server_error: '서버에 문제가 생겼어요. 잠시 후 다시 시도해 주세요.',
    bad_json: '요청 형식이 올바르지 않아요.',
    api_not_found: '존재하지 않는 API 주소예요.',
    auth_required: '로그인이 필요해요.',

    // ---- 회원가입 / 로그인 [R6, R8] ----
    name_required: '이름을 입력해 주세요.',
    name_too_long: '이름은 {max}자 이하로 입력해 주세요.',
    email_invalid: '올바른 이메일 주소를 입력해 주세요.',
    password_length: '비밀번호는 {min}~{max}자로 입력해 주세요.',
    email_taken: '이미 가입된 이메일이에요.',
    login_failed: '이메일 또는 비밀번호가 올바르지 않아요.',
    registered: '{name}님, 환영해요! 냉장고 문을 열게요.',
    logged_in: '{name}님, 어서 오세요!',
    logged_out: '로그아웃했어요. 냉장고 문을 닫았어요.',
    default_fridge_name: '내 냉장고',

    // ---- 냉장고 / 공유 ----
    fridge_not_found: '냉장고를 찾을 수 없어요.',
    fridge_name_required: '냉장고 이름을 입력해 주세요.',
    fridge_name_too_long: '냉장고 이름은 {max}자 이하로 입력해 주세요.',
    fridge_name_taken: '같은 이름의 냉장고가 이미 있어요.',
    fridge_has_items: '아직 음식이 {count}개 남아 있어서 삭제할 수 없어요. 먼저 비워 주세요.',
    fridge_created: '{name|을} 만들었어요.',
    fridge_renamed: '이름을 {name|으로} 바꿨어요.',
    fridge_deleted: '냉장고를 삭제했어요.',
    owner_only: '냉장고 주인만 할 수 있는 작업이에요.',
    member_user_not_found: '그 이메일로 가입한 사용자가 없어요.',
    already_member: '이미 이 냉장고를 함께 쓰고 있는 사람이에요.',
    member_added: '{name}님과 냉장고를 함께 쓰게 됐어요.',
    member_removed: '{name}님을 멤버에서 뺐어요.',
    left_fridge: '{name|에서} 나왔어요.',
    owner_cannot_leave: '주인은 냉장고를 나갈 수 없어요. 대신 냉장고를 삭제해 주세요.',
    member_not_found: '이 냉장고의 멤버가 아니에요.',

    // ---- 음식 [R4] ----
    item_not_found: '음식을 찾을 수 없어요.',
    food_name_required: '음식 이름을 입력해 주세요.',
    food_name_too_long: '음식 이름은 {max}자 이하로 입력해 주세요.',
    category_invalid: '카테고리를 다시 선택해 주세요.',
    zone_invalid: '보관 위치를 다시 선택해 주세요.',
    quantity_invalid: '수량은 0보다 크고 {max} 이하인 숫자여야 해요.',
    unit_too_long: '단위는 {max}자 이하로 입력해 주세요.',
    date_invalid: '{field} 날짜 형식이 올바르지 않아요. (예: 2026-12-01)',
    field_purchased: '구매일',
    field_expires: '유통기한',
    expires_required: '유통기한을 입력해 주세요. (이 카테고리·위치는 기본 기한이 없어요)',
    expires_before_purchase: '유통기한이 구매일보다 빠를 수 없어요.',
    memo_too_long: '메모는 {max}자 이하로 입력해 주세요.',
    method_invalid: '선택한 보관 방법이 보관 위치와 맞지 않아요.',
    status_invalid: '상태 값이 올바르지 않아요.',
    already_finished: '이미 다 먹었거나 버린 음식이에요.',
    amount_invalid: '줄일 양이 올바르지 않아요.',
    delete_forbidden: '음식을 넣은 사람이나 냉장고 주인만 삭제할 수 있어요.',
    item_added: '{name|을} 냉장고에 넣었어요.',
    item_updated: '{name} 정보를 수정했어요.',
    item_deleted: '{name|을} 삭제했어요.',
    item_eaten: '{name|을} 다 먹었어요. 맛있게 드셨나요?',
    item_discarded: '{name|을} 버렸어요. 낭비 리포트에 기록할게요.',
    item_restored: '{name|을} 다시 냉장고로 돌려놓았어요.',
    item_consumed: '{name|을} {amount}{unit} 먹었어요. 남은 양: {left}{unit}',
    item_consumed_all: '{name|을} 남김없이 다 먹었어요!',
    page_invalid: '페이지 번호가 올바르지 않아요.',
    days_invalid: '기간은 30, 60, 90일 중에서 골라 주세요.',

    // ---- 장보기 ----
    shopping_not_found: '장보기 항목을 찾을 수 없어요.',
    shopping_duplicate: '{name|은} 이미 장보기 목록에 있어요.',
    shopping_added: '{name|을} 장보기 목록에 담았어요.',
    shopping_updated: '장보기 목록을 수정했어요.',
    shopping_deleted: '장보기 목록에서 뺐어요.',
    shopping_cleared: '체크한 항목 {count}개를 정리했어요.',

    // ---- 낭비 경향 경고 ----
    waste_warning: '최근 {days}일 동안 {name|을} {bought}번 샀는데 {discarded}번 버렸어요.',
    waste_tip_amount: '버릴 때 평균 {left}{unit|이} 남아 있었어요. 다음엔 {suggest}{unit} 정도만 사 보세요.',
    waste_tip_method: '추천 보관법은 "{method}"예요. 이 방법으로 보관하면 약 {days}일 가요.',
    waste_tip_expired: '대부분 유통기한이 지난 뒤에 버려졌어요. "오늘 먹어야 할 것"을 자주 확인해 보세요.',
  },

  en: {
    server_error: 'Something went wrong on the server. Please try again later.',
    bad_json: 'The request format is invalid.',
    api_not_found: 'This API endpoint does not exist.',
    auth_required: 'Please sign in first.',

    name_required: 'Please enter your name.',
    name_too_long: 'Name must be {max} characters or fewer.',
    email_invalid: 'Please enter a valid email address.',
    password_length: 'Password must be {min}–{max} characters long.',
    email_taken: 'This email is already registered.',
    login_failed: 'Incorrect email or password.',
    registered: 'Welcome, {name}! Opening your fridge.',
    logged_in: 'Welcome back, {name}!',
    logged_out: 'You have signed out. Fridge door closed.',
    default_fridge_name: 'My Fridge',

    fridge_not_found: 'Fridge not found.',
    fridge_name_required: 'Please enter a fridge name.',
    fridge_name_too_long: 'Fridge name must be {max} characters or fewer.',
    fridge_name_taken: 'You already have a fridge with this name.',
    fridge_has_items: 'This fridge still has {count} item(s). Empty it before deleting.',
    fridge_created: 'Created "{name}".',
    fridge_renamed: 'Renamed to "{name}".',
    fridge_deleted: 'Fridge deleted.',
    owner_only: 'Only the fridge owner can do this.',
    member_user_not_found: 'No user is registered with that email.',
    already_member: 'This person already shares this fridge.',
    member_added: 'You now share this fridge with {name}.',
    member_removed: 'Removed {name} from the fridge.',
    left_fridge: 'You left "{name}".',
    owner_cannot_leave: 'The owner cannot leave. Delete the fridge instead.',
    member_not_found: 'This person is not a member of the fridge.',

    item_not_found: 'Item not found.',
    food_name_required: 'Please enter a food name.',
    food_name_too_long: 'Food name must be {max} characters or fewer.',
    category_invalid: 'Please choose a valid category.',
    zone_invalid: 'Please choose a valid storage spot.',
    quantity_invalid: 'Quantity must be a number greater than 0 and at most {max}.',
    unit_too_long: 'Unit must be {max} characters or fewer.',
    date_invalid: 'Invalid {field} date (e.g. 2026-12-01).',
    field_purchased: 'purchase',
    field_expires: 'expiry',
    expires_required: 'Please enter an expiry date (no default exists for this category/spot).',
    expires_before_purchase: 'Expiry date cannot be before the purchase date.',
    memo_too_long: 'Memo must be {max} characters or fewer.',
    method_invalid: 'The chosen storage method does not match the storage spot.',
    status_invalid: 'Invalid status value.',
    already_finished: 'This item was already eaten or thrown away.',
    amount_invalid: 'Invalid amount.',
    delete_forbidden: 'Only the person who added it or the fridge owner can delete this item.',
    item_added: 'Put {name} in the fridge.',
    item_updated: 'Updated {name}.',
    item_deleted: 'Deleted {name}.',
    item_eaten: 'Finished {name}. Hope it was tasty!',
    item_discarded: 'Threw away {name}. It will show up in your waste report.',
    item_restored: 'Moved {name} back into the fridge.',
    item_consumed: 'Used {amount}{unit} of {name}. Left: {left}{unit}',
    item_consumed_all: 'Finished every bit of {name}!',
    page_invalid: 'Invalid page number.',
    days_invalid: 'Period must be 30, 60 or 90 days.',

    shopping_not_found: 'Shopping item not found.',
    shopping_duplicate: '{name} is already on your shopping list.',
    shopping_added: 'Added {name} to your shopping list.',
    shopping_updated: 'Shopping list updated.',
    shopping_deleted: 'Removed from your shopping list.',
    shopping_cleared: 'Cleared {count} checked item(s).',

    waste_warning: 'In the last {days} days you bought {name} {bought} times and threw it away {discarded} times.',
    waste_tip_amount: 'On average {left}{unit} was left when you threw it away. Try buying about {suggest}{unit} next time.',
    waste_tip_method: 'Recommended storage: "{method}" — keeps about {days} days.',
    waste_tip_expired: 'Most were thrown away after expiring. Check "Eat today" more often.',
  },
};

const SUPPORTED = Object.keys(MESSAGES);

/**
 * 한국어 조사 자동 선택.
 * 마지막 글자에 받침이 있으면 '을/은/으로/이', 없으면 '를/는/로/가'.
 * 한글이 아닌 이름(예: "Milk")은 "을(를)" 형태로 둘 다 표시.
 */
function josa(word, type) {
  if (type === '에서') return `${word}에서`; // 받침과 상관없는 조사
  const pairs = { 을: ['을', '를'], 은: ['은', '는'], 이: ['이', '가'], 으로: ['으로', '로'] };
  const [withBatchim, without] = pairs[type] || ['', ''];
  const last = String(word).charCodeAt(String(word).length - 1);
  if (last < 0xac00 || last > 0xd7a3) return `${word}${withBatchim}(${without})`;
  const hasBatchim = (last - 0xac00) % 28 !== 0;
  // '으로' 는 받침이 'ㄹ' 일 때도 '로' 를 쓴다 (예: 서울로)
  if (type === '으로' && (last - 0xac00) % 28 === 8) return word + '로';
  return word + (hasBatchim ? withBatchim : without);
}

/**
 * 번역 함수. "{name}" 은 값으로 치환, "{name|을}" 은 값 + 알맞은 조사.
 */
function translate(lang, key, params = {}) {
  const table = MESSAGES[lang] || MESSAGES.ko;
  const template = table[key] || MESSAGES.ko[key] || key;
  return template.replace(/\{(\w+)(?:\|([가-힣]+))?\}/g, (_, name, particle) => {
    const value = params[name] ?? '';
    return particle ? josa(value, particle) : String(value);
  });
}

/**
 * Express 미들웨어: 요청 헤더에서 언어를 정하고 req.lang, req.t 를 붙인다.
 * 우선순위: X-Lang 헤더 → Accept-Language 헤더 → 기본값 ko
 */
function i18nMiddleware(req, res, next) {
  const header = String(req.get('X-Lang') || '').toLowerCase();
  const accept = String(req.get('Accept-Language') || '').slice(0, 2).toLowerCase();
  req.lang = SUPPORTED.includes(header) ? header : (SUPPORTED.includes(accept) ? accept : 'ko');
  req.t = (key, params) => translate(req.lang, key, params);
  next();
}

module.exports = { i18nMiddleware, translate, josa };
