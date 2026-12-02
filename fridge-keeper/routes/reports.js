/**
 * routes/reports.js
 * ------------------------------------------------------------
 * 낭비 리포트 / 낭비 경향 경고 (분석 로직은 lib/waste.js)
 *
 *  GET /api/reports/summary?days=60     리포트 화면 전체 데이터
 *  GET /api/reports/warnings            경고 목록 (냉장고 문 스마트 화면에 표시)
 *  GET /api/reports/warning?name=양파   음식 하나에 대한 경고 (음식 추가 폼에서 사용)
 *
 * 모든 통계는 owner_id = req.session.userId 로만 계산한다. [R10]
 */
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getReport, getWarnings, getWarningFor } = require('../lib/waste');
const { nameKey, clean } = require('../lib/text');

const router = express.Router();
router.use(requireAuth); // [R9]

router.get('/summary', (req, res) => {
  // 기간은 30 / 60 / 90 일 중 하나만 허용 (그 외 값은 400)
  const days = req.query.days === undefined ? 60 : Number(req.query.days);
  if (![30, 60, 90].includes(days)) return res.status(400).json({ error: req.t('days_invalid') });
  res.json(getReport(req.session.userId, req.lang, days));
});

router.get('/warnings', (req, res) => {
  res.json({ warnings: getWarnings(req.session.userId, req.lang) });
});

router.get('/warning', (req, res) => {
  const name = clean(req.query.name).slice(0, 40);
  if (!name) return res.json({ warning: null });
  res.json({ warning: getWarningFor(req.session.userId, nameKey(name), req.lang) });
});

module.exports = router;
