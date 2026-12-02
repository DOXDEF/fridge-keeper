/**
 * database.js
 * ------------------------------------------------------------
 * [R2] 관계형 데이터베이스(SQLite) 연결 + 테이블 생성 + 기초 데이터(시드) 입력.
 *
 * 라이브러리: better-sqlite3
 *  - 수업(Week 11)과 같은 db.prepare(sql).get(값) / .all(값) / .run(값) 방식.
 *  - 동기(synchronous) API 라서 콜백·await 없이 읽기 쉽다.
 *
 * 테이블 관계 (→ 는 외래키 FOREIGN KEY)
 *
 *   users ─┬─< fridges            (한 사용자가 여러 냉장고를 "소유")
 *          ├─< fridge_members >── fridges   (공유 냉장고: 다대다 연결 테이블)
 *          ├─< food_items >────── fridges   (음식은 어떤 냉장고에 들어 있고, 누가 넣었는지 기록)
 *          └─< shopping_items     (개인 장보기 목록)
 *
 *   produce_guides ─< storage_methods ─< food_items.method_id
 *   (채소·과일 가이드)   (보관 방법별 기한)    (이 음식은 어떤 보관법으로 저장했는지)
 */
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');
const { PRODUCE } = require('./lib/catalog');

// .env 의 DB_FILE (테스트는 임시 파일 경로를 넣어서 실제 DB 와 분리한다)
const dbFile = path.resolve(__dirname, process.env.DB_FILE || 'data/fridge.db');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

const db = new Database(dbFile);

// SQLite 는 기본값으로 외래키 검사를 "끈" 상태다. 반드시 켜야 FK 제약이 동작한다.
db.pragma('foreign_keys = ON');
// WAL 모드: 읽기와 쓰기가 동시에 일어나도 잠금 충돌이 적다.
db.pragma('journal_mode = WAL');

/* ------------------------------------------------------------------
 * 1. 테이블 생성 (이미 있으면 건너뜀)
 * ------------------------------------------------------------------ */
db.exec(`
  -- 사용자. 비밀번호는 절대 원문 저장 X, bcrypt 해시만 저장 [R7]
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT    NOT NULL UNIQUE,          -- UNIQUE: 중복 가입 방지 (409) [R6]
    password_hash TEXT    NOT NULL,
    name          TEXT    NOT NULL,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );

  -- 냉장고. 회원가입 시 "내 냉장고" 1개가 자동 생성된다.
  CREATE TABLE IF NOT EXISTS fridges (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE (owner_id, name)                         -- 같은 사람이 같은 이름의 냉장고를 두 개 못 만듦 (409)
  );

  -- 공유 냉장고 멤버십. 소유자도 role='owner' 로 여기에 들어간다.
  -- → "이 사용자가 이 냉장고에 접근할 수 있는가?" 를 이 테이블 하나로 판단한다.
  CREATE TABLE IF NOT EXISTS fridge_members (
    fridge_id INTEGER NOT NULL REFERENCES fridges(id) ON DELETE CASCADE,
    user_id   INTEGER NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
    role      TEXT    NOT NULL CHECK (role IN ('owner','member')),
    joined_at TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    PRIMARY KEY (fridge_id, user_id)                -- 같은 사람이 같은 냉장고에 두 번 가입 불가 (409)
  );

  -- 채소·과일 보관 가이드 (읽기 전용 참고 데이터)
  CREATE TABLE IF NOT EXISTS produce_guides (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    key      TEXT NOT NULL UNIQUE,
    name_ko  TEXT NOT NULL,
    name_en  TEXT NOT NULL,
    category TEXT NOT NULL,
    aliases  TEXT NOT NULL,                         -- 쉼표로 구분된 매칭 키워드
    tip_ko   TEXT NOT NULL,
    tip_en   TEXT NOT NULL
  );

  -- 보관 방법. 같은 사과라도 "냉장 30일" / "실온 7일" 처럼 기한이 다르다.
  CREATE TABLE IF NOT EXISTS storage_methods (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    guide_id    INTEGER NOT NULL REFERENCES produce_guides(id) ON DELETE CASCADE,
    zone        TEXT    NOT NULL,
    days        INTEGER NOT NULL,
    recommended INTEGER NOT NULL DEFAULT 0,         -- 1 = 가장 대중적인 추천 방법
    title_ko    TEXT    NOT NULL,
    title_en    TEXT    NOT NULL,
    how_ko      TEXT    NOT NULL,
    how_en      TEXT    NOT NULL,
    sort_order  INTEGER NOT NULL DEFAULT 0
  );

  -- 메인 리소스: 냉장고 속 음식 [R4 CRUD 대상]
  CREATE TABLE IF NOT EXISTS food_items (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    fridge_id        INTEGER NOT NULL REFERENCES fridges(id) ON DELETE CASCADE,
    owner_id         INTEGER NOT NULL REFERENCES users(id)   ON DELETE CASCADE, -- 넣은 사람 (세션에서만 채움) [R10]
    name             TEXT    NOT NULL,
    name_key         TEXT    NOT NULL,              -- 비교용 정규화 이름 (공백 제거·소문자). 낭비 경향 분석에 사용
    category         TEXT    NOT NULL,
    zone             TEXT    NOT NULL CHECK (zone IN ('freezer','shelf','crisper','door','pantry')),
    quantity         REAL    NOT NULL DEFAULT 1,    -- 현재 남은 양
    initial_quantity REAL    NOT NULL DEFAULT 1,    -- 처음 산 양 (버릴 때 얼마나 남았는지 비교용)
    unit             TEXT    NOT NULL DEFAULT '',
    purchased_at     TEXT    NOT NULL,              -- 'YYYY-MM-DD'
    expires_at       TEXT    NOT NULL,              -- 'YYYY-MM-DD'
    method_id        INTEGER REFERENCES storage_methods(id) ON DELETE SET NULL,
    memo             TEXT    NOT NULL DEFAULT '',
    status           TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active','eaten','discarded')),
    finished_at      TEXT,                          -- 먹음/버림 처리한 날짜
    created_at       TEXT    NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at       TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_items_fridge ON food_items (fridge_id, status, expires_at);
  CREATE INDEX IF NOT EXISTS idx_items_owner  ON food_items (owner_id, name_key, purchased_at);

  -- 개인 장보기 목록
  CREATE TABLE IF NOT EXISTS shopping_items (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT    NOT NULL,
    name_key   TEXT    NOT NULL,
    quantity   REAL    NOT NULL DEFAULT 1,
    unit       TEXT    NOT NULL DEFAULT '',
    category   TEXT    NOT NULL DEFAULT 'etc',
    is_checked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

/* ------------------------------------------------------------------
 * 2. 채소·과일 보관 가이드 시드
 *    테이블이 비어 있을 때만 catalog.js 의 PRODUCE 를 넣는다.
 *    transaction() 으로 묶어서 중간에 실패하면 전부 취소(롤백)된다.
 * ------------------------------------------------------------------ */
const guideCount = db.prepare('SELECT COUNT(*) AS n FROM produce_guides').get().n;
if (guideCount === 0) {
  const insertGuide = db.prepare(`
    INSERT INTO produce_guides (key, name_ko, name_en, category, aliases, tip_ko, tip_en)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const insertMethod = db.prepare(`
    INSERT INTO storage_methods (guide_id, zone, days, recommended, title_ko, title_en, how_ko, how_en, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  const seed = db.transaction(() => {
    for (const g of PRODUCE) {
      const aliases = g.aliases.map((a) => a.replace(/\s+/g, '').toLowerCase()).join(',');
      const { lastInsertRowid: guideId } = insertGuide.run(
        g.key, g.ko, g.en, g.category, aliases, g.tip_ko, g.tip_en,
      );
      g.methods.forEach((m, i) => {
        insertMethod.run(guideId, m.zone, m.days, m.rec ? 1 : 0, m.t_ko, m.t_en, m.how_ko, m.how_en, i);
      });
    }
  });
  seed();
}

module.exports = db;
