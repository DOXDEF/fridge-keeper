/**
 * routes/guides.js
 * ------------------------------------------------------------
 * 음식 추가 폼에서 쓰는 참고 데이터
 *
 *  GET /api/guides/categories     카테고리·보관 위치·기본 유통기한 프리셋
 *  GET /api/guides/match?name=사과 채소·과일 보관 방법 가이드 (없으면 guide: null)
 */
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { CATEGORIES, ZONES } = require('../lib/catalog');
const { matchGuide } = require('../lib/guides');
const { clean } = require('../lib/text');

const router = express.Router();
router.use(requireAuth); // [R9] 공개 정보지만 앱 내부 기능이므로 로그인 사용자만

router.get('/categories', (req, res) => {
  res.json({ categories: CATEGORIES, zones: ZONES });
});

router.get('/match', (req, res) => {
  const name = clean(req.query.name).slice(0, 40);
  res.json({ guide: name ? matchGuide(name, req.lang) : null });
});

module.exports = router;
