/**
 * public/js/panels/list.js
 * ------------------------------------------------------------
 * 전체 목록 패널: 검색 + 필터 + 정렬 + 페이지네이션  [확장 기능]
 * 서버: GET /api/items?q=&status=&category=&zone=&fridge=&sort=&page=&limit=10
 *
 * 냉장고 화면은 "지금 보관 중인 음식" 만 보여 주지만, 여기서는
 * 다 먹었거나 버린 기록까지 찾아보고 "되돌리기 / 장보기 담기" 를 할 수 있다.
 */
import { api, qs } from '../api.js';
import { el, clear, showError, ddayInfo, fmtQty } from '../dom.js';
import { t } from '../i18n.js';
import { state } from '../state.js';
import { openDetail } from '../itemDetail.js';
import { emojiOf } from '../fridge.js';

const PAGE_SIZE = 10;
const CATEGORY_ORDER = ['vegetable', 'fruit', 'meat', 'seafood', 'dairy', 'egg', 'tofu', 'sidedish', 'beverage', 'sauce', 'frozen', 'bakery', 'etc'];
const ZONE_ORDER = ['freezer', 'shelf', 'crisper', 'door', 'pantry'];

export function render(body, opts = {}) {
  // 패널을 열 때마다 검색 조건 초기화 (위쪽 검색창에서 열면 q 가 채워져 있다)
  const filters = { q: opts.q || '', status: 'active', category: '', zone: '', scope: 'current', sort: 'expires', page: 1 };

  const select = (name, options, value) => {
    const s = el('select', { name, 'aria-label': name },
      options.map(([v, label]) => el('option', { value: v, text: label })));
    s.value = value;
    return s;
  };

  const qInput = el('input', { type: 'search', name: 'q', value: filters.q, maxlength: 40, placeholder: t('list.q.ph') });
  const statusSel = select('status', ['active', 'finished', 'eaten', 'discarded', 'all'].map((s) => [s, t(`list.status.${s}`)]), filters.status);
  const catSel = select('category', [['', t('list.cat.all')], ...CATEGORY_ORDER.map((c) => [c, t(`cat.${c}`)])], '');
  const zoneSel = select('zone', [['', t('list.zone.all')], ...ZONE_ORDER.map((z) => [z, t(`zone.${z}`)])], '');
  const scopeSel = select('scope', [['current', t('list.fridge.current')], ['all', t('list.fridge.all')]], 'current');
  const sortSel = select('sort', ['expires', 'name', 'recent', 'finished'].map((s) => [s, t(`list.sort.${s}`)]), 'expires');

  const controls = el('form', { class: 'filters', role: 'search' }, [
    el('div', { class: 'filter-search' }, [qInput, el('button', { type: 'submit', class: 'btn-primary', text: t('list.search') })]),
    el('div', { class: 'filter-row' }, [statusSel, catSel, zoneSel, state.fridges.length > 1 ? scopeSel : null, sortSel]),
  ]);
  const results = el('div', { class: 'list-results' });
  const pager = el('nav', { class: 'pager', 'aria-label': 'pagination' });
  body.append(controls, results, pager);

  async function load() {
    let data;
    try {
      data = await api('GET', `/api/items${qs({
        q: filters.q,
        status: filters.status,
        category: filters.category,
        zone: filters.zone,
        fridge: filters.scope === 'current' ? state.fridgeId : '',
        sort: filters.sort,
        page: filters.page,
        limit: PAGE_SIZE,
      })}`);
    } catch (err) { showError(err); return; }

    // 마지막 페이지의 항목을 다 처리해서 페이지가 줄어든 경우 한 페이지 앞으로
    if (filters.page > data.totalPages) { filters.page = data.totalPages; return load(); }

    clear(results);
    if (!data.items.length) {
      results.append(el('p', { class: 'empty-note', text: t('list.empty') }));
    } else {
      results.append(el('div', { class: 'table-wrap' }, [el('table', { class: 'data-table clickable' }, [
        el('thead', {}, [el('tr', {}, [
          el('th', { text: t('list.col.food') }), el('th', { text: t('list.col.where') }),
          el('th', { text: t('list.col.expires') }), el('th', { text: t('list.col.status') }),
        ])]),
        el('tbody', {}, data.items.map((item) => {
          const d = ddayInfo(item.days_left);
          const open = () => openDetail(item.id, { onChange: load });
          return el('tr', { tabindex: 0, onclick: open, onkeydown: (e) => { if (e.key === 'Enter') open(); } }, [
            el('td', {}, [
              el('span', { 'aria-hidden': 'true', text: `${emojiOf(item.category)} ` }),
              el('strong', { text: item.name }),
              // 남은 양은 보관 중일 때만 의미가 있다 (다 먹은 음식은 0 이므로 생략)
              item.status === 'active' ? el('span', { class: 'muted', text: ` ${fmtQty(item.quantity)}${item.unit}` }) : null,
            ]),
            el('td', { text: filters.scope === 'all' ? `${item.fridge_name}, ${t(`zone.${item.zone}`)}` : t(`zone.${item.zone}`) }),
            el('td', {}, [
              el('span', { text: item.expires_at }),
              item.status === 'active' ? el('span', { class: `dday-chip level-${d.level}`, text: d.label }) : null,
            ]),
            el('td', { text: t(`status.${item.status}`) }),
          ]);
        })),
      ])]));
    }

    // 페이지 버튼: 이전 / 1 2 3 ... / 다음
    clear(pager);
    const go = (p) => { filters.page = p; load(); };
    pager.append(el('button', { type: 'button', class: 'btn-quiet', text: t('list.prev'), disabled: data.page <= 1, onclick: () => go(data.page - 1) }));
    const first = Math.max(1, data.page - 2);
    const last = Math.min(data.totalPages, first + 4);
    for (let p = first; p <= last; p += 1) {
      pager.append(el('button', { type: 'button', class: `page-num${p === data.page ? ' current' : ''}`, 'aria-current': p === data.page ? 'page' : null, text: p, onclick: () => go(p) }));
    }
    pager.append(el('button', { type: 'button', class: 'btn-quiet', text: t('list.next'), disabled: data.page >= data.totalPages, onclick: () => go(data.page + 1) }));
    pager.append(el('span', { class: 'pager-info', text: t('list.info', { page: data.page, pages: data.totalPages, total: data.total }) }));
  }

  // 조건이 바뀌면 1페이지부터 다시 검색
  controls.addEventListener('submit', (e) => { e.preventDefault(); filters.q = qInput.value.trim(); filters.page = 1; load(); });
  for (const [sel, key] of [[statusSel, 'status'], [catSel, 'category'], [zoneSel, 'zone'], [scopeSel, 'scope'], [sortSel, 'sort']]) {
    sel.addEventListener('change', () => { filters[key] = sel.value; filters.page = 1; load(); });
  }
  load();
}
