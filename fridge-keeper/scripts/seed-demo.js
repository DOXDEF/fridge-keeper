/**
 * scripts/seed-demo.js   (실행: npm run seed)
 * ------------------------------------------------------------
 * 발표 데모용 테스트 계정과 샘플 데이터를 만든다.
 * 실제 개인정보가 아닌 "지어낸" 데이터만 사용한다. (가이드라인: No real personal data)
 *
 *   alice@test.com / alice1234   (앨리스: 데이터가 많은 메인 데모 계정)
 *   bob@test.com   / bob12345    (밥: 앨리스와 셰어하우스 냉장고를 같이 쓰는 룸메이트)
 *
 * 다시 실행하면 두 계정을 지우고 처음부터 새로 만든다 (데모 전 초기화용).
 * 과거 날짜의 "먹음/버림" 기록도 넣어서 낭비 리포트와 경고가 바로 보이게 한다.
 */
require('dotenv').config({ quiet: true });
const bcrypt = require('bcrypt');
const db = require('../database');
const { today, addDays } = require('../lib/dates');
const { nameKey } = require('../lib/text');

const D = (n) => addDays(today(), n); // 오늘 기준 n일 (음수 = 과거)

/** 가이드 key + 보관 위치로 보관법 id 찾기 */
function methodId(guideKey, zone) {
  const row = db.prepare(`SELECT m.id FROM storage_methods m JOIN produce_guides g ON g.id = m.guide_id
                           WHERE g.key = ? AND m.zone = ?`).get(guideKey, zone);
  return row ? row.id : null;
}

const run = db.transaction(() => {
  // 1) 기존 데모 계정 삭제 (ON DELETE CASCADE 로 냉장고·음식·장보기까지 같이 지워짐)
  db.prepare("DELETE FROM users WHERE email IN ('alice@test.com', 'bob@test.com')").run();

  // 2) 계정 생성 (비밀번호는 bcrypt 해시) [R7]
  const addUser = (email, name, pw) => Number(db.prepare('INSERT INTO users (email, password_hash, name) VALUES (?, ?, ?)')
    .run(email, bcrypt.hashSync(pw, 12), name).lastInsertRowid);
  const alice = addUser('alice@test.com', '앨리스', 'alice1234');
  const bob = addUser('bob@test.com', '밥', 'bob12345');

  // 3) 냉장고 + 멤버십
  const addFridge = (owner, name) => {
    const id = Number(db.prepare('INSERT INTO fridges (owner_id, name) VALUES (?, ?)').run(owner, name).lastInsertRowid);
    db.prepare("INSERT INTO fridge_members (fridge_id, user_id, role) VALUES (?, ?, 'owner')").run(id, owner);
    return id;
  };
  const aliceFridge = addFridge(alice, '내 냉장고');
  const shareFridge = addFridge(alice, '셰어하우스 냉장고');
  const bobFridge = addFridge(bob, '내 냉장고');
  db.prepare("INSERT INTO fridge_members (fridge_id, user_id, role) VALUES (?, ?, 'member')").run(shareFridge, bob);

  // 4) 음식
  const insert = db.prepare(`
    INSERT INTO food_items (fridge_id, owner_id, name, name_key, category, zone, quantity, initial_quantity, unit,
                            purchased_at, expires_at, method_id, memo, status, finished_at)
    VALUES (@fridge, @owner, @name, @key, @category, @zone, @qty, @initial, @unit,
            @bought, @expires, @method, @memo, @status, @finished)`);
  const add = (o) => insert.run({
    memo: '', status: 'active', finished: null, method: null, unit: '', qty: 1,
    ...o, key: nameKey(o.name), initial: o.initial ?? o.qty ?? 1,
  });

  /* ---- 앨리스: 지난 기록 (낭비 경향 분석용) ---- */
  // 양파: 3번 사서 2번 버림 → 경고 (껍질 벗겨 냉장 = 추천 아닌 보관법, 기한 지나서 버림, 많이 남김)
  add({ fridge: aliceFridge, owner: alice, name: '양파', category: 'vegetable', zone: 'crisper', qty: 2, initial: 3, unit: '개',
    bought: D(-52), expires: D(-38), method: methodId('onion', 'crisper'), status: 'discarded', finished: D(-35) });
  add({ fridge: aliceFridge, owner: alice, name: '양파', category: 'vegetable', zone: 'crisper', qty: 2, initial: 3, unit: '개',
    bought: D(-33), expires: D(-19), method: methodId('onion', 'crisper'), status: 'discarded', finished: D(-16) });
  add({ fridge: aliceFridge, owner: alice, name: '양파', category: 'vegetable', zone: 'pantry', qty: 0, initial: 3, unit: '개',
    bought: D(-14), expires: D(16), method: methodId('onion', 'pantry'), status: 'eaten', finished: D(-3) });
  // 상추: 2번 사서 2번 다 버림 → 경고
  add({ fridge: aliceFridge, owner: alice, name: '상추', category: 'vegetable', zone: 'crisper', qty: 1, unit: '봉지',
    bought: D(-41), expires: D(-36), method: methodId('lettuce', 'crisper'), status: 'discarded', finished: D(-33) });
  add({ fridge: aliceFridge, owner: alice, name: '상추', category: 'vegetable', zone: 'crisper', qty: 0.5, initial: 1, unit: '봉지',
    bought: D(-20), expires: D(-15), method: methodId('lettuce', 'crisper'), status: 'discarded', finished: D(-13) });
  // 잘 먹은 것들
  for (const [b, f] of [[-55, -49], [-34, -28], [-12, -6]]) {
    add({ fridge: aliceFridge, owner: alice, name: '우유', category: 'dairy', zone: 'door', qty: 0, unit: 'L', bought: D(b), expires: D(b + 7), status: 'eaten', finished: D(f) });
  }
  add({ fridge: aliceFridge, owner: alice, name: '바나나', category: 'fruit', zone: 'pantry', qty: 0, initial: 5, unit: '개', bought: D(-27), expires: D(-23), method: methodId('banana', 'pantry'), status: 'eaten', finished: D(-24) });
  add({ fridge: aliceFridge, owner: alice, name: '바나나', category: 'fruit', zone: 'freezer', qty: 0, initial: 3, unit: '개', bought: D(-9), expires: D(51), method: methodId('banana', 'freezer'), status: 'eaten', finished: D(-2) });
  add({ fridge: aliceFridge, owner: alice, name: '두부', category: 'tofu', zone: 'shelf', qty: 1, unit: '모', bought: D(-80), expires: D(-75), status: 'discarded', finished: D(-72) });
  add({ fridge: aliceFridge, owner: alice, name: '삼겹살', category: 'meat', zone: 'freezer', qty: 0, initial: 600, unit: 'g', bought: D(-70), expires: D(20), status: 'eaten', finished: D(-60) });
  add({ fridge: aliceFridge, owner: alice, name: '요거트', category: 'dairy', zone: 'shelf', qty: 2, initial: 4, unit: '개', bought: D(-100), expires: D(-93), status: 'discarded', finished: D(-90) });

  /* ---- 앨리스: 지금 냉장고에 있는 음식 ---- */
  const now = [
    { name: '우유', category: 'dairy', zone: 'door', qty: 1, unit: 'L', bought: D(-5), expires: D(2) },
    { name: '계란', category: 'egg', zone: 'door', qty: 8, initial: 10, unit: '개', bought: D(-3), expires: D(18) },
    { name: '고추장', category: 'sauce', zone: 'door', qty: 1, unit: '통', bought: D(-30), expires: D(60) },
    { name: '대파', category: 'vegetable', zone: 'crisper', qty: 1, unit: '단', bought: D(-5), expires: D(9), method: methodId('greenonion', 'crisper'), memo: '반은 썰어서 냉동하기' },
    { name: '사과', category: 'fruit', zone: 'crisper', qty: 3, unit: '개', bought: D(-4), expires: D(26), method: methodId('apple', 'crisper') },
    { name: '시금치', category: 'vegetable', zone: 'crisper', qty: 1, unit: '단', bought: D(-3), expires: D(1), method: methodId('spinach', 'crisper') },
    { name: '닭가슴살', category: 'meat', zone: 'freezer', qty: 4, unit: '팩', bought: D(-10), expires: D(80) },
    { name: '냉동만두', category: 'frozen', zone: 'freezer', qty: 1, unit: '봉지', bought: D(-20), expires: D(70) },
    { name: '김치', category: 'sidedish', zone: 'shelf', qty: 1, unit: '통', bought: D(-1), expires: D(4), memo: '엄마가 보내 준 김치' },
    { name: '두부', category: 'tofu', zone: 'shelf', qty: 1, unit: '모', bought: D(-6), expires: D(-1) },
    { name: '요거트', category: 'dairy', zone: 'shelf', qty: 2, initial: 4, unit: '개', bought: D(-7), expires: D(0) },
    { name: '양파', category: 'vegetable', zone: 'pantry', qty: 2, unit: '개', bought: D(-2), expires: D(28), method: methodId('onion', 'pantry') },
    { name: '감자', category: 'vegetable', zone: 'pantry', qty: 4, unit: '개', bought: D(-6), expires: D(24), method: methodId('potato', 'pantry') },
    { name: '식빵', category: 'bakery', zone: 'pantry', qty: 1, unit: '봉지', bought: D(-1), expires: D(2) },
  ];
  now.forEach((o) => add({ fridge: aliceFridge, owner: alice, ...o }));

  /* ---- 셰어하우스 냉장고 (앨리스 주인, 밥 멤버) ---- */
  add({ fridge: shareFridge, owner: bob, name: '맥주', category: 'beverage', zone: 'door', qty: 6, unit: '캔', bought: D(-2), expires: D(120) });
  add({ fridge: shareFridge, owner: bob, name: '남은 피자', category: 'sidedish', zone: 'shelf', qty: 3, unit: '조각', bought: D(-1), expires: D(1), memo: '밥 거예요. 먹고 싶으면 말하기' });
  add({ fridge: shareFridge, owner: alice, name: '콜라', category: 'beverage', zone: 'door', qty: 2, unit: '병', bought: D(-4), expires: D(90) });
  add({ fridge: shareFridge, owner: alice, name: '딸기', category: 'fruit', zone: 'crisper', qty: 1, unit: '팩', bought: D(-1), expires: D(2), method: methodId('strawberry', 'crisper') });
  add({ fridge: shareFridge, owner: bob, name: '아이스크림', category: 'frozen', zone: 'freezer', qty: 1, unit: '통', bought: D(-8), expires: D(80) });

  /* ---- 밥 개인 냉장고 ---- */
  add({ fridge: bobFridge, owner: bob, name: '바나나', category: 'fruit', zone: 'pantry', qty: 4, unit: '개', bought: D(-1), expires: D(3), method: methodId('banana', 'pantry') });
  add({ fridge: bobFridge, owner: bob, name: '우유', category: 'dairy', zone: 'door', qty: 1, unit: 'L', bought: D(-2), expires: D(5) });

  /* ---- 앨리스 장보기 목록 ---- */
  const shop = db.prepare('INSERT INTO shopping_items (owner_id, name, name_key, quantity, unit, category, is_checked) VALUES (?, ?, ?, ?, ?, ?, ?)');
  shop.run(alice, '양파', nameKey('양파'), 3, '개', 'vegetable', 0);  // 자주 버린 음식 → 경고 배지
  shop.run(alice, '두부', nameKey('두부'), 1, '모', 'tofu', 0);
  shop.run(alice, '키친타월', nameKey('키친타월'), 1, '롤', 'etc', 1);
});

run();
console.log('✅ 데모 데이터를 만들었습니다.');
console.log('   alice@test.com / alice1234  (메인 데모, 셰어하우스 냉장고 주인)');
console.log('   bob@test.com   / bob12345   (셰어하우스 냉장고 멤버)');
