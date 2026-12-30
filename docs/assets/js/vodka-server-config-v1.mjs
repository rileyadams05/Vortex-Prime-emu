export function makeServerToml({name,capacity,port,audience}) {
  if(typeof name!=='string'||!name.trim()||name.length>48||/[\u0000-\u001f\u007f]/.test(name)||
     !Number.isInteger(Number(capacity))||Number(capacity)<1||Number(capacity)>1024||
     !Number.isInteger(Number(port))||Number(port)<1||Number(port)>65535||
     !['home','friends','public'].includes(audience))throw new Error('Check the server settings.');
  // Public listing is handled by VODKA, not the upstream list. Unlisted friends mode permits direct connections.
  const who=audience==='home'?'home':'friends';
  return ['# VODKA Online — public directory registration is separate.',
    'who = '+JSON.stringify(who),'bind = '+JSON.stringify('0.0.0.0:'+Number(port)),
    'max_players = '+Number(capacity),'open_port = '+(who!=='home'),
    '[list]','enabled = false','name = '+JSON.stringify(name.trim()),''].join('\n');
}
