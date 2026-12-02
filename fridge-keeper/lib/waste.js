/**
 * lib/waste.js
 * ------------------------------------------------------------
 * 낭비 경향 분석 (이 앱의 핵심 창의 기능)
 *
 * 아이디어
 *   사용자가 "자주 사는 음식" 을 기억해 두고, 그 음식이 실제로 먹혔는지(eaten)
 *   버려졌는지(discarded) 비율을 계산한다. 최근에 자주 샀는데 자주 버린 음식이면
 *   경고를 띄우고, 왜 버려졌는지에 따라 맞춤 조언(Tip)을 붙인다.
 *
 * 분석 단위: name_key (공백 제거·소문자 이름) → "대파" 와 "대 파" 를 같은 음식으로 본다.
 * 분석 대상: 내가(owner_id = 세션 userId) 넣은 음식만 [R10]
 *            (공유 냉장고에서 룸메이트가 넣은 음식은 내 통계에 섞이지 않는다)
 *
 * 경고 조건 (아래 상수로 조절 가능)
 *   최근 WINDOW_DAYS 일 동안
 *     - MIN_BOUGHT 번 이상 샀고
 *     - MIN_DISCARDED 번 이상 버렸고
 *     - 낭비율 = 버림 / (먹음 + 버림) 이 WARN_RATE 이상
 *
 * 맞춤 조언 3종
 *   ① 양 조절   : 버릴 때 평균적으로 얼마나 남았는지 → "다음엔 N개만 사 보세요"
 *   ② 보관법    : 추천 보관법이 아닌 방법으로 보관하다 버린 적이 있으면 → 추천 보관법 안내
 *   ③ 기한 확인 : 대부분 유통기한이 지난 뒤 버렸다면 → "오늘 먹어야 할 것" 확인 권유
 */
const db = require('../database');
const { today, addDays } = require('./dates');
const { matchGuide, recommendedMethod } = require('./guides');
const { translate } = require('./i18n');

const WINDOW_DAYS = 60;
const MIN_BOUGHT = 2;
const MIN_DISCARDED = 2;
const WARN_RATE = 0.5;

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * 음식 이름별 구매·소비·폐기 통계.
 * SUM(status = 'eaten') 처럼 조건식을 SUM 하면 SQLite 에서 참=1, 거짓=0 으로 계산되어
 * "조건에 맞는 행의 개수" 가 된다.
 *
 * @param {number} userId  반드시 req.session.userId
 * @param {number} days    분석 기간 (기본 60일)
 * @param {string} [onlyKey] 특정 음식 하나만 조회할 때의 name_key
 */
function tendencyRows(userId, days = WINDOW_DAYS, onlyKey = null) {
  const since = addDays(today(), -days);
  const params = [userId, since];
  let extra = '';
  if (onlyKey) {
    extra = 'AND i.name_key = ?';
    params.push(onlyKey);
  }
  return db.prepare(`
    SELECT i.name_key,
           MAX(i.name)     AS name,
           MAX(i.category) AS category,
           MAX(i.unit)     AS unit,
           COUNT(*)                       AS bought,
           SUM(i.status = 'eaten')        AS eaten,
           SUM(i.status = 'discarded')    AS discarded,
           SUM(i.status = 'active')       AS active,
           AVG(i.initial_quantity)        AS avg_initial,
           AVG(CASE WHEN i.status = 'discarded' THEN i.quantity END) AS avg_left,
           SUM(i.status = 'discarded' AND i.finished_at > i.expires_at) AS discarded_expired,
           SUM(i.status = 'discarded' AND COALESCE(sm.recommended, 0) = 0) AS discarded_non_rec
      FROM food_items i
      LEFT JOIN storage_methods sm ON sm.id = i.method_id
     WHERE i.owner_id = ? AND i.purchased_at >= ? ${extra}
     GROUP BY i.name_key
     ORDER BY bought DESC, discarded DESC, name ASC
  `).all(...params).map((r) => {
    const finished = r.eaten + r.discarded;
    return { ...r, waste_rate: finished ? round1((r.discarded / finished) * 100) / 100 : 0 };
  });
}

/** 경고 조건에 해당하는지 */
function isWarning(r) {
  return r.bought >= MIN_BOUGHT && r.discarded >= MIN_DISCARDED && r.waste_rate >= WARN_RATE;
}

/** 통계 한 줄 → 사람이 읽는 경고 메시지 + 맞춤 조언 */
function buildWarning(r, lang, days = WINDOW_DAYS) {
  const t = (key, params) => translate(lang, key, params);
  const unit = r.unit || (lang === 'ko' ? '개' : '');
  const tips = [];

  // ① 양 조절: 처음 산 양 - 버릴 때 남은 양 = 실제로 먹은 양 → 그만큼만 사도록 제안
  if (r.avg_left > 0 && r.avg_initial > 0) {
    const suggest = Math.max(1, Math.round(r.avg_initial - r.avg_left));
    if (suggest < r.avg_initial) tips.push(t('waste_tip_amount', { left: round1(r.avg_left), unit, suggest }));
  }

  // ② 보관법: 채소·과일인데 추천 보관법이 아닌 방법으로 보관하다 버린 적이 있다면
  const guide = matchGuide(r.name, lang);
  const rec = recommendedMethod(guide);
  if (rec && r.discarded_non_rec > 0) tips.push(t('waste_tip_method', { method: rec.title, days: rec.days }));

  // ③ 기한 확인: 버린 것의 절반 이상이 유통기한을 넘긴 뒤였다면
  if (r.discarded_expired * 2 >= r.discarded) tips.push(t('waste_tip_expired'));

  return {
    name_key: r.name_key,
    name: r.name,
    category: r.category,
    bought: r.bought,
    eaten: r.eaten,
    discarded: r.discarded,
    waste_rate: r.waste_rate,
    message: t('waste_warning', { days, name: r.name, bought: r.bought, discarded: r.discarded }),
    tips,
  };
}

/** 경고 목록 (낭비율 높은 순) */
function getWarnings(userId, lang, days = WINDOW_DAYS) {
  return tendencyRows(userId, days)
    .filter(isWarning)
    .sort((a, b) => b.waste_rate - a.waste_rate || b.discarded - a.discarded)
    .map((r) => buildWarning(r, lang, days));
}

/** 음식 하나에 대한 경고 (음식 추가 폼·장보기 목록에서 사용). 없으면 null */
function getWarningFor(userId, nameKeyValue, lang) {
  const [row] = tendencyRows(userId, WINDOW_DAYS, nameKeyValue);
  return row && isWarning(row) ? buildWarning(row, lang) : null;
}

/**
 * 낭비 리포트 전체 데이터
 *  - totals    : 기간 내 먹음/버림 개수와 낭비율, 지금 냉장고에 있는 내 음식 수
 *  - monthly   : 최근 6개월 월별 먹음/버림 (막대 그래프용)
 *  - byCategory: 카테고리별 버린 개수
 *  - frequent  : 자주 사는 음식 TOP 8 과 각 음식의 소비/폐기 비율
 *  - warnings  : 경고 목록
 */
function getReport(userId, lang, days = WINDOW_DAYS) {
  const since = addDays(today(), -days);

  const totals = db.prepare(`
    SELECT SUM(status = 'eaten' AND finished_at >= ?)     AS eaten,
           SUM(status = 'discarded' AND finished_at >= ?) AS discarded,
           SUM(status = 'active')                         AS active
      FROM food_items WHERE owner_id = ?
  `).get(since, since, userId);
  const eaten = totals.eaten || 0;
  const discarded = totals.discarded || 0;

  // 최근 6개월: 이번 달 포함 6칸을 먼저 만들고 DB 결과로 채운다 (기록 없는 달도 0 으로 표시)
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const monthRows = db.prepare(`
    SELECT substr(finished_at, 1, 7) AS month,
           SUM(status = 'eaten') AS eaten, SUM(status = 'discarded') AS discarded
      FROM food_items
     WHERE owner_id = ? AND status IN ('eaten','discarded') AND finished_at >= ?
     GROUP BY month
  `).all(userId, `${months[0]}-01`);
  const monthly = months.map((m) => {
    const row = monthRows.find((r) => r.month === m);
    return { month: m, eaten: row ? row.eaten : 0, discarded: row ? row.discarded : 0 };
  });

  const byCategory = db.prepare(`
    SELECT category, COUNT(*) AS discarded
      FROM food_items
     WHERE owner_id = ? AND status = 'discarded' AND finished_at >= ?
     GROUP BY category ORDER BY discarded DESC
  `).all(userId, since);

  const rows = tendencyRows(userId, days);
  const frequent = rows.slice(0, 8).map((r) => ({
    name: r.name, category: r.category, bought: r.bought,
    eaten: r.eaten, discarded: r.discarded, active: r.active,
    waste_rate: r.waste_rate, warning: isWarning(r),
  }));

  return {
    period_days: days,
    totals: {
      eaten, discarded, active: totals.active || 0,
      waste_rate: eaten + discarded ? Math.round((discarded / (eaten + discarded)) * 1000) / 10 : 0, // % 단위 (소수 첫째 자리)
    },
    monthly,
    byCategory,
    frequent,
    warnings: rows.filter(isWarning).map((r) => buildWarning(r, lang, days)),
    rule: { min_bought: MIN_BOUGHT, min_discarded: MIN_DISCARDED, rate: WARN_RATE },
  };
}

module.exports = { getWarnings, getWarningFor, getReport, WINDOW_DAYS };
