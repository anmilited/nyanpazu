import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {initializeAuth,signInAnonymously,browserSessionPersistence,inMemoryPersistence} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getDatabase,ref,set,get,update,onValue,onChildAdded,runTransaction,serverTimestamp,onDisconnect} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import {O} from './online-protocol.js?v=2.0.2';
const app=initializeApp({apiKey:"AIzaSyA-oO5UPEsZ42XEBNId-aBWpWr53anAoXI",authDomain:"ann-donjara.firebaseapp.com",databaseURL:"https://ann-donjara-default-rtdb.asia-southeast1.firebasedatabase.app",projectId:"ann-donjara",appId:"1:520246004216:web:c4f50425f8588d8a612e0d"},"nyanpazu");
const auth=initializeAuth(app,{persistence:[browserSessionPersistence,inMemoryPersistence]}),db=getDatabase(app),base='games/nyanpazu/rooms/';
let offset=0,connected=false,authPromise;
onValue(ref(db,'.info/serverTimeOffset'),s=>{offset=Number(s.val())||0});
onValue(ref(db,'.info/connected'),s=>{connected=s.val()===true});
function bounded(p,stage,ms=10000){let id;return Promise.race([p,new Promise((_,reject)=>{id=setTimeout(()=>reject(Error(stage+'がタイムアウトしました。通信環境を確認して再試行してください。')),ms)})]).finally(()=>clearTimeout(id))}
async function login(){if(!authPromise)authPromise=(async()=>{await bounded(auth.authStateReady(),'認証の初期化');if(!auth.currentUser)await bounded(signInAnonymously(auth),'匿名ログイン');if(!auth.currentUser)throw Error('匿名ログインに失敗しました');return auth.currentUser.uid})().catch(e=>{authPromise=null;throw e});return authPromise}
function waitConnected(){if(connected)return Promise.resolve();return new Promise((resolve,reject)=>{let stop=()=>{},id=setTimeout(()=>{stop();reject(Error('データベースへの接続がタイムアウトしました。'))},10000);stop=onValue(ref(db,'.info/connected'),s=>{if(s.val()){clearTimeout(id);stop();resolve()}},e=>{clearTimeout(id);stop();reject(e)})})}
const now=()=>Date.now()+offset;
function code(){let a=new Uint8Array(8);crypto.getRandomValues(a);return [...a].map(x=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x%32]).join('')}
export async function openRoom({name,joinCode,onRoom,onError,onProgress=()=>{}}){
 onProgress('匿名ログイン中…');const uid=await login();onProgress('データベースに接続中…');await waitConnected();onProgress(joinCode?'ルームを確認中…':'ルームを作成中…');let key=joinCode?joinCode.trim().toUpperCase():code(),host=!joinCode,closed=false,unsubs=[],presenceDisconnect,roundUnsubs=[],activeRound=null,seq=0,writeChain=Promise.resolve(),seen=new Set(),lastState=null,connectionOff=null;
 if(!O.validCode(key))throw Error('ルームコードは英数字8文字です');
 const root=ref(db,base+key),r=p=>ref(db,base+key+'/'+p);
 const local={uid,name:O.cleanName(name),ready:false};
 if(host){await bounded(set(root,{meta:{host:uid,created:serverTimestamp(),round:0},members:{host:local}}),'ルームの作成')}
 else{const snap=await bounded(get(r('meta')),'ルームの確認');if(!snap.exists())throw Error('ルームが見つかりません');if(snap.val().host===uid)throw Error('同じブラウザの認証では対戦できません。別端末で入室してください');if(snap.val().round>0)throw Error('対戦中です。新しいルームを作ってください');const t=await bounded(runTransaction(r('members/guest'),v=>v?undefined:local,{applyLocally:false}),'ルームの入室');if(!t.committed)throw Error('満員です')}
 const seat=host?'host':'guest',other=host?'guest':'host';
 const error=e=>{if(!closed)onError(e)};
 async function markPresence(){if(closed||!connected)return;const p=r('presence/'+seat);presenceDisconnect=onDisconnect(p);await presenceDisconnect.set({online:false,at:serverTimestamp()});if(closed){await presenceDisconnect.cancel();return}await set(p,{online:true,at:serverTimestamp()})}
 connectionOff=onValue(ref(db,'.info/connected'),s=>{if(s.val())markPresence().catch(error)});
 let room=host?{meta:{host:uid,round:0},members:{host:local}}:null;
 unsubs.push(onValue(root,s=>{if(closed)return;room=s.val();if(room)onRoom(room);else error(Error('ルームが削除されました'))},error));
 function listenRound(round,handlers){
  roundUnsubs.forEach(x=>x());roundUnsubs=[];activeRound=round;seen=new Set();seq=0;lastState=null;writeChain=Promise.resolve();
  const prefix='rounds/'+round+'/';
  roundUnsubs.push(onValue(r(prefix+'states/'+other),s=>{if(!closed&&activeRound===round&&s.exists())handlers.state(s.val())},error));
  roundUnsubs.push(onChildAdded(r(prefix+'attacks/'+other),s=>{if(closed||activeRound!==round)return;const n=O.seenAttack(seen,s.key,s.val());if(n)handlers.attack(n)},error));
 }
 function publish(state){if(closed||activeRound===null)return Promise.resolve();const round=activeRound,body={...state,seq:++seq,at:state.done?state.at:now()};lastState=body;const path=r('rounds/'+round+'/states/'+seat);writeChain=writeChain.catch(()=>{}).then(()=>closed||activeRound!==round?undefined:set(path,body));writeChain.catch(error);return writeChain}
 function attack(n){if(closed||activeRound===null||!O.validEvent({n}))return;const id=crypto.randomUUID?crypto.randomUUID():code()+Date.now()+Math.random().toString(36).slice(2);set(r('rounds/'+activeRound+'/attacks/'+seat+'/'+id),{n,at:serverTimestamp()}).catch(error)}
 function effect(type,i,power){if(closed||activeRound===null)return;/* visual effect travels in the next snapshot */ }
 async function ready(v=true){await update(r('members/'+seat),{ready:v})}
 async function setSpectateConsent(round,allow){if(closed||!Number.isSafeInteger(round)||round<1)throw Error('無効な公開設定');await update(r('members/'+seat),{spectateRound:round,spectateConsent:allow===true})}
 async function start(board){if(!host||!O.validBoard(board))return false;const m=room?.members;if(!m?.host?.ready||!m?.guest?.ready||room?.presence?.host?.online!==true||room?.presence?.guest?.online!==true)throw Error('二人とも準備OKにしてください');const current=room.meta.round||0;const next={...room.meta,round:current+1,board,startAt:now()+3500};const t=await runTransaction(r('meta'),v=>v&&v.round===current?next:undefined,{applyLocally:false});return t.committed}
 async function leave(){if(closed)return;closed=true;connectionOff?.();unsubs.forEach(x=>x());roundUnsubs.forEach(x=>x());try{await presenceDisconnect?.cancel();await set(r('presence/'+seat),{online:false,at:serverTimestamp()});if((room?.meta?.round||0)===0)await set(r('members/'+seat),null)}catch{}}
 onProgress('ルームへの接続完了！');return {uid,key,seat,other,host,now,get room(){return room},get connected(){return connected},listenRound,publish,attack,effect,ready,setSpectateConsent,start,leave};
}
