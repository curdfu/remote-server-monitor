import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const stylesPath = new URL('./src/styles/observatory.css', import.meta.url);

test('top bar keeps three routes, real status and appearance accessible independently of the page', async () => {
  const app = await readFile(new URL('./src/App.vue', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /演示数据|sidebar-description/);
  assert.match(app, /<header class="top">[\s\S]*?服务器远程监控[\s\S]*?<nav aria-label="主导航">/);
  assert.deepEqual([...app.matchAll(/<RouterLink to="([^"]+)"/g)].map((match) => match[1]), ['/', '/network', '/settings']);
  assert.match(app, /:data-state="connectionState"[\s\S]+?connectionStatusText/);
  for (const trigger of ['realtimeButtonRef', 'themeButtonRef']) {
    assert.ok(app.includes(`:return-focus="${trigger}"`));
  }
  assert.match(app, /<AccessibleModal[^>]*title="实时通道"[\s\S]+?formatUptime\(runtimeSnapshot[\s\S]+?formatBootTime\(runtimeSnapshot/);
  assert.match(app, /href="#main-content"[\s\S]+?<main id="main-content" class="wrap" tabindex="-1">/);
});

test('phone navigation has its own row below the wordmark and status control', async () => {
  const styles = await readFile(stylesPath, 'utf8');
  assert.match(styles, /\.top-tools\s*\{[^}]*white-space:\s*nowrap/);
  assert.match(styles, /\.bar a\[aria-current\]::after/);
  const mobile = styles.slice(styles.indexOf('@media (max-width: 720px)'));
  assert.match(mobile, /\.bar\s*\{[^}]*height:\s*auto;[^}]*grid-template-rows:\s*58px 42px/);
  assert.match(mobile, /\.bar nav\s*\{[^}]*grid-column:\s*1\s*\/\s*-1;[^}]*grid-row:\s*2/);
  assert.doesNotMatch(mobile, /\.health\s*\{[^}]*display:\s*none/);
});
