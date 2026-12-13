import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const viewPath = new URL('./src/views/SettingsView.vue', import.meta.url);

test('runtime profiles only change hardware sampling and network processing intervals', async () => {
  const source = await readFile(viewPath, 'utf8');
  const profileType = source.match(/interface PerformanceProfile \{[\s\S]*?\n\}/)?.[0] ?? '';
  const profileValues = source.match(
    /const performanceProfiles:[\s\S]*?=\s*\[([\s\S]*?)\]\s*as const;/,
  )?.[1] ?? '';

  assert.match(profileType, /'hardwareSampleIntervalMs'\s*\|\s*'networkProcessingIntervalMs'/);
  const unrelated = /httpPort|aggregateIntervalSeconds|historyRetentionDays|topNDefault/;
  assert.doesNotMatch(profileType, unrelated);
  assert.doesNotMatch(profileValues, unrelated);
  const intervals = [...profileValues.matchAll(/hardwareSampleIntervalMs:\s*(\d+),\s*networkProcessingIntervalMs:\s*(\d+)/g)];
  assert.deepEqual(intervals.map(([, hardware, network]) => [Number(hardware), Number(network)]), [
    [5000, 5000], [2000, 2000], [1000, 1000]
  ]);
  assert.match(source, /Object\.assign\(form\.value, profile\.values\)/);
});
