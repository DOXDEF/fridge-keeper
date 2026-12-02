/**
 * scripts/setup-env.js
 * ------------------------------------------------------------
 * npm start 직전에 자동으로 실행되는 스크립트 (package.json 의 "prestart").
 *
 * 목적: 가이드라인의 "Codespaces 에서 npm install → npm start 만으로
 *       추가 도움 없이 실행" 조건을 만족시키기 위해,
 *       .env 파일이 없으면 .env.example 을 복사해서 만들고
 *       SESSION_SECRET 자리에 안전한 무작위 값을 채워 넣는다.
 *
 * 보안 포인트 [R12]
 *  - 비밀 키는 crypto.randomBytes(암호학적으로 안전한 난수)로 생성한다.
 *  - 이미 .env 가 있으면 절대 덮어쓰지 않는다 (기존 세션/설정 보호).
 *  - 생성된 .env 는 .gitignore 에 들어 있으므로 Git 에 올라가지 않는다.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const envPath = path.join(root, '.env');
const examplePath = path.join(root, '.env.example');

if (fs.existsSync(envPath)) {
  // 이미 있으면 아무것도 하지 않는다.
  process.exit(0);
}

// 48바이트 난수 → base64url 문자열 (64자). 32자 이상 조건을 넉넉히 만족.
const secret = crypto.randomBytes(48).toString('base64url');

let template = fs.readFileSync(examplePath, 'utf8');
// "SESSION_SECRET=" 뒤가 비어 있는 줄을 찾아 실제 값으로 채운다.
template = template.replace(/^SESSION_SECRET=.*$/m, `SESSION_SECRET=${secret}`);

fs.writeFileSync(envPath, template, { mode: 0o600 }); // 소유자만 읽고 쓰기
console.log('[setup] .env 파일이 없어서 새로 만들었습니다 (SESSION_SECRET 자동 생성).');
