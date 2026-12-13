import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const styles = await readFile(new URL('./src/styles/network.css', import.meta.url), 'utf8');
const view = await readFile(new URL('./src/views/NetworkView.vue', import.meta.url), 'utf8');

test('phone rows show identity and sorted value above the direction breakdown and share', () => {
  const phone = styles.slice(styles.indexOf('@media (max-width: 720px)'));
  assert.match(phone, /\.net-row\s*\{[^}]*grid-template-columns:\s*15px 1fr auto 14px;[^}]*grid-template-rows:\s*auto auto auto;[^}]*padding-block:\s*13px/);
  assert.match(phone, /\.net-row \.identity\s*\{[^}]*grid-row:\s*1;[^}]*grid-column:\s*2;/);
  assert.match(phone, /\.net-row \.net-sum\s*\{[^}]*grid-row:\s*1;[^}]*grid-column:\s*3;/);
  assert.match(phone, /\.net-row \.mobile-flow\s*\{[^}]*display:\s*flex;[^}]*grid-row:\s*2;[^}]*grid-column:\s*2 \/ 4;/);
  assert.match(phone, /\.net-row \.measure\s*\{[^}]*grid-row:\s*3;[^}]*grid-column:\s*2 \/ 4;/);
  assert.match(view, /class="mobile-flow"><span>上传 {{ upload }}<\/span><span>下载 {{ download }}/);
});

test('long app names wrap in the list, ignored panel and detail title; full paths stay available in details', () => {
  assert.match(view, /:title="app.executablePath \|\| app.processName"/);
  assert.match(view, /class="path">{{ selectedApp.executablePath \|\| selectedApp.processName }}/);
  assert.equal((view.match(/<ApplicationIcon :process-name="\w+\.processName" :app-key="\w+\.appKey"/g) ?? []).length, 3);
  for (const selector of ['.net-row .identity span', '.network-ignored .ignored-app', '.network-detail .modal-head h2']) {
    const rule = styles.slice(styles.indexOf(selector)).split('}')[0];
    assert.match(rule, /min-width:\s*0/);
    assert.match(rule, /overflow-wrap:\s*anywhere/);
  }
  assert.match(styles, /\.network-detail \.path\s*\{[^}]*overflow-wrap:\s*anywhere;[^}]*var\(--mono\)/);
});
