import { makeServerToml } from './vodka-server-config-v1.mjs';
import { normalizeListingDesign, createListingCard } from './vodka-listing-design-v1.mjs?v=2';
const $ = id => document.getElementById(id);
const api = '/api/vodka/fluxer/servers';
const form = $('register-form');
let editing = null;
let appearance = normalizeListingDesign();
const configForm = $('config-form');
const configNotes = {
  friends:'Unlisted; an invitation code does not enforce an allowlist.',
  home:'Local network discovery only.',
  public:'Public VODKA listing: publish below and configure your VODKA directory heartbeat. The upstream public list stays disabled.'
};
configForm.addEventListener('input',event=>{
  $('audience-note').textContent=configNotes[configForm.elements.audience.value];
  if(!editing&&['name','capacity','port'].includes(event.target.name))form.elements[event.target.name].value=event.target.value;
  draw();
});
function download(name, content, type) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement('a'); a.href=url; a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
configForm.addEventListener('submit',event=>{
  event.preventDefault();
  try{download('server.toml',makeServerToml(Object.fromEntries(new FormData(configForm))),'application/toml');$('config-status').textContent='Configuration downloaded.';}
  catch(err){$('config-status').textContent=err.message;}
});
let hasDesign=false;
function fillDesign(value) {
  appearance=normalizeListingDesign(value);
  hasDesign=Boolean(value);
  draw();
}
function currentServer() {
  if(editing)return {...editing, appearance};
  const fields=Object.fromEntries(new FormData(form));
  return {...fields,name:fields.name||'Your community server',developer:fields.developer||'Your developer name',capacity:Number(fields.capacity)||32,players:0,appearance};
}
function saveDraft() {
  if(editing)return;
  try { sessionStorage.setItem('vodka-listing-draft-v1', JSON.stringify({ fields:Object.fromEntries(new FormData(form)), appearance, hasDesign })); } catch {}
}
function restoreDraft() {
  try {
    const draft=JSON.parse(sessionStorage.getItem('vodka-listing-draft-v1')||'null');
    if(!draft)return false;
    for(const key of ['name','developer','capacity','port','mode','host','description']) if(typeof draft.fields?.[key]==='string')form.elements.namedItem(key).value=draft.fields[key];
    fillDesign(draft.hasDesign ? draft.appearance : undefined);
    return true;
  } catch { return false; }
}
function draw() { const preview=$('listing-preview'); if(hasDesign)preview.replaceChildren(createListingCard(document,currentServer()));else {const hint=document.createElement('p');hint.className='muted';hint.textContent='Upload your AI design to preview it here.';preview.replaceChildren(hint);} $('publish-listing').disabled=!hasDesign;saveDraft(); }
form.addEventListener('input',draw);
const prompt = `Design my VODKA Online server listing. Deliver a single file named server-design.json, containing only a JSON object. No website source, credentials, HTML, CSS or JavaScript. Define your own layout by ordering and sizing components: columns is an integer 1–4; blocks is an array of unique objects with type (artwork, title, developer, tagline, description, tags), span (1–columns), align (left, center, right). Include title, developer and tags; other blocks are optional. Each row wraps automatically. Choose background and accent as six-digit hex colors, padding 8–32, gap 4–24, radius 0–24, imageRatio (wide, square, landscape), artwork (none, play-your-way, roleplay, freeroam, racing, custom), imageUrl (only with custom; direct HTTPS PNG/JPEG/WebP on raw.githubusercontent.com, i.imgur.com, cdn.discordapp.com or media.discordapp.net), tagline (up to 100 characters), tags (up to four 24-character strings). Do not include a layout field or use a template. Example: {"columns":3,"blocks":[{"type":"artwork","span":1,"align":"center"},{"type":"title","span":2,"align":"left"},{"type":"developer","span":3,"align":"left"},{"type":"tags","span":3,"align":"left"}],"background":"#182437","accent":"#81bff0","artwork":"roleplay","gap":12,"padding":16,"radius":10,"imageRatio":"landscape","tagline":"Your world","tags":["Community"]}. Make a unique design matching my server identity; keep text legible. Live server name, developer, mode, player count and connection control are supplied by VODKA.`;
$('copy-design-prompt').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(prompt);$('design-status').textContent='Instructions copied.';}
  catch{$('design-status').textContent='Use Download instructions instead.';}
});
$('download-design-prompt').addEventListener('click',()=>download('vodka-ai-design-instructions.txt',prompt,'text/plain'));
$('design-file').addEventListener('change',async event=>{
  const file=event.target.files[0];if(!file)return;
  try {
    if(!/\.json$/i.test(file.name)||file.size>3072)throw new Error('Choose a JSON design file under 3 KB.');
    const parsed=JSON.parse(await file.text());
    if(!Array.isArray(parsed.blocks))throw new Error('Ask your AI for a custom block layout using the instructions.');
    fillDesign(parsed);
    $('design-status').textContent=file.name+' — ready to preview.';
  }catch(err){hasDesign=false;$('design-status').textContent='Invalid design: '+err.message;event.target.value='';draw();}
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
  $('design-file').value='';
  $('publish-listing').textContent=server?'Save listing appearance':'Publish public listing';
  $('cancel-design-edit').hidden=!server;
  if(server)fillDesign(server.appearance?.blocks ? server.appearance : undefined);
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
  if(!hasDesign){$('form-status').textContent='Upload your AI design before publishing.';return;}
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
  }catch(err){$('form-status').textContent=err.message;}finally{button.disabled=!hasDesign;}
});
const more=document.querySelector('.more');
document.addEventListener('click',event=>{if(more&&!more.contains(event.target))more.open=false;});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&more?.open){more.open=false;more.querySelector('summary').focus();}});
if(!restoreDraft()){form.elements.name.value=configForm.elements.name.value;fillDesign();}
mine();

