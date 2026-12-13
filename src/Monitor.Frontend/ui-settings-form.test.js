import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadValidation() {
  const source = await readFile(new URL('./src/utils/settingsValidation.ts', import.meta.url), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

const validSettings = {
  httpPort: 5188,
  hardwareSampleIntervalMs: 1000,
  networkProcessingIntervalMs: 1000,
  aggregateIntervalSeconds: 10,
  historyRetentionDays: 30,
  topNDefault: 10
};

test('settings validation accepts boundaries and rejects non-finite values', async () => {
  const { validateSettings } = await loadValidation();
  assert.deepEqual(validateSettings(validSettings), {});
  const ranges = {
    httpPort: [1, 65535],
    hardwareSampleIntervalMs: [500, 60000],
    networkProcessingIntervalMs: [500, 60000],
    aggregateIntervalSeconds: [1, 3600],
    historyRetentionDays: [1, 3650],
    topNDefault: [1, 100]
  };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    for (const value of [min, max]) {
      assert.deepEqual(validateSettings({ ...validSettings, [key]: value }), {}, `${key}: ${value}`);
    }
    for (const value of ['', min - 1, max + 1, min + 0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.deepEqual(Object.keys(validateSettings({ ...validSettings, [key]: value })), [key], `${key}: ${value}`);
    }
  }
});

test('settings page exposes one save action and protects refresh from discarding drafts', async () => {
  const source = await readFile(new URL('./src/views/SettingsView.vue', import.meta.url), 'utf8');
  const saveBar = source.match(/<div v-if="isDirty" class="save-bar">([\s\S]*?)<\/form>/)?.[1] ?? '';
  assert.equal((source.match(/type="submit"/g) ?? []).length, 1);
  assert.match(saveBar, /@click="resetForm">放弃修改/);
  assert.match(saveBar, /type="submit"[^>]*:disabled="!canSave"/);
  assert.match(saveBar, /isSaving \? '保存中…' : '保存修改'/);
  assert.match(source, /@click="refreshSettings\(\)"/);
  assert.match(source, /function refreshSettings\(\)[\s\S]*?if \(isDirty\.value\) \{\s*reloadDialog\.value\?\.showModal\(\);\s*return;/);
  assert.match(source, /<dialog ref="reloadDialog"[\s\S]*?@click="loadSettings">重新读取/);
  assert.match(source, /onBeforeRouteLeave\([\s\S]*?if \(isSaving\.value\)[\s\S]*?return false;[\s\S]*?!isDirty\.value \|\| window\.confirm/);
  assert.match(source, /addEventListener\('beforeunload', handleBeforeUnload\)/);
  assert.match(source, /removeEventListener\('beforeunload', handleBeforeUnload\)/);
});
