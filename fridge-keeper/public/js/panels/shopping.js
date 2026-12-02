/**
 * public/js/panels/shopping.js
 * ------------------------------------------------------------
 * 장보기 목록 패널
 *  - 직접 추가 / 체크 / 빼기 / 체크한 항목 정리
 *  - "냉장고에 넣기": 음식 추가 폼을 미리 채워 열고, 저장되면 이 항목을 목록에서 뺀다
 *  - 최근 자주 버린 음식이면 "자주 버림" 배지 + 경고 메시지
 */
import { api } from '../api.js';
import { el, clear, toast, showError, fmtQty } from '../dom.js';
import { t } from '../i18n.js';
import { openItemForm } from '../itemForm.js';
import { emojiOf } from '../fridge.js';

export async function render(body) {
  const nameInput = el('input', { name: 'name', maxlength: 40, placeholder: t('shopping.name.ph'), required: true });
  const qtyInput = el('input', { name: 'quantity', type: 'number', min: '0.01', step: 'any', value: 1, 'aria-label': t('form.quantity') });
  const unitInput = el('input', { name: 'unit', maxlength: 10, placeholder: t('form.unit.ph'), 'aria-label': t('form.unit') });
  const error = el('p', { class: 'form-error', role: 'alert' });
  const listEl = el('ul', { class: 'shop-list' });
  const clearBtn = el('button', { type: 'button', class: 'btn-quiet', text: t('shopping.clear') });

  const addForm = el('form', { class: 'inline-form shop-add', novalidate: true }, [
    nameInput, qtyInput, unitInput,
    el('button', { type: 'submit', class: 'btn-primary', text: t('shopping.add') }),
  ]);

  async function load() {
    let items;
    try {
      ({ items } = await api('GET', '/api/shopping'));
    } catch (err) { showError(err); return; }
    clear(listEl);
    clearBtn.hidden = !items.some((i) => i.is_checked);
    if (!items.length) {
      listEl.append(el('li', { class: 'empty-note', text: t('shopping.empty') }));
      return;
    }
    for (const item of items) {
      const checkbox = el('input', { type: 'checkbox', checked: item.is_checked, 'aria-label': item.name });
      checkbox.addEventListener('change', async () => {
        try { await api('PUT', `/api/shopping/${item.id}`, { is_checked: checkbox.checked }); await load(); } catch (err) { showError(err); }
      });
      listEl.append(el('li', { class: `shop-item${item.is_checked ? ' checked' : ''}` }, [
        el('label', { class: 'shop-main' }, [
          checkbox,
          el('span', { 'aria-hidden': 'true', text: emojiOf(item.category) }),
          el('span', { class: 'shop-name', text: item.name }),
          el('span', { class: 'shop-qty', text: `${fmtQty(item.quantity)}${item.unit}` }),
          item.warning ? el('span', { class: 'badge warn', title: item.warning.message, text: t('shopping.warn') }) : null,
        ]),
        item.warning ? el('p', { class: 'shop-warning', text: `${item.warning.message} ${item.warning.tips[0] || ''}` }) : null,
        el('div', { class: 'shop-actions' }, [
          el('button', { type: 'button', class: 'btn-soft', text: t('shopping.toFridge'),
            onclick: () => openItemForm({
              prefill: { name: item.name, quantity: item.quantity, unit: item.unit, category: item.category },
              // 음식이 냉장고에 들어가면 장보기 목록에서 자동으로 뺀다
              onSaved: async () => { await api('DELETE', `/api/shopping/${item.id}`); await load(); },
            }) }),
          el('button', { type: 'button', class: 'btn-quiet', text: t('shopping.delete'),
            onclick: async () => {
              try { toast((await api('DELETE', `/api/shopping/${item.id}`)).message); await load(); } catch (err) { showError(err); }
            } }),
        ]),
      ]));
    }
  }

  addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.textContent = '';
    try {
      const data = await api('POST', '/api/shopping', { name: nameInput.value, quantity: qtyInput.value, unit: unitInput.value });
      toast(data.message);
      addForm.reset();
      qtyInput.value = 1;
      nameInput.focus();
      await load();
    } catch (err) {
      error.textContent = err.message; // 예: 409 이미 목록에 있음
    }
  });

  clearBtn.addEventListener('click', async () => {
    try { toast((await api('DELETE', '/api/shopping/checked')).message); await load(); } catch (err) { showError(err); }
  });

  body.append(addForm, error, listEl, el('div', { class: 'panel-foot' }, [clearBtn]));
  await load();
}
