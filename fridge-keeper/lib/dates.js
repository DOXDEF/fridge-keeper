/**
 * lib/dates.js
 * ------------------------------------------------------------
 * 날짜 계산 도우미. DB 에는 날짜를 'YYYY-MM-DD' 문자열로 저장한다.
 *  - 문자열끼리 비교해도 날짜 순서와 같아서 SQL 에서 정렬·비교가 쉽다.
 *  - 시간대 문제를 피하기 위해 "로컬 날짜"를 기준으로 계산한다 (.env 의 TZ).
 */

/** Date 객체 → 'YYYY-MM-DD' (로컬 시간 기준) */
function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 오늘 날짜 문자열 */
function today() {
  return toDateStr(new Date());
}

/** 'YYYY-MM-DD' 가 실제로 존재하는 날짜인지 검사 (예: 2026-02-30 은 거짓) */
function isValidDateStr(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

/** 'YYYY-MM-DD' + n일 */
function addDays(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  return toDateStr(new Date(y, m - 1, d + n));
}

/** b - a 가 며칠인지 (같은 날이면 0) */
function diffDays(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  // Date.UTC 를 쓰면 서머타임 같은 시간 변화의 영향을 받지 않는다.
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

/** 유통기한까지 남은 일수. 음수면 이미 지남, 0 이면 오늘까지 */
function daysLeft(expiresAt) {
  return diffDays(today(), expiresAt);
}

module.exports = { today, isValidDateStr, addDays, diffDays, daysLeft, toDateStr };
