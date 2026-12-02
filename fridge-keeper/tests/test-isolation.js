/**
 * 보안 테스트 2: 사용자 B 는 사용자 A 의 음식을 보거나 수정·삭제할 수 없다   [R9][R10]
 * 실행: npm run test:isolation
 *
 * 확인하는 것
 *  (개인 냉장고)
 *  - B 가 A 의 음식 id 로 GET / PUT / PATCH / DELETE → 모두 404
 *  - B 의 목록·검색 결과에 A 의 음식이 나오지 않는다
 *  - B 가 A 의 냉장고 id 로 음식을 넣으려 하면 → 404
 *  - B 가 body 에 owner_id 를 넣어 보내도 무시된다
 *  - 위 공격 뒤에도 A 의 음식은 그대로 남아 있다
 *  - 로그인하지 않으면 → 401
 *  (공유 냉장고: 역할 기반 권한)
 *  - A 가 B 를 초대하면 B 는 공유 냉장고의 음식을 볼 수 있다
 *  - 하지만 B 는 A 가 넣은 음식을 삭제할 수 없다 → 403
 *  - B 는 멤버를 초대할 수 없다 → 403
 */
const { startServer, Client, check, finish } = require('./helpers');

(async () => {
  const server = await startServer();
  console.log('\n[테스트 2] 사용자 간 데이터 격리');

  const alice = new Client(server.base);
  const bob = new Client(server.base);
  await alice.post('/api/register', { name: 'Alice', email: 'alice@test.com', password: 'alice1234' });
  await bob.post('/api/register', { name: 'Bob', email: 'bob@test.com', password: 'bob12345' });

  const aliceFridgeId = (await alice.get('/api/fridges')).data.fridges[0].id;
  const created = await alice.post('/api/items', {
    fridge_id: aliceFridgeId, name: '앨리스의 비밀 케이크', category: 'bakery', zone: 'shelf', expires_at: '2099-01-01',
  });
  check(created.status === 201, 'A 가 음식 추가 → 201', `status=${created.status}`);
  const itemId = created.data.item.id;

  // ---- B 의 공격 시도 ----
  const g = await bob.get(`/api/items/${itemId}`);
  check(g.status === 404, 'B: A 음식 조회 → 404', `status=${g.status}`);

  const u = await bob.put(`/api/items/${itemId}`, { name: '해킹', category: 'etc', zone: 'shelf', expires_at: '2099-01-01' });
  check(u.status === 404, 'B: A 음식 수정 → 404', `status=${u.status}`);

  const s = await bob.patch(`/api/items/${itemId}/status`, { status: 'discarded' });
  check(s.status === 404, 'B: A 음식 버림 처리 → 404', `status=${s.status}`);

  const d = await bob.del(`/api/items/${itemId}`);
  check(d.status === 404, 'B: A 음식 삭제 → 404', `status=${d.status}`);

  const list = await bob.get('/api/items?status=all&limit=100');
  check(!list.data.items.some((i) => i.id === itemId), 'B 의 목록에 A 음식 없음');

  const search = await bob.get(`/api/items?status=all&q=${encodeURIComponent('케이크')}`);
  check(search.data.total === 0, 'B 가 검색해도 A 음식이 안 나옴', `total=${search.data.total}`);

  const intoA = await bob.post('/api/items', { fridge_id: aliceFridgeId, name: '몰래 넣기', category: 'etc', expires_at: '2099-01-01' });
  check(intoA.status === 404, 'B: A 냉장고에 음식 넣기 → 404', `status=${intoA.status}`);

  const bobFridgeId = (await bob.get('/api/fridges')).data.fridges[0].id;
  const spoof = await bob.post('/api/items', { fridge_id: bobFridgeId, owner_id: 1, name: '주인 위조', category: 'etc', expires_at: '2099-01-01' });
  check(spoof.status === 201 && spoof.data.item.is_mine === true, 'body 의 owner_id 는 무시되고 세션 사용자로 저장됨');

  const still = await alice.get(`/api/items/${itemId}`);
  check(still.status === 200 && still.data.item.name === '앨리스의 비밀 케이크' && still.data.item.status === 'active',
    '공격 후에도 A 의 음식은 그대로');

  const anon = await new Client(server.base).get('/api/items');
  check(anon.status === 401, '로그인 안 한 사용자 → 401', `status=${anon.status}`);

  // ---- 공유 냉장고 ----
  console.log('\n  [공유 냉장고 역할 검사]');
  const shared = await alice.post('/api/fridges', { name: '셰어하우스' });
  const sharedId = shared.data.fridge.id;
  const inv = await alice.post(`/api/fridges/${sharedId}/members`, { email: 'bob@test.com' });
  check(inv.status === 201, 'A(주인)가 B 초대 → 201', `status=${inv.status}`);

  const milk = await alice.post('/api/items', { fridge_id: sharedId, name: '공용 우유', category: 'dairy' });
  const milkId = milk.data.item.id;
  const seen = await bob.get(`/api/items/${milkId}`);
  check(seen.status === 200, 'B(멤버)는 공유 냉장고 음식을 볼 수 있음', `status=${seen.status}`);

  const delShared = await bob.del(`/api/items/${milkId}`);
  check(delShared.status === 403, 'B(멤버)는 A 가 넣은 음식 삭제 불가 → 403', `status=${delShared.status}`);

  const bobInvite = await bob.post(`/api/fridges/${sharedId}/members`, { email: 'alice@test.com' });
  check(bobInvite.status === 403, 'B(멤버)는 초대 불가 → 403', `status=${bobInvite.status}`);

  const bobDeleteFridge = await bob.del(`/api/fridges/${sharedId}`);
  check(bobDeleteFridge.status === 403, 'B(멤버)는 냉장고 삭제 불가 → 403', `status=${bobDeleteFridge.status}`);

  finish('테스트 2', server);
})();
