/**
 * public/js/auth.js
 * ------------------------------------------------------------
 * 로그인 화면 (닫힌 스마트 냉장고)
 *  - 로그인 / 회원가입 탭 전환
 *  - 폼 제출 → fetch 로 /api/login, /api/register 호출 [R11]
 *  - 성공하면 냉장고 문이 양쪽으로 열리는 애니메이션 후 앱 화면으로 입장
 *  - 로그아웃하면 문이 다시 닫히는 애니메이션
 */
import { api } from './api.js';

const loginScreen = document.getElementById('login-screen');
const appScreen = document.getElementById('app-screen');
const fridgeEl = document.getElementById('fridge-closed');
const msgEl = document.getElementById('auth-msg');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');

// "동작 줄이기" 를 켠 사용자에게는 애니메이션을 짧게 (접근성)
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const DOOR_MS = reduceMotion ? 50 : 1150;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 서버 메시지를 스마트 스크린에 표시. textContent 로 넣는다 [R11] */
function showMessage(text, type = 'error') {
  msgEl.textContent = text;
  msgEl.dataset.type = type;
}

/** 로그인 ↔ 회원가입 탭 */
function switchTab(name) {
  const isLogin = name === 'login';
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  document.getElementById('tab-login').setAttribute('aria-selected', String(isLogin));
  document.getElementById('tab-register').setAttribute('aria-selected', String(!isLogin));
  showMessage('');
  (isLogin ? loginForm : registerForm).querySelector('input').focus();
}

/** 문 열기 애니메이션 → 끝나면 앱 화면 보이기 */
async function openDoors() {
  fridgeEl.classList.add('opening');      // CSS: 왼쪽 문은 왼쪽 경첩, 오른쪽 문은 오른쪽 경첩 기준으로 회전
  await wait(DOOR_MS);
  loginScreen.classList.add('fade-out');  // 냉장고 안으로 들어가는 느낌으로 확대 + 페이드
  await wait(reduceMotion ? 0 : 380);
  loginScreen.hidden = true;
  loginScreen.classList.remove('fade-out');
  fridgeEl.classList.remove('opening');
  appScreen.hidden = false;
  appScreen.classList.add('fade-in');
  setTimeout(() => appScreen.classList.remove('fade-in'), 500);
}

/**
 * 로그인 화면 보이기.
 * closing=true 이면 "열린 문이 닫히는" 애니메이션을 보여 준다 (로그아웃 시).
 */
export function showLoginScreen({ closing = false } = {}) {
  appScreen.hidden = true;
  loginScreen.hidden = false;
  loginForm.reset();
  registerForm.reset();
  if (closing && !reduceMotion) {
    fridgeEl.classList.add('no-transition', 'opening'); // 문이 열린 상태로 즉시 세팅
    void fridgeEl.offsetWidth;                           // 강제로 레이아웃 계산 (애니메이션 시작점 확정)
    fridgeEl.classList.remove('no-transition');
    requestAnimationFrame(() => fridgeEl.classList.remove('opening')); // → 닫히는 전환 실행
  }
}

/** 이미 로그인된 상태로 페이지를 열었을 때: 애니메이션 없이 바로 앱 화면 */
export function showAppImmediately() {
  loginScreen.hidden = true;
  appScreen.hidden = false;
}

export function setAuthMessage(text, type) {
  showMessage(text, type);
}

/**
 * 로그인 화면 이벤트 연결.
 * @param {(user) => Promise} onLoggedIn  로그인 성공 시 데이터 불러오기 (문 열기 전에 실행)
 */
export function initAuth(onLoggedIn) {
  document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.authTab));
  });

  async function submit(form, path) {
    const button = form.querySelector('button[type=submit]');
    const body = Object.fromEntries(new FormData(form)); // { email, password, (name) }
    button.disabled = true;
    showMessage('');
    try {
      // silent401: 로그인 실패(401)는 "세션 만료" 처리 대신 이 화면에서 메시지만 보여 준다
      const data = await api('POST', path, body, { silent401: true });
      showMessage(data.message, 'ok');           // "앨리스님, 어서 오세요!"
      await onLoggedIn(data.user);               // 냉장고 데이터 먼저 불러오고
      await openDoors();                         // 문 열기
      showMessage('');
    } catch (err) {
      showMessage(err.message);                  // 서버가 보낸 에러 메시지 그대로 (예: 409 이미 가입된 이메일)
      if (err.field && form.elements[err.field]) form.elements[err.field].focus();
    } finally {
      button.disabled = false;
    }
  }

  loginForm.addEventListener('submit', (e) => { e.preventDefault(); submit(loginForm, '/api/login'); });
  registerForm.addEventListener('submit', (e) => { e.preventDefault(); submit(registerForm, '/api/register'); });

  // 스마트 스크린 시계
  const tick = () => {
    const now = new Date();
    const text = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    document.querySelectorAll('[data-clock]').forEach((c) => { c.textContent = text; });
  };
  tick();
  setInterval(tick, 15000);

  // 언어를 바꿨을 때 남아 있는 메시지는 지운다 (예전 언어로 남지 않게)
  document.addEventListener('langchange', () => showMessage(''));
}
