const CORS={'access-control-allow-origin':'*','access-control-allow-headers':'content-type','access-control-allow-methods':'GET,POST,OPTIONS'};
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json',...CORS}});
export default{async fetch(req,env){
  const u=new URL(req.url),p=u.pathname.split('/');
  if(req.method==='OPTIONS')return new Response(null,{headers:CORS});
  const dir=env.DIR.get(env.DIR.idFromName('dir'));
  if(p[1]==='api'&&p[2]==='servers')return dir.fetch('https://d/list');
  if(p[1]==='api'&&p[2]==='create'&&req.method==='POST'){
    const b=await req.json().catch(()=>({})),id=crypto.randomUUID().slice(0,8),name=String(b.name||'Server').slice(0,24);
    await dir.fetch('https://d/set',{method:'POST',body:JSON.stringify({id,name,n:0})});return J({id,name})}
  if(p[1]==='ws'&&p[2])return env.ROOM.get(env.ROOM.idFromName(p[2])).fetch(req);
  return new Response('Smash Arena server is running',{headers:CORS})}};
// Server list: remembers every server and how many players are in it
export class Dir{constructor(s){this.s=s}
  async fetch(r){const u=new URL(r.url),now=Date.now();let m=(await this.s.storage.get('m'))||{};
    if(u.pathname==='/set'){const b=await r.json();m[b.id]={...m[b.id],...b,t:now}}
    for(const k in m)if(!m[k].n&&now-m[k].t>600000)delete m[k];
    await this.s.storage.put('m',m);return J(Object.values(m).filter(x=>x.name))}}
// One room per server: relays player state and hits, first player in is the owner
export class Room{constructor(s,env){this.env=env;this.S=new Map();this.owner=null;this.bot={on:0,c:-1}}
  bc(o,except){const t=JSON.stringify(o);for(const[id,w]of this.S)if(id!==except)try{w.send(t)}catch(e){}}
  async fetch(req){
    if(req.headers.get('upgrade')!=='websocket')return new Response('websocket only',{status:426});
    const[c,w]=Object.values(new WebSocketPair()),rid=new URL(req.url).pathname.split('/')[2],id=crypto.randomUUID().slice(0,6);
    w.accept();
    if(this.S.size>=12){w.close(1013,'full');return new Response(null,{status:101,webSocket:c})}
    const report=()=>this.env.DIR.get(this.env.DIR.idFromName('dir')).fetch('https://d/set',{method:'POST',body:JSON.stringify({id:rid,n:this.S.size})});
    this.S.set(id,w);if(!this.owner)this.owner=id;
    w.send(JSON.stringify({t:'init',you:id,owner:this.owner,bot:this.bot}));report();
    w.addEventListener('message',e=>{let m;try{m=JSON.parse(e.data)}catch(x){return}
      if(m.t==='s'||m.t==='e')this.bc({...m,id},id);
      else if(m.t==='h'){const to=this.S.get(m.to==='bot'?this.owner:m.to);if(to)to.send(JSON.stringify({t:'h',from:m.fb?'bot':id,to:m.to,a:m.a,pw:m.pw}))}
      else if(m.t==='bot'&&id===this.owner){this.bot={on:m.on?1:0,c:m.c|0};this.bc({t:'bot',...this.bot})}});
    const gone=()=>{if(!this.S.delete(id))return;if(this.owner===id){this.owner=[...this.S.keys()][0]||null;if(!this.owner)this.bot={on:0,c:-1}}
      this.bc({t:'left',id});this.bc({t:'owner',owner:this.owner});report()};
    w.addEventListener('close',gone);w.addEventListener('error',gone);
    return new Response(null,{status:101,webSocket:c})}}
