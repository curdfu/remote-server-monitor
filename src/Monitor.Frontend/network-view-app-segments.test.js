import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');
const api = await read('./src/services/api.ts');
const view = await read('./src/views/NetworkView.vue');
const chart = await read('./src/components/NetworkSegments.vue');
const styles = await read('./src/styles/network.css');

test('network app segments API encodes app keys in the route', () => {
  assert.match(api, /export function getNetworkAppSegments\(appKey: string/);
  assert.match(api, /\/api\/network\/apps\/\$\{encodeURIComponent\(appKey\)\}\/segments/);
});

test('ranking and ignored entries open real segments using the applied query', () => {
  assert.equal((view.match(/@click="selectApp\(app, \$event\)"/g) ?? []).length, 2);
  assert.match(view, /class="wide network-detail"[\s\S]*?@close="closeAppSegmentsPanel"[\s\S]*?<AppIcon name="close" :size="20"/);
  assert.match(view, /const \{ from, to, scope, direction \} = activeFilters.value[\s\S]*?getNetworkAppSegments\(app.appKey, \{ from, to, scope, direction \}\)/);
  assert.match(view, /closeAppSegmentsPanel\(\) \{[^}]*segmentsRequestVersion\+\+/);
  assert.match(view, /requestVersion !== segmentsRequestVersion\) return;\s*appSegments.value = segments/);
  assert.match(view, /segmentsErrorMessage" class="err" role="alert"[\s\S]*?isSegmentsLoading[\s\S]*?当前筛选范围内没有该应用的分段流量[\s\S]*?<NetworkSegments v-else :segments="segmentRows"/);
  assert.match(view, /appSegments.value.map\(\(segment\) => segmentReading\(segment, activeFilters.value\)\)/);
});

test('the full day fits the viewport and longer responses keep every real segment with local scrolling', () => {
  assert.match(chart, /props.segments.length <= 24 \? viewportWidth.value : Math.max\(viewportWidth.value, props.segments.length \* 14\)/);
  assert.match(chart, /<rect\s+v-for="\(bar, index\) in bars"/);
  assert.match(chart, /return props.segments.map\(\(\{ from, value \}\)/);
  assert.match(chart, /const last = props.segments\[count - 1\].to/);
  assert.match(chart, /formatSegmentAxisTime\(time, first, last\)/);
  assert.match(chart, /new ResizeObserver/);
  assert.match(chart, /observer\?\.disconnect\(\)/);
  assert.match(styles, /\.network-detail \.hist-scroll\s*\{[^}]*overflow-x:\s*auto/);
  assert.match(styles, /\.network-detail \.hist\s*\{[^}]*height:\s*203px/);
  assert.match(styles, /max-width: 720px[\s\S]*?\.network-detail \.hist\s*\{[^}]*height:\s*190px/);
});

test('bars support pointer, keyboard and touch selection with a clamped tooltip and persistent live readout', () => {
  assert.match(chart, /<button\s+v-for="\(segment, index\) in segments"[^>]*:tabindex="focusIndex === index \? 0 : -1"[^>]*:aria-label="segmentLabel\(segment\)"[^>]*:aria-pressed="selectedIndex === index"/);
  assert.match(chart, /@pointerenter="showTooltip\(index, \$event\)"[\s\S]*?@focus="showTooltip\(index\)"[\s\S]*?@keydown="moveFocus\(\$event, index\)"[\s\S]*?@click="selectSegment\(index\)"/);
  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) assert.ok(chart.includes(`case '${key}'`));
  assert.match(chart, /class="tooltip"[\s\S]*?formatNetworkTime\(hovered.from\)[\s\S]*?formatNetworkTime\(hovered.to\)/);
  assert.doesNotMatch(chart, /:title=/);
  assert.match(chart, /Math.max\(0, Math.min\(viewportWidth.value - tipWidth/);
  assert.match(chart, /v-if="selected"[^>]*role="status" aria-live="polite"[\s\S]*?segmentLabel\(selected\)/);
});

test('ignore is a separate detail action with undo and persistent restore from the bottom entry', () => {
  assert.match(view, /items.value\s*\.filter\(\(app\) => !ignoredAppKeys.value.has\(app.appKey\)\)\s*\.slice\(0, activeFilters.value.topN\)/);
  assert.match(view, /ignoredApps.value = dashboard.ignoredApps \?\? \[\]/);
  assert.match(view, /class="net-bottom space"[\s\S]*?@click="openIgnoredApps"[\s\S]*?已忽略 {{ ignoredApps.length }}/);
  assert.match(view, /class="network-ignored"[\s\S]*?class="info-row"[\s\S]*?@click="restoreIgnoredApp\(app.appKey\)"/);
  assert.match(view, /class="wide network-detail"[\s\S]*?class="modal-foot"[\s\S]*?@click="ignoreApp\(selectedApp\)">从排行中忽略/);
  assert.match(view, /await ignoreNetworkApp\(record\)[\s\S]*?recentlyIgnoredApp.value = record/);
  assert.match(view, /await restoreNetworkApp\(appKey\)[\s\S]*?clearIgnoreUndo\(\)/);
  assert.match(view, /@click="undoLastIgnore">撤销/);
  assert.match(api, /request<IgnoredNetworkAppDto\[\]>\('\/api\/network\/ignored-apps',\s*\{\s*method: 'PUT'/);
  assert.match(api, /\/api\/network\/ignored-apps\/\$\{encodeURIComponent\(appKey\)\}[^]*method: 'DELETE'/);
  assert.match(styles, /\.network-ignored \.info-row \.btn,[^{]*\{[^}]*flex:\s*none/);
});

test('global network ignore storage is cached and isolated from traffic history', async () => {
  const [endpoint, database, repository, traffic] = await Promise.all([
    read('../Monitor.WebApi/Endpoints/NetworkEndpoints.cs'),
    read('../Monitor.Storage/Services/DatabaseInitializer.cs'),
    read('../Monitor.Storage/Repositories/IgnoredNetworkAppRepository.cs'),
    read('../Monitor.Storage/Repositories/NetworkTrafficRepository.cs')
  ]);
  assert.match(database, /CREATE TABLE IF NOT EXISTS ignored_network_apps/);
  assert.match(repository, /private IgnoredNetworkAppDto\[\]\? _snapshot;/);
  assert.match(traffic, /WHERE NOT EXISTS \(SELECT 1 FROM ignored_network_apps/);
  assert.match(endpoint, /IgnoredApps = \[\.\. dashboard\.IgnoredApps\]/);
});
