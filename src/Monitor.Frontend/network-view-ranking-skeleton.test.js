import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('./src/views/NetworkView.vue', import.meta.url), 'utf8');

test('ranking keeps existing rows on manual refresh, replacing them with skeletons on a filter load', () => {
  assert.match(source, /const isLoading = ref\(true\)/);
  assert.match(source, /const loadingSource = ref<'filter' \| 'manual'>\('filter'\)/);
  assert.match(source, /isLoading\.value && \(!topRanking\.value\.length \|\| loadingSource\.value === 'filter'\)/);
  assert.match(source, /v-if="showRankingSkeleton"[\s\S]*?v-for="placeholder in 4"[^>]*class="row net-row net-skeleton" aria-hidden="true"/);
  assert.match(source, /class="card sheet network-list"[^>]*:aria-busy="isLoading"/);
  assert.match(source, /watch\(filters,[\s\S]*?reloadController\.filtersChanged\(\)/);
  assert.match(source, /function refreshApps\(\) \{[^}]*reloadController\.refresh\(\)/);
});

test('empty ranking permits filter recovery without silently restoring globally ignored apps', () => {
  assert.match(source, /<div v-else class="zero">[\s\S]*?当前范围没有可显示的应用[\s\S]*?@click="resetFilters"[\s\S]*?@click="openFilters"[\s\S]*?调整筛选/);
  const reset = source.match(/function resetFilters\(\) \{([^}]*)\}/)?.[1] ?? '';
  assert.match(reset, /filters.scope = 'all'[\s\S]*?filters.direction = 'total'[\s\S]*?selectedPresetHours.value = 24/);
  assert.doesNotMatch(reset, /restore|ignoredApps/);
});
