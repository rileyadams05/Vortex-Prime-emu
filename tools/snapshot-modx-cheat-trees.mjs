import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

// Run manually after reviewing the source repos. The output is public website data.
const sources = new Map([
  ['gta-vi-trainer', 'GTA-VI-Trainer'],
  ['watch-dogs-trainer', 'Watch-Dogs-ModX'],
]);
const catalogPath = new URL('../docs/modx/cheat-tables/catalog.json', import.meta.url);
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
const github = (path) => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }));
const privateName = /(^|\/)(\.env[^/]*|[^/]*secret[^/]*|[^/]*credential[^/]*|[^/]*\.(pem|key|p12|pfx))$/i;

for (const cheat of catalog.cheats) {
  const repo = sources.get(cheat.id);
  if (!repo) continue;
  const root = `repos/rileyadams05/${repo}`;
  const branch = github(root).default_branch;
  const tree = github(`${root}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  if (tree.truncated || !Array.isArray(tree.tree)) throw new Error(`Incomplete tree for ${repo}`);
  const previews = new Map(cheat.files.map((file) => [file.path, file.previewText]).filter(([, text]) => text));
  cheat.files = tree.tree.filter((item) => item.type === 'blob' && !privateName.test(item.path))
    .map((item) => ({
      path: item.path,
      size: item.size,
      ...(previews.has(item.path) ? { previewText: previews.get(item.path) } : {}),
    })).sort((a, b) => a.path.localeCompare(b.path));
  console.log(`${repo}: ${cheat.files.length} file names staged for public review`);
}

writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
