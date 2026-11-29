import { S,createBroadcastController } from '../spectate-model.js';
const spectateTests=async function spectateTests(S,createBroadcastController){
 let n=0;const ck=(x,m)=>{if(!x)throw Error(m);n++};
 const side={name:'猫',board:Array.from({length:63},(_,i)=>i%9),score:120,shakes:3,pending:0};
 const base={version:1,mode:'endless',own:side,rival:null,level:1,turn:2,remaining:null,attack:null};
 for(const mode of S.modes){const input={...base,mode,rival:['cpu','online'].includes(mode)?side:null,remaining:mode==='endless'?null:99};const out=S.frame(input);ck(!!out&&out.mode===mode,'mode '+mode);ck(out.own.board!==side.board,'copy board')}
 const safe=S.frame({...base,uid:'secret',seed:123,nextCat:4,own:{...side,apiKey:'secret',next:8}});ck(!('uid'in safe)&&!('seed'in safe)&&!('apiKey'in safe.own)&&!('next'in safe.own),'allowlist');
 for(const bad of [{...base,version:2},{...base,own:{...side,board:[0]}},{...base,own:{...side,board:Array(63).fill(9)}},{...base,own:{...side,score:-1}},{...base,own:{...side,name:'a'.repeat(41)}},{...base,remaining:1},{...base,mode:'cpu'},{...base,attack:{seq:1,from:'hacker',n:1}},{...base,attack:{seq:1,from:'cpu',n:9}}])ck(S.frame(bad)===null,'invalid frame');
 const room={members:{host:{spectateConsent:true,spectateRound:1},guest:{spectateConsent:true,spectateRound:1}},presence:{host:{online:true},guest:{online:true}}};
 ck(S.consent(room,1),'both agree');ck(!S.consent(room,2),'next round no stale consent');
 room.members.guest.spectateConsent=false;ck(!S.consent(room,1),'guest revoke');room.members.guest.spectateConsent=true;room.presence.guest.online=false;ck(!S.consent(room,1),'guest disconnected');room.presence.guest.online=true;delete room.members.guest;ck(!S.consent(room,1),'missing guest');
 const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve()};
 let starts=0,updates=0,stops=0,loads=0,states=[],clock=0,fail=false;
 const handle=()=>({update:()=>{updates++},stop:async()=>{stops++}});
 const pub=createBroadcastController({load:async()=>{loads++;return {startBroadcast:async x=>{starts++;ck(x.game==='pazu'&&x.playerUid==='registered','SDK arguments');if(fail)throw Error('offline');return handle()}}},notify:x=>states.push(x),now:()=>clock});
 const a={allowed:true,uid:'registered',key:'match-a',mode:'エンドレス',detail:'Lv.1',state:base};
 pub.sync(null);pub.sync({...a,allowed:false});pub.sync({...a,uid:null});await flush();ck(loads===0,'off/guest no import');
 pub.sync(a);pub.sync(a);await flush();ck(starts===1&&pub.live,'start once');pub.sync(a);ck(updates===0,'unchanged no update');
 pub.sync({...a,state:{...base,turn:3}});ck(updates===1,'changed update');
 pub.sync(null);await flush();ck(stops===1&&!pub.live,'off stops');
 pub.sync({...a,key:'match-b'});await flush();ck(starts===2,'new match');pub.stop();await flush();ck(stops===2,'end stops');
 let resolveStart;const slow=createBroadcastController({load:async()=>({startBroadcast:()=>new Promise(r=>{resolveStart=r})})});
 slow.sync(a);await flush();slow.stop();resolveStart(handle());await flush();ck(stops===3&&!slow.live,'late start closed');
 let resolveLoad;const delayed=createBroadcastController({load:()=>new Promise(r=>{resolveLoad=r})});delayed.sync(a);delayed.stop();resolveLoad({startBroadcast:()=>{throw Error('must not start')}});await flush();ck(!delayed.live,'cancel during module load');
 fail=true;pub.sync(a);await flush();ck(!pub.live&&states.at(-1)==='error','fail open');const before=starts;pub.sync(a);await flush();ck(starts===before,'backoff');clock=6000;fail=false;pub.sync(a);await flush();ck(pub.live,'recover');pub.stop();await flush();
 return n
};
console.log('PASS: '+await spectateTests(S,createBroadcastController)+' spectate assertions');
