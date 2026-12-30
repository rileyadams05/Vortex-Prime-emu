export const DEFAULT_DESIGN = Object.freeze({ layout: 'compact', background: '#1b1b20', accent: '#e4e4e7', artwork: 'none', imageUrl: '', tagline: '', tags: Object.freeze([]) });
const layouts = ['compact','banner','split'];
const artworks = ['none','play-your-way','roleplay','freeroam','racing','custom'];
const keys = [...Object.keys(DEFAULT_DESIGN),'columns','blocks','padding','gap','radius','imageRatio'];
const blockTypes = ['artwork','title','developer','tagline','description','tags'];
const integer = (v,min,max) => Number.isInteger(v)&&v>=min&&v<=max;
function normalizeBlocks(value) {
  const {columns=3, padding=16, gap=12, radius=8, imageRatio='landscape', blocks}=value;
  if(!integer(columns,1,4)||!integer(padding,8,32)||!integer(gap,4,24)||!integer(radius,0,24)||
    !['wide','landscape','square'].includes(imageRatio)||!Array.isArray(blocks)||blocks.length<3||blocks.length>6)
    throw new Error('Invalid custom grid dimensions.');
  const seen=new Set();
  for(const b of blocks) {
    if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!['type','span','align'].includes(k))||
      !blockTypes.includes(b.type)||seen.has(b.type)||!integer(b.span,1,columns)||!['left','center','right'].includes(b.align))
      throw new Error('Invalid or duplicate design block.');
    seen.add(b.type);
  }
  if(!['title','developer','tags'].every(t=>seen.has(t)))throw new Error('Include server title, developer and player information.');
  return {columns,padding,gap,radius,imageRatio,blocks:blocks.map(b=>({type:b.type,span:b.span,align:b.align}))};
}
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
  const custom = value.blocks !== undefined ? normalizeBlocks(value) : {};
  if(value.blocks===undefined&&['columns','padding','gap','radius','imageRatio'].some(k=>k in value))throw new Error('Custom layout requires blocks.');
  return { ...custom, layout:d.layout, background:d.background.toLowerCase(), accent:d.accent.toLowerCase(), artwork:d.artwork, imageUrl:d.imageUrl, tagline:d.tagline.trim(), tags:d.tags.map(tag=>tag.trim()) };
}
function foreground(hex) {
  const values = [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
  return .2126*values[0]+.7152*values[1]+.0722*values[2] > .179 ? '#141418' : '#ffffff';
}
export function createListingCard(doc, server, options = {}) {
  let design;
  try { design = normalizeListingDesign(server.appearance); } catch { design = normalizeListingDesign(); }
  const el = (tag, text, className) => { const n=doc.createElement(tag); if(text!==undefined)n.textContent=text; if(className)n.className=className; return n; };
  const card = el('article',undefined,'server-card listing-card listing-'+(design.blocks?'custom-grid':design.layout));
  card.style?.setProperty('--listing-bg',design.background);
  card.style?.setProperty('--listing-fg',foreground(design.background));
  card.style?.setProperty('--listing-accent',design.accent);
  if(design.blocks) {
    card.style.setProperty('--grid-columns',String(design.columns));
    card.style.setProperty('--grid-padding',design.padding+'px');
    card.style.setProperty('--grid-gap',design.gap+'px');
    card.style.setProperty('--grid-radius',design.radius+'px');
    card.style.setProperty('--grid-image-ratio',({wide:'21/9',landscape:'16/9',square:'1'})[design.imageRatio]);
    const modeLabels={roleplay:'Roleplay',freeroam:'Freeroam',racing:'Racing'};
    for(const block of design.blocks) {
      const item=el('div',undefined,'listing-block listing-block-'+block.type);
      item.style.setProperty('--block-span',String(block.span));
      item.style.textAlign=block.align;
      if(block.type==='artwork'&&design.artwork!=='none') {
        const img=el('img',undefined,'listing-image'); img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
        img.src=design.artwork==='custom'?design.imageUrl:'/assets/images/vodka-online-'+design.artwork+'.webp';
        img.addEventListener('error',()=>{item.hidden=true;}); item.append(img);
      } else if(block.type==='title')item.append(el('h3',server.name||'Your server'));
      else if(block.type==='developer')item.append(el('div','Developer: '+(server.developer||'—'),'listing-developer'));
      else if(block.type==='tagline'&&design.tagline)item.append(el('p',design.tagline,'listing-tagline'));
      else if(block.type==='description'&&server.description)item.append(el('p',server.description,'listing-description'));
      else if(block.type==='tags'){
        const tags=el('div',undefined,'listing-tags');tags.style.justifyContent=({left:'flex-start',center:'center',right:'flex-end'})[block.align];
        tags.append(el('span',(modeLabels[server.mode]||'Server')+' · '+(server.players??0)+'/'+(server.capacity||32)+' players','listing-tag'));
        design.tags.forEach(t=>tags.append(el('span',t,'listing-tag')));item.append(tags);
      }
      if(item.childNodes.length)card.append(item);
    }
    if(options.copy){const button=el('button','Copy address','secondary listing-copy');button.type='button';button.addEventListener('click',()=>options.copy(button));card.append(button);}
    return card;
  }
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

