import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../docs/modx/cheat-tables/', import.meta.url);
const source = await readFile(new URL('catalogue.js', root), 'utf8');
const { normalizeCatalog, filterCheats, directoryEntries } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const data = JSON.parse(await readFile(new URL('catalog.json', root), 'utf8'));
const page = await readFile(new URL('index.html', root), 'utf8');
const css = await readFile(new URL('catalogue.css', root), 'utf8');
const cheats = normalizeCatalog(data);

test('search starts with all cheats and filters by title and category', () => {
  assert.deepEqual(cheats.map((item) => item.name), ['GTA VI Trainer', 'Watch Dogs Trainer']);
  assert.deepEqual(filterCheats(cheats, 'all', 'watch dogs').map((item) => item.id), ['watch-dogs-trainer']);
  assert.deepEqual(filterCheats(cheats, 'official_pc_port').map((item) => item.id), ['watch-dogs-trainer']);
  assert.deepEqual(filterCheats(cheats, 'unofficial_pc_port', '').map((item) => item.id), ['gta-vi-trainer']);
  assert.deepEqual(filterCheats(cheats, 'ps5', ''), []);
});

test('PC EMU only shows emulator cheats and supports search', () => {
  assert.match(page, /data-category="emulators" aria-pressed="false">PC EMU<\/button>/);
  assert.deepEqual(filterCheats(cheats, 'emulators'), []);

  const emulatorCheat = {
    id: 'test-emulator-cheat',
    name: 'Test emulator game',
    category: 'emulators',
    files: [],
  };
  const entries = normalizeCatalog({ schemaVersion: 1, cheats: [...data.cheats, emulatorCheat] });
  assert.deepEqual(filterCheats(entries, 'emulators', 'test game').map((item) => item.id), [emulatorCheat.id]);
  assert.deepEqual(filterCheats(entries, 'emulators', 'GTA VI'), []);
  assert.equal(filterCheats(entries, 'all').length, entries.length);
});

test('repository tree contains browsable folders and files without public downloads', () => {
  const gta = cheats.find((item) => item.id === 'gta-vi-trainer');
  const folders = directoryEntries(gta.files).filter((item) => item.kind === 'folder').map((item) => item.name);
  assert.ok(folders.includes('trainer-source') && folders.includes('installer'));
  const trainerFiles = directoryEntries(gta.files, 'trainer-source/').map((item) => item.name);
  assert.ok(trainerFiles.includes('MOD X.ct') && trainerFiles.includes('Cargo.toml'));
  assert.ok(gta.files.length > 100);
  assert.equal(gta.githubUrl, '');
  const watchDogs = cheats.find((item) => item.id === 'watch-dogs-trainer');
  assert.equal(watchDogs.githubUrl, 'https://github.com/rileyadams05/Watch-Dogs-ModX');
  assert.ok(directoryEntries(watchDogs.files).some((item) => item.name === 'WD-Trainer v1.04.CT'));
  for (const cheat of cheats) {
    assert.equal(cheat.backupUrl, '');
    assert.ok(cheat.files.every((file) => !('downloadUrl' in file)));
  }
});

test('the public page opens with a neutral all-cheats list', () => {
  assert.match(page, /id="cheatSearch"/);
  assert.match(page, /data-category="all" aria-pressed="true">All cheats/);
  assert.match(page, /data-category="ps5" aria-pressed="false">Jailbroken PS5/);
  assert.match(page, /id="repositoryFiles"/);
  assert.doesNotMatch(page, /Upload|contribution|download/i);
  assert.doesNotMatch(css, /\.filter\[aria-pressed="true"\][^{]*\{[^}]*var\(--green\)/);
});

test('catalogue rejects unsafe paths and duplicate IDs', () => {
  assert.throws(() => normalizeCatalog({ schemaVersion: 1, cheats: [{ ...data.cheats[0], files: [{ path: '../secret' }] }] }), /invalid file path/);
  assert.throws(() => normalizeCatalog({ schemaVersion: 1, cheats: [data.cheats[0], data.cheats[0]] }), /invalid entry/);
});
