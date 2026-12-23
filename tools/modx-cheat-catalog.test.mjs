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
  assert.deepEqual(cheats.map((item) => item.name), ['GTA VI Trainer', 'WD Trainer']);
  assert.deepEqual(filterCheats(cheats, 'all', 'watch dogs').map((item) => item.id), ['wd-trainer']);
  assert.deepEqual(filterCheats(cheats, 'unofficial_pc_port', '').map((item) => item.id), ['gta-vi-trainer']);
  assert.deepEqual(filterCheats(cheats, 'ps5', ''), []);
});

test('repository tree contains browsable folders and files without public downloads', () => {
  const wd = cheats.find((item) => item.id === 'wd-trainer');
  const folders = directoryEntries(wd.files).filter((item) => item.kind === 'folder').map((item) => item.name);
  assert.ok(folders.includes('Release') && folders.includes('Trainer'));
  const trainerFiles = directoryEntries(wd.files, 'Trainer/').map((item) => item.name);
  assert.ok(trainerFiles.includes('TrainerEngine.cs') && trainerFiles.includes('TrainerForm.cs'));
  assert.ok(wd.files.length > 100);
  for (const cheat of cheats) {
    assert.equal(cheat.githubUrl, '');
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
