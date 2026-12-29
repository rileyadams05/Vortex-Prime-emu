import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../docs/modx/cheat-tables/', import.meta.url);
const source = await readFile(new URL('catalogue.js', root), 'utf8');
const { normalizeCatalog, filterCheats } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const data = JSON.parse(await readFile(new URL('catalog.json', root), 'utf8'));
const page = await readFile(new URL('index.html', root), 'utf8');
const cheats = normalizeCatalog(data);

test('search and platform filters retain both entries', () => {
  assert.deepEqual(cheats.map((item) => item.name), ['GTA VI Trainer', 'Watch Dogs Trainer']);
  assert.deepEqual(filterCheats(cheats, 'all', 'watch dogs').map((item) => item.id), ['watch-dogs-trainer']);
  assert.deepEqual(filterCheats(cheats, 'official_pc_port').map((item) => item.id), ['watch-dogs-trainer']);
  assert.deepEqual(filterCheats(cheats, 'unofficial_pc_port').map((item) => item.id), ['gta-vi-trainer']);
  assert.deepEqual(filterCheats(cheats, 'emulators'), []);
});

test('catalogue contains only uploaded release downloads', () => {
  assert.equal(cheats.length, 2);
  for (const cheat of data.cheats) {
    assert.ok(!('files' in cheat));
    assert.ok(!('readme' in cheat));
    assert.ok(cheat.assets.every((a) => a.url.includes('/releases/download/')));
  }
  assert.match(page, /Release files/);
  assert.doesNotMatch(page, /repositoryPath|filePreview|repositoryReadme/);
});

test('rejects invalid entries and unsafe download links', () => {
  assert.throws(() => normalizeCatalog({ schemaVersion: 2, cheats: [data.cheats[0], data.cheats[0]] }), /invalid entry/);
  const item = data.cheats[0];
  for (const url of ['javascript:alert(1)', 'https://example.com/file', 'https://git.gtahub.st/BUDM4N/GTA-VI-Trainer/archive/V1.0.zip']) {
    assert.throws(() => normalizeCatalog({ schemaVersion: 2, cheats: [{ ...item, assets: [{ name: 'file.zip', url }] }] }), /Invalid release asset/);
  }
  assert.equal(normalizeCatalog({ schemaVersion: 2, cheats: [{ ...item, assets: [] }] })[0].assets.length, 0);
});
