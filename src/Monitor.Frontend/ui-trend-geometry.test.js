import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function loadGeometry() {
  const source = await readFile(new URL('./src/utils/trendGeometry.ts', import.meta.url), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
}

test('trend geometry uses actual time spacing and keeps gaps separate', async () => {
  const { getTrendDomain, projectTrendPoint, splitTrendSegments } = await loadGeometry();
  const points = [
    { time: '2026-01-01T00:00:00Z', value: 20 },
    { time: '2026-01-01T00:00:20Z', value: null },
    { time: '2026-01-01T00:01:00Z', value: 40 }
  ];
  const segments = splitTrendSegments(points, 30_000);
  assert.equal(segments.length, 2);
  assert.equal(segments[0].points.length, 1);
  assert.equal(segments[1].points.length, 1);

  const domain = getTrendDomain('percent', points);
  const window = { startMs: Date.parse('2026-01-01T00:00:00Z'), endMs: Date.parse('2026-01-01T00:01:00Z') };
  const start = projectTrendPoint(segments[0].points[0], window, domain, 360, 120);
  const end = projectTrendPoint(segments[1].points[0], window, domain, 360, 120);
  assert.equal(start.x, 0);
  assert.equal(end.x, 360);
});

test('temperature domain includes negative values and downsampling preserves spikes', async () => {
  const { downsampleTrendSegments, getTrendDomain } = await loadGeometry();
  const domain = getTrendDomain('temperature', [
    { time: '2026-01-01T00:00:00Z', value: -12 },
    { time: '2026-01-01T00:00:01Z', value: 120 }
  ]);
  assert.ok(domain.min <= -20);
  assert.ok(domain.max >= 120);

  const points = Array.from({ length: 100 }, (_, index) => ({
    timestamp: index,
    time: new Date(index).toISOString(),
    value: index === 50 ? 99 : 1
  }));
  const [segment] = downsampleTrendSegments([{ points }], 10);
  assert.ok(segment.points.some((point) => point.value === 99));
  assert.equal(segment.points[0].timestamp, 0);
  assert.equal(segment.points.at(-1)?.timestamp, 99);
});

test('line and area paths stop at each gap and leave isolated samples as dots', async () => {
  const { buildTrendPaths, getTrendDomain, splitTrendSegments } = await loadGeometry();
  const samples = [[1, 10], [3, 70], [4, null], [5, 30], [7, NaN], [8, 90], [9, 0], [10, Infinity], [11, 20], [18, 5]]
    .map(([second, value]) => ({ time: new Date(second * 1000).toISOString(), value }));
  const paths = buildTrendPaths(splitTrendSegments(samples, 3000), { startMs: 0, endMs: 20_000 },
    getTrendDomain('percent', samples), 200, 100, 2);
  assert.equal(paths.length, 5);
  assert.equal(paths[0].area, '10.00,100 10.00,90.00 30.00,30.00 30.00,100');
  assert.deepEqual(paths[1].single, { x: 50, y: 70 });
  assert.equal(paths[2].line, '80.00,10.00 90.00,100.00');
  assert.ok(Math.abs(paths[3].single.x - 110) < 1e-6);
  assert.equal(paths[4].single.x, 180);
  assert.doesNotMatch(JSON.stringify(paths), /NaN|Infinity/);
});

test('sparkline uses the same time geometry and a separate fill baseline after downsampling', async () => {
  const { buildTrendPaths, getTrendWindow, splitTrendSegments } = await loadGeometry();
  const samples = Array.from({ length: 101 }, (_, i) => ({
    time: new Date((i + 20) * 1000).toISOString(), value: i === 17 ? 70 : 40
  }));
  const window = getTrendWindow(samples, 200_000, 200_000);
  const [spark] = buildTrendPaths(splitTrendSegments(samples), window, { min: 40, max: 70 }, 100, 30, 4, 37);
  assert.match(spark.area, /^10\.00,37 10\.00,30\.00 .*18\.50,0\.00 .*60\.00,30\.00 60\.00,37$/);
  assert.ok(spark.line.split(' ').length <= 16);
});

test('probe chooses a real sample by timestamp, including samples omitted from the drawing', async () => {
  const { nearestTrendIndex, splitTrendSegments } = await loadGeometry();
  const samples = [0, 1, 2, 3, 7, 8, 9, 11]
    .map((second) => ({ time: new Date(second * 1000).toISOString(), value: second }));
  const [{ points }] = splitTrendSegments(samples);
  assert.equal(nearestTrendIndex([], 50), -1);
  assert.equal(nearestTrendIndex(points, -1), 0);
  assert.equal(nearestTrendIndex(points, 2000), 2);
  assert.equal(nearestTrendIndex(points, 4500), 3);
  assert.equal(nearestTrendIndex(points, 5300), 4);
  assert.equal(nearestTrendIndex(points, 15_000), points.length - 1);
});

test('main and mini charts share segmented paths and avoid synthetic intervals', async () => {
  const [trend, card] = await Promise.all(['MetricTrend', 'MetricCard'].map((name) =>
    readFile(new URL(`./src/components/${name}.vue`, import.meta.url), 'utf8')));
  for (const source of [trend, card]) {
    assert.match(source, /splitTrendSegments\(/);
    assert.match(source, /buildTrendPaths\(/);
    assert.match(source, /v-if="path.single"[\s\S]*:points="path.area"[\s\S]*:points="path.line"/);
  }
  assert.match(trend, /v-if="lastPoint"/);
  assert.match(trend, /class="value-tag"[^>]*>峰值/);
  assert.match(trend, /@pointermove="moveProbe"[\s\S]*@keydown="onKeydown"/);
  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape']) assert.ok(trend.includes(`case '${key}'`));
  assert.match(trend, /onUnmounted\(\(\) => observer\?\.disconnect\(\)\)/);
});
