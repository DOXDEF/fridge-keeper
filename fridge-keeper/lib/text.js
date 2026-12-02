/**
 * lib/text.js
 * ------------------------------------------------------------
 * 문자열 정리 도우미.
 */

/**
 * 음식 이름 → 비교용 키.
 * "  대 파 " / "대파" / "DAEPA" 같은 표기 차이를 없애기 위해
 * 앞뒤 공백 제거 + 모든 공백 제거 + 소문자로 만든다.
 * → 낭비 경향 분석에서 "같은 음식을 몇 번 샀는지" 셀 때 사용.
 */
function nameKey(name) {
  return String(name).trim().replace(/\s+/g, '').toLowerCase();
}

/** 입력값을 문자열로 바꾸고 앞뒤 공백 제거 (undefined/null 은 빈 문자열) */
function clean(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

module.exports = { nameKey, clean };
