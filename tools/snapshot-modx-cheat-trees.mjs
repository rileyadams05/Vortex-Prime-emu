import { readFile, writeFile } from 'node:fs/promises';

// Refresh only uploaded release assets. No repository tree or source archive is read.
const sources = new Map([
  ['gta-vi-trainer', {
    web: 'https://git.gtahub.st/BUDM4N/GTA-VI-Trainer',
    api: 'https://git.gtahub.st/api/v1/repos/BUDM4N/GTA-VI-Trainer/releases/latest',
  }],
  ['watch-dogs-trainer', {
    web: 'https://github.com/rileyadams05/Watch-Dogs-ModX',
    api: 'https://api.github.com/repos/rileyadams05/Watch-Dogs-ModX/releases/latest',
  }],
]);
const catalogPath = new URL('../docs/modx/cheat-tables/catalog.json', import.meta.url);
const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
for (const cheat of catalog.cheats) {
  const source = sources.get(cheat.id);
  if (!source) continue;
  const response = await fetch(source.api, {
    headers: { Accept: 'application/json', 'User-Agent': 'Vortex-Prime-ModX-catalogue' },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`${cheat.id}: release API returned ${response.status}`);
  const release = await response.json();
  if (!release.tag_name || release.draft || release.prerelease || !Array.isArray(release.assets)) {
    throw new Error(`${cheat.id}: invalid stable release`);
  }
  const assets = release.assets.map((asset) => {
    if (typeof asset.name !== 'string' || !asset.name || /[\\\\/]/.test(asset.name) ||
        typeof asset.browser_download_url !== 'string' ||
        !asset.browser_download_url.startsWith(source.web + '/releases/download/')) {
      throw new Error(`${cheat.id}: invalid release asset`);
    }
    return { name: asset.name, url: asset.browser_download_url,
      ...(Number.isSafeInteger(asset.size) && asset.size >= 0 ? { size: asset.size } : {}) };
  });
  cheat.version = release.tag_name;
  cheat.releaseUrl = source.web + '/releases/tag/' + encodeURIComponent(release.tag_name);
  cheat.assets = assets;
  delete cheat.files;
  delete cheat.readme;
}
await writeFile(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
