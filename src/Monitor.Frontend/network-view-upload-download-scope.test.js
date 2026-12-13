import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('./src/views/NetworkView.vue', import.meta.url), 'utf8');
const helpers = await readFile(new URL('./src/utils/networkPresentation.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(helpers, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
}).outputText;
const { scopedTraffic, rankingMetrics, networkDistribution, formatRatioPercent, segmentReading, segmentTotals, formatBytes } =
  await import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);

const app = {
  totalUploadBytes: 200, totalDownloadBytes: 300,
  wanUploadBytes: 40, wanDownloadBytes: 90,
  lanUploadBytes: 110, lanDownloadBytes: 100,
  loopbackUploadBytes: 30, loopbackDownloadBytes: 10,
  otherUploadBytes: 20, otherDownloadBytes: 100
};

test('summary displays both scoped totals, regardless of ranking direction', () => {
  assert.match(source, /totalsSummary\.value = dashboard\.totals/);
  assert.match(source, /scopedTraffic\(totalsSummary\.value, 'all'\)/);
  assert.match(source, /v-if="totalsSummary"[\s\S]*?v-else class="small summary-unavailable"/);
  assert.deepEqual(scopedTraffic(app, 'wan'), { upload: 40, download: 90, total: 130 });
  assert.deepEqual(scopedTraffic(app, 'all'), { upload: 200, download: 300, total: 500 });
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(942.1 * 1024 ** 2), '942.1 MB');
  assert.equal(formatBytes(24.99 * 1024 ** 3), '24.99 GB');
});

test('even a Top 1 app uses full scoped totals for its share, never the leader or visible sum', () => {
  assert.match(source, /rankingMetrics\(app, totalsSummary\.value, activeFilters\.value\)/);
  assert.doesNotMatch(source, /rankingMaxValue/);
  const totals = { totalUploadBytes: 160, totalDownloadBytes: 900 };
  for (const [direction, value, share] of [['upload', 40, '25.0%'], ['download', 90, '10.0%'], ['total', 130, '12.3%']]) {
    const row = rankingMetrics(app, totals, { topN: 1, direction, scope: 'wan' });
    assert.equal(row.value, value);
    assert.equal(row.upload, 40);
    assert.equal(row.download, 90);
    assert.equal(formatRatioPercent(row.percent), share);
  }
  assert.equal(rankingMetrics(app, null, { scope: 'lan', direction: 'total' }).percent, null);
  assert.equal(rankingMetrics(app, { totalUploadBytes: 0 }, { scope: 'all', direction: 'upload' }).percent, null);
});

test('distribution follows the direction across all networks, including other and loopback', () => {
  assert.match(source, /overviewSummary\.value = dashboard\.overview/);
  assert.match(source, /networkDistribution\(overviewSummary\.value, activeFilters\.value\.direction\)/);
  assert.match(source, /v-if="overviewSummary"[\s\S]*?网络分布尚不可用/);
  const distribution = networkDistribution(app, 'upload');
  assert.deepEqual(distribution.map((part) => part.label), ['WAN', 'LAN', 'Loopback', '其他']);
  assert.deepEqual(distribution.map((part) => formatRatioPercent(part.percent)), ['20.0%', '55.0%', '15.0%', '10.0%']);
  assert.deepEqual(networkDistribution(app, 'download').map((part) => part.value), [90, 100, 10, 100]);
});

test('segment details preserve real zero and report filtered directions and unavailable totals as unmeasured', () => {
  const segment = { ...app, wanDownloadBytes: 0, from: '2026-01-01T12:08Z', to: '2026-01-01T12:39Z' };
  const reading = segmentReading(segment, { scope: 'wan', direction: 'upload' });
  assert.deepEqual(reading, { from: segment.from, to: segment.to, value: 40, upload: 40, download: null });
  assert.equal(formatBytes(reading.download), '未统计');
  assert.deepEqual(segmentTotals([reading, reading]), { upload: 80, download: null, total: null });
  assert.deepEqual(segmentTotals([]), { upload: null, download: null, total: null });
  const both = segmentReading(segment, { scope: 'wan', direction: 'total' });
  assert.equal(formatBytes(both.download), '0 B');
  assert.equal(segmentTotals([both]).total, 40);
});
