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

export function normalizeCatalog(data) {
  if (data?.schemaVersion !== 1 || !Array.isArray(data.cheats)) throw new Error('The cheat catalogue is unavailable.');
  const ids = new Set();
  return data.cheats.map((item) => {
    if (!item || typeof item !== 'object' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(item.id) || ids.has(item.id) || !CATEGORY_LABELS[item.category] || !safeText(item.name, 160).trim()) {
      throw new Error('The cheat catalogue contains an invalid entry.');
    }
    ids.add(item.id);
    const files = Array.isArray(item.files) ? item.files.map((file) => {
      const path = safeText(file?.path, 300);
      if (!path || path.startsWith('/') || path.split('/').some((part) => !part || part === '.' || part === '..')) throw new Error('The cheat catalogue contains an invalid file path.');
      return {
        path,
        size: Number.isSafeInteger(file.size) && file.size >= 0 ? file.size : null,
        previewText: safeText(file.previewText, 200000),
      };
    }) : [];
    return {
      id: item.id,
      name: safeText(item.name, 160),
      category: item.category,
      summary: safeText(item.summary, 500),
      version: safeText(item.version, 80),
      updatedAt: safeText(item.updatedAt, 40),
      readme: safeText(item.readme, 100000),
      files,
      githubUrl: safeLink(item.githubUrl),
      backupUrl: safeLink(item.backupUrl),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function filterCheats(cheats, category = 'all', query = '') {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return cheats.filter((cheat) => (category === 'all' || cheat.category === category) && terms.every((term) =>
    `${cheat.name} ${cheat.summary} ${CATEGORY_LABELS[cheat.category]}`.toLocaleLowerCase().includes(term)));
}

export function directoryEntries(files, directory = '') {
  const folders = new Set();
  const directFiles = [];
  for (const file of files) {
    if (!file.path.startsWith(directory)) continue;
    const remaining = file.path.slice(directory.length);
    const slash = remaining.indexOf('/');
    if (slash >= 0) folders.add(remaining.slice(0, slash));
    else if (remaining) directFiles.push(file);
  }
  return [
    ...[...folders].sort((a, b) => a.localeCompare(b)).map((name) => ({ kind: 'folder', name, path: `${directory}${name}/` })),
    ...directFiles.sort((a, b) => a.path.localeCompare(b.path)).map((file) => ({ kind: 'file', name: file.path.slice(directory.length), file })),
  ];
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
  let directory = '';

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
  const renderReadme = (container, markdown) => {
    const nodes = [];
    let list = null;
    for (const line of markdown.split(/\r?\n/)) {
      if (!line.trim()) { list = null; continue; }
      const heading = /^(#{1,3})\s+(.+)$/.exec(line);
      if (heading) {
        const node = document.createElement(heading[1].length === 1 ? 'h2' : 'h3');
        node.textContent = heading[2]; nodes.push(node); list = null;
      } else if (/^[-*]\s+/.test(line)) {
        if (!list) { list = document.createElement('ul'); nodes.push(list); }
        const item = document.createElement('li'); item.textContent = line.replace(/^[-*]\s+/, ''); list.append(item);
      } else {
        const node = document.createElement('p'); node.textContent = line; nodes.push(node); list = null;
      }
    }
    container.replaceChildren(...nodes);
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
    const entries = directoryEntries(selected.files, directory);
    byId('repositoryPath').textContent = directory ? `${selected.name} / ${directory}` : `${selected.name} /`;
    byId('previewSection').hidden = true;
    const rows = [];
    if (directory) {
      const up = document.createElement('button'); up.type = 'button'; up.className = 'file-row'; up.textContent = '↰ Parent directory';
      up.addEventListener('click', () => { directory = directory.slice(0, -1).replace(/[^/]+$/, ''); renderFiles(); });
      rows.push(up);
    }
    for (const entry of entries) {
      const row = document.createElement('button'); row.type = 'button'; row.className = 'file-row';
      const name = document.createElement('strong'); name.className = 'file-name'; name.textContent = `${entry.kind === 'folder' ? '📁' : '📄'} ${entry.name}`;
      row.append(name);
      if (entry.kind === 'folder') row.addEventListener('click', () => { directory = entry.path; renderFiles(); });
      else row.addEventListener('click', () => {
        byId('previewTitle').textContent = entry.file.path;
        byId('filePreview').textContent = entry.file.previewText || 'No public preview is available for this file.';
        byId('previewLinks').replaceChildren();
        byId('previewSection').hidden = false;
      });
      rows.push(row);
    }
    if (rows.length) container.replaceChildren(...rows);
    else empty(container, 'No public files are listed for this cheat yet.');
  };
  const showRepository = (id, push = false) => {
    const cheat = cheats.find((item) => item.id === id);
    if (!cheat) return;
    selected = cheat;
    directory = '';
    catalogView.hidden = true;
    repositoryView.hidden = false;
    byId('repositoryTitle').textContent = cheat.name;
    byId('repositorySummary').textContent = cheat.summary;
    const meta = byId('repositoryMeta'); meta.replaceChildren();
    addBadge(meta, CATEGORY_LABELS[cheat.category]);
    addBadge(meta, cheat.version ? `Version ${cheat.version}` : 'In development');
    addBadge(meta, cheat.updatedAt ? `Updated ${cheat.updatedAt}` : '');
    const links = byId('repositoryLinks'); links.replaceChildren();
    addLink(links, 'GitHub repository', cheat.githubUrl);
    addLink(links, 'Google Drive backup', cheat.backupUrl);
    byId('readmeSection').hidden = !cheat.readme;
    renderReadme(byId('repositoryReadme'), cheat.readme);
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

  fetch('./catalog.json', { cache: 'no-store' }).then((response) => {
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
