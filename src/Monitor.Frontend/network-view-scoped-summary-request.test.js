import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as vue from 'vue';
import { compileScript, parse } from 'vue/compiler-sfc';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const view = await read('./src/views/NetworkView.vue');
const script = compileScript(parse(view, { filename: 'NetworkView.vue' }).descriptor, { id: 'network' });
const flush = () => new Promise((resolve) => setImmediate(resolve));

// Run the real setup, watchers and reload controller with isolated API, clock and storage effects.
function load(source, globals = {}) {
  const output = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const exports = {};
  runInNewContext(output, { exports, ...globals });
  return exports;
}

const presentation = load(await read('./src/utils/networkPresentation.ts'));
const reload = load(await read('./src/utils/networkReload.ts'));

async function setup(api = {}, localStorage = { getItem: () => null }) {
  const timers = new Map();
  const requests = [];
  let mounted;
  let unmount;
  const modules = {
    vue: { ...vue, onMounted: (callback) => { mounted = callback; }, onUnmounted: (callback) => { unmount = callback; } },
    '../utils/networkPresentation': presentation,
    '../utils/networkReload': reload,
    '../services/api': {
      getSettings: async () => ({ topNDefault: 37 }),
      getNetworkDashboard: (query) => new Promise((resolve, reject) => requests.push({ query, resolve, reject })),
      ...api
    }
  };
  const component = load(script.content, {
    AbortController,
    Error,
    require: (name) => name.endsWith('.vue') ? { default: {} } : modules[name],
    window: {
      localStorage,
      setTimeout: (callback, delay) => { timers.set(callback, delay); return callback; },
      clearTimeout: (timer) => timers.delete(timer)
    }
  }).default;
  const state = component.setup({}, { expose() {} });
  mounted();
  await flush();
  function runTimer(delay) {
    const [callback] = [...timers].find(([, ms]) => ms === delay) ?? [];
    assert.ok(callback, `missing ${delay} ms timer`);
    timers.delete(callback);
    callback();
  }
  return { state, requests, timers, runTimer, unmount };
}

const dashboard = { apps: [], ignoredApps: [], totals: {}, overview: {} };

test('one dashboard request starts with a full day, all networks, total traffic and server Top N', async () => {
  const { requests, timers, unmount } = await setup();
  assert.equal(requests.length, 1);
  assert.equal(timers.size, 0, 'applying the server default must not enqueue a duplicate request');
  const { from, to, scope, direction, topN, signal } = requests[0].query;
  assert.equal(Date.parse(to) - Date.parse(from), 24 * 60 * 60 * 1000);
  assert.deepEqual([scope, direction, topN], ['all', 'total', 37]);
  assert.doesNotMatch(view, /getNetworkApps|getNetworkSummary/);
  unmount();
  assert.equal(signal.aborted, true);
});

test('filter drafts do not query on edit, validation failure or cancel, and commit together on apply', async () => {
  const { state, requests, timers, runTimer, unmount } = await setup();
  requests[0].resolve(dashboard);
  await flush();
  const trigger = { currentTarget: {} };
  state.openFilters(trigger);
  state.filterDraft.value.topN = 17;
  state.filterDraft.value.from = state.filterDraft.value.to;
  state.applyFilters();
  assert.match(state.filterError.value, /结束时间必须晚于开始时间/);
  state.closeFilters();
  assert.equal(state.filters.topN, 37);
  assert.equal(timers.size, 0);
  assert.equal(requests.length, 1);
  state.openFilters(trigger);
  state.filterDraft.value.topN = 12;
  state.filterDraft.value.from = '2026-03-14T08:00';
  state.filterDraft.value.to = '2026-03-15T10:00';
  state.applyFilters();
  assert.equal(state.filterDraft.value, null);
  assert.equal(state.selectedPresetHours.value, null);
  assert.equal(timers.size, 1);
  runTimer(250);
  assert.equal(requests.length, 2);
  assert.equal(requests[1].query.topN, 12);
  assert.equal(requests[1].query.from, new Date('2026-03-14T08:00').toISOString());
  unmount();
});

test('custom ranges are limited to 31 days and Top N must be an integer from 1 to 100', () => {
  const range = { from: '2026-01-01T00:00Z', to: '2026-02-01T00:00Z', topN: 100, scope: 'all', direction: 'total' };
  assert.equal(presentation.createFilterSnapshot(range).error, undefined);
  assert.match(presentation.createFilterSnapshot({ ...range, to: '2026-02-01T00:01Z' }).error, /31 天/);
  assert.match(presentation.createFilterSnapshot({ ...range, from: '' }).error, /有效/);
  for (const topN of [0, 101, 1.5, '']) {
    assert.match(presentation.createFilterSnapshot({ ...range, topN }).error, /排行数量/);
  }
});

test('server default failure leaves a visible warning and a single usable fallback request', async () => {
  const { state, requests, unmount } = await setup({ getSettings: async () => { throw new Error('offline'); } });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].query.topN, 10);
  assert.match(state.settingsDefaultWarning.value, /10 条/);
  unmount();
});

test('rapid changes cancel old requests during debounce; stale results and failures never replace the last good snapshot', async () => {
  const { state, requests, runTimer, timers, unmount } = await setup();
  state.filters.scope = 'wan';
  state.filters.direction = 'upload';
  assert.equal(requests[0].query.signal.aborted, true);
  requests[0].resolve(dashboard);
  await flush();
  assert.equal(state.appliedFilters.value, null);
  assert.equal(timers.size, 1);
  runTimer(250);
  assert.equal(requests[1].query.scope, 'wan');
  assert.equal(requests[1].query.direction, 'upload');
  requests[1].resolve({ ...dashboard, totals: { totalUploadBytes: 51 } });
  await flush();
  state.filters.scope = 'lan';
  runTimer(250);
  requests[2].reject(new Error('offline'));
  await flush();
  assert.equal(state.activeFilters.value.scope, 'wan');
  assert.equal(state.totalsSummary.value.totalUploadBytes, 51);
  assert.match(state.errorMessage.value, /仍显示上次成功结果.*offline/);
  state.refreshApps();
  assert.equal(requests.length, 4);
  assert.equal(timers.size, 0);
  unmount();
});

test('closing or replacing a detail cannot let old segment responses overwrite current data', async () => {
  const details = [];
  const { state, requests, unmount } = await setup({
    getNetworkAppSegments: (key, query) => new Promise((resolve) => details.push({ key, query, resolve }))
  });
  requests[0].resolve(dashboard);
  await flush();
  state.selectApp({ appKey: 'a' }, { currentTarget: {} });
  state.closeAppSegmentsPanel();
  state.selectApp({ appKey: 'b' }, { currentTarget: {} });
  assert.equal(details[1].query.from, requests[0].query.from);
  assert.equal(details[1].query.to, requests[0].query.to);
  details[1].resolve([{ totalUploadBytes: 45, totalDownloadBytes: 13 }]);
  await flush();
  details[0].resolve([{ totalUploadBytes: 200, totalDownloadBytes: 40 }]);
  await flush();
  assert.equal(state.selectedApp.value.appKey, 'b');
  assert.equal(state.detailStats.value.total, 58);
  state.closeAppSegmentsPanel();
  assert.equal(state.segmentRows.value.length, 0);
  unmount();
});

test('ignore and undo update global state after confirmation and refresh the ranking', async () => {
  const changes = [];
  const app = { appKey: 'a', processName: 'example', totalUploadBytes: 45, totalDownloadBytes: 13 };
  const { state, requests, unmount } = await setup({
    ignoreNetworkApp: async (record) => { changes.push(`ignore:${record.appKey}`); return [record]; },
    restoreNetworkApp: async (key) => { changes.push(`restore:${key}`); return []; }
  });
  requests[0].resolve({ ...dashboard, apps: [app] });
  await flush();
  const ignore = state.ignoreApp(app);
  assert.equal(state.topRanking.value.length, 1);
  await flush();
  assert.equal(state.topRanking.value.length, 0);
  assert.equal(state.recentlyIgnoredApp.value.appKey, 'a');
  await ignore;
  assert.equal(state.isIgnoreMutationPending.value, false, 'undo is usable before a slow dashboard finishes');
  state.undoLastIgnore();
  await flush();
  assert.equal(requests[1].query.signal.aborted, true);
  requests[2].resolve({ ...dashboard, apps: [app] });
  await flush();
  requests[1].resolve({ ...dashboard, ignoredApps: [app] });
  await flush();
  assert.deepEqual(changes, ['ignore:a', 'restore:a']);
  assert.equal(state.recentlyIgnoredApp.value, null);
  assert.equal(state.topRanking.value.length, 1);
  unmount();
});

test('legacy migration deduplicates records, persists before deletion, and leaves local data on error', async () => {
  const app = { appKey: 'a', processName: 'example', displayName: null, executablePath: null };
  const order = [];
  const storage = {
    getItem: () => JSON.stringify([app, app, null]),
    removeItem: (key) => order.push(key)
  };
  const success = await setup({ ignoreNetworkApp: async (record) => { order.push(record.appKey); return [record]; } }, storage);
  assert.deepEqual(order, ['a', 'monitor.network.ignored-apps.v1']);
  success.unmount();
  const failure = await setup({ ignoreNetworkApp: async () => { throw new Error('offline'); } }, storage);
  assert.equal(order.length, 2);
  assert.match(failure.state.migrationError.value, /旧数据已保留/);
  failure.unmount();
});
