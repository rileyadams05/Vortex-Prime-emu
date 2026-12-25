import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const worker = await readFile(join(root, 'cloudflare', 'worker.js'), 'utf8');
const workerModule = await import(`data:text/javascript;base64,${Buffer.from(worker).toString('base64')}`);
const {
  normalizeModxTableRecord,
  parseGithubReleaseUrl,
  parseModxExecutableMetadata,
  parseModxMaintenanceMode,
} = workerModule;

const originalConsoleError = console.error;
console.error = () => {};
let unsignedContribution;
try {
  unsignedContribution = await workerModule.default.fetch(new Request('https://vortex-prime-emu.com/api/modx/contributions', {
    method: 'POST',
    headers: { Origin: 'https://vortex-prime-emu.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ category: 'ps5', gameName: 'Example Game' }),
  }), {});
} finally {
  console.error = originalConsoleError;
}
assert.equal(unsignedContribution.status, 401);
assert.match((await unsignedContribution.json()).message, /Sign in with GitHub/);

const release = parseGithubReleaseUrl('https://github.com/Example-Owner/game-table/releases/tag/v1.2.0');
assert.deepEqual(release, {
  provider: 'github',
  url: 'https://github.com/Example-Owner/game-table/releases/tag/v1.2.0',
  releaseUrl: 'https://github.com/Example-Owner/game-table/releases/tag/v1.2.0',
  repositoryUrl: 'https://github.com/Example-Owner/game-table',
  owner: 'Example-Owner',
  repository: 'game-table',
  tag: 'v1.2.0',
  version: 'v1.2.0',
});

for (const rejected of [
  'javascript:alert(1)',
  'http://github.com/owner/repo/releases/tag/v1.0.0',
  'https://localhost/owner/repo/releases/tag/v1.0.0',
  'https://127.0.0.1/owner/repo/releases/tag/v1.0.0',
  'https://github.com.evil.example/owner/repo/releases/tag/v1.0.0',
  'https://github.com/owner/repo',
  'https://github.com/owner/repo/releases',
  'https://github.com/owner/repo/blob/main/readme.md',
  'https://github.com/owner/repo/releases/tag/v1.0.0?redirect=https://localhost',
  'https://github.com/owner/repo/releases/tag/v1.0.0#fragment',
]) {
  assert.throws(() => parseGithubReleaseUrl(rejected), { status: 400 }, rejected);
}

assert.deepEqual(parseModxExecutableMetadata({
  name: 'WatchDogs.exe',
  size: 1024,
  sha256: 'a'.repeat(64),
}), { name: 'WatchDogs.exe', size: 1024, sha256: 'a'.repeat(64) });
assert.equal(parseModxMaintenanceMode('author'), 'author');
assert.equal(parseModxMaintenanceMode('community'), 'community');
assert.throws(() => parseModxMaintenanceMode('uploader'), { status: 400 });

const normalized = normalizeModxTableRecord({
  id: '12345678901234567890',
  gameExecutable: 'WatchDogs.exe',
  gameFingerprint: 'b'.repeat(64),
  author: { id: 'author-1', name: 'Riley' },
  github: {
    repositoryUrl: 'https://github.com/Riley/watch-dogs-table',
    releaseUrl: 'https://github.com/Riley/watch-dogs-table/releases/tag/v1.3.2',
    owner: 'Riley',
    repository: 'watch-dogs-table',
    tag: 'v1.3.2',
  },
  version: 'v1.3.2',
  release: {
    tag: 'v1.3.2',
    releaseId: '987',
    commitSha: 'c'.repeat(40),
    publishedAt: '2026-09-16T00:00:00.000Z',
    checkedAt: '2026-09-16T00:01:00.000Z',
    asset: {
      id: '654',
      name: 'WatchDogs.modxtrainer',
      downloadUrl: 'https://github.com/Riley/watch-dogs-table/releases/download/v1.3.2/WatchDogs.modxtrainer',
    },
  },
  maintenanceMode: 'community',
  createdAt: '2026-09-16T00:00:00.000Z',
});
assert.equal(normalized.originalAuthor.name, 'Riley');
assert.equal(normalized.source.provider, 'github');
assert.equal(normalized.sourceStatus, 'available');
assert.equal(normalized.maintenanceMode, 'community');
assert.equal(normalized.version, 'v1.3.2');
assert.equal(normalized.release.asset.name, 'WatchDogs.modxtrainer');
assert.equal(normalized.release.asset.downloadUrl, 'https://github.com/Riley/watch-dogs-table/releases/download/v1.3.2/WatchDogs.modxtrainer');
assert.equal('downloadUrl' in normalized, false);

const publishHtml = await readFile(join(root, 'docs', 'modx', 'index.html'), 'utf8');
const cheatTablesHtml = await readFile(join(root, 'docs', 'modx', 'cheat-tables', 'index.html'), 'utf8');
const uploadsHtml = await readFile(join(root, 'docs', 'modx', 'my-uploads.html'), 'utf8');
const homepageHtml = await readFile(join(root, 'docs', 'index.html'), 'utf8');
assert.match(publishHtml, /<h1>Upload to ModX<\/h1>/);
assert.match(cheatTablesHtml, /<h1[^>]*>ModX Cheat Tables<\/h1>/);
assert.match(publishHtml, /<h2>Game and support details<\/h2>/);
assert.match(publishHtml, /Continue with GitHub/);
assert.match(cheatTablesHtml, /data-category="official_pc_port"[\s\S]*data-category="unofficial_pc_port"[\s\S]*data-category="nxe"[\s\S]*data-category="ps5"/);
assert.match(cheatTablesHtml, /data-category="ps5"[^>]*>Jailbroken PS5<\/button>/);
assert.doesNotMatch(cheatTablesHtml, /upload|contribution|github\/login|api\/modx\/contributions/i);
assert.doesNotMatch(publishHtml, /class="category-button"/);
assert.match(publishHtml, /value="pc"[\s\S]*value="emulators"[\s\S]*value="nxe"/);
assert.doesNotMatch(publishHtml, /official_pc_port|unofficial_pc_port|ps5ContentType|ps5GameVersion/);
assert.match(worker, /'official_pc_port', 'unofficial_pc_port', 'nxe', 'ps5'/);
assert.match(worker, /payload\.unofficialPortSource = unofficialPortSource/);
assert.match(worker, /ps5ContentType, ps5GameVersion/);
assert.match(publishHtml, /id="gameName"[\s\S]*id="gameId"/);
assert.match(publishHtml, /api\/modx\/contributions/);
assert.match(publishHtml, /pull request/i);
assert.match(publishHtml, /href="https:\/\/github\.com\/rileyadams05\/ModX"/);
assert.match(publishHtml, /id="serviceList"[\s\S]*id="addServiceButton"/);
assert.doesNotMatch(publishHtml, /name="platforms"|name="services" type="checkbox"/);
assert.match(publishHtml, /id="consolePlatformList"[\s\S]*id="addConsolePlatformButton"/);
assert.match(publishHtml, /input\.name = 'consolePlatforms'/);
assert.match(publishHtml, /name="emulators"/);
assert.doesNotMatch(publishHtml, /<select[^>]+id="consolePlatform"/);
assert.match(publishHtml, /id="nxeTargetList"[\s\S]*id="addNxeTargetButton"/);
assert.match(publishHtml, /input\.name = 'nxeTargets'/);
assert.match(publishHtml, /id="nxeEmulatorList"[\s\S]*id="addNxeEmulatorButton"/);
assert.match(publishHtml, /input\.name = 'nxeEmulators'/);
assert.match(publishHtml, /Original Xbox One, Xbox One S, or Xbox One X/);
assert.doesNotMatch(publishHtml, /type="checkbox" name="nxeTargets"/);
assert.doesNotMatch(publishHtml, /type="file"|name="githubUrl"|id="sourceStep"/i, 'the contribution workflow must not expose legacy upload controls');
assert.match(uploadsHtml, /<h1>ModX submissions are being prepared<\/h1>/);
assert.match(uploadsHtml, /old account uploads view is retired/i);
assert.match(uploadsHtml, /href="\/modx\/"/);
assert.doesNotMatch(uploadsHtml, /<form\b|\/api\/modx\/my-tables/i, 'retired uploads view must not expose inactive controls');
for (const html of [publishHtml, cheatTablesHtml, homepageHtml, uploadsHtml]) {
  assert.equal(html.includes('community.html'), false, 'public community catalogue link remains');
  assert.equal(html.includes('View Community Tables'), false, 'public community catalogue label remains');
  assert.equal(html.includes('Manage my listings'), false, 'website listing-management label remains');
}
assert.doesNotMatch(homepageHtml, /href="\/modx\/"[^>]*>Upload<\/a>/);
assert.match(homepageHtml, /href="\/modx\/cheat-tables\/"[^>]*>ModX Cheat Tables<\/a>/);
assert.doesNotMatch(homepageHtml, /\/modx\/my-uploads\.html|accountModxToggle|accountModxMenu/, 'retired uploads controls remain on the homepage');
assert.equal(worker.includes("request.formData()\n  const file = form.get('file')"), false);
assert.equal(worker.includes('ModX catalogue requests must use JSON; file uploads are not accepted.'), true);
assert.equal(worker.includes('maintenance-submissions'), false, 'ModX maintenance proposal routes remain');
assert.equal(worker.includes("path === 'api/modx/github/callback'"), true, 'GitHub callback route is missing');
assert.equal(worker.includes("path === 'api/modx/contributions'"), true, 'catalog contribution route is missing');
assert.equal(worker.includes("status: 'pending_review'"), false, 'ModX review workflow remains');
assert.equal(worker.includes("path === 'api/modx/my-tables'"), true, 'creator listing route is missing');
assert.equal(worker.includes('/refresh$'), true, 'manual release refresh route is missing');
assert.equal(worker.includes("path === 'api/modx/reviews'"), true, 'review bridge creation route is missing');
assert.equal(worker.includes('handleModxReviewStatus'), true, 'review bridge status route is missing');
assert.equal(worker.includes('reviewId,'), true, 'review id is not forwarded during publication');

for (const html of [publishHtml, uploadsHtml]) {
  for (const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    assert.doesNotThrow(() => new Function(match[1]), 'inline script should parse');
  }
}

console.log('ModX GitHub publishing contract test passed.');
