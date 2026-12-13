import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const styles = await readFile(new URL('./src/styles/network.css', import.meta.url), 'utf8');
const view = await readFile(new URL('./src/views/NetworkView.vue', import.meta.url), 'utf8');
const tablet = styles.slice(styles.indexOf('@media (max-width: 980px)'), styles.indexOf('@media (max-width: 720px)'));
const phone = styles.slice(styles.indexOf('@media (max-width: 720px)'));

test('tablet and phone keep three summary values, then full-width distribution, then ranking', () => {
  assert.match(styles, /\.network-page\s*\{[^}]*min-width:\s*0/);
  assert.match(tablet, /\.network-summary\s*\{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\);[^}]*padding-block:\s*17px/);
  assert.match(tablet, /\.network-summary \.distribution\s*\{[^}]*grid-column:\s*1 \/ -1;[^}]*border-top:\s*1px solid var\(--hair\)/);
  assert.match(tablet, /\.net-page-head \.range-date\s*\{[^}]*display:\s*none/);
  assert.match(phone, /\.network-summary \.distribution\s*\{[^}]*display:\s*block/);
  assert.match(phone, /max-width: 540px[\s\S]*?\.network-summary \.key\s*\{[^}]*grid-template-columns:\s*1fr 1fr/);
  assert.match(phone, /\.net-head\s*\{[^}]*flex-direction:\s*column;[^}]*padding:\s*15px var\(--pad\) 12px/);
  assert.match(phone, /\.net-head \.actions\s*\{[^}]*flex-wrap:\s*wrap/);
  assert.match(view, /class="card sheet network-summary"[\s\S]*?class="card sheet network-list"/);
});

test('phone actions remain compact and refresh is available in the filter dialog', () => {
  assert.match(view, /class="page-head net-page-head"[\s\S]*?aria-label="时间范围"[\s\S]*?@click="openFilters"[\s\S]*?class="btn refresh"[^>]*@click="refreshApps"/);
  assert.match(phone, /\.net-page-head \.refresh\s*\{[^}]*display:\s*none/);
  assert.match(view, /class="network-filters"[\s\S]*?class="btn only-small"[^>]*@click="refreshApps"/);
});

test('tablet date fields fit their cells without clipping the native WebKit control', () => {
  assert.equal((view.match(/type="datetime-local"/g) ?? []).length, 2);
  const date = styles.match(/\.network-filters input\[type='datetime-local'\]\s*\{([^}]+)\}/)?.[1] ?? '';
  assert.match(date, /width:\s*0;/);
  assert.match(date, /min-width:\s*100%;/);
  assert.match(date, /max-width:\s*100%;/);
  assert.match(date, /appearance:\s*none;/);
  assert.doesNotMatch(date, /overflow:\s*hidden|text-overflow:\s*ellipsis/);
  assert.match(styles, /input\[type='datetime-local'\]::-webkit-date-and-time-value\s*\{[^}]*min-width:\s*0;[^}]*text-align:\s*left/);
  assert.match(styles, /\.network-filters \.modal-form label\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(tablet, /input\[type='datetime-local'\]\s*\{[^}]*font-size:\s*16px/);
});
