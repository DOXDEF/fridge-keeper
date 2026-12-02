/**
 * 보안 테스트 1: 잘못된 로그인은 401 + "같은" 에러 메시지   [R7][R8]
 * 실행: npm run test:login
 *
 * 확인하는 것
 *  - 비밀번호가 틀린 경우 → 401
 *  - 가입하지 않은 이메일 → 401
 *  - 두 경우의 메시지가 완전히 같다 (어떤 이메일이 가입됐는지 알 수 없음)
 *  - 올바른 비밀번호 → 200
 *  - DB 에는 비밀번호 원문이 아니라 bcrypt 해시($2b$, cost 12)가 저장된다
 */
const { startServer, Client, check, finish } = require('./helpers');

(async () => {
  const server = await startServer();
  const db = require('../database');
  console.log('\n[테스트 1] 잘못된 로그인 → 401 + 동일한 메시지');

  const c = new Client(server.base);
  const reg = await c.post('/api/register', { name: 'Alice', email: 'alice@test.com', password: 'alice1234' });
  check(reg.status === 201, '회원가입 201', `status=${reg.status}`);
  await c.post('/api/logout');

  const wrongPw = await new Client(server.base).post('/api/login', { email: 'alice@test.com', password: 'wrong-password' });
  check(wrongPw.status === 401, '비밀번호 틀림 → 401', `status=${wrongPw.status}`);

  const noUser = await new Client(server.base).post('/api/login', { email: 'nobody@test.com', password: 'whatever123' });
  check(noUser.status === 401, '없는 이메일 → 401', `status=${noUser.status}`);

  check(wrongPw.data.error && wrongPw.data.error === noUser.data.error,
    '두 경우의 에러 메시지가 동일', `"${wrongPw.data.error}" vs "${noUser.data.error}"`);

  const ok = await new Client(server.base).post('/api/login', { email: 'alice@test.com', password: 'alice1234' });
  check(ok.status === 200, '올바른 비밀번호 → 200', `status=${ok.status}`);

  const row = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('alice@test.com');
  check(row.password_hash.startsWith('$2b$12$'), 'DB 에는 bcrypt 해시만 저장 (cost 12)', row.password_hash.slice(0, 7));
  check(!row.password_hash.includes('alice1234'), '비밀번호 원문은 DB 에 없음');

  finish('테스트 1', server);
})();
