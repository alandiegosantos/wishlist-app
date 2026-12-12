// Debian Node builds without native type stripping
const fs = require('fs'),
  babel = require('@babel/core');
fs.mkdirSync('build/offline/test', {
  recursive: true
});
for (const file of ['api', 'shop', 'local', 'worker', 'test/api.test']) {
  const out = babel.transformFileSync(file + '.ts', {
    plugins: ['@babel/plugin-transform-typescript']
  });
  fs.writeFileSync('build/offline/' + file + '.js', out.code.replaceAll(".ts'", ".js'"));
}
