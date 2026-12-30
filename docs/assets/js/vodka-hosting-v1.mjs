import { DEFAULT_DESIGN, normalizeListingDesign, createListingCard } from './vodka-listing-design-v1.mjs';
const $ = id => document.getElementById(id);
const api = '/api/vodka/fluxer/servers';
const form = $('register-form');
let editing = null;
let appearance = normalizeListingDesign();
const platformCopy = {
  windows: ['Run on Windows','Install the multiplayer runtime through VODKA’s Runtime section when a dedicated server build is available.','Use the compatible Windows server runtime supplied by VODKA. Keep existing server settings if updating.'],
  linux: ['Run on Linux','Linux dedicated hosting is dependent on a compatible VODKA server runtime being released.','Use a supported Linux server build once available. Do not assume a Windows client or launcher can run a dedicated server.'],
  provider: ['Run on a hosting provider','Use a provider that supports the VODKA dedicated runtime and an internet-reachable UDP endpoint.','Confirm the host supports the required OS and server runtime. Provider-specific packages and containers have not been verified.']
};
document.querySelectorAll('[data-platform]').forEach(button => button.addEventListener('click', () => {
  const data=platformCopy[button.dataset.platform];
  if(!data)return;
  document.querySelectorAll('[data-platform]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  ['platform-title','platform-summary','platform-step'].forEach((id,i)=>$(id).textContent=data[i]);
}));
const designFields = ['layout','artwork','image','background','accent','tagline','tags'];
function readDesign() {
  return normalizeListingDesign({
    layout:$('design-layout').value, artwork:$('design-artwork').value,
    imageUrl:$('design-artwork').value==='custom'?$('design-image').value.trim():'',
    background:$('design-background').value, accent:$('design-accent').value,
    tagline:$('design-tagline').value, tags:$('design-tags').value.split(',').map(v=>v.trim()).filter(Boolean)
  });
}
function fillDesign(value) {
  appearance=normalizeListingDesign(value);
  for(const field of ['layout','artwork','background','accent','tagline']) $('design-'+field).value=appearance[field];
  $('design-image').value=appearance.imageUrl;
  $('design-tags').value=appearance.tags.join(', ');
  $('design-image-row').hidden=appearance.artwork!=='custom';
  draw();
}
function currentServer() {
  if(editing)return {...editing, appearance};
  const fields=Object.fromEntries(new FormData(form));
  return {...fields,name:fields.name||'Your community server',developer:fields.developer||'Your developer name',capacity:Number(fields.capacity)||32,players:0,appearance};
}
function saveDraft() {
  if(editing)return;
  try { sessionStorage.setItem('vodka-listing-draft-v1', JSON.stringify({ fields:Object.fromEntries(new FormData(form)), appearance })); } catch {}
}
function restoreDraft() {
  try {
    const draft=JSON.parse(sessionStorage.getItem('vodka-listing-draft-v1')||'null');
    if(!draft)return false;
    for(const key of ['name','developer','capacity','port','mode','host','description']) if(typeof draft.fields?.[key]==='string')form.elements.namedItem(key).value=draft.fields[key];
    fillDesign(draft.appearance);
    return true;
  } catch { return false; }
}
function draw() { $('listing-preview').replaceChildren(createListingCard(document,currentServer())); saveDraft(); }
function sync() {
  $('design-image-row').hidden=$('design-artwork').value!=='custom';
  try { appearance=readDesign(); $('design-status').textContent=''; draw(); return true; }
  catch(err) { $('design-status').textContent=err.message; return false; }
}
designFields.forEach(field=>$('design-'+field).addEventListener('input',sync));
form.addEventListener('input',draw);
const prompt = 'Create a VODKA Online public server card design. Return only a JSON object using these fields: layout (compact, banner, split), background and accent (six-digit hex colours), artwork (none, play-your-way, roleplay, freeroam, racing, custom), imageUrl (empty unless custom; public HTTPS PNG, JPEG or WebP from raw.githubusercontent.com, i.imgur.com, cdn.discordapp.com or media.discordapp.net), tagline (up to 100 characters), tags (array of up to four strings, maximum 24 characters each). Choose a style for my community. Example: '+JSON.stringify({...DEFAULT_DESIGN,layout:'banner',artwork:'roleplay',tagline:'Your world',tags:['Community']})+'. Do not return HTML, CSS, JavaScript, credentials or source files.';
async function copyText(text, message) {
  try { await navigator.clipboard.writeText(text); $('design-status').textContent=message; }
  catch { $('design-json').value=text; $('design-json').select(); $('design-status').textContent='Select and copy the text manually.'; }
}
$('copy-design-prompt').addEventListener('click',()=>copyText(prompt,'AI design prompt copied.'));
$('export-design').addEventListener('click',()=>{if(sync())copyText(JSON.stringify(appearance,null,2),'Design JSON copied.');});
$('import-design').addEventListener('click',()=>{
  try { const raw=$('design-json').value; if(raw.length>4096)throw new Error('Design JSON is too large.'); fillDesign(JSON.parse(raw)); $('design-status').textContent='Design applied to preview.'; }
  catch(err){$('design-status').textContent='Invalid design: '+err.message;}
});
async function request(path, options={}) {
  const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(response.status===401?'Sign in with Fluxer using the Account menu, then return to Hosting.':data.error||'Directory unavailable. Please try again.');
  return data;
}
function setEditing(server) {
  editing=server;
  for(const control of form.elements)control.disabled=Boolean(server);
  $('publish-listing').textContent=server?'Save listing appearance':'Publish public listing';
  $('cancel-design-edit').hidden=!server;
  if(server)fillDesign(server.appearance);
  else fillDesign();
  $('form-status').textContent=server?'Editing the appearance of '+server.name+'.':'';
}
$('cancel-design-edit').addEventListener('click',()=>setEditing(null));
async function mine() {
  try {
    const data=await request(api+'/mine');
    if(!Array.isArray(data.servers))throw new Error('Directory unavailable.');
    $('owned').replaceChildren();
    $('owned-status').textContent=data.servers.length?'Manage your public listings.':'No listings yet.';
    for(const server of data.servers) {
      const row=document.createElement('article'); row.className='server-card';
      const name=document.createElement('strong'); name.textContent=server.name;
      const actions=document.createElement('div'); actions.className='actions';
      const edit=document.createElement('button'); edit.type='button'; edit.className='secondary'; edit.textContent='Edit appearance';
      edit.addEventListener('click',()=>{setEditing(server);document.querySelector('.host-designer').scrollIntoView({block:'start'});});
      const remove=document.createElement('button'); remove.type='button'; remove.className='secondary'; remove.textContent='Remove listing';
      remove.addEventListener('click',async()=>{if(!confirm('Remove this listing?'))return;try{await request(api+'/'+encodeURIComponent(server.id),{method:'DELETE'});if(editing?.id===server.id)setEditing(null);await mine();}catch(err){$('form-status').textContent=err.message;}});
      actions.append(edit,remove); row.append(name,actions); $('owned').append(row);
    }
  } catch(err){$('owned-status').textContent=err.message;}
}
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!sync()){$('form-status').textContent='Fix the design before publishing.';return;}
  const button=$('publish-listing'); button.disabled=true;
  try{
    const options={method:editing?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(editing?{appearance}:{...Object.fromEntries(new FormData(form)),appearance})};
    const result=await request(editing?api+'/'+encodeURIComponent(editing.id)+'/appearance':api,options);
    if(editing){setEditing(null);$('form-status').textContent='Listing appearance saved.';}
    else {
      $('form-status').textContent='Listing created. Configure your server heartbeat for listing '+result.server.id+'.';
      $('token').textContent=result.heartbeatToken;$('token-box').hidden=false;
    }
    await mine();
  }catch(err){$('form-status').textContent=err.message;}finally{button.disabled=false;}
});
const more=document.querySelector('.more');
document.addEventListener('click',event=>{if(more&&!more.contains(event.target))more.open=false;});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&more?.open){more.open=false;more.querySelector('summary').focus();}});
if(!restoreDraft())fillDesign();
mine();
