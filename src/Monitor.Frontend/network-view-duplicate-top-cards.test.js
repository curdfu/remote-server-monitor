import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const view = await readFile(new URL('./src/views/NetworkView.vue', import.meta.url), 'utf8');
const styles = await readFile(new URL('./src/styles/network.css', import.meta.url), 'utf8');

test('a single traffic overview combines totals and distribution before the ranking', () => {
  assert.deepEqual([...view.matchAll(/<section class="card sheet ([^"]+)"/g)].map((match) => match[1]), [
    'network-summary', 'network-list'
  ]);
  assert.match(view, /class="stack"[\s\S]*?network-summary[\s\S]*?class="total"[\s\S]*?class="distribution"[\s\S]*?network-list[\s\S]*?应用流量排行/);
  assert.doesNotMatch(view, /network-overview-strip|filters-card|概览速览/);
  assert.match(styles, /\.network-summary\s*\{[^}]*grid-template-columns:\s*1fr \.85fr \.85fr 1\.75fr;[^}]*padding-block:\s*24px;/);
  assert.match(styles, /\.net-head\s*\{[^}]*min-height:\s*76px/);
});

test('desktop heading and ranking buttons share a seven-column row including share and sort direction', () => {
  assert.match(view, /class="row hd net-row"[\s\S]*?应用名称[\s\S]*?上传[\s\S]*?下载[\s\S]*?directionLabel }}占比[\s\S]*?name="down"/);
  assert.match(view, /<button[^>]*class="row net-row"[^>]*@click="selectApp\(app, \$event\)"[\s\S]*?class="measure"[\s\S]*?class="track"[\s\S]*?class="net-sum"/);
  assert.match(styles, /\.net-row\s*\{[^}]*grid-template-columns:\s*30px minmax\(148px, 1\.35fr\) minmax\(80px, \.8fr\) minmax\(80px, \.8fr\) minmax\(190px, 1\.35fr\) minmax\(80px, \.7fr\) 18px;[^}]*min-height:\s*58px;[^}]*gap:\s*22px/);
  assert.match(styles, /\.net-row\.hd\s*\{[^}]*min-height:\s*34px/);
  assert.match(styles, /button\.net-row:hover\s*\{[^}]*background:\s*var\(--quiet\)/);
});
