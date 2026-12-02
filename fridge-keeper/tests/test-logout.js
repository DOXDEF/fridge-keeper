/**
 * 보안 테스트 3: 로그아웃 후에는 예전 세션 쿠키가 동작하지 않는다   [R8]
 * 실행: npm run test:logout
 *
 * 확인하는 것
 *  - 로그인할 때마다 세션 ID 가 새로 발급된다 (세션 고정 공격 방지: regenerate)
 *  - 세션 쿠키에 HttpOnly, SameSite 속성이 붙어 있다
 *  - 로그아웃 전 쿠키를 복사해 두었다가, 로그아웃 후 그 쿠키로 요청 → 401
 */
const { startServer, Client, check, finish } = require('./helpers');

(async () => {
  const server = await startServer();
  console.log('\n[테스트 3] 로그아웃 후 예전 세션 쿠키 무효화');

  const c = new Client(server.base);
  await c.post('/api/register', { name: 'Alice', email: 'alice@test.com', password: 'alice1234' });
  const cookieAfterRegister = c.cookie;
  await c.post('/api/logout');

  // 쿠키 속성 확인 (로그인 응답의 Set-Cookie 헤더를 직접 본다)
  const raw = await fetch(`${server.base}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'alice@test.com', password: 'alice1234' }),
  });
  const setCookie = raw.headers.get('set-cookie') || '';
  check(/HttpOnly/i.test(setCookie), '세션 쿠키에 HttpOnly', setCookie);
  check(/SameSite=Lax/i.test(setCookie), '세션 쿠키에 SameSite=Lax', setCookie);

  const login = await c.post('/api/login', { email: 'alice@test.com', password: 'alice1234' });
  check(login.status === 200, '로그인 → 200', `status=${login.status}`);
  check(c.cookie && c.cookie !== cookieAfterRegister, '로그인 시 새 세션 ID 발급 (regenerate)');

  const oldCookie = c.cookie; // ← 공격자가 훔쳤다고 가정한 쿠키
  const me = await c.get('/api/me');
  check(me.status === 200, '로그아웃 전: /api/me → 200', `status=${me.status}`);

  const out = await c.post('/api/logout');
  check(out.status === 200, '로그아웃 → 200', `status=${out.status}`);

  // 예전 쿠키를 그대로 붙여서 다시 요청
  const attacker = new Client(server.base);
  attacker.cookie = oldCookie;
  const meAgain = await attacker.get('/api/me');
  check(meAgain.status === 401, '로그아웃 후 예전 쿠키로 /api/me → 401', `status=${meAgain.status}`);
  const itemsAgain = await attacker.get('/api/items');
  check(itemsAgain.status === 401, '로그아웃 후 예전 쿠키로 /api/items → 401', `status=${itemsAgain.status}`);

  finish('테스트 3', server);
})();
