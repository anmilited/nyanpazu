import {normalizeSoloSave} from './solo-save.mjs';
// Small profile-slot adapter for Phase 3a. No background polling, no raw storage scan.
export function createProfileSlot({game,slot,storage,load,normalize,defaults,legacy,merge=null,beforeStage=null,onState=()=>{},clock=Date.now,uuid=()=>crypto.randomUUID()}){
 const prefix=`nyan-cloud-profile-v1:${game}:${slot}:`;
 let uid=null,client=null,busy=null,timer=null,epoch=0,lastCheck=-Infinity;
 const key=u=>prefix+u;
 const read=u=>{if(!u)return null;const raw=storage.getItem(key(u));if(raw===null)return null;const x=JSON.parse(raw);if(!x||x.value===undefined||typeof x.dirty!=='boolean')throw Error('LOCAL_SAVE_CORRUPT');return {...x,value:normalize(x.value)}};
 const write=(u,x)=>storage.setItem(key(u),JSON.stringify(x));
 const notify=(status)=>{let value;try{value=read(uid)?.value??defaults()}catch{status='local_error';value=defaults()}onState({uid,status,value})};
 const valid=()=>uid&&client?.uid===uid;
 const clear=()=>{if(timer!==null)clearTimeout(timer);timer=null};
 function bind(next){if(next===uid)return;epoch++;clear();client?.close();client=null;busy=null;uid=next||null;lastCheck=-Infinity;notify(uid?'local':'guest')}
 function get(owner=uid){try{return read(owner)?.value??defaults()}catch{return defaults()}}
 function set(owner,value){
  if(!owner)return false;
  const old=read(owner),v=normalize(value);
  if(old&&JSON.stringify(old.value)===JSON.stringify(v))return true;
  const stamp=uuid(),barriers=[...(old?.barriers??[])];if(v===null){if(barriers.length>=32)throw Error('TERMINAL_QUEUE_LIMIT');barriers.push({value:null,stamp})}write(owner,{value:v,dirty:true,token:old?.token??null,stamp,barriers});
  if(owner===uid){notify('pending');schedule()}return true;
 }
 function schedule(){if(!uid||timer!==null)return;timer=setTimeout(()=>{timer=null;void sync({force:true})},31000)}
 async function sync({force=false,importLegacy=false,acceptRemote=false,critical=false}={}){
  if(!uid)return;if(busy)return busy;
  if(!force&&clock()-lastCheck<30000)return;
  clear();const u=uid,e=epoch;lastCheck=clock();const current=()=>uid===u&&epoch===e;
  const job=(async()=>{
   try{
    if(!client){const m=await load();const c=await m.openCloudSave({game});if(!current()||!c||c.uid!==u){c?.close();if(current())notify('unavailable');return}client=c}
    if(!valid())return;
    let s=await client.hydrate(slot);if(!current())return;
    if(['offline','unavailable','changed_retry'].includes(s.status)){notify(s.status);return}
    let local=read(u);
    if(s.status==='conflict'&&!acceptRemote){
     if(!merge||!local?.dirty){notify('conflict');return}
     // Monotonic records only: archive stale journal, then merge maxima against fresh cloud.
     const before=local.stamp;const saved=local;
     s=await client.acceptRemote(slot,s.token);if(!current())return;
     if(s.status!=='synced'||!s.record||read(u)?.stamp!==before){notify('conflict');return}
     local={...saved,value:normalize(merge(saved.value,normalize(JSON.parse(s.record.payload)))),token:s.token,stamp:uuid()};write(u,local);
    }
    if(acceptRemote){
     if(local)write(u+':archive:'+uuid(),local);
     s=await client.acceptRemote(slot,s.token);if(!current())return;
     if(s.status!=='synced'){notify(s.status);return}
     const latest=read(u);if(latest?.stamp!==local?.stamp){notify('conflict');return}
     write(u,{value:s.record?normalize(JSON.parse(s.record.payload)):defaults(),dirty:false,token:s.token,stamp:uuid()});notify('synced');return;
    }
    // Do not silently attach unowned legacy data. Explicit import is allowed only for an empty cloud slot.
    if(importLegacy&&!s.record&&!local?.dirty&&(!local||JSON.stringify(local.value)===JSON.stringify(defaults()))){const v=legacy();if(v!==null){write(u,{value:normalize(v),dirty:true,token:s.token,stamp:uuid()});local=read(u)}}
    if(!local?.dirty){
     const value=s.record?normalize(JSON.parse(s.record.payload)):local?.value??defaults();
     write(u,{value,dirty:s.pending,token:s.token,stamp:uuid()});local=read(u);
    }
    if(local.dirty){
     if(local.token!==s.token){
      if(!local.barriers?.length&&s.record&&!s.pending&&JSON.stringify(local.value)===JSON.stringify(normalize(JSON.parse(s.record.payload)))){write(u,{...local,token:s.token,dirty:false});notify('synced');return}
      if(!s.record&&!s.revision){/* first offline edit against empty cloud */}
      else if(merge&&!s.pending){local={...local,value:normalize(merge(local.value,normalize(JSON.parse(s.record.payload)))),token:s.token,stamp:uuid()};write(u,local)}
      else{notify('conflict');return}
     }
     const barrier=local.barriers?.[0],before=barrier?.stamp??local.stamp,value=barrier?null:local.value;
     if(beforeStage&&!await beforeStage({value,owner:u})){if(current())notify('pending');return}if(!current())return;
     try{s=await client.stage(slot,{expectedToken:s.token,payload:JSON.stringify(value),status:value===null?'tombstone':'active'})}catch(e){if(e.message!=='TERMINAL_PENDING')throw e;s=await client.flush(slot,{critical:true});if(!current())return;const latest=read(u);if(latest)write(u,{...latest,token:s.token});notify(s.status);if(['synced','unchanged'].includes(s.status))schedule();return}if(!current())return;
     let latest=read(u);if(latest?.stamp===before)write(u,{...latest,token:s.token});
     s=await client.flush(slot,{critical:critical||!!barrier});if(!current())return;
     latest=read(u);
     const confirmed=['synced','unchanged'].includes(s.status);if(latest){const remaining=confirmed&&barrier?(latest.barriers??[]).filter(x=>x.stamp!==barrier.stamp):latest.barriers??[];const dirty=!confirmed||latest.stamp!==before||remaining.length>0;write(u,{...latest,token:s.token,dirty,barriers:remaining});if(confirmed&&dirty||s.status==='deferred')schedule();if(confirmed&&dirty){notify('pending');return}}
    }
    notify(s.status);
   }catch(e){if(current())notify(e.message==='AUTH_CHANGED'?'auth_changed':['LEGACY_BASE_CONFLICT','RESULT_CONFLICT','LOCAL_STALE'].includes(e.message)?'conflict':'local_error')}
  })();
  busy=job;try{await job}finally{if(busy===job)busy=null}
 }
 return {bind,get,set,sync,isDirty:owner=>{try{return !!read(owner)?.dirty}catch{return false}},get uid(){return uid}};
}

// Local export only. Never upload backup contents or scan unrelated browser storage.
export function buildMigrationBackup({game,uid,storage,legacyKeys,scopedKeys,now=()=>new Date().toISOString()}){
 if(!uid||!['jara','pazu','cross','hunt','cube','dungeon'].includes(game))throw Error('BACKUP_OWNER_REQUIRED');
 const collect=keys=>Object.fromEntries([...new Set(keys)].map(k=>{if(typeof k!=='string'||!k)throw Error('INVALID_BACKUP_KEY');return [k,storage.getItem(k)]}).filter(([,v])=>v!==null));
 return {format:'nyan-cloud-migration-backup',version:1,game,uid,createdAt:now(),legacy:collect(legacyKeys),scoped:collect(scopedKeys)};
}
export function downloadMigrationBackup(input){
 const backup=buildMigrationBackup(input),blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=input.game+'-migration-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function backupLegacyKeys(uid){return ['nyanpazu-muted','nyanpazu-v1-best-endless','nyanpazu-v1-best-timed']}
export function createGameProfiles({game,anchor,apply=()=>{},storage=localStorage,load=()=>import('https://anmilited.github.io/nyan-portal/cloud-save-sdk.js')}){
 const enabled=new URLSearchParams(location.search).get('cloud-sync-preview')==='1';
 if(!enabled)return null;
 const root=document.createElement('div');root.className='cloud-profile-preview';root.style.cssText='font-size:12px;padding:6px 0;display:flex;gap:6px;flex-wrap:wrap;align-items:center';
 const status=document.createElement('span');status.setAttribute('role','status');
 const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.addEventListener('click',fn);return b};
 const syncButton=button('同期',()=>sync(true));
 const migrate=button('旧端末データを引き継ぐ',()=>{if(confirm('この端末の旧データが現在のプレイヤー本人のもので、クラウド保存が空の場合のみ引き継ぎます。よろしいですか？'))for(const p of Object.values(profiles))void p.sync({force:true,importLegacy:true})});
 const remote=button('クラウドを優先',()=>{if(confirm('競合した端末データをローカルに退避し、クラウド側を読み込みますか？'))for(const [slot,p] of Object.entries(profiles))if(states[slot]==='conflict')void p.sync({force:true,acceptRemote:true})});
 const backup=button('移行前バックアップ',()=>{if(owner)downloadMigrationBackup({game,uid:owner,storage,legacyKeys:backupLegacyKeys(owner),scopedKeys:Object.keys(profiles).map(slot=>'nyan-cloud-profile-v1:'+game+':'+slot+':'+owner)})});root.append(status,syncButton,migrate,remote,backup);anchor.after(root);
 const states={},profiles={};
 let owner=null;
 const refreshLabel=()=>{const vals=Object.values(states);status.textContent=!owner?'クラウド同期：ゲスト':vals.includes('conflict')?'クラウド同期：競合あり（データ保持中）':vals.some(s=>['local_error','unavailable','auth_changed','offline'].includes(s))?'クラウド同期：未接続・端末保存':vals.some(s=>['pending','deferred','changed_retry','local'].includes(s))?'クラウド同期：確認・送信待ち':'クラウド同期：確認済み';syncButton.hidden=migrate.hidden=backup.hidden=!owner;remote.hidden=!owner||!vals.includes('conflict')};
 const getLegacy=k=>{try{return storage.getItem(k)}catch{return null}};
 const safeScore=n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000?n:0;
 const make=(slot,opt)=>createProfileSlot({game,slot,storage,load,...opt,onState:({uid,status,value})=>{if(uid!==owner)return;states[slot]=status;refreshLabel();apply(slot,value,uid,status)}});
 const mutedKey=game==='jara'?'donjara-muted':'nyanpazu-muted';
 profiles.settings=make('settings',{defaults:()=>({muted:false}),normalize:v=>({muted:v?.muted===true}),legacy:()=>{const v=getLegacy(mutedKey);return v===null?null:{muted:v==='1'}}});
 if(game==='pazu'){
  const normalize=v=>({endless:safeScore(v?.endless),timed:safeScore(v?.timed)});
  profiles.run=make('run',{defaults:()=>null,normalize:normalizeSoloSave,legacy:()=>null});
  profiles.records=make('records',{defaults:()=>normalize(null),normalize,legacy:()=>{const a=getLegacy('nyanpazu-v1-best-endless'),b=getLegacy('nyanpazu-v1-best-timed');return a===null&&b===null?null:normalize({endless:Number(a),timed:Number(b)})},merge:(a,b)=>({endless:Math.max(a.endless,b.endless),timed:Math.max(a.timed,b.timed)})});
 }
 function bind(uid){owner=uid||null;for(const p of Object.values(profiles))p.bind(owner);refreshLabel();if(owner)sync()}
 function sync(force=false){for(const p of Object.values(profiles))void p.sync({force})}
 function set(slot,uid,value){try{const p=profiles[slot],ok=p.set(uid,value);if(ok&&value===null&&uid===owner)void (async()=>{await p.sync({force:true,critical:true});if(p.isDirty(uid))await p.sync({force:true,critical:true})})();return ok}catch{status.textContent='クラウド同期：端末保存に失敗';return false}}
 refreshLabel();
 return {bind,sync,set,get:(slot,uid)=>profiles[slot].get(uid),get owner(){return owner},runReady:()=>['synced','unchanged','pending','deferred'].includes(states.run),syncRun:()=>profiles.run?.sync({force:true})};
}
