/**
 * public/js/api.js
 * ------------------------------------------------------------
 * [R11] 모든 서버 호출은 이 api() 함수 하나를 거친다 (fetch 사용).
 *
 * 하는 일
 *  1) JSON 요청 보내기 (Content-Type, X-Lang 헤더)
 *  2) 세션 쿠키 함께 보내기 (credentials: 'same-origin')
 *  3) 응답 상태 코드 확인 → 2xx 가 아니면 ApiError 를 던진다
 *     ApiError.message 에는 "서버가 보낸 에러 메시지" 가 그대로 들어 있어서
 *     화면에 바로 보여 줄 수 있다.
 *  4) 401(로그인 필요)이 오면 등록된 콜백을 불러 로그인 화면으로 돌아가게 한다.
 */
import { getLang, t } from './i18n.js';

export class ApiError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status; // 400, 401, 403, 404, 409, 500 ...
    this.field = field;   // 어떤 입력칸이 잘못됐는지 (서버가 알려 준 경우)
  }
}

let onUnauthorized = () => {};
/** 401 을 받았을 때 실행할 함수 등록 (app.js 에서 "로그인 화면 보이기" 를 등록) */
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

/**
 * @param {string} method  'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
 * @param {string} path    '/api/items' 처럼 같은 서버의 경로
 * @param {object} [body]  JSON 으로 보낼 데이터
 * @param {object} [opts]  { silent401: true } 이면 401 이어도 콜백을 부르지 않음 (로그인 시도 등)
 */
export async function api(method, path, body, opts = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Lang': getLang(), // 서버 메시지도 현재 언어로 받기 위해
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    // 서버가 꺼져 있거나 네트워크가 끊긴 경우 (응답 자체가 없음)
    throw new ApiError(0, t('error.network'));
  }

  // 본문이 JSON 이 아닐 수도 있으니 안전하게 파싱
  let data = {};
  try { data = await res.json(); } catch { data = {}; }

  if (!res.ok) {
    if (res.status === 401 && !opts.silent401) onUnauthorized();
    throw new ApiError(res.status, data.error || `HTTP ${res.status}`, data.field);
  }
  return data;
}

/** 쿼리스트링 만들기: 빈 값은 빼고, 값은 encodeURIComponent 로 안전하게 */
export function qs(params) {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join('&')}` : '';
}
