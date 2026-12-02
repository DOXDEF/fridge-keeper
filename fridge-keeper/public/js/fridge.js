/**
 * public/js/fridge.js
 * ------------------------------------------------------------
 * 열린 냉장고 내부 그리기
 *  - 냉동실 / 냉장 선반 / 채소칸 / 도어 포켓 / 실온 바구니 에 음식 배치
 *  - 음식 카드는 유통기한까지 남은 일수에 따라 색이 다르다 (D-day 강조)
 *  - 오른쪽 문 스마트 패널: "오늘 먹어야 할 것", "낭비 경고"
 *
 * 모든 사용자 데이터는 el() → textContent 로 넣는다 [R11]
 */
import { state, currentFridge, FRIDGE_VIEW_LIMIT } from './state.js';
import { el, clear, ddayInfo, fmtQty } from './dom.js';
import { t } from './i18n.js';
import { openDetail } from './itemDetail.js';

const ZONES = ['freezer', 'shelf', 'crisper', 'door', 'pantry'];

/** 카테고리 이모지 (catalog 를 아직 못 받았으면 기본값) */
export function emojiOf(category) {
  return state.catalog?.categories?.[category]?.emoji || '📦';
}

/** 음식 카드 하나 */
function foodCard(item) {
  const d = ddayInfo(item.days_left);
  const qty = `${fmtQty(item.quantity)}${item.unit}`;
  return el('button', {
    type: 'button',
    class: `food-card level-${d.level}`,
    'aria-label': `${item.name}, ${d.label}, ${qty}`,
    onclick: () => openDetail(item.id),
  }, [
    el('span', { class: 'food-emoji', 'aria-hidden': 'true', text: emojiOf(item.category) }),
    el('span', { class: 'food-name', text: item.name }),
    el('span', { class: 'food-meta' }, [
      el('span', { class: 'dday', text: d.label }),
      el('span', { class: 'qty', text: qty }),
    ]),
    // 공유 냉장고에서 다른 사람이 넣은 음식이면 이름 이니셜 표시
    item.is_mine ? null : el('span', { class: 'owner-dot', title: item.added_by, text: item.added_by.slice(0, 1) }),
  ]);
}

/** 위쪽 냉장고 선택 드롭다운 */
function renderFridgeSelect() {
  const select = document.getElementById('fridge-select');
  clear(select);
  for (const f of state.fridges) {
    const label = f.member_count > 1 ? `${f.name} (${t('header.shared')} ${f.member_count})` : f.name;
    select.append(el('option', { value: f.id, text: label, selected: f.id === state.fridgeId }));
  }
}

/** 각 보관 칸에 음식 넣기 */
function renderZones() {
  for (const zone of ZONES) {
    const box = document.querySelector(`[data-zone="${zone}"] .zone-items`);
    if (!box) continue;
    clear(box);
    const items = state.items.filter((i) => i.zone === zone); // 이미 서버에서 기한 임박순 정렬
    if (!items.length) {
      box.append(el('p', { class: 'zone-empty', text: t('zone.empty') }));
      continue;
    }
    items.forEach((item) => box.append(foodCard(item)));
  }
  const note = document.getElementById('more-note');
  note.hidden = state.total <= state.items.length;
  note.textContent = t('more.items', { shown: FRIDGE_VIEW_LIMIT });
}

/** 오늘 먹어야 할 것: 기한이 지났거나 2일 이내인 음식, 최대 6개 */
function renderToday() {
  const list = clear(document.getElementById('today-list'));
  const urgent = state.items.filter((i) => i.days_left <= 2).slice(0, 6);
  if (!urgent.length) {
    list.append(el('li', { class: 'muted', text: t('panel.today.empty') }));
    return;
  }
  for (const item of urgent) {
    const d = ddayInfo(item.days_left);
    list.append(el('li', {}, [
      el('button', { type: 'button', class: `today-item level-${d.level}`, onclick: () => openDetail(item.id) }, [
        el('span', { 'aria-hidden': 'true', text: emojiOf(item.category) }),
        el('span', { class: 'today-name', text: item.name }),
        el('span', { class: 'dday', text: d.label }),
      ]),
    ]));
  }
}

/** 낭비 경고: 최대 3개, 첫 번째 조언까지 */
function renderWarnings() {
  const list = clear(document.getElementById('warn-list'));
  if (!state.warnings.length) {
    list.append(el('li', { class: 'muted', text: t('panel.warnings.empty') }));
    return;
  }
  for (const w of state.warnings.slice(0, 3)) {
    list.append(el('li', { class: 'warn-item' }, [
      el('p', { class: 'warn-msg', text: w.message }),
      w.tips[0] ? el('p', { class: 'warn-tip', text: w.tips[0] }) : null,
    ]));
  }
}

export function renderFridge() {
  if (!state.user) return;
  document.getElementById('user-name').textContent = state.user.name;
  renderFridgeSelect();
  renderZones();
  renderToday();
  renderWarnings();
  const f = currentFridge();
  document.getElementById('open-fridge').dataset.shared = f && f.member_count > 1 ? 'true' : 'false';
}
