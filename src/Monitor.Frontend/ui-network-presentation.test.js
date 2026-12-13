import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');
const view = await read('./src/views/NetworkView.vue');
const modal = await read('./src/components/AccessibleModal.vue');
const chart = await read('./src/components/NetworkSegments.vue');
const styles = await read('./src/styles/network.css');

test('scope and direction controls remain visible beside the ranking, and distribution exposes bytes and shares', () => {
  assert.match(view, /class="space card-head net-head"[\s\S]*?v-model="filters.scope" aria-label="网络范围"/);
  assert.match(view, /class="seg" role="group" aria-label="排行依据"[\s\S]*?:aria-pressed="filters.direction === direction"/);
  assert.match(view, /class="key"[\s\S]*?v-for="part in distribution"[\s\S]*?:title="formatBytes\(part.value\)"[\s\S]*?formatRatioPercent\(part.percent\)/);
  assert.match(view, /v-if="hasPendingFilterChanges" class="notice" role="status"/);
  assert.match(view, /const activeFilters = computed\(\(\) => appliedFilters.value \?\? filters\)/);
});

test('filters, ignored list and application details use native modals with separate return targets', () => {
  for (const [name, trigger] of [['network-filters', 'filterTrigger'], ['network-ignored', 'ignoredButton'], ['wide network-detail', 'dialogTrigger']]) {
    const tag = view.match(new RegExp(`<AccessibleModal[^>]*class="${name}"[^>]*>`))?.[0] ?? '';
    assert.match(tag, new RegExp(`:return-focus="${trigger}"`));
    assert.match(tag, /@close=/);
  }
  assert.match(view, /dialogTrigger.value = event.currentTarget/);
  assert.match(modal, /dialog\.showModal\(\)/);
  assert.match(modal, /@cancel="handleCancel"/);
  assert.match(modal, /target\?\.isConnected/);
  assert.doesNotMatch(view, /restoreDialogFocus/);
});

test('segment table confines horizontal scrolling and presents both original timestamps', () => {
  assert.match(chart, /<details class="details">\s*<summary>查看分段明细<\/summary>/);
  assert.match(chart, /class="segment-table"[^>]*role="region"[^>]*tabindex="0"/);
  assert.match(chart, /<time :datetime="segment.from">{{ formatNetworkTime\(segment.from, true\) }}[\s\S]*?<time :datetime="segment.to">{{ formatNetworkTime\(segment.to, true\) }}/);
  assert.match(chart, /<table>[\s\S]*?<button[^>]*:aria-pressed="selectedIndex === index"[^>]*@click="selectSegment\(index\)"/);
  assert.match(styles, /\.network-detail \.segment-table\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%;[^}]*overflow:\s*auto/);
  assert.match(styles, /\.network-detail \.time-row button\s*\{[^}]*min-height:\s*44px/);
});
