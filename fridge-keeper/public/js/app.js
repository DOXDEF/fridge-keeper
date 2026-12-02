/**
 * public/js/app.js
 * ------------------------------------------------------------
 * 프론트엔드 시작점. 페이지가 열리면:
 *   1) 화면 문구를 현재 언어로 바꾸고
 *   2) GET /api/me 로 이미 로그인돼 있는지 확인
 *      - 200 → 바로 냉장고 내부 화면
 *      - 401 → 로그인 화면 (닫힌 냉장고)
 *   3) 버튼·메뉴 이벤트 연결
 */
import { api, setUnauthorizedHandler } from './api.js';
import { applyStatic, setLang, t } from './i18n.js';
import { state, onRender, refresh, loadCatalog, setFridge, resetState } from './state.js';
import { toast, showError } from './dom.js';
import { initAuth, showLoginScreen, showAppImmediately, setAuthMessage } from './auth.js';
import { renderFridge } from './fridge.js';
import { openItemForm } from './itemForm.js';
import { initPanels, openPanel, rerenderPanel } from './panels.js';

const appScreen = document.getElementById('app-screen');

/** 로그인 성공(또는 이미 로그인됨) → 데이터 준비 */
async function enterApp(user) {
  state.user = user;
  await loadCatalog();
  await refresh();
}

/** 열려 있는 창(dialog, 패널) 모두 닫기 */
function closeEverything() {
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  const overlay = document.getElementById('panel-overlay');
  overlay.hidden = true;
  document.body.classList.remove('panel-open');
}

/* ---------------- 언어 전환 ---------------- */
document.querySelectorAll('.lang-switch button').forEach((btn) => {
  btn.addEventListener('click', async () => {
    setLang(btn.dataset.lang);
    document.dispatchEvent(new Event('langchange'));
    if (state.user) {
      // 보관법 이름, 경고 문장처럼 "서버가 만든 문구" 도 새 언어로 다시 받아 온다
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
      await refresh();
      rerenderPanel();
    }
  });
});

/* ---------------- 세션 만료(401) 처리 ---------------- */
setUnauthorizedHandler(() => {
  if (appScreen.hidden) return;
  closeEverything();
  resetState();
  showLoginScreen();
  setAuthMessage(t('session.expired'));
});

/* ---------------- 로그아웃 ---------------- */
document.getElementById('logout-btn').addEventListener('click', async () => {
  try {
    const data = await api('POST', '/api/logout');
    closeEverything();
    resetState();
    showLoginScreen({ closing: true }); // 문이 닫히는 애니메이션
    setAuthMessage(data.message, 'ok');  // "로그아웃했어요. 냉장고 문을 닫았어요."
  } catch (err) {
    showError(err);
  }
});

/* ---------------- 냉장고 선택 ---------------- */
document.getElementById('fridge-select').addEventListener('change', async (e) => {
  setFridge(Number(e.target.value));
  try { await refresh(); } catch (err) { showError(err); }
});

/* ---------------- 위쪽 검색창 → 전체 목록 패널 ---------------- */
document.getElementById('search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = e.target.elements.q.value.trim();
  openPanel('list', { q });
  e.target.reset();
});

/* ---------------- 음식 넣기 버튼들 ---------------- */
document.querySelectorAll('[data-add-zone]').forEach((btn) => {
  btn.addEventListener('click', () => openItemForm({ zone: btn.dataset.addZone }));
});
document.querySelector('[data-action="add"]').addEventListener('click', () => openItemForm());

/* ---------------- 스마트 패널 메뉴 ---------------- */
document.querySelectorAll('[data-panel]').forEach((btn) => {
  btn.addEventListener('click', () => openPanel(btn.dataset.panel));
});

/* ---------------- 시작 ---------------- */
onRender(renderFridge);
initPanels();
initAuth(enterApp);
applyStatic();

(async () => {
  try {
    const { user } = await api('GET', '/api/me', undefined, { silent401: true });
    await enterApp(user);
    showAppImmediately();
  } catch (err) {
    if (err.status && err.status !== 401) toast(err.message, 'error');
    showLoginScreen();
  }
})();

