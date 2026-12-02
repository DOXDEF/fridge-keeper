/**
 * lib/guides.js
 * ------------------------------------------------------------
 * 채소·과일 "보관 방법 가이드" 매칭.
 *
 * 사용자가 음식 이름을 입력하면 → 해당하는 채소·과일 가이드를 찾아서
 * 대중적인 보관 방법 몇 가지와 각 방법의 예상 소비기한을 알려준다.
 *
 * 매칭 규칙: 정규화한 이름(공백 제거·소문자)이 키워드로 "끝나면" 매칭.
 *   "팽이버섯"  → '버섯' 으로 끝남 → 버섯 가이드      ✅
 *   "청양고추"  → '고추' 로 끝남 → 고추 가이드        ✅
 *   "고추장"    → '고추' 로 끝나지 않음 → 매칭 안 함  ✅ (소스류 오매칭 방지)
 *   "사과즙"    → 매칭 안 함                          ✅
 * 여러 키워드가 걸리면 가장 긴 키워드(가장 구체적인 것)를 고른다.
 */
const db = require('../database');
const { nameKey } = require('./text');

// 가이드는 바뀌지 않는 참고 데이터라서 서버 시작 후 한 번만 읽어서 메모리에 둔다.
let cache = null;
function loadAll() {
  if (cache) return cache;
  const guides = db.prepare('SELECT * FROM produce_guides ORDER BY id').all();
  const methods = db.prepare('SELECT * FROM storage_methods ORDER BY guide_id, sort_order').all();
  cache = guides.map((g) => ({
    ...g,
    aliasList: g.aliases.split(','),
    methods: methods.filter((m) => m.guide_id === g.id),
  }));
  return cache;
}

/** DB 의 한/영 컬럼 중 현재 언어에 맞는 값을 골라 프론트에 보낼 형태로 바꾼다 */
function localize(guide, lang) {
  const en = lang === 'en';
  return {
    id: guide.id,
    key: guide.key,
    name: en ? guide.name_en : guide.name_ko,
    category: guide.category,
    tip: en ? guide.tip_en : guide.tip_ko,
    methods: guide.methods.map((m) => ({
      id: m.id,
      zone: m.zone,
      days: m.days,
      recommended: m.recommended === 1,
      title: en ? m.title_en : m.title_ko,
      how: en ? m.how_en : m.how_ko,
    })),
  };
}

/** 음식 이름으로 가이드 찾기. 없으면 null */
function matchGuide(name, lang = 'ko') {
  const key = nameKey(name || '');
  if (!key) return null;
  let best = null;
  let bestLen = 0;
  for (const g of loadAll()) {
    for (const alias of g.aliasList) {
      if (alias && key.endsWith(alias) && alias.length > bestLen) {
        best = g;
        bestLen = alias.length;
      }
    }
  }
  return best ? localize(best, lang) : null;
}

/** 가이드의 추천(가장 대중적인) 보관 방법 */
function recommendedMethod(guide) {
  return guide?.methods.find((m) => m.recommended) || guide?.methods[0] || null;
}

module.exports = { matchGuide, recommendedMethod };
