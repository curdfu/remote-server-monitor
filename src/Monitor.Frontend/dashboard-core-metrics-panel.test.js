import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as vue from 'vue';
import { compileScript, parse } from 'vue/compiler-sfc';

const [view, card, styles] = await Promise.all([
  './src/views/DashboardView.vue',
  './src/components/MetricCard.vue',
  './src/styles/dashboard.css'
].map((path) => readFile(new URL(path, import.meta.url), 'utf8')));

test('one metrics sheet presents three history-backed gauges and three auxiliary readings', () => {
  const core = view.slice(view.indexOf('<section class="card sheet key-grid'), view.indexOf('<div class="duo">'));
  const gauges = [...core.matchAll(/<MetricCard\b[\s\S]*?<\/MetricCard>/g)].map(([source]) => source);
  assert.deepEqual(gauges.map((source) => source.match(/label="([^"]+)"/)[1]), ['CPU 占用', '内存已用', 'CPU 温度']);
  assert.deepEqual(gauges.map((source) => source.match(/:points="([^"]+)"/)[1]), ['cpuTrend', 'memoryTrend', 'temperatureTrend']);
  for (const gauge of gauges) {
    assert.match(gauge, /:window-end-ms="currentTimeMs"/);
    assert.match(gauge, /:sample-interval-ms="hardwareSampleIntervalMs"/);
  }
  assert.match(gauges[0], /hardware\?\.cpuUsagePercent[\s\S]*formatPercent\(cpuPeak\)/);
  assert.match(gauges[1], /memoryReading\.value[\s\S]*memoryCapacity[\s\S]*memoryUsagePercent/);
  assert.match(gauges[2], /hardware\?\.cpuTemperatureC[\s\S]*:badge="temperatureBadge"/);
  assert.match(core, /class="aux"[\s\S]*CPU 频率[\s\S]*CPU 功耗[\s\S]*磁盘最高温/);
  assert.match(card, /class="gauge-body"[\s\S]*class="reading"[\s\S]*class="spark"/);
  assert.doesNotMatch(card, /metric-track|class="card /);
});

test('temperature flag and guidance depend on the real sensor thresholds, not the sample design', () => {
  assert.match(view, /getResourcePressure\(hardware\.value\?\.cpuUsagePercent, 70, 90\)/);
  assert.match(view, /getResourcePressure\(memoryUsagePercent\.value, 75, 90\)/);
  assert.match(view, /getResourcePressure\(hardware\.value\?\.cpuTemperatureC, 65, 80\)/);
  assert.match(view, /'danger'\) return '高温';[\s\S]*'warning'\) return '偏高';[\s\S]*return undefined/);
  assert.match(card, /v-if="badge" class="flag"/);
  assert.match(view, /class="space mobile-temp"[\s\S]*v-if="temperatureBadge" class="flag"/);
  assert.match(view, /findHottestDisk\(hardware\.value\?\.disks \?\? \[\]\)/);
  assert.match(view, /:title="hottestDiskName"[\s\S]*formatReading\(hottestDisk\?\.temperatureC\)/);
});

test('tablet and phone layouts retain all readings and keep actions above runtime at narrow widths', () => {
  const tablet = styles.slice(styles.indexOf('@media (max-width: 980px)'));
  const mobile = styles.slice(styles.indexOf('@media (max-width: 720px)'));
  const narrow = styles.slice(styles.indexOf('@media (max-width: 380px)'));
  assert.match(styles, /\.key-grid > \* \+ \*\s*\{[^}]*border-left: 1px solid var\(--rule\)/);
  assert.match(tablet, /\.key-grid \.aux\s*\{[^}]*grid-column: 1 \/ -1;[^}]*repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(mobile, /\.key-grid\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(mobile, /\.gauge:nth-child\(3\)\s*\{[^}]*display: none/);
  assert.match(mobile, /\.aux \.mobile-temp\s*\{[^}]*display: flex/);
  assert.match(mobile, /\.key-grid \.aux\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(narrow, /\.home-head \.meta\s*\{[^}]*grid-row: 2/);
  assert.match(narrow, /\.home-head \.actions\s*\{[^}]*grid-row: 1/);
});

test('hardware details retain the complete CPU, hottest disk, memory, volume and boot data', () => {
  const modal = view.slice(view.indexOf('<AccessibleModal'), view.indexOf('</AccessibleModal>'));
  assert.match(view, /class="page-head home-head"[\s\S]*@click="hardwareInfoOpen = true"[\s\S]*@click="refreshDashboard"/);
  assert.match(modal, /:return-focus="hardwareButton"[\s\S]*@close="hardwareInfoOpen = false"/);
  for (const field of ['hardware?.cpuName', 'hottestDiskName', 'memoryCapacity', 'disk.totalBytes', 'bootTimeText']) {
    assert.ok(modal.includes(field), `missing hardware field: ${field}`);
  }
  assert.match(view, /formatUptime\(hardware\.value\?\.uptimeSeconds\)/);
  assert.match(view, /formatBootTime\(hardware\.value\?\.sampleTime, hardware\.value\?\.uptimeSeconds\)/);
});

test('overview and historical errors are independent and realtime samples cannot roll back snapshots', () => {
  assert.match(view, /v-if="errorMessage" class="notice error" role="alert"/);
  assert.match(view, /v-if="historyErrorMessage" class="notice error" role="alert"/);
  assert.match(view, /hardwareFreshnessNotice\.value/);
  assert.match(view, /hardwareFreshness\.value\.state === 'stale'/);
  assert.match(view, /hardwareFreshness\.value\.state === 'invalid-time'/);
  assert.match(view, /subscribeHardwareTopicReady\([\s\S]*?loadHistory\(\)/);
  assert.match(view, /subscribeHardwareRealtime\([\s\S]*?shouldAcceptSnapshot\([\s\S]*?appendHistorySample\(hardware\)/);
  assert.match(view, /subscribeProcessCpuRealtime\([\s\S]*?shouldAcceptSnapshot\(processCpu\.value\?\.sampleTime/);
  assert.match(view, /mergeHistorySamples\(history\.value, incoming, Date\.now\(\)\)/);
});

const script = compileScript(parse(view, { filename: 'DashboardView.vue' }).descriptor, { id: 'dashboard' });
const output = ts.transpileModule(script.content, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
}).outputText;
const flush = () => new Promise((resolve) => setImmediate(resolve));

// Run the real view lifecycle without delivering any new telemetry during recovery.
function mountDashboard() {
  let mount, unmount, connectionChanged, topicReady, rejectStart;
  const modules = {
    vue: { ...vue, onMounted: (fn) => { mount = fn; }, onUnmounted: (fn) => { unmount = fn; } },
    '../composables/useTelemetryFreshness': {
      useTelemetryClock: () => ({ nowMs: vue.ref(Date.now()) }),
      useTelemetryFreshness: () => vue.ref({ state: 'stale' })
    },
    '../services/api': {
      getOverview: async () => { throw new Error('总览请求失败'); },
      getSettings: async () => { throw new Error('设置请求失败'); },
      getHardwareHistory: async () => { throw new Error('历史请求失败'); }
    },
    '../services/realtime': {
      startRealtimeConnection: () => new Promise((_, reject) => { rejectStart = reject; }),
      subscribeRealtimeConnectionState: (fn) => { connectionChanged = fn; },
      subscribeHardwareTopicReady: (fn) => { topicReady = fn; },
      subscribeHardwareRealtime() {},
      subscribeProcessCpuRealtime() {}
    }
  };
  const exports = {};
  runInNewContext(output, { exports, Error, require: (name) => modules[name] ?? {} });
  const state = exports.default.setup({}, { expose() {} });
  mount();
  return { state, connectionChanged, topicReady, rejectStart, unmount };
}

test('connection recovery clears only the SignalR failure before the next sample arrives', async () => {
  const { state, connectionChanged, topicReady, rejectStart, unmount } = mountDashboard();
  rejectStart(new Error('offline'));
  await flush();
  connectionChanged('connecting');
  assert.match(state.errorMessage.value, /SignalR/);
  connectionChanged('connected');
  assert.doesNotMatch(state.errorMessage.value, /SignalR/);
  assert.match(state.errorMessage.value, /总览请求失败/);
  assert.match(state.errorMessage.value, /未读取到硬件采样间隔/);
  assert.match(state.errorMessage.value, /监控数据已过期/);
  assert.match(state.historyErrorMessage.value, /历史趋势暂时不可用/);
  topicReady();
  assert.equal(state.historyErrorMessage.value, '', 'subscription confirmation retries the history request');
  await flush();
  assert.match(state.historyErrorMessage.value, /历史趋势暂时不可用/);
  unmount();
});

test('late startup rejection cannot revive a connection alert after recovery or unmount', async () => {
  const recovered = mountDashboard();
  recovered.connectionChanged('connected');
  recovered.rejectStart(new Error('late failure'));
  const removed = mountDashboard();
  removed.unmount();
  removed.rejectStart(new Error('late failure'));
  await flush();
  assert.doesNotMatch(recovered.state.errorMessage.value, /SignalR/);
  assert.doesNotMatch(removed.state.errorMessage.value, /SignalR/);
  recovered.unmount();
});
