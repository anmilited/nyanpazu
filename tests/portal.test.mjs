import { createPortalBridge } from '../portal-bridge.js';
const portalTests=async function portalTests(createPortalBridge){
 let n=0;const ck=(b,m)=>{if(!b)throw Error(m);n++};
 let auth={currentUser:{uid:'u1'}},name='登録にゃんこ',calls=[],watch,fail=false,duplicate=false,loadFail=false,id=0;
 const sdk={getPortalSession:async()=>({auth,api:{onAuthStateChanged:(a,cb)=>{watch=cb;return ()=>{}}}}),getPortalPlayer:async()=>auth.currentUser?{uid:auth.currentUser.uid,nickname:name}:null,newResultId:()=>`play-test-${++id}`,submitResult:async x=>{calls.push(x);if(fail)throw Error('offline');if(auth.currentUser?.uid!==x.playerUid)return {status:'guest_or_changed'};return {status:duplicate?'duplicate':'saved'}}};
 const P=createPortalBridge({load:async()=>{if(loadFail)throw Error('network');return sdk}});
 await P.refresh();ck(P.profile.nickname===name,"registered");
 const one=P.begin('endless');ck(one.uid==='u1'&&one.id==='play-test-1',"pin identity and ID");
 ck(await P.finish(one,{reason:'stuck',score:123})==='saved',"endless");
 ck(calls[0].metric==='endless_score'&&calls[0].value===123&&calls[0].game==='pazu'&&calls[0].playerUid==='u1',"endless payload");
 ck(await P.finish(one,{reason:'stuck',score:999})==='saved'&&calls.length===1,"double submit");
 let a=P.begin('timed');ck(await P.finish(a,{reason:'time',score:200})==='saved'&&calls.at(-1).metric==='timed_score',"timed");
 a=P.begin('timed');ck(await P.finish(a,{reason:'stuck',score:70})==='saved',"timed early end");
 a=P.begin('cpu');ck(await P.finish(a,{reason:'time',outcome:'win',score:400})==='saved'&&calls.at(-1).metric==='cpu_wins'&&calls.at(-1).value===1,"CPU win");
 a=P.begin('cpu');ck(await P.finish(a,{reason:'cpu-stuck',outcome:'win'})==='saved',"CPU stuck win");
 for(const outcome of ['lose','draw']){a=P.begin('cpu');let c=calls.length;ck(await P.finish(a,{reason:'time',outcome})==='not_eligible'&&calls.length===c,"no false wins")}
 a=P.begin('online','pazu-ABCD2345-1');ck(await P.finish(a,{reason:'peer-stuck',peerReason:'stuck',outcome:'win'})==='saved'&&calls.at(-1).resultId==='pazu-ABCD2345-1'&&calls.at(-1).metric==='online_wins',"online stable match ID");
 a=P.begin('online','pazu-ABCD2345-2');ck(await P.finish(a,{reason:'time',peerReason:'time',outcome:'win'})==='saved',"online time");
 for(const reason of ['quit','disconnect']){a=P.begin('online','pazu-ABCD2345-3');const c=calls.length;ck(await P.finish(a,{reason:'peer-stuck',peerReason:reason,outcome:'win'})==='not_eligible'&&calls.length===c,"no quit/disconnect win")}
 a=P.begin('endless');P.cancel();ck(await P.finish(a,{reason:'stuck',score:100})==='not_eligible',"cancelled play");
 a=P.begin('endless');auth.currentUser={uid:'u2'};watch(auth.currentUser);auth.currentUser={uid:'u1'};watch(auth.currentUser);await P.refresh();ck(await P.finish(a,{reason:'stuck',score:100})==='guest_or_changed',"account switch and back");
 auth.currentUser=null;watch(null);await P.refresh();a=P.begin('endless');ck(await P.finish(a,{reason:'stuck',score:100})==='guest',"guest");
 auth.currentUser={uid:'u1'};watch(auth.currentUser);await P.refresh();ck(P.profile.uid==='u1',"same account relogin");
 a=P.begin('timed');fail=true;ck(await P.finish(a,{reason:'time',score:100})==='error',"network failure");const previous=calls.at(-1);fail=false;duplicate=true;ck(await P.retry(a)==='duplicate'&&JSON.stringify(previous)===JSON.stringify(calls.at(-1)),"retry same payload");
 const bad=P.begin('timed');ck(await P.finish(bad,{reason:'time',score:1.2})==='not_eligible',"integer validation");
 loadFail=true;await P.refresh();ck(P.phase==='error'&&P.profile===null,"SDK unavailable");a=P.begin('timed');ck(await P.finish(a,{reason:'time',score:100})==='guest',"fail open");
 return n;
};
console.log('PASS: '+await portalTests(createPortalBridge)+' portal assertions');
