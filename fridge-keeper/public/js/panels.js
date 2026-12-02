/**
 * public/js/panels.js
 * ------------------------------------------------------------
 * 오른쪽 문 스마트 패널의 메뉴를 누르면 뜨는 큰 화면 (장보기 / 리포트 / 전체 목록 / 공유)
 * 각 패널은 render(body, opts) 함수를 가진 모듈이다.
 */
import { clear } from './dom.js';
import { t } from './i18n.js';
import { refresh } from './state.js';
import * as shopping from './panels/shopping.js';
import * as report from './panels/report.js';
import * as list from './panels/list.js';
import * as share from './panels/share.js';

const PANELS = {
  shopping: { titleKey: 'shopping.title', mod: shopping },
  report: { titleKey: 'report.title', mod: report },
  list: { titleKey: 'list.title', mod: list },
  share: { titleKey: 'share.title', mod: share },
};

const overlay = document.getElementById('panel-overlay');
const titleEl = document.getElementById('panel-title');
const bodyEl = document.getElementById('panel-body');
let current = null; // { name, opts }
let lastFocus = null;

export function openPanel(name, opts = {}) {
  const panel = PANELS[name];
  if (!panel) return;
  if (overlay.hidden) lastFocus = document.activeElement;
  current = { name, opts };
  titleEl.textContent = t(panel.titleKey);
  clear(bodyEl);
  overlay.hidden = false;
  document.body.classList.add('panel-open');
  panel.mod.render(bodyEl, opts);
  overlay.querySelector('.btn-close').focus();
}

export async function closePanel() {
  if (overlay.hidden) return;
  overlay.hidden = true;
  document.body.classList.remove('panel-open');
  current = null;
  clear(bodyEl);
  if (lastFocus) lastFocus.focus();
  await refresh(); // 패널에서 바뀐 내용(공유, 장보기→냉장고 등)을 냉장고 화면에 반영
}

/** 언어를 바꿨을 때 열려 있는 패널 다시 그리기 */
export function rerenderPanel() {
  if (current) openPanel(current.name, current.opts);
}

export function initPanels() {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-panel]')) closePanel();
  });
  document.addEventListener('keydown', (e) => {
    // dialog 가 열려 있으면 ESC 는 dialog 가 먼저 처리한다
    if (e.key === 'Escape' && !overlay.hidden && !document.querySelector('dialog[open]')) closePanel();
  });
}
