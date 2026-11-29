export const S=(function liveModel(){
 const modes=['endless','timed','cpu','online'];
 const int=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
 const board=a=>Array.isArray(a)&&a.length===63&&a.every(n=>int(n,8));
 const label=s=>typeof s==='string'&&s.length<=40;
 const side=p=>p&&label(p.name)&&board(p.board)&&int(p.score,1000000000)&&int(p.shakes,3)&&int(p.pending,1000000);
 const attack=e=>e===null||e&&int(e.seq,1000000000)&&['player','cpu'].includes(e.from)&&int(e.n,8)&&e.n>0;
 function frame(x){
  if(!x||typeof x!=='object'||Array.isArray(x)||x.version!==1||!modes.includes(x.mode)||!side(x.own)||!int(x.level,1000000)||!int(x.turn,1000000)||!attack(x.attack))return null;
  if(x.mode==='endless'?x.remaining!==null:!int(x.remaining,180))return null;
  if(['cpu','online'].includes(x.mode)?!side(x.rival):x.rival!==null)return null;
  const copy=p=>({name:p.name,board:p.board.slice(),score:p.score,shakes:p.shakes,pending:p.pending});
  return {version:1,mode:x.mode,own:copy(x.own),rival:x.rival?copy(x.rival):null,level:x.level,turn:x.turn,remaining:x.remaining,attack:x.attack?{seq:x.attack.seq,from:x.attack.from,n:x.attack.n}:null}
 }
 function consent(room,round){return Number.isSafeInteger(round)&&round>0&&['host','guest'].every(k=>room?.members?.[k]?.spectateConsent===true&&room.members[k].spectateRound===round&&room?.presence?.[k]?.online===true)}
 return {frame,consent,modes}
})();
export function createBroadcastController({load,notify=()=>{},now=()=>Date.now()}){
 let epoch=0,current=null,pending=null,key=null,last='',retryAt=0;
 function quietStop(handle){try{Promise.resolve(handle?.stop()).catch(()=>{})}catch{}}
 function stop(){epoch++;key=null;last='';retryAt=0;pending=null;const h=current;current=null;quietStop(h);notify('off')}
 function sync(input){
  if(!input?.allowed||!input.uid||!input.state){if(key!==null||current||pending)stop();return}
  const next=input.key;
  if(key!==next){stop();key=next}
  const serialized=JSON.stringify(input.state);
  if(current){if(serialized!==last){try{current.update(input.state,input.detail);last=serialized}catch{stop();key=next;retryAt=now()+5000;notify('error')}}return}
  if(pending||now()<retryAt)return;
  const e=epoch;notify('starting');
  const task=(async()=>{let handle;try{
   const sdk=await load();
   if(e!==epoch)return;
   handle=await sdk.startBroadcast({game:'pazu',mode:input.mode,detail:input.detail,playerUid:input.uid,state:input.state});
   if(e!==epoch){quietStop(handle);return}
   if(!handle){retryAt=now()+5000;notify('error');return}
   current=handle;last=serialized;notify('live');
  }catch{if(e===epoch){retryAt=now()+5000;notify('error')}}})();
  pending=task;task.finally(()=>{if(pending===task)pending=null})
 }
 return {sync,stop,get live(){return !!current}}
}
