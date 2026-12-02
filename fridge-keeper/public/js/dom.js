/**
 * public/js/dom.js
 * ------------------------------------------------------------
 * 화면 요소를 만드는 공통 도우미.
 *
 * [R11] XSS(스크립트 삽입) 방지 원칙
 *   사용자가 입력한 데이터(음식 이름, 메모, 사용자 이름 등)는 절대 innerHTML 로 넣지 않는다.
 *   el() 함수는 글자를 항상 textContent 로 넣기 때문에,
 *   누군가 음식 이름을 "<img src=x onerror=alert(1)>" 로 저장해도
 *   태그로 해석되지 않고 그냥 글자로 보인다.
 */
import { t } from './i18n.js';

/**
 * 요소 만들기.
 *   el('button', { class: 'btn', text: '저장', onclick: fn, dataset: { id: 3 } }, [자식들])
 * - text  : textContent 로 설정 (안전)
 * - on*   : 이벤트 리스너
 * - 그 외 : setAttribute (단, false/null/undefined 면 생략)
 */
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'text') node.textContent = String(value);
    else if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else if (key === 'value') node.value = value;
    else if (key === 'checked' || key === 'selected' || key === 'disabled' || key === 'hidden') node[key] = Boolean(value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of [].concat(children)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

/** 요소 안을 비우기 (innerHTML = '' 대신 replaceChildren 사용) */
export function clear(node) {
  node.replaceChildren();
  return node;
}

/* ---------------- 알림(toast): 서버 메시지 표시 [R11] ---------------- */
export function toast(message, type = 'ok') {
  const box = document.getElementById('toasts');
  const item = el('div', { class: `toast ${type}`, role: type === 'error' ? 'alert' : 'status', text: message });
  box.append(item);
  setTimeout(() => item.classList.add('out'), 3200);
  setTimeout(() => item.remove(), 3700);
}

/** API 에러를 알림으로 보여 주는 공통 처리 */
export function showError(err) {
  toast(err.message || String(err), 'error');
}

/* ---------------- D-day 표시 ---------------- */
/**
 * 남은 일수 → 색상 단계와 글자
 *   지남(-) : expired (회색)   0~2일 : urgent (빨강)
 *   3~6일   : soon (주황)      7일~  : fresh (초록)
 */
export function ddayInfo(daysLeft) {
  if (daysLeft < 0) return { level: 'expired', label: t('dday.over', { n: -daysLeft }) };
  if (daysLeft === 0) return { level: 'urgent', label: t('dday.today') };
  if (daysLeft <= 2) return { level: 'urgent', label: t('dday.left', { n: daysLeft }) };
  if (daysLeft <= 6) return { level: 'soon', label: t('dday.left', { n: daysLeft }) };
  return { level: 'fresh', label: t('dday.left', { n: daysLeft }) };
}

/** 숫자 깔끔하게 (2.50 → 2.5, 3.00 → 3) */
export function fmtQty(n) {
  return String(Math.round(Number(n) * 100) / 100);
}

/** 오늘 날짜 'YYYY-MM-DD' (브라우저 로컬 시간) */
export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 'YYYY-MM-DD' + n일 */
export function addDays(s, n) {
  const [y, m, d] = s.split('-').map(Number);
  const date = new Date(y, m - 1, d + n);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** 디바운스: 입력이 멈춘 뒤 wait ms 후에 한 번만 실행 (이름 입력 중 API 과다 호출 방지) */
export function debounce(fn, wait = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/* ---------------- 확인 창 (브라우저 confirm() 대신 직접 만든 dialog) ---------------- */
export function confirmDialog(message, okLabel) {
  const dlg = document.getElementById('confirm-dialog');
  return new Promise((resolve) => {
    const done = (value) => { dlg.close(); resolve(value); };
    clear(dlg).append(
      el('p', { class: 'confirm-msg', text: message }),
      el('div', { class: 'sheet-actions' }, [
        el('button', { type: 'button', class: 'btn-quiet', text: t('confirm.cancel'), onclick: () => done(false) }),
        el('button', { type: 'button', class: 'btn-danger', text: okLabel || t('confirm.ok'), onclick: () => done(true) }),
      ]),
    );
    dlg.addEventListener('cancel', () => resolve(false), { once: true }); // ESC 키
    dlg.showModal();
  });
}
