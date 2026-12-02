/**
 * public/js/state.js
 * ------------------------------------------------------------
 * 화면 전체가 함께 쓰는 상태(state)와 데이터 새로고침.
 *
 * 흐름:  refresh()  →  서버에서 냉장고 목록 / 현재 냉장고 음식 / 낭비 경고를 가져옴
 *                   →  등록된 render 함수들(냉장고 그리기 등)을 다시 실행
 */
import { api, qs } from './api.js';

export const state = {
  user: null,        // { id, name, email }
  catalog: null,     // { categories, zones } — 카테고리·보관 위치·기본 기한
  fridges: [],       // 내가 멤버인 냉장고들
  fridgeId: null,    // 지금 보고 있는 냉장고
  items: [],         // 현재 냉장고의 보관 중인 음식
  total: 0,          // 보관 중인 음식 전체 개수 (100개 넘으면 일부만 표시)
  warnings: [],      // 낭비 경고
};

export const FRIDGE_VIEW_LIMIT = 100;
const FRIDGE_KEY = 'fk.fridge';

const renderers = [];
/** 데이터가 바뀔 때 다시 그릴 함수 등록 */
export function onRender(fn) {
  renderers.push(fn);
}
function renderAll() {
  renderers.forEach((fn) => fn());
}

export function currentFridge() {
  return state.fridges.find((f) => f.id === state.fridgeId) || null;
}

export function setFridge(id) {
  state.fridgeId = id;
  try { localStorage.setItem(FRIDGE_KEY, String(id)); } catch { /* 무시 */ }
}

/** 카테고리 정보 (한 번만 받아 두면 됨) */
export async function loadCatalog() {
  if (!state.catalog) state.catalog = await api('GET', '/api/guides/categories');
  return state.catalog;
}

/** 냉장고 목록 + 현재 냉장고 음식 + 경고를 모두 새로 받아서 다시 그린다 */
export async function refresh() {
  const { fridges } = await api('GET', '/api/fridges');
  state.fridges = fridges;

  // 마지막으로 보던 냉장고가 아직 내 목록에 있으면 그것을, 아니면 첫 번째 냉장고
  let wanted = state.fridgeId;
  if (!wanted) {
    try { wanted = Number(localStorage.getItem(FRIDGE_KEY)); } catch { wanted = null; }
  }
  const exists = fridges.some((f) => f.id === wanted);
  setFridge(exists ? wanted : (fridges[0] ? fridges[0].id : null));

  if (state.fridgeId) {
    const [list, warn] = await Promise.all([
      api('GET', `/api/items${qs({ fridge: state.fridgeId, status: 'active', sort: 'expires', limit: FRIDGE_VIEW_LIMIT })}`),
      api('GET', '/api/reports/warnings'),
    ]);
    state.items = list.items;
    state.total = list.total;
    state.warnings = warn.warnings;
  } else {
    state.items = [];
    state.total = 0;
    state.warnings = [];
  }
  renderAll();
}

/** 로그아웃 시 상태 비우기 (다음 사용자에게 이전 데이터가 보이지 않도록) */
export function resetState() {
  state.user = null;
  state.fridges = [];
  state.fridgeId = null;
  state.items = [];
  state.total = 0;
  state.warnings = [];
  renderAll();
}
