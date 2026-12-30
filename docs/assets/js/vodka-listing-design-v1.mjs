export const DEFAULT_DESIGN = Object.freeze({ layout: 'compact', background: '#1b1b20', accent: '#e4e4e7', artwork: 'none', imageUrl: '', tagline: '', tags: Object.freeze([]) });
const layouts = ['compact','banner','split'];
const artworks = ['none','play-your-way','roleplay','freeroam','racing','custom'];
const keys = Object.keys(DEFAULT_DESIGN);
const imageHosts = new Set(['raw.githubusercontent.com','i.imgur.com','cdn.discordapp.com','media.discordapp.net']);
const color = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
function publicImage(value) {
  if (typeof value !== 'string' || value.length > 500) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && imageHosts.has(url.hostname) && !url.username && !url.password &&
      !url.port && !url.hash && /\.(?:png|jpe?g|webp)$/i.test(url.pathname);
  } catch { return false; }
}
export function normalizeListingDesign(value) {
  if (value === undefined || value === null) return {...DEFAULT_DESIGN, tags: []};
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) throw new Error('Use only the supported design fields.');
  const d = {...DEFAULT_DESIGN, ...value};
  if (!layouts.includes(d.layout) || !artworks.includes(d.artwork) || !color(d.background) || !color(d.accent)) throw new Error('Choose a supported layout, artwork and six-digit hex colours.');
  if (typeof d.tagline !== 'string' || d.tagline.length > 100 || !Array.isArray(d.tags) || d.tags.length > 4 ||
    d.tags.some(tag => typeof tag !== 'string' || !tag.trim() || tag.length > 24)) throw new Error('Tagline: up to 100 characters. Tags: up to four, 24 characters each.');
  if (typeof d.imageUrl !== 'string' || (d.artwork === 'custom' ? !publicImage(d.imageUrl) : d.imageUrl !== '')) throw new Error('Custom artwork must be a public HTTPS PNG, JPEG or WebP from a supported image host.');
  return { layout:d.layout, background:d.background.toLowerCase(), accent:d.accent.toLowerCase(), artwork:d.artwork, imageUrl:d.imageUrl, tagline:d.tagline.trim(), tags:d.tags.map(tag=>tag.trim()) };
}
function foreground(hex) {
  const values = [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
  return .2126*values[0]+.7152*values[1]+.0722*values[2] > .179 ? '#141418' : '#ffffff';
}
export function createListingCard(doc, server, options = {}) {
  let design;
  try { design = normalizeListingDesign(server.appearance); } catch { design = normalizeListingDesign(); }
  const el = (tag, text, className) => { const n=doc.createElement(tag); if(text!==undefined)n.textContent=text; if(className)n.className=className; return n; };
  const card = el('article',undefined,'server-card listing-card listing-'+design.layout);
  card.style?.setProperty('--listing-bg',design.background);
  card.style?.setProperty('--listing-fg',foreground(design.background));
  card.style?.setProperty('--listing-accent',design.accent);
  const info=el('div',undefined,'listing-info');
  info.append(el('h3',server.name || 'Your server'));
  if (server.developer) info.append(el('div','Developer: '+server.developer,'listing-developer'));
  if (design.tagline) info.append(el('p',design.tagline,'listing-tagline'));
  if (server.description) info.append(el('p',server.description,'listing-description'));
  const modeLabels={roleplay:'Roleplay',freeroam:'Freeroam',racing:'Racing'};
  const tags=el('div',undefined,'listing-tags');
  tags.append(el('span',(modeLabels[server.mode]||'Server')+' · '+(server.players??0)+'/'+(server.capacity||32)+' players','listing-tag'));
  design.tags.forEach(tag=>tags.append(el('span',tag,'listing-tag')));
  info.append(tags);
  if (design.artwork!=='none') {
    const img=el('img',undefined,'listing-image');
    img.alt=''; img.loading='lazy'; img.decoding='async'; img.referrerPolicy='no-referrer';
    img.src=design.artwork==='custom'?design.imageUrl:'/assets/images/vodka-online-'+design.artwork+'.webp';
    img.addEventListener('error',()=>{img.hidden=true;});
    card.append(img);
  }
  card.append(info);
  if (options.copy) {
    const button=el('button','Copy address','secondary listing-copy'); button.type='button';
    button.addEventListener('click',()=>options.copy(button));
    card.append(button);
  }
  return card;
}
