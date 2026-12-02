/**
 * public/js/itemDetail.js
 * ------------------------------------------------------------
 * 음식 상세 창: 정보 보기 + 행동 버튼
 *   보관 중  : 1개 먹기(수량 -1) / 다 먹었어요 / 버렸어요 / 수정 / 장보기 담기 / 삭제
 *   먹음·버림: 냉장고로 되돌리기 / 장보기 담기 / 삭제
 *
 * 버튼마다 서버 API 를 부르고, 서버가 보낸 메시지를 알림으로 보여 준다. [R11]
 */
import { api } from './api.js';
import { refresh } from './state.js';
import { el, clear, toast, showError, ddayInfo, fmtQty, confirmDialog } from './dom.js';
import { t } from './i18n.js';
import { openItemForm } from './itemForm.js';
import { emojiOf } from './fridge.js';

const dialog = document.getElementById('detail-dialog');

/**
 * @param {number} id 음식 id
 * @param {object} [opts] { onChange } 전체 목록 패널처럼 다른 화면도 새로고침해야 할 때
 */
export async function openDetail(id, opts = {}) {
  let item;
  try {
    ({ item } = await api('GET', `/api/items/${id}`)); // 최신 상태로 다시 조회 (공유 냉장고에서 누가 바꿨을 수 있음)
  } catch (err) {
    showError(err);
    return;
  }

  const afterChange = async () => {
    await refresh();
    if (opts.onChange) await opts.onChange();
  };

  /** 행동 버튼 공통 처리: API 호출 → 메시지 → 창 닫기 → 새로고침 */
  const act = (fn) => async () => {
    try {
      const data = await fn();
      toast(data.message);
      dialog.close();
      await afterChange();
    } catch (err) {
      showError(err);
    }
  };

  const d = ddayInfo(item.days_left);
  const active = item.status === 'active';
  const unit = item.unit;

  const row = (labelKey, value) => (value || value === 0
    ? [el('dt', { text: t(labelKey) }), el('dd', { text: value })]
    : []);

  const actions = [];
  if (active) {
    actions.push(
      el('button', { type: 'button', class: 'btn-soft', text: t('action.consume', { unit }),
        onclick: act(() => api('PATCH', `/api/items/${item.id}/consume`, { amount: 1 })) }),
      el('button', { type: 'button', class: 'btn-primary', text: t('action.eaten'),
        onclick: act(() => api('PATCH', `/api/items/${item.id}/status`, { status: 'eaten' })) }),
      el('button', { type: 'button', class: 'btn-warn', text: t('action.discard'),
        onclick: act(() => api('PATCH', `/api/items/${item.id}/status`, { status: 'discarded' })) }),
    );
  } else {
    actions.push(el('button', { type: 'button', class: 'btn-primary', text: t('action.restore'),
      onclick: act(() => api('PATCH', `/api/items/${item.id}/status`, { status: 'active' })) }));
  }

  const secondary = [
    active ? el('button', { type: 'button', class: 'btn-quiet', text: t('action.edit'),
      onclick: () => { dialog.close(); openItemForm({ item, onSaved: opts.onChange }); } }) : null,
    el('button', { type: 'button', class: 'btn-quiet', text: t('action.rebuy'),
      onclick: async () => {
        try { toast((await api('POST', `/api/shopping/from-item/${item.id}`)).message); } catch (err) { showError(err); }
      } }),
    // 삭제 버튼은 권한이 있을 때만 보여 준다 (서버도 403 으로 다시 막는다)
    item.can_delete ? el('button', { type: 'button', class: 'btn-quiet danger', text: t('action.delete'),
      onclick: async () => {
        if (!(await confirmDialog(t('confirm.delete', { name: item.name })))) return;
        await act(() => api('DELETE', `/api/items/${item.id}`))();
      } }) : null,
  ];

  // append() 는 null 을 "null" 글자로 넣어 버리므로, 없는 부분(null)은 미리 걸러 낸다
  const parts = [
    el('header', { class: 'sheet-head detail-head' }, [
      el('span', { class: 'detail-emoji', 'aria-hidden': 'true', text: emojiOf(item.category) }),
      el('div', {}, [
        el('h2', { text: item.name }),
        el('span', { class: `dday-chip level-${active ? d.level : 'done'}`, text: active ? d.label : t(`status.${item.status}`) }),
      ]),
      el('button', { type: 'button', class: 'btn-close', 'aria-label': t('action.close'), text: '✕', onclick: () => dialog.close() }),
    ]),
    el('dl', { class: 'detail-list' }, [
      ...row('detail.qty', `${fmtQty(item.quantity)}${unit}`),
      ...row('detail.zone', `${t(`zone.${item.zone}`)}, ${t(`cat.${item.category}`)}`),
      ...row('detail.purchased', item.purchased_at),
      ...row('detail.expires', item.expires_at),
      ...row('detail.finished', item.finished_at),
      ...row('detail.fridge', item.fridge_name),
      ...row('detail.addedBy', item.added_by),
      ...row('detail.memo', item.memo),
    ]),
    item.method ? el('div', { class: 'detail-method' }, [
      el('strong', { text: `${t('detail.method')}: ${item.method.title}` }),
      el('p', { text: item.method.how }),
    ]) : null,
    el('div', { class: 'detail-actions' }, actions),
    el('div', { class: 'detail-secondary' }, secondary),
  ];
  clear(dialog).append(...parts.filter(Boolean));
  dialog.showModal();
}
