import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const scriptUrl = new URL('./vaft.user.js', import.meta.url);
const forkRawUrl = 'https://github.com/OpenClaudeAgent/TwitchAdSolutions/raw/codex/vaft-revival/vaft/vaft.user.js';

test('vaft updates and downloads from the maintained fork', async () => {
    const source = await readFile(scriptUrl, 'utf8');

    assert.match(source, new RegExp(`@updateURL\\s+${forkRawUrl}`));
    assert.match(source, new RegExp(`@downloadURL\\s+${forkRawUrl}`));
});

test('vaft diagnostics are opt-in through local storage', async () => {
    const source = await readFile(scriptUrl, 'utf8');

    assert.match(source, /localStorage\.getItem\('vaft:debug'\) === '1'/);
    assert.match(source, /function diagnosticLog\(/);
});

test('vaft identifies the maintained fork in its metadata', async () => {
    const source = await readFile(scriptUrl, 'utf8');

    assert.match(source, /@namespace\s+https:\/\/github\.com\/OpenClaudeAgent\/TwitchAdSolutions/);
    assert.match(source, /@version\s+32\.2\.0/);
});

test('vaft exposes an observable DOM marker when it is injected', async () => {
    const source = await readFile(scriptUrl, 'utf8');

    assert.match(source, /document\.documentElement\?\.setAttribute\('data-vaft-version', '32\.2\.0'\)/);
});
