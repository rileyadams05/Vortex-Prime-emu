export const CATEGORY_LABELS = Object.freeze({
  official_pc_port: 'Official PC port',
  unofficial_pc_port: 'Unofficial PC port',
  emulators: 'PC EMU',
  nxe: 'NXE · Xbox Developer Mode',
  ps5: 'Jailbroken PS5',
});

const safeText = (value, limit = 100000) => typeof value === 'string' ? value.slice(0, limit) : '';
const safeLink = (value) => {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : '';
  } catch { return ''; }
};

// Only uploaded release downloads from the configured repositories are accepted.
export const RELEASE_SOURCES = Object.freeze({
  'gta-vi-trainer': 'https://git.gtahub.st/BUDM4N/GTA-VI-Trainer',
  'watch-dogs-trainer': 'https://github.com/rileyadams05/Watch-Dogs-ModX',
});

export function normalizeCatalog(data) {
  if (data?.schemaVersion !== 2 || !Array.isArray(data.cheats)) throw new Error('The cheat catalogue is unavailable.');
  const ids = new Set();
  return data.cheats.map((item) => {
    if (!item || typeof item !== 'object' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(item.id) || ids.has(item.id) || !CATEGORY_LABELS[item.category] || !safeText(item.name, 160).trim()) {
      throw new Error('The cheat catalogue contains an invalid entry.');
    }
    ids.add(item.id);
    const source = RELEASE_SOURCES[item.id];
    const releaseUrl = safeLink(item.releaseUrl);
    if (!source || !releaseUrl.startsWith(source + '/releases/tag/')) throw new Error('Invalid release URL.');
    if (!Array.isArray(item.assets)) throw new Error('Invalid release assets.');
    const assets = item.assets.map((asset) => {
      const name = safeText(asset?.name, 200);
      const url = safeLink(asset?.url);
      if (!name || /[\\/]/.test(name) || !url.startsWith(source + '/releases/download/')) throw new Error('Invalid release asset.');
      return { name, url, size: Number.isSafeInteger(asset.size) && asset.size >= 0 ? asset.size : null };
    });
    return {
      id: item.id, name: safeText(item.name, 160), category: item.category,
      summary: safeText(item.summary, 500), version: safeText(item.version, 80),
      updatedAt: safeText(item.updatedAt, 40), releaseUrl, assets,
      githubUrl: safeLink(item.githubUrl), backupUrl: safeLink(item.backupUrl),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function filterCheats(cheats, category = 'all', query = '') {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return cheats.filter((cheat) => (category === 'all' || cheat.category === category) && terms.every((term) =>
    `${cheat.name} ${cheat.summary} ${CATEGORY_LABELS[cheat.category]}`.toLocaleLowerCase().includes(term)));
}

if (typeof document !== 'undefined') {
  const byId = (id) => document.getElementById(id);
  const catalogView = byId('catalogView');
  const repositoryView = byId('repositoryView');
  const results = byId('cheatResults');
  const search = byId('cheatSearch');
  const filters = [...document.querySelectorAll('.filter')];
  let cheats = [];
  let category = 'all';
  let selected = null;

  const empty = (container, message) => {
    const node = document.createElement('div');
    node.className = 'empty';
    node.textContent = message;
    container.replaceChildren(node);
  };
  const addBadge = (container, label) => {
    if (!label) return;
    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.textContent = label;
    container.append(badge);
  };
  const addLink = (container, label, href) => {
    if (!href) return;
    const link = document.createElement('a');
    link.href = href;
    link.textContent = label;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    container.append(link);
  };
  const renderResults = () => {
    const shown = filterCheats(cheats, category, search.value);
    byId('resultCount').textContent = `${shown.length} ${shown.length === 1 ? 'cheat' : 'cheats'}`;
    if (!shown.length) {
      empty(results, cheats.length ? 'No cheats match your search.' : 'No cheats have been published here yet.');
      return;
    }
    results.replaceChildren(...shown.map((cheat) => {
      const row = document.createElement('button');
      row.type = 'button'; row.className = 'result';
      const text = document.createElement('span');
      const title = document.createElement('strong'); title.textContent = cheat.name;
      const summary = document.createElement('small'); summary.textContent = cheat.summary;
      text.append(title, summary);
      const platform = document.createElement('span'); platform.className = 'result-category'; platform.textContent = CATEGORY_LABELS[cheat.category];
      row.append(text, platform);
      row.addEventListener('click', () => showRepository(cheat.id, true));
      return row;
    }));
  };
  const renderFiles = () => {
    const container = byId('repositoryFiles');
    if (!selected.assets.length) {
      empty(container, 'No release downloads have been published yet.');
      return;
    }
    container.replaceChildren(...selected.assets.map((asset) => {
      const row = document.createElement('a');
      row.className = 'file-row';
      row.href = asset.url;
      row.target = '_blank';
      row.rel = 'noopener noreferrer';
      const name = document.createElement('strong');
      name.className = 'file-name';
      name.textContent = asset.name;
      const action = document.createElement('span');
      action.textContent = 'Download';
      row.append(name, action);
      return row;
    }));
  };
  const showRepository = (id, push = false) => {
    const cheat = cheats.find((item) => item.id === id);
    if (!cheat) return;
    selected = cheat;
    catalogView.hidden = true;
    repositoryView.hidden = false;
    byId('repositoryTitle').textContent = cheat.name;
    byId('repositorySummary').textContent = cheat.summary;
    const meta = byId('repositoryMeta'); meta.replaceChildren();
    addBadge(meta, CATEGORY_LABELS[cheat.category]);
    addBadge(meta, cheat.version || 'Latest release');
    addBadge(meta, cheat.updatedAt ? `Updated ${cheat.updatedAt}` : '');
    const links = byId('repositoryLinks'); links.replaceChildren();
    addLink(links, 'Release notes', cheat.releaseUrl);
    addLink(links, 'Google Drive backup', cheat.backupUrl);
    renderFiles();
    if (push) history.pushState(null, '', `?cheat=${encodeURIComponent(id)}`);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };
  const showCatalog = (push = false) => {
    selected = null;
    repositoryView.hidden = true;
    catalogView.hidden = false;
    if (push) history.pushState(null, '', location.pathname);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  search.addEventListener('input', renderResults);
  filters.forEach((button) => button.addEventListener('click', () => {
    category = button.dataset.category;
    filters.forEach((filter) => filter.setAttribute('aria-pressed', String(filter === button)));
    renderResults();
  }));
  byId('backToCatalog').addEventListener('click', () => showCatalog(true));
  window.addEventListener('popstate', () => {
    const id = new URLSearchParams(location.search).get('cheat');
    if (id && cheats.some((item) => item.id === id)) showRepository(id);
    else showCatalog();
  });

  fetch('./catalog.json?v=release-assets-2', { cache: 'no-store' }).then((response) => {
    if (!response.ok) throw new Error('The cheat catalogue could not be loaded.');
    return response.json();
  }).then((data) => {
    cheats = normalizeCatalog(data);
    renderResults();
    const id = new URLSearchParams(location.search).get('cheat');
    if (id) showRepository(id);
  }).catch((error) => {
    byId('resultCount').textContent = 'Catalogue unavailable';
    empty(results, error instanceof Error ? error.message : 'The cheat catalogue could not be loaded.');
  });
}

