export function createPortalBridge({load,notify=()=>{},limit=p=>p}){
 let sdk=null,session=null,profile=null,phase='loading',active=null,generation=0,refreshing=null,watch=null;
 const emit=()=>notify({profile,phase});
 const invalidate=uid=>{if(active&&active.uid&&active.uid!==uid)active.invalid=true};
 function refresh(){
  if(refreshing)return refreshing;
  const gen=++generation;phase='loading';emit();
  const task=(async()=>{
   try{
    const mod=await limit(Promise.resolve().then(load));
    const ses=await limit(mod.getPortalSession());
    if(gen!==generation)return null;
    sdk=mod;session=ses;
    if(!watch){watch=ses.api.onAuthStateChanged(ses.auth,user=>{
      const uid=user?.uid||null;invalidate(uid);
      if(profile&&profile.uid!==uid){profile=null;phase='guest';emit()}
      if(!refreshing)void refresh();
    })}
    const p=await limit(mod.getPortalPlayer());
    if(gen!==generation)return null;
    const uid=session.auth.currentUser?.uid||null;invalidate(uid);
    profile=p&&typeof p.uid==='string'&&typeof p.nickname==='string'&&p.nickname.trim()&&p.uid===uid?{uid:p.uid,nickname:p.nickname}:null;
    phase=profile?'ready':'guest';emit();return profile;
   }catch{if(gen===generation){profile=null;phase='error';emit()}return null}
  })();
  refreshing=task;task.finally(()=>{if(refreshing===task)refreshing=null});return task;
 }
 function begin(mode,matchId=null){
  const p=profile&&session?.auth.currentUser?.uid===profile.uid?profile:null;
  let id=null;try{id=matchId||sdk?.newResultId()}catch{}
  active={mode,uid:p?.uid||null,nickname:p?.nickname||null,id:typeof id==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(id)?id:null,invalid:false,record:null,state:'idle',promise:null};return active;
 }
 function cancel(){if(active&&!active.record)active.cancelled=true;active=null}
 function metric(run,{reason,score,outcome,peerReason}){
  if(!run)return null;
  if(run.mode==='endless'&&reason==='stuck')return {metric:'endless_score',value:score};
  if(run.mode==='timed'&&(reason==='time'||reason==='stuck'))return {metric:'timed_score',value:score};
  if(run.mode==='cpu'&&outcome==='win'&&['time','cpu-stuck'].includes(reason))return {metric:'cpu_wins',value:1};
  if(run.mode==='online'&&outcome==='win'&&['time','stuck','peer-stuck'].includes(reason)&&['time','stuck','peer-stuck'].includes(peerReason))return {metric:'online_wins',value:1};
  return null;
 }
 function submit(run){
  if(!run?.record)return Promise.resolve('not_eligible');
  if(run.promise)return run.promise;
  if(['saved','duplicate','guest_or_changed','guest','not_eligible'].includes(run.state))return Promise.resolve(run.state);
  if(!run.uid||!run.id||!sdk){run.state='guest';return Promise.resolve(run.state)}
  if(run.invalid||session?.auth.currentUser?.uid!==run.uid){run.state='guest_or_changed';return Promise.resolve(run.state)}
  run.state='sending';
  run.promise=(async()=>{try{
    const r=await limit(sdk.submitResult({game:'pazu',...run.record,resultId:run.id,playerUid:run.uid}));
    run.state=['saved','duplicate','guest_or_changed'].includes(r?.status)?r.status:'error';
   }catch{run.state='error'}return run.state})();
  run.promise.finally(()=>{run.promise=null});return run.promise;
 }
 function finish(run,data){if(!run||run.cancelled)return Promise.resolve('not_eligible');if(!run.record){const r=metric(run,data);if(!r||!Number.isSafeInteger(r.value)||r.value<0||r.value>1000000000)return Promise.resolve('not_eligible');run.record=Object.freeze(r)}return submit(run)}
 return {refresh,begin,cancel,finish,retry:submit,get active(){return active},get profile(){return profile},get phase(){return phase}}
}
