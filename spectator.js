import { A } from './assets/tiles.js?v=2.0.2';
import { S } from './spectate-model.js?v=2.2.0';
const $=id=>document.getElementById(id);
export async function startSpectator(){
 let viewer=null,closed=false,lastTime=0,lastAttack=0,acceptFrames=true;
 const labels={endless:'エンドレス',timed:'タイムアタック',cpu:'CPU対戦',online:'オンライン対戦'};
 const statuses={login_required:'観戦にはポータルで登録・ログインが必要です。',live:'● LIVE 観戦中',ended:'配信は終了しました。',reconnecting:'再接続中…',unavailable:'観戦データを取得できません。',invalid_frame:'無効な観戦データを受信しました。'};
 function status(k){if(closed)return;$('watchStatus').textContent=statuses[k]||'接続中…';if(['ended','login_required','unavailable'].includes(k))acceptFrames=false;else if(k==='live')acceptFrames=true}
 function drawSide(id,p){
  $(id+'Name').textContent=p.name;$(id+'Score').textContent=p.score.toLocaleString()+' 点';
  $(id+'Info').textContent='SHAKE '+p.shakes+'回 / 📦 '+p.pending;
  const root=$(id);if(root.children.length!==63){root.replaceChildren(...Array.from({length:63},()=>{const e=document.createElement('div');e.className='tile';return e}))}
  p.board.forEach((t,i)=>{const el=root.children[i];if(el.dataset.type===String(t))return;el.dataset.type=t;el.style.background=A.bg[t];el.innerHTML=A.arts[t];el.classList.toggle('gold',t===8)});
 }
 function render(raw,at){
  if(closed||!acceptFrames)return;
  let state;try{if(JSON.stringify(raw).length>16000)throw Error('size');state=S.frame(raw)}catch{}
  if(!state){status('invalid_frame');return}
  if(!Number.isFinite(at)||at<lastTime)return;lastTime=at;
  $('watchContent').hidden=false;$('watchMode').textContent=labels[state.mode];
  $('watchClock').textContent=state.remaining===null?'∞ エンドレス':Math.floor(state.remaining/60)+':'+String(state.remaining%60).padStart(2,'0');
  $('watchDetail').textContent='LEVEL '+state.level+' / '+state.turn+'手';
  drawSide('watchOwn',state.own);$('watchRivalSide').hidden=!state.rival;$('watchBoards').classList.toggle('duel',!!state.rival);$('watchAttack').hidden=!state.rival;
  if(state.rival){drawSide('watchRival',state.rival);const e=state.attack;if(e&&e.seq>lastAttack){lastAttack=e.seq;$('watchAttack').textContent=(e.from==='player'?state.own.name:state.rival.name)+' '+(e.from==='player'?'→':'←')+' 📦 ×'+e.n;const el=$('watchAttack');el.classList.remove('watch-toss');void el.offsetWidth;el.classList.add('watch-toss')}else if(!e)$('watchAttack').textContent='🐾 ATTACK'}
  status('live');
 }
 async function close(){closed=true;try{await viewer?.stop()}catch{}}
 window.addEventListener('pagehide',close,{once:true});
 try{const sdk=await import('https://anmilited.github.io/nyan-portal/spectate-sdk.js');if(closed)return;const link=sdk.parseWatchLink();if(!link){status('unavailable');return}viewer=await sdk.watchBroadcast({game:'pazu',...link,onFrame:render,onStatus:status});if(closed)await viewer?.stop()}catch{status('unavailable')}
}
