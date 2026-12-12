const {
  spawnSync
} = require('node:child_process');
const mode = process.argv[2],
  native = process.features.typescript;
if (!native) require('./offline.cjs');
const path = f => native ? f + '.ts' : 'build/offline/' + f + '.js';
for (const file of mode === 'lint' ? ['local', 'api', 'shop', 'worker'] : mode === 'test' ? ['test/api.test'] : ['local']) {
  const r = spawnSync(process.execPath, [...(mode === 'lint' ? ['--check'] : []), path(file)], {
    stdio: 'inherit'
  });
  if (r.status !== 0) process.exit(1);
}
