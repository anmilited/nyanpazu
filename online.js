import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {getAuth,signInAnonymously,setPersistence,browserSessionPersistence} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {getDatabase,ref,set,get,update,onValue,onChildAdded,runTransaction,serverTimestamp,onDisconnect} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";
import {O} from './online-protocol.js?v=2.0.0';
const app=initializeApp({apiKey:"AIzaSyA-oO5UpeSZ42XEBNId-aBWpWr53anAoXI",authDomain:"ann-donjara.firebaseapp.com",databaseURL:"https://ann-donjara-default-rtdb.asia-southeast1.firebasedatabase.app",projectId:"ann-donjara",appId:"1:520246004216:web:c4f50425f8588d8a612e0d"});
const auth=getAuth(app),db=getDatabase(app),base='games/nyanpazu/rooms/';
let offset=0,connected=false,authPromise;
onValue(ref(db,'.info/serverTimeOffset'),s=>{offset=Number(s.val())||0});
onValue(ref(db,'.info/connected'),s=>{connected=s.val()===true});
async function login(){if(!authPromise)authPromise=(async()=>{await setPersistence(auth,browserSessionPersistence);await auth.authStateReady();if(!auth.currentUser)await signInAnonymously(auth);return auth.currentUser.uid})().catch(e=>{authPromise=null;throw e});return authPromise}
const now=()=>Date.now()+offset;
function code(){let a=new Uint8Array(8);crypto.getRandomValues(a);return [...a].map(x=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x%32]).join('')}
export async function openRoom({name,joinCode,onRoom,onError}){
 const uid=await login();let key=joinCode?joinCode.trim().toUpperCase():code(),host=!joinCode,closed=false,unsubs=[],presenceDisconnect,roundUnsubs=[],activeRound=null,seq=0,writeChain=Promise.resolve(),seen=new Set(),lastState=null,connectionOff=null;
 if(!O.validCode(key))throw Error('ルームコードは英数字8文字です');
 const root=ref(db,base+key),r=p=>ref(db,base+key+'/'+p);
 const local={uid,name:O.cleanName(name),ready:false};
 if(host){await set(root,{meta:{host:uid,created:serverTimestamp(),round:0},members:{host:local}})}
 else{const snap=await get(r('meta'));if(!snap.exists())throw Error('ルームが見つかりません');if(snap.val().host===uid)throw Error('同じブラウザの認証では対戦できません。別端末で入室してください');if(snap.val().round>0)throw Error('対戦中です。新しいルームを作ってください');const t=await runTransaction(r('members/guest'),v=>v?undefined:local,{applyLocally:false});if(!t.committed)throw Error('満員です')}
 const seat=host?'host':'guest',other=host?'guest':'host';
 const error=e=>{if(!closed)onError(e)};
 async function markPresence(){if(closed||!connected)return;const p=r('presence/'+seat);presenceDisconnect=onDisconnect(p);await presenceDisconnect.set({online:false,at:serverTimestamp()});if(closed){await presenceDisconnect.cancel();return}await set(p,{online:true,at:serverTimestamp()})}
 connectionOff=onValue(ref(db,'.info/connected'),s=>{if(s.val())markPresence().catch(error)});
 let room=null;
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
 async function start(board){if(!host||!O.validBoard(board))return false;const m=room?.members;if(!m?.host?.ready||!m?.guest?.ready||room?.presence?.host?.online!==true||room?.presence?.guest?.online!==true)throw Error('二人とも準備OKにしてください');const current=room.meta.round||0;const next={...room.meta,round:current+1,board,startAt:now()+3500};const t=await runTransaction(r('meta'),v=>v&&v.round===current?next:undefined,{applyLocally:false});return t.committed}
 async function leave(){if(closed)return;closed=true;connectionOff?.();unsubs.forEach(x=>x());roundUnsubs.forEach(x=>x());try{await presenceDisconnect?.cancel();await set(r('presence/'+seat),{online:false,at:serverTimestamp()});if((room?.meta?.round||0)===0)await set(r('members/'+seat),null)}catch{}}
 return {uid,key,seat,other,host,now,get room(){return room},get connected(){return connected},listenRound,publish,attack,effect,ready,start,leave};
}
