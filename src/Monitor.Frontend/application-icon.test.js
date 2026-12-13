import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function load(module) {
  const source = await readFile(new URL(`./src/${module}.ts`, import.meta.url), 'utf8');
  const output = ts.transpileModule(source.replace('import.meta.env.VITE_API_BASE_URL', "'https://monitor.invalid/root/'"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

test('icon URLs accept only opaque server keys and preserve the configured API prefix', async () => {
  const { getApplicationIconUrl } = await load('services/api');
  for (const kind of ['process', 'app']) {
    const key = '9bA0'.repeat(16);
    assert.equal(getApplicationIconUrl(kind, key), `https://monitor.invalid/root/api/icons/${kind}/${key}.png`);
    for (const invalid of [undefined, null, '', '42', 'C:\\Apps\\test.exe', `../${key}`, key.slice(1), `${key}f`, 'g'.repeat(64)]) {
      assert.equal(getApplicationIconUrl(kind, invalid), null);
    }
  }
});

test('application fallback accepts bare CPU names and executable names, not arbitrary markup', async () => {
  const { fallbackIcon } = await load('utils/applicationIcon');
  for (const [name, icon] of Object.entries({ sqlservr: 'db', msedge: 'edge', dotnet: 'shell', MsMpEng: 'shield',
    System: 'win', svchost: 'win', Code: 'code', OneDrive: 'cloud', explorer: 'folder' })) {
    assert.equal(fallbackIcon(name), icon);
    assert.equal(fallbackIcon(` ${name.toUpperCase()}.EXE `), icon);
  }
  for (const unknown of ['unknown', '<svg>', 'constructor', '']) assert.equal(fallbackIcon(unknown), 'app');
});
