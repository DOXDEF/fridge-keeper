/**
 * public/js/itemForm.js
 * ------------------------------------------------------------
 * 음식 넣기 / 수정 폼 (dialog)
 *
 * 똑똑한 입력 도우미 3가지
 *  1) 카테고리 기본 유통기한: 카테고리 + 보관 위치(냉장/냉동/실온)로 날짜를 자동 제안
 *  2) 채소·과일 보관법 가이드: 이름을 입력하면 대중적인 보관법 카드가 나오고,
 *     고른 방법에 따라 보관 위치와 소비기한이 바뀐다 (예: 바나나 실온 4일 / 냉동 60일)
 *  3) 낭비 경고: 최근 자주 버린 음식이면 폼 위에 경고와 조언을 보여 준다
 *
 * 날짜를 사용자가 직접 바꾸면(expiresTouched) 그 뒤로는 자동 제안이 날짜를 덮어쓰지 않는다.
 */
import { api, qs } from './api.js';
import { state, loadCatalog, refresh } from './state.js';
import { el, clear, toast, debounce, todayStr, addDays } from './dom.js';
import { t } from './i18n.js';

const dialog = document.getElementById('item-dialog');
const CATEGORY_ORDER = ['vegetable', 'fruit', 'meat', 'seafood', 'dairy', 'egg', 'tofu', 'sidedish', 'beverage', 'sauce', 'frozen', 'bakery', 'etc'];
const ZONE_ORDER = ['freezer', 'shelf', 'crisper', 'door', 'pantry'];

/**
 * @param {object} opts
 *   item     : 수정할 음식 (없으면 새로 추가)
 *   zone     : 새로 추가할 때 미리 고를 보관 위치 (냉장고 칸의 "넣기" 버튼)
 *   prefill  : 장보기 목록에서 "냉장고에 넣기" 할 때 미리 채울 값 { name, quantity, unit, category }
 *   onSaved  : 저장 성공 후 실행할 함수
 */
export async function openItemForm({ item = null, zone = null, prefill = null, onSaved = null } = {}) {
  const catalog = await loadCatalog();
  const editing = Boolean(item);
  const src = item || prefill || {};

  // ---- 폼 내부 상태 ----
  let guide = null;                       // 현재 이름에 맞는 채소·과일 가이드
  let methodId = item?.method?.id ?? null; // 선택한 보관법
  let expiresTouched = editing;           // 수정 모드는 기존 날짜 유지
  let categoryTouched = editing || Boolean(prefill?.category && prefill.category !== 'etc');
  let zoneTouched = editing || Boolean(zone);
  let lastSuggestion = null;

  // ---- 입력 요소 만들기 ----
  const nameInput = el('input', { name: 'name', required: true, maxlength: 40, value: src.name || '', placeholder: t('form.name.ph'), autocomplete: 'off' });
  const categorySelect = el('select', { name: 'category' },
    CATEGORY_ORDER.map((c) => el('option', { value: c, text: `${catalog.categories[c].emoji} ${t(`cat.${c}`)}` })));
  categorySelect.value = src.category || 'vegetable';
  const zoneSelect = el('select', { name: 'zone' },
    ZONE_ORDER.map((z) => el('option', { value: z, text: `${catalog.zones[z].emoji} ${t(`zone.${z}`)}` })));
  zoneSelect.value = item?.zone || zone || catalog.categories[categorySelect.value].defaultZone;
  const fridgeSelect = el('select', { name: 'fridge_id' },
    state.fridges.map((f) => el('option', { value: f.id, text: f.name })));
  fridgeSelect.value = String(item?.fridge_id || state.fridgeId);
  const qtyInput = el('input', { name: 'quantity', type: 'number', min: '0.01', step: 'any', max: 9999, value: src.quantity ?? 1 });
  const unitInput = el('input', { name: 'unit', maxlength: 10, value: src.unit || '', placeholder: t('form.unit.ph') });
  const purchasedInput = el('input', { name: 'purchased_at', type: 'date', value: item?.purchased_at || todayStr() });
  const expiresInput = el('input', { name: 'expires_at', type: 'date', value: item?.expires_at || '' });
  const memoInput = el('textarea', { name: 'memo', maxlength: 200, rows: 2, placeholder: t('form.memo.ph') });
  memoInput.value = item?.memo || '';

  const warningBox = el('div', { class: 'form-warning', hidden: true, role: 'note' });
  const guideBox = el('fieldset', { class: 'guide-box', hidden: true });
  const suggestLine = el('p', { class: 'suggest-line' });
  const applyBtn = el('button', { type: 'button', class: 'btn-link', text: t('form.apply'), hidden: true });
  const errorLine = el('p', { class: 'form-error', role: 'alert' });

  const field = (labelKey, control, extraClass = '') =>
    el('label', { class: `field ${extraClass}` }, [el('span', { text: t(labelKey) }), control]);

  const form = el('form', { class: 'item-form', novalidate: true }, [
    el('header', { class: 'sheet-head' }, [
      el('h2', { text: t(editing ? 'form.title.edit' : 'form.title.add') }),
      el('button', { type: 'button', class: 'btn-close', 'aria-label': t('action.close'), text: '✕', onclick: () => dialog.close() }),
    ]),
    warningBox,
    field('form.name', nameInput, 'wide'),
    guideBox,
    el('div', { class: 'field-row' }, [field('form.category', categorySelect), field('form.zone', zoneSelect)]),
    state.fridges.length > 1 ? field('form.fridge', fridgeSelect, 'wide') : null,
    el('div', { class: 'field-row' }, [field('form.quantity', qtyInput), field('form.unit', unitInput)]),
    el('div', { class: 'field-row' }, [field('form.purchased', purchasedInput), field('form.expires', expiresInput)]),
    el('div', { class: 'suggest' }, [suggestLine, applyBtn]),
    field('form.memo', memoInput, 'wide'),
    errorLine,
    el('div', { class: 'sheet-actions' }, [
      el('button', { type: 'button', class: 'btn-quiet', text: t('form.cancel'), onclick: () => dialog.close() }),
      el('button', { type: 'submit', class: 'btn-primary', text: t(editing ? 'form.save.edit' : 'form.save.add') }),
    ]),
  ]);

  /* ---------- 유통기한 제안 계산 (서버 lib/validators.js suggestExpiry 와 같은 규칙) ---------- */
  function computeSuggestion() {
    const purchased = purchasedInput.value || todayStr();
    const method = guide?.methods.find((m) => m.id === methodId);
    if (method) {
      return { date: addDays(purchased, method.days), why: t('form.suggest.method', { title: method.title, days: method.days }) };
    }
    const cat = categorySelect.value;
    const z = zoneSelect.value;
    const days = catalog.categories[cat]?.days?.[catalog.zones[z].temp];
    if (!days) return null;
    return { date: addDays(purchased, days), why: t('form.suggest.preset', { cat: t(`cat.${cat}`), zone: t(`zone.${z}`), days }) };
  }

  function updateSuggestion() {
    lastSuggestion = computeSuggestion();
    if (!lastSuggestion) {
      suggestLine.textContent = t('form.noSuggest');
      applyBtn.hidden = true;
      return;
    }
    suggestLine.textContent = t('form.suggest', lastSuggestion);
    if (!expiresTouched) expiresInput.value = lastSuggestion.date; // 직접 고친 적 없으면 자동 입력
    applyBtn.hidden = expiresInput.value === lastSuggestion.date;
  }

  /* ---------- 보관법 카드 그리기 ---------- */
  function renderGuide() {
    clear(guideBox);
    if (!guide) { guideBox.hidden = true; return; }
    guideBox.hidden = false;
    guideBox.append(el('legend', { text: t('form.guide.title', { name: guide.name }) }));
    const options = [...guide.methods.map((m) => ({ id: m.id, m })), { id: null, m: null }];
    for (const { id, m } of options) {
      const radio = el('input', { type: 'radio', name: 'method', value: id ?? '', checked: methodId === id });
      radio.addEventListener('change', () => {
        methodId = id;
        if (m) { zoneSelect.value = m.zone; zoneTouched = true; }
        expiresTouched = false; // 보관법을 바꾸면 새 기한을 다시 제안
        renderGuide();
        updateSuggestion();
      });
      guideBox.append(el('label', { class: `method-card${methodId === id ? ' selected' : ''}${m?.recommended ? ' rec' : ''}` }, [
        radio,
        m
          ? el('span', { class: 'method-body' }, [
            el('span', { class: 'method-top' }, [
              el('strong', { text: m.title }),
              el('span', { class: 'method-days', text: t('form.guide.days', { days: m.days }) }),
            ]),
            m.recommended ? el('span', { class: 'method-rec', text: t('form.guide.rec') }) : null,
            el('span', { class: 'method-how', text: m.how }),
          ])
          : el('span', { class: 'method-body' }, [el('strong', { text: t('form.guide.none') })]),
      ]));
    }
    guideBox.append(el('p', { class: 'guide-tip', text: guide.tip }));
  }

  /* ---------- 낭비 경고 그리기 ---------- */
  function renderWarning(warning) {
    clear(warningBox);
    warningBox.hidden = !warning;
    if (!warning) return;
    warningBox.append(
      el('strong', { text: t('form.warning.title') }),
      el('p', { text: warning.message }),
      el('ul', {}, warning.tips.map((tip) => el('li', { text: tip }))),
    );
  }

  /* ---------- 이름이 바뀌면: 가이드 + 경고를 서버에 물어본다 ---------- */
  async function lookupName() {
    const name = nameInput.value.trim();
    if (!name) { guide = null; renderGuide(); renderWarning(null); updateSuggestion(); return; }
    try {
      const [g, w] = await Promise.all([
        api('GET', `/api/guides/match${qs({ name })}`),
        api('GET', `/api/reports/warning${qs({ name })}`),
      ]);
      if (nameInput.value.trim() !== name) return; // 그 사이 이름이 또 바뀌었으면 무시
      guide = g.guide;
      if (guide) {
        if (!categoryTouched) categorySelect.value = guide.category;
        // 이미 고른 보관법이 이 가이드에 없으면, 현재 위치에 맞는 방법 → 추천 방법 순으로 선택
        if (!guide.methods.some((m) => m.id === methodId)) {
          const sameZone = zoneTouched ? guide.methods.find((m) => m.zone === zoneSelect.value) : null;
          const pick = sameZone || guide.methods.find((m) => m.recommended) || guide.methods[0];
          methodId = editing && !item.method ? null : pick.id;
          if (methodId) zoneSelect.value = pick.zone;
        }
      } else {
        methodId = null;
        if (!categoryTouched) categorySelect.value = 'etc';
        if (!zoneTouched) zoneSelect.value = catalog.categories[categorySelect.value].defaultZone;
      }
      renderGuide();
      renderWarning(w.warning);
      updateSuggestion();
    } catch { /* 도우미 기능이라 실패해도 폼은 계속 쓸 수 있게 조용히 넘어간다 */ }
  }

  /* ---------- 이벤트 ---------- */
  nameInput.addEventListener('input', debounce(lookupName, 300));
  categorySelect.addEventListener('change', () => {
    categoryTouched = true;
    if (!zoneTouched && !methodId) zoneSelect.value = catalog.categories[categorySelect.value].defaultZone;
    updateSuggestion();
  });
  zoneSelect.addEventListener('change', () => {
    zoneTouched = true;
    // 고른 보관법과 위치가 안 맞으면 → 그 위치의 방법으로 바꾸거나, 없으면 보관법 해제
    const current = guide?.methods.find((m) => m.id === methodId);
    if (current && current.zone !== zoneSelect.value) {
      const other = guide.methods.find((m) => m.zone === zoneSelect.value);
      methodId = other ? other.id : null;
      expiresTouched = false;
      renderGuide();
    }
    updateSuggestion();
  });
  purchasedInput.addEventListener('change', updateSuggestion);
  expiresInput.addEventListener('change', () => {
    expiresTouched = true;
    applyBtn.hidden = !lastSuggestion || expiresInput.value === lastSuggestion.date;
  });
  applyBtn.addEventListener('click', () => {
    if (!lastSuggestion) return;
    expiresInput.value = lastSuggestion.date;
    expiresTouched = false;
    applyBtn.hidden = true;
  });

  /* ---------- 저장: POST(추가) 또는 PUT(수정) ---------- */
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorLine.textContent = '';
    const body = {
      name: nameInput.value,
      category: categorySelect.value,
      zone: zoneSelect.value,
      fridge_id: Number(fridgeSelect.value),
      quantity: qtyInput.value,
      unit: unitInput.value,
      purchased_at: purchasedInput.value,
      expires_at: expiresInput.value,
      memo: memoInput.value,
      method_id: methodId, // null 이면 "보관법 없이"
    };
    const submitBtn = form.querySelector('button[type=submit]');
    submitBtn.disabled = true;
    try {
      const data = editing
        ? await api('PUT', `/api/items/${item.id}`, body)
        : await api('POST', '/api/items', body);
      dialog.close();
      toast(data.message);           // 서버 메시지 [R11]
      if (onSaved) await onSaved(data.item);
      await refresh();
    } catch (err) {
      errorLine.textContent = err.message; // 400/404 등 서버가 알려 준 이유
      if (err.field && form.elements[err.field]) form.elements[err.field].focus();
    } finally {
      submitBtn.disabled = false;
    }
  });

  clear(dialog).append(form);
  dialog.showModal();
  nameInput.focus();
  updateSuggestion();
  if (nameInput.value) lookupName();
}
