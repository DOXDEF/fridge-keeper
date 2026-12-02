/**
 * tests/run-all.js   (실행: npm test)
 * 보안 테스트 3개를 순서대로 각각 별도 프로세스로 실행하고 결과를 요약한다.
 * (테스트마다 새 임시 DB 와 새 서버를 쓰기 때문에 서로 영향을 주지 않는다)
 */
const { spawnSync } = require('child_process');
const path = require('path');

const tests = ['test-login.js', 'test-isolation.js', 'test-logout.js'];
let failed = 0;

for (const file of tests) {
  const result = spawnSync(process.execPath, [path.join(__dirname, file)], { stdio: 'inherit' });
  if (result.status !== 0) failed += 1;
}

console.log(failed ? `❌ ${failed}/${tests.length} 테스트 파일 실패` : `🎉 보안 테스트 ${tests.length}개 모두 통과`);
process.exit(failed ? 1 : 0);
