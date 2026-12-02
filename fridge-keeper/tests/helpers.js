/**
 * tests/helpers.js
 * ------------------------------------------------------------
 * 보안 테스트 공통 도우미
 *
 *  - startServer(): 실제 서버(app)를 "임시 DB" 로 임의의 빈 포트에 띄운다.
 *    → 개발용 data/fridge.db 를 건드리지 않고, 테스트가 끝나면 임시 DB 를 지운다.
 *  - Client       : 쿠키를 기억하는 작은 HTTP 클라이언트 (브라우저처럼 세션 쿠키를 주고받음)
 *  - check()      : 결과를 ✓ / ✗ 로 출력하고 실패하면 종료 코드 1
 *
 * Node 18+ 에 내장된 fetch 를 사용하므로 추가 라이브러리가 필요 없다.
 */
const path = require('path');
const fs = require('fs');

const tmpDir = path.join(__dirname, 'tmp');
fs.mkdirSync(tmpDir, { recursive: true });
const dbFile = path.join(tmpDir, `test-${process.pid}-${Date.now()}.db`);

// server.js / database.js 를 require 하기 "전에" 환경 변수를 설정해야 한다.
process.env.DB_FILE = dbFile;
if (!process.env.SESSION_SECRET) {
  // .env 가 없어도 테스트가 돌도록 테스트 전용 비밀 키 (실제 서비스 키 아님)
  process.env.SESSION_SECRET = 'test-only-secret-key-that-is-long-enough-1234567890';
}

let failures = 0;

/** 조건 검사 + 출력 */
function check(condition, label, detail = '') {
  if (condition) {
    console.log(`  ✓ ${label}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${label}${detail ? `\n      → ${detail}` : ''}`);
  }
}

/** 서버 시작 */
function startServer() {
  const app = require('../server');
  const db = require('../database');
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const base = `http://127.0.0.1:${server.address().port}`;
      resolve({
        base,
        close() {
          server.close();
          db.close();
          for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbFile + suffix, { force: true });
        },
      });
    });
  });
}

/**
 * 쿠키를 기억하는 클라이언트.
 * 서버가 Set-Cookie 로 보낸 세션 쿠키(fk.sid)를 저장했다가 다음 요청에 Cookie 헤더로 보낸다.
 */
class Client {
  constructor(base) {
    this.base = base;
    this.cookie = '';
  }

  async request(method, urlPath, body) {
    const res = await fetch(this.base + urlPath, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(this.cookie ? { Cookie: this.cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    // 새 세션 쿠키를 받으면 교체 (로그인 시 세션 재발급 확인에도 사용)
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const c of setCookies) {
      const pair = c.split(';')[0];
      if (pair.startsWith('fk.sid=')) this.cookie = pair.endsWith('=') ? '' : pair;
    }
    let data = {};
    try { data = await res.json(); } catch { data = {}; }
    return { status: res.status, data };
  }

  get(p) { return this.request('GET', p); }
  post(p, b) { return this.request('POST', p, b); }
  put(p, b) { return this.request('PUT', p, b); }
  patch(p, b) { return this.request('PATCH', p, b); }
  del(p) { return this.request('DELETE', p); }
}

/** 테스트 마무리: 결과 요약 + 종료 코드 */
function finish(name, server) {
  server.close();
  if (failures) {
    console.log(`\n❌ ${name}: ${failures}개 실패\n`);
    process.exit(1);
  }
  console.log(`\n✅ ${name}: 모두 통과\n`);
}

module.exports = { startServer, Client, check, finish };
