/**
 * public/js/panels/report.js
 * ------------------------------------------------------------
 * 낭비 리포트 패널 (데이터: GET /api/reports/summary)
 *  - 요약 숫자 4개 (먹음 / 버림 / 낭비율 / 보관 중)
 *  - 낭비 경고 카드 + 맞춤 조언
 *  - 월별 먹음 vs 버림 막대 그래프 (라이브러리 없이 CSS 막대)
 *  - 자주 사는 음식: 산 횟수 + 먹음/버림/보관 중 비율 막대
 *  - 카테고리별 버린 개수
 */
import { api, qs } from '../api.js';
import { el, clear, showError } from '../dom.js';
import { t, getLang } from '../i18n.js';
import { emojiOf } from '../fridge.js';

let periodDays = 60;

/** 'YYYY-MM' → '11월' / 'Nov' */
function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(getLang() === 'en' ? 'en-US' : 'ko-KR', { month: 'short' });
}

export async function render(body) {
  const periodBar = el('div', { class: 'segmented', role: 'group' },
    [30, 60, 90].map((n) => el('button', {
      type: 'button', 'aria-pressed': String(n === periodDays), text: t('report.period', { n }),
      onclick: () => { periodDays = n; clear(body); render(body); },
    })));
  body.append(periodBar);

  let data;
  try {
    data = await api('GET', `/api/reports/summary${qs({ days: periodDays })}`);
  } catch (err) { showError(err); return; }

  /* ---- 요약 숫자 ---- */
  const tile = (labelKey, value, cls = '') => el('div', { class: `stat ${cls}` }, [
    el('span', { class: 'stat-value', text: value }),
    el('span', { class: 'stat-label', text: t(labelKey) }),
  ]);
  body.append(el('div', { class: 'stats' }, [
    tile('report.eaten', data.totals.eaten, 'good'),
    tile('report.discarded', data.totals.discarded, 'bad'),
    tile('report.rate', `${data.totals.waste_rate}%`, data.totals.waste_rate >= 30 ? 'bad' : ''),
    tile('report.active', data.totals.active),
  ]));

  /* ---- 경고 ---- */
  const warnSection = el('section', { class: 'report-block' }, [el('h3', { text: t('report.warnings') })]);
  if (!data.warnings.length) warnSection.append(el('p', { class: 'empty-note', text: t('report.warnings.empty') }));
  for (const w of data.warnings) {
    warnSection.append(el('article', { class: 'warn-card' }, [
      el('p', { class: 'warn-msg' }, [el('span', { 'aria-hidden': 'true', text: `${emojiOf(w.category)} ` }), w.message]),
      w.tips.length ? el('ul', {}, w.tips.map((tip) => el('li', { text: tip }))) : null,
    ]));
  }
  warnSection.append(el('p', { class: 'rule-note', text: t('report.rule', {
    days: data.period_days, b: data.rule.min_bought, d: data.rule.min_discarded, r: Math.round(data.rule.rate * 100),
  }) }));
  body.append(warnSection);

  /* ---- 월별 막대 그래프 ---- */
  const maxMonth = Math.max(1, ...data.monthly.map((m) => Math.max(m.eaten, m.discarded)));
  const chart = el('div', { class: 'bar-chart', role: 'img', 'aria-label': t('report.monthly') },
    data.monthly.map((m) => el('div', { class: 'bar-col' }, [
      el('div', { class: 'bars' }, [
        el('span', { class: 'bar eaten', style: `height:${(m.eaten / maxMonth) * 100}%`, title: `${t('report.eaten')} ${m.eaten}` },
          [el('span', { class: 'bar-num', text: m.eaten || '' })]),
        el('span', { class: 'bar discarded', style: `height:${(m.discarded / maxMonth) * 100}%`, title: `${t('report.discarded')} ${m.discarded}` },
          [el('span', { class: 'bar-num', text: m.discarded || '' })]),
      ]),
      el('span', { class: 'bar-label', text: monthLabel(m.month) }),
    ])));
  body.append(el('section', { class: 'report-block' }, [
    el('h3', { text: t('report.monthly') }),
    el('div', { class: 'legend' }, [
      el('span', { class: 'key eaten', text: t('report.eaten') }),
      el('span', { class: 'key discarded', text: t('report.discarded') }),
    ]),
    chart,
  ]));

  /* ---- 자주 사는 음식 ---- */
  const freq = el('section', { class: 'report-block' }, [el('h3', { text: t('report.frequent') })]);
  if (!data.frequent.length) {
    freq.append(el('p', { class: 'empty-note', text: t('report.frequent.empty') }));
  } else {
    const table = el('table', { class: 'data-table' }, [
      el('thead', {}, [el('tr', {}, [
        el('th', { text: t('report.col.food') }), el('th', { text: t('report.col.bought') }),
        el('th', { text: t('report.col.result') }), el('th', { text: t('report.col.rate') }),
      ])]),
      el('tbody', {}, data.frequent.map((f) => {
        const total = f.bought || 1;
        return el('tr', { class: f.warning ? 'is-warning' : '' }, [
          el('td', {}, [el('span', { 'aria-hidden': 'true', text: `${emojiOf(f.category)} ` }), f.name]),
          el('td', { text: t('report.times', { n: f.bought }) }),
          el('td', {}, [el('div', { class: 'stack', title: `${f.eaten} / ${f.discarded} / ${f.active}` }, [
            el('span', { class: 'seg eaten', style: `width:${(f.eaten / total) * 100}%` }),
            el('span', { class: 'seg discarded', style: `width:${(f.discarded / total) * 100}%` }),
            el('span', { class: 'seg active', style: `width:${(f.active / total) * 100}%` }),
          ]), el('span', { class: 'stack-nums', text: `${f.eaten} / ${f.discarded} / ${f.active}` })]),
          el('td', { text: `${Math.round(f.waste_rate * 100)}%` }),
        ]);
      })),
    ]);
    freq.append(el('div', { class: 'table-wrap' }, [table]));
  }
  body.append(freq);

  /* ---- 카테고리별 ---- */
  const cat = el('section', { class: 'report-block' }, [el('h3', { text: t('report.byCategory') })]);
  if (!data.byCategory.length) cat.append(el('p', { class: 'empty-note', text: t('report.byCategory.empty') }));
  const maxCat = Math.max(1, ...data.byCategory.map((c) => c.discarded));
  for (const c of data.byCategory) {
    cat.append(el('div', { class: 'hbar' }, [
      el('span', { class: 'hbar-label', text: `${emojiOf(c.category)} ${t(`cat.${c.category}`)}` }),
      el('span', { class: 'hbar-track' }, [el('span', { class: 'hbar-fill', style: `width:${(c.discarded / maxCat) * 100}%` })]),
      el('span', { class: 'hbar-num', text: t('report.count', { n: c.discarded }) }),
    ]));
  }
  body.append(cat);
}
