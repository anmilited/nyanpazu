import {createGameProfiles} from './cloud-profile-preview.mjs';
import { E } from './engine.js?v=2.0.2';
import { A } from './assets/tiles.js?v=2.0.2';
import { battleRules } from './battle.js?v=2.0.2';
import { O } from './online-protocol.js?v=2.0.2';
import { createPortalBridge } from './portal-bridge.js?v=2.1.0';
import { S, createBroadcastController } from './spectate-model.js?v=2.2.0';
(function app(E,A){
const R=battleRules(E);
const {W,H,N,P,B,G}=E,{bg,paw,arts}=A,$=id=>document.getElementById(id),board=$('board'),stage=$('stage');
let s=E.create(),mode='endless',best=0,startBest=0,busy=false,ended=true,stuck=false,selected=-1,drag=null,version=0,deadline=0,timer=null,lastSecond=-1,sound=true,audio,animations=[],lastSpark=0;
let cpu=null,cpuBusy=false,cpuAt=0,difficulty='normal',queues={player:[],cpu:[]};
let cpuLandingAt=0;
let cpuWorker=null,cpuRequest=null,workerFailed=false,requestId=0,playerLandingAt=0,inputGraceAt=0;
function stopCpuWorker(){if(cpuWorker)cpuWorker.terminate();cpuWorker=null;if(cpuRequest){const p=cpuRequest;cpuRequest=null;clearTimeout(p.timeout);p.resolve(null)}}
function cpuDecision(state,level){
 if(workerFailed||typeof Worker==='undefined')return Promise.resolve(R.cpu(state,level==='hard'?'normal':level));
 return new Promise(resolve=>{
  const fallback=()=>{workerFailed=true;stopCpuWorker();};
  try{if(!cpuWorker){cpuWorker=new Worker(new URL('./cpu-worker.js?v=2.0.2',import.meta.url),{type:'module'});cpuWorker.onmessage=e=>{const p=cpuRequest;if(!p||e.data?.id!==p.id)return;if(e.data.error){fallback();return}cpuRequest=null;clearTimeout(p.timeout);p.resolve(e.data.cmd)};cpuWorker.onerror=fallback;cpuWorker.onmessageerror=fallback;}
  const id=++requestId;cpuRequest={id,resolve,timeout:setTimeout(fallback,2500)};cpuWorker.postMessage({id,state,level});}
  catch{if(cpuRequest)fallback();else{workerFailed=true;stopCpuWorker();resolve(null)}}
 });
}
const online=()=>mode==='online';
const battle=()=>mode==='cpu'||online();
const timed=()=>mode!=='endless';
let conn=null,roomState=null,lobbyEpoch=0,onlineRound=0,roundStart=0,onlineStarted=false,localDone=null,remoteDone=null,remoteSeq=0,netTimer=null,snapshotTimer=null,fxSeq=0,remoteFx=0,lastFx=null,waitSince=0,roomOpening=false;
let rankingRun=null,rankingStartPending=false,rankingStartEpoch=0;
const portal=createPortalBridge({load:()=>import('https://anmilited.github.io/nyan-portal/portal-sdk.js'),limit:promise=>{let t;return Promise.race([promise,new Promise((_,reject)=>{t=setTimeout(()=>reject(Error('portal timeout')),8000)})]).finally(()=>clearTimeout(t))},notify:showPortalProfile});
let soloSpectate=false,consentRound=0,consentWanted=false,consentEpoch=0,consentChain=Promise.resolve(),consentError=false,liveTimer=null,liveAttack=null,liveAttackSeq=0,liveState='off';
const livePublisher=createBroadcastController({load:()=>import('https://anmilited.github.io/nyan-portal/spectate-sdk.js'),notify:x=>{liveState=x;showSpectateControls()}});
const onlineName=()=>roomState?.members?.[conn?.other]?.name||'RIVAL';
const wait=t=>new Promise(resolve=>setTimeout(resolve,t)),key=m=>'nyanpazu-v1-best-'+m;
let resumeSolo=null;
const cloud=createGameProfiles({game:'pazu',anchor:$('portalPlayer').parentElement,apply:(slot,v,owner)=>{if(!owner||!ended)return;if(slot==='run'){refreshSoloButton();return}if(slot==='settings'){sound=!v.muted;soundLabel()}else if(slot==='records'){$('bestEnd').textContent='BEST SCORE：'+v.endless.toLocaleString();$('bestTime').textContent='BEST SCORE：'+v.timed.toLocaleString()}}});
function refreshSoloButton(){if(resumeSolo)resumeSolo.hidden=!cloud?.owner||!ended||!cloud.runReady()||!cloud.get('run',cloud.owner)}
function saveSolo(){const u=rankingRun?.uid;if(!cloud||!u||rankingRun.invalid||u!==cloud.owner||ended||busy||drag||!['endless','timed'].includes(mode))return;
 if(!cloud.set('run',u,{mode,resultId:rankingRun.id,startBest,deadline:mode==='timed'?deadline:0,state:s}))$('status').textContent='途中保存に失敗しました。';
}
function clearSolo(){const u=rankingRun?.uid;if(cloud&&u&&!rankingRun.invalid&&u===cloud.owner&&['endless','timed'].includes(mode))cloud.set('run',u,null)}
async function resumeSavedSolo(){
 if(!cloud?.owner||!ended||rankingStartPending)return;
 rankingStartPending=true;const epoch=++rankingStartEpoch;
 try{await Promise.race([refreshPortal(),wait(1500)]);if(epoch!==rankingStartEpoch||!cloud.owner)return;const owner=cloud.owner;await cloud.syncRun();if(epoch!==rankingStartEpoch||cloud.owner!==owner||portal.profile?.uid!==owner||!cloud.runReady())return;
 const v=cloud.get('run',owner);if(v){if(E.matches(v.state.board).size){$('portalPlayer').textContent='保存盤面の整合性を確認できません。';return}start(v.mode,null,v)}
 }finally{if(epoch===rankingStartEpoch)rankingStartPending=false;refreshSoloButton()}
}
function spectateTargetRound(){return conn?(online()&&!ended&&!$('game').hidden?onlineRound:(roomState?.meta?.round||0)+1):0}
function showSpectateControls(){
 const p=portal.profile,room=!!conn,round=spectateTargetRound(),mine=roomState?.members?.[conn?.seat];
 $('spectateMenu').checked=soloSpectate;$('spectateMenu').disabled=!p;
 $('spectateMenuStatus').textContent=p?'公開を許可したプレイだけ観戦広場に掲載します。':'公開・観戦にはポータル登録が必要です。';
 const localOn=room?consentRound===round&&consentWanted:soloSpectate;
 $('spectateGame').checked=localOn;$('spectateGame').disabled=ended||(!room&&!p);
 $('spectateLobby').checked=room&&consentRound===round&&consentWanted;
 $('spectateLobby').disabled=!room;
 const agreed=room&&S.consent(roomState,round);
 $('spectateLobbyRetry').hidden=!room||!consentError;$('spectateGameRetry').hidden=!room||!consentError||ended;
 $('spectateLobbyStatus').textContent=room?(agreed?'双方の公開許可OK':mine?.spectateRound===round&&mine.spectateConsent===true?'相手の公開許可待ち':'非公開・両者の許可が必要'):'';
 const messages={off:'非公開',starting:'観戦広場に接続中…',live:'観戦公開中',error:'観戦接続に失敗・再試行中'};
 $('spectateGameStatus').textContent=room&&localOn&&!agreed?'相手の公開許可待ち':room&&localOn&&!conn.host?'ホストが公開を担当します':room&&localOn&&!p?'ホストのポータル登録が必要です':messages[liveState]||'非公開';
 if(room&&consentError)$('spectateGameStatus').textContent=$('spectateLobbyStatus').textContent='公開設定の同期が未確認です。再送してください。';
}
function stopSpectating(){clearInterval(liveTimer);liveTimer=null;livePublisher.stop();liveAttack=null;liveAttackSeq=0}
function readVisibleTiles(root){return Array.from(root.children,e=>Number(e.getAttribute('data-tile')??e.dataset.type))}
function makePublicFrame(){
 if(ended||$('game').hidden||online()&&!onlineStarted)return null;
 const playerName=online()?(roomState?.members?.[conn?.seat]?.name||rankingRun?.nickname||'YOU'):(rankingRun?.nickname||'YOU');
 const own={name:String(playerName).slice(0,40),board:readVisibleTiles(board),score:s.score,shakes:s.shakes,pending:battle()?R.pending(queues.player):0};
 const rival=battle()&&cpu?{name:String(online()?onlineName():R.difficulty[difficulty].label).slice(0,40),board:readVisibleTiles($('rivalBoard')),score:cpu.score,shakes:cpu.shakes,pending:online()?(cpu.pending||0):R.pending(queues.cpu)}:null;
 const remaining=timed()?Math.max(0,Math.min(180,Math.ceil((deadline-(online()?(conn?.now()||Date.now()):Date.now()))/1000))):null;
 return S.frame({version:1,mode,own,rival,level:s.level,turn:s.turn,remaining,attack:liveAttack&&Date.now()-liveAttack.at<2500?{seq:liveAttack.seq,from:liveAttack.from,n:liveAttack.n}:null});
}
function syncSpectating(){
 const run=rankingRun,p=portal.profile;
 const allowed=!!(!ended&&run?.uid&&!run.invalid&&p?.uid===run.uid&&(online()?conn?.host&&conn.connected&&onlineStarted&&consentRound===onlineRound&&consentWanted&&!consentError&&S.consent(roomState,onlineRound):soloSpectate));
 if(!allowed){livePublisher.sync(null);return}
 const state=makePublicFrame();if(!state)return;
 const names={endless:'エンドレス',timed:'タイムアタック',cpu:'CPU戦・'+R.difficulty[difficulty].label,online:'オンライン対戦'};
 livePublisher.sync({allowed,uid:run.uid,key:run.id||String(version),mode:names[mode],detail:'Lv.'+s.level+' / '+s.score+'点'+(state.rival?' VS '+state.rival.name:''),state});
}
function startSpectating(){showSpectateControls();if(ended)return;liveTimer=setInterval(syncSpectating,500);syncSpectating()}
function setRoomConsent(allow){
 if(!conn)return;const c=conn,round=spectateTargetRound(),e=++consentEpoch;
 consentRound=round;consentWanted=allow;consentError=false;
 if(!allow)livePublisher.stop();
 showSpectateControls();
 consentChain=consentChain.catch(()=>{}).then(()=>{if(c!==conn||e!==consentEpoch)return;return c.setSpectateConsent(round,allow)}).then(()=>{if(c===conn&&e===consentEpoch)syncSpectating()}).catch(err=>{if(c!==conn||e!==consentEpoch)return;consentError=true;livePublisher.stop();showSpectateControls();});
}
function resetRoomConsent(){++consentEpoch;consentRound=0;consentWanted=false;consentError=false}
$('spectateLobbyRetry').onclick=$('spectateGameRetry').onclick=()=>setRoomConsent(consentWanted);
$('spectateMenu').onchange=()=>{soloSpectate=!!portal.profile&&$('spectateMenu').checked;showSpectateControls()};
$('spectateLobby').onchange=()=>setRoomConsent($('spectateLobby').checked);
$('spectateGame').onchange=()=>{if(conn){setRoomConsent($('spectateGame').checked);return}soloSpectate=!!portal.profile&&$('spectateGame').checked;if(!soloSpectate)livePublisher.stop();showSpectateControls();syncSpectating()};
window.addEventListener('pagehide',()=>{livePublisher.stop();if(conn&&consentWanted){setRoomConsent(false)}});

function showPortalProfile({profile,phase}){
 const msg=profile?'プレイヤー：'+profile.nickname:phase==='loading'?'ポータル確認中…':phase==='error'?'ポータル未接続・ゲストで遊べます':'ゲストプレイ（ランキング対象外）';
 $('portalPlayer').textContent=msg;$('portalLobbyPlayer').textContent=msg;
 for(const id of ['portalLink','portalLobbyLink']){$(id).hidden=false;$(id).textContent=profile?'ポータル・ランキングへ':'共通プレイヤー登録・ログイン'}
 const name=$('onlineName'),wasAuto=name.readOnly;name.readOnly=!!profile;if(profile)name.value=profile.nickname.slice(0,20);else if(wasAuto){try{name.value=localStorage.getItem('nyanpazu-name')||''}catch{name.value=''}}
 if(!profile&&phase!=='loading'){soloSpectate=false;livePublisher.stop()}showSpectateControls();if(cloud&&(profile||phase==='guest')){cloud.bind(profile?.uid||null);if(!profile&&ended){try{sound=localStorage.getItem('nyanpazu-muted')!=='1'}catch{}soundLabel();$('bestEnd').textContent='BEST SCORE：'+readBest('endless').toLocaleString();$('bestTime').textContent='BEST SCORE：'+readBest('timed').toLocaleString()}}
}
function refreshPortal(){return portal.refresh()}
function invalidateRankingStart(){rankingStartEpoch++;rankingStartPending=false}
async function startRanked(m){
 if(rankingStartPending)return;if(!ended){if(cloud&&['endless','timed'].includes(mode)&&rankingRun?.uid){if(!confirm('現在の途中保存を終了して新しく始めますか？'))return;clearSolo()}start(m);return}rankingStartPending=true;const epoch=++rankingStartEpoch;
 // Allow a brief fresh identity check before play, without making portal availability mandatory.
 await Promise.race([refreshPortal(),wait(1500)]);
 if(epoch!==rankingStartEpoch)return;try{if(cloud?.owner&&['endless','timed'].includes(m)){const owner=cloud.owner;await cloud.syncRun();if(epoch!==rankingStartEpoch||cloud.owner!==owner||portal.profile?.uid!==owner||!cloud.runReady()){ $('portalPlayer').textContent='途中保存を確認できません。同期後に再試行してください。';return}if(cloud.get('run',owner)){if(!confirm('保存中のソロプレイを終了して新しく始めますか？'))return;if(!cloud.set('run',owner,null))return;}}start(m)}finally{if(epoch===rankingStartEpoch)rankingStartPending=false;}
}
function rankingStatus(run,status){
 if(rankingRun!==run)return;
 const msgs={sending:'ランキング送信中…',saved:'ポータルランキングに記録しました！',duplicate:'ランキング記録済み',guest:'ゲストのためランキング対象外',guest_or_changed:'プレイヤーが変更されたため記録しません',not_eligible:'ランキング対象外',error:'ランキング送信に失敗しました。再送できます。'};
 $('rankingStatus').textContent=msgs[status]||'';$('rankingRetry').hidden=status!=='error';
}
function recordRanking(data){
 const run=rankingRun;if(!run)return;
 rankingStatus(run,'sending');portal.finish(run,data).then(status=>rankingStatus(run,status)).catch(()=>rankingStatus(run,'error'));
}
$('rankingRetry').onclick=()=>{const run=rankingRun;if(!run)return;rankingStatus(run,'sending');portal.retry(run).then(status=>rankingStatus(run,status)).catch(()=>rankingStatus(run,'error'))};

function readBest(m,owner=portal.profile?.uid){if(cloud&&owner&&['endless','timed'].includes(m))return cloud.get('records',owner)[m];try{return Math.max(0,Number(localStorage.getItem(key(m)))||0)}catch{return 0}}
function saveBest(){const owner=rankingRun?.uid;if(cloud&&owner&&['endless','timed'].includes(mode)){const records=cloud.get('records',owner);cloud.set('records',owner,{...records,[mode]:Math.max(records[mode],best)});return}try{localStorage.setItem(key(mode),String(best))}catch{}}
try{sound=localStorage.getItem('nyanpazu-muted')!=='1'}catch{}
document.querySelectorAll('.arm').forEach(e=>e.innerHTML=paw);$('hero').innerHTML=arts[4]+arts[0]+arts[1];
function tone(f=500,d=.09,type='sine'){if(!sound)return;try{audio??=new(window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume().catch(()=>{});let o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(f,audio.currentTime);o.frequency.exponentialRampToValueAtTime(Math.max(30,f*.45),audio.currentTime+d);g.gain.setValueAtTime(.045,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+d);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+d)}catch{}}
function render(d=[],a=s.board){board.innerHTML=a.map((t,i)=>`<button type="button" data-i="${i}" data-tile="${t}" aria-label="${t===P?'肉球爆弾':t===B?'ダンボール':t===G?'金のにゃんこ':'猫'+(t+1)}" class="tile ${t===G?'gold':''} ${selected===i?'selected':''} ${d.includes(i)?'drop':''}" style="background:${bg[t]}">${arts[t]}</button>`).join('')}
function hud(){$('score').textContent=s.score.toLocaleString();$('best').textContent=best.toLocaleString();$('level').textContent=s.level;$('turn').textContent=s.turn+'手';$('pawtext').textContent='あと'+Math.max(0,s.nextP-s.turn)+'手';$('meter').style.width=Math.max(0,Math.min(100,100*(6-s.nextP+s.turn)/6))+'%';$('boxtext').textContent='📦 あと'+Math.max(0,s.nextB-s.turn)+'手';$('goldtext').textContent='⭐ あと'+Math.max(0,s.nextG-s.turn)+'手';$('charges').textContent='● '.repeat(s.shakes)+'○ '.repeat(3-s.shakes);$('remaining').textContent='残り'+s.shakes+'回';$('shake').disabled=busy||ended||s.shakes===0||!!drag;$('shake').classList.toggle('attention',stuck&&!busy&&!ended&&s.shakes>0)}
function banner(t){let e=$('banner');e.textContent=t;e.classList.remove('show');void e.offsetWidth;e.classList.add('show')}
function add(n){s.score+=n;if(!battle()&&s.score>best){best=s.score;saveBest()}hud();scheduleSnapshot()}
function center(i){let e=board.children[i];return {x:e.offsetLeft+e.offsetWidth/2,y:e.offsetTop+e.offsetHeight/2}}
function puff(x,y,count=8,power=1){for(let i=0;i<count;i++){let e=document.createElement('div'),a=i/count*Math.PI*2,d=(35+Math.random()*40)*Math.sqrt(power);e.className='puff';e.style.left=x+'px';e.style.top=y+'px';e.style.setProperty('--size',Math.min(28,13+power*3)+'%');e.style.setProperty('--x',Math.cos(a)*d+'px');e.style.setProperty('--y',Math.sin(a)*d+'px');$('fx').append(e);setTimeout(()=>e.remove(),450)}}
function spark(x,y){let e=document.createElement('div');e.className='spark';e.textContent='✦';e.style.left=x+'px';e.style.top=y+'px';$('fx').append(e);setTimeout(()=>e.remove(),420)}
function cancelArms(){animations.forEach(a=>a.cancel());animations=[]}
function cleanup(){stopSpectating();version++;clearTimeout(snapshotTimer);snapshotTimer=null;stopCpuWorker();workerFailed=false;playerLandingAt=0;inputGraceAt=0;cpuLandingAt=0;cpuBusy=false;cpu=null;queues={player:[],cpu:[]};$('flightFx').innerHTML='';$('rivalStage').classList.remove('rival-shake','rival-hit');for(const el of [$('rivalArm'),$('rivalArm2'),...$('rivalBoard').children])if(el.getAnimations)el.getAnimations().forEach(a=>a.cancel());$('rivalBanner').classList.remove('show');drag=null;selected=-1;cancelArms();stage.classList.remove('mixing');board.classList.remove('shaking','bump');$('fx').innerHTML='';$('banner').classList.remove('show');if(timer!==null)clearInterval(timer);timer=null}
function endGame(reason){if(ended)return;if(online()){onlineFinish(reason==='player-stuck'||reason==='stuck'?'stuck':reason);return}const isBattle=battle(),opponent=cpu?.score||0,outcome=isBattle?R.winner(s.score,opponent,reason):null;clearSolo();recordRanking({reason,score:s.score,outcome});ended=true;busy=false;cleanup();render();$('resultface').innerHTML=arts[isBattle?(outcome==='win'?G:1):reason==='time'?G:1];$('resulttitle').textContent=isBattle?({win:'WIN！ 勝利！',lose:'LOSE…',draw:'DRAW！ 引き分け'})[outcome]:reason==='time'?'TIME UP！':'ゲームオーバー';$('finalscore').textContent=s.score.toLocaleString();$('record').textContent=s.score>startBest&&!isBattle?'★ NEW RECORD！':'';$('resultdetail').textContent=isBattle?'YOU '+s.score.toLocaleString()+' ／ '+R.difficulty[difficulty].label+' '+opponent.toLocaleString():(mode==='timed'?'タイムアタック':'エンドレス')+' ／ LEVEL '+s.level+' ／ '+s.turn+'手';$('result').hidden=false;$('status').textContent='おつかれさまにゃ！';hud();tone(reason==='time'?780:180,.4)}
function tick(){if(!timed()||ended)return;if(online()&&!onlineStarted){const left=roundStart-(conn?.now()||Date.now());if(left>0){$('onlineCountdown').textContent=Math.ceil(left/1000);return}onlineStarted=true;busy=false;$('onlineCountdown').hidden=true;finish();if(ended)return;}let ms=Math.max(0,deadline-(online()?(conn?.now()||Date.now()):Date.now())),sec=Math.ceil(ms/1000);$('clock').textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');$('timefill').style.width=(ms/180000*100)+'%';$('clock').classList.toggle('warn',sec<=30);if(sec!==lastSecond){lastSecond=sec;if(sec<=10&&sec>0)tone(700,.055)}if(ms<=0){endGame('time');return}if(battle())battleTick()}
function active(v){if(v!==version||ended||online()&&!onlineStarted)return false;if(timed()&&(online()?(conn?.now()||Date.now()):Date.now())>=deadline){tick();return false}return true}
async function clear(ids,c,blast,v){if(!active(v))return false;let n=battle()?R.score(s.board,ids,c):E.points(s.board,ids,c),boxes=[...ids].some(i=>s.board[i]===B);for(let i of ids)board.children[i].classList.add(blast?'blast':'pop');if(boxes&&!blast)banner('ダンボール消去！');if(!blast)tone(480+c*120,.09);add(n);if(battle())sendAttack('player',R.attack(s.board,ids,blast?1:c,blast?c:0));await wait(blast?190:145);if(!active(v))return false;for(let i of ids)s.board[i]=-1;render(E.refill(s.board));scheduleSnapshot();await wait(155);return active(v)}
async function resolve(v,c=1){let m=E.matches(s.board);while(m.size&&active(v)){if(c>1){banner(c+' COMBO!');onlineFx('combo',c)}if(!await clear(m,c,false,v))return false;c++;m=E.matches(s.board)}return active(v)}
function finish(){if(!active(version))return;busy=false;stuck=!E.hasMove(s.board);let p=s.board.includes(P);if(stuck&&!p&&s.shakes===0){endGame(battle()?'player-stuck':'stuck');return}$('status').textContent=stuck?(p?'肉球でピンチを切り抜けよう！':'ピンチ！ SHAKEで打開しよう！'):s.board.includes(G)?'金のにゃんこはどこへでも移動できるよ！':'';busy=false;hud();scheduleSnapshot();saveSolo()}
async function afterTurn(v){if(!active(v))return;let events=battle()?R.advance(s):E.advance(s);if(events.includes(P))banner('肉球ゲット！');if(events.includes(G)){banner('金のにゃんこ出現！');tone(1200,.2)}render();if(await resolve(v))finish()}
function punch(arm,pos,power,side=0){let h=stage.clientHeight,aw=stage.clientWidth*Math.min(.62,.34+(power-1)*.09);arm.style.width=aw+'px';arm.style.left=(pos.x-aw/2+side*aw*.35)+'px';let reach=pos.y-h-h*.19;if(!arm.animate)return;animations.push(arm.animate([{transform:'translateY(0px) rotate(-9deg)',offset:0},{transform:`translateY(${reach-18}px) rotate(5deg)`,offset:.32},{transform:`translateY(${reach}px) scale(1.12,.96)`,offset:.40},{transform:`translateY(${reach}px)`,offset:.53},{transform:'translateY(12px)',offset:1}],{duration:680,fill:'both',easing:'ease-in-out'}))}
async function blast(i){if(busy||ended||s.board[i]!==P||!active(version))return;busy=true;selected=-1;render();hud();let v=version,{s:ids,bombs}=E.blastArea(s.board,i),power=Math.min(4,bombs.size),pos=center(i);onlineFx('blast',i,power);cancelArms();punch($('arm1'),pos,power,power>=3?-1:0);if(power>=3)punch($('arm2'),pos,power,1);await wait(270);if(!active(v))return;banner(['','バンッ！','メガにゃんこ！','ギガにゃんこ！','超必殺！全消去！'][power]);tone(140/power,.24+power*.04,'triangle');board.style.setProperty('--neg',-4*power+'px');board.style.setProperty('--pos',4*power+'px');board.classList.add('bump');for(let p of [...bombs].slice(0,4)){let c=center(p);puff(c.x,c.y,8,power)}if(power>=4){puff(stage.clientWidth*.3,stage.clientHeight*.3,8,4);puff(stage.clientWidth*.7,stage.clientHeight*.7,8,4)}if(!await clear(ids,power,true,v))return;board.classList.remove('bump');await wait(70);if(!active(v))return;cancelArms();if(await resolve(v,2))finish()}
function offset(a,b){let x=center(a),y=center(b);return [y.x-x.x,y.y-x.y]}
function pose(i,x,y,scale=1,tr='none'){let e=board.children[i];if(e){e.style.transition=tr;e.style.transform=`translate(${x}px,${y}px) scale(${scale})`}}
async function move(a,b){if(busy||ended||!active(version))return;let m=E.move(s.board,a,b);if(!m&&!E.adj(a,b)){render();hud();return}busy=true;selected=-1;hud();let v=version,[dx,dy]=offset(a,b);pose(a,dx,dy,1,'transform 80ms ease-out');pose(b,-dx,-dy,1,'transform 80ms ease-out');await wait(85);if(!active(v))return;if(!m){pose(a,0,0,1,'transform 110ms ease-out');pose(b,0,0,1,'transform 110ms ease-out');tone(160,.06);await wait(115);if(!active(v))return;render();finish();return}s.board=m.board;onlineFx('move',a,b);scheduleSnapshot();if(m.gold){banner('ゴールデンチェンジ！');tone(1200,.15)}render();if(await resolve(v))await afterTurn(v)}
function tap(i){if(busy||ended)return;inputGraceAt=Date.now()+400;if(selected>=0&&selected!==i&&s.board[selected]===G){move(selected,i);return}if(s.board[i]===P){blast(i);return}if(selected>=0&&E.adj(selected,i)){move(selected,i);return}selected=selected===i?-1:i;render();hud()}
function begin(e){if(busy||ended||drag||!active(version)||e.button!==0)return;inputGraceAt=Date.now()+350;let t=e.target.closest('[data-i]');if(!t)return;e.preventDefault();let i=+t.dataset.i,c=center(i),step=i%W<W-1?center(i+1).x-c.x:c.x-center(i-1).x;drag={i,x:e.clientX,y:e.clientY,id:e.pointerId,step,target:-1,dx:0,dy:0,gold:s.board[i]===G};t.classList.add('held');pose(i,0,0,1.09);try{board.setPointerCapture(e.pointerId)}catch{}hud()}
function update(e){if(!drag||drag.id!==e.pointerId)return;e.preventDefault();let d=drag,dx=e.clientX-d.x,dy=e.clientY-d.y,step=d.step;d.dx=dx;d.dy=dy;if(d.gold){let c=center(d.i),xx=c.x+dx,yy=c.y+dy,first=center(0),col=Math.round((xx-first.x)/step),row=Math.round((yy-first.y)/step),j=-1;if(col>=0&&col<W&&row>=0&&row<H)j=row*W+col;if(j===d.i)j=-1;if(d.target>=0)board.children[d.target].classList.remove('target');d.target=j;if(j>=0)board.children[j].classList.add('target');pose(d.i,dx,dy,1.15);if(Date.now()-lastSpark>45){spark(xx,yy);lastSpark=Date.now()}return}let horizontal=Math.abs(dx)>=Math.abs(dy),direction=Math.sign(horizontal?dx:dy),j=d.i+(horizontal?direction:direction*W);if(!E.adj(d.i,j)||Math.max(Math.abs(dx),Math.abs(dy))<5)j=-1;if(d.target!==j&&d.target>=0)pose(d.target,0,0,1,'transform 60ms ease-out');d.target=j;let clamp=v=>Math.max(-step,Math.min(step,v));pose(d.i,clamp(dx)*(j<0?.3:1),clamp(dy)*(j<0?.3:1),1.09);if(j>=0){let [ox,oy]=offset(d.i,j),p=Math.min(1,Math.abs(horizontal?dx:dy)/step);pose(j,-ox*p,-oy*p)}}
async function release(e,cancel=false){if(!drag||drag.id!==e.pointerId)return;if(!cancel)update(e);let d=drag;drag=null;let dist=Math.max(Math.abs(d.dx),Math.abs(d.dy));if(d.target>=0)board.children[d.target].classList.remove('target');if(!cancel&&dist>=Math.max(6,d.step*.2)&&d.target>=0){await move(d.i,d.target);return}if(!cancel&&dist<6){tap(d.i);return}busy=true;hud();let v=version;pose(d.i,0,0,1,'transform 90ms ease-out');if(d.target>=0)pose(d.target,0,0,1,'transform 90ms ease-out');await wait(95);if(!active(v))return;render();finish()}
board.addEventListener('pointerdown',begin);board.addEventListener('pointermove',update);board.addEventListener('pointerup',e=>release(e));board.addEventListener('pointercancel',e=>release(e,true));board.addEventListener('lostpointercapture',e=>release(e,true));board.addEventListener('contextmenu',e=>e.preventDefault());board.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){let t=e.target.closest('[data-i]');if(t){e.preventDefault();tap(+t.dataset.i)}}});
async function shake(){if(busy||ended||drag||s.shakes<=0||!active(version))return;busy=true;selected=-1;hud();let v=version,next=E.makeShake(s.board);if(!active(v))return;if(!next){busy=false;if(stuck&&!s.board.includes(P)){s.shakes=0;endGame(battle()?'player-stuck':'stuck')}else{$('status').textContent='並べ替えできなかったにゃ。';hud()}return}s.shakes--;onlineFx('shake');hud();stage.classList.add('mixing');board.classList.add('shaking');banner('がさがさーっ！');for(let k=0;k<3;k++){await wait(215);if(!active(v))return;render([],E.shuffle(s.board));puff(stage.clientWidth*(.3+.4*Math.random()),stage.clientHeight*(.3+.4*Math.random()),7);tone(280+k*90,.13,'triangle')}await wait(215);if(!active(v))return;s.board=next;stage.classList.remove('mixing');board.classList.remove('shaking');render();tone(950,.1);if(await resolve(v))finish()}

function updateBattleHud(){if(!battle()||!cpu)return;$('cpuScore').textContent=cpu.score.toLocaleString();$('cpuName').textContent=online()?onlineName():R.difficulty[difficulty].label;$('laneRival').textContent=online()?onlineName().slice(0,12):'CPU';$('ownPending').textContent='📦 '+R.pending(queues.player);$('rivalPending').textContent='📦 お邪魔 '+(online()?(cpu.pending||0):R.pending(queues.cpu));$('rivalDetail').textContent='SHAKE '+cpu.shakes+' / '+cpu.turn+'手'}
function renderRival(d=[],a=cpu.board){const root=$('rivalBoard');if(root.children.length!==N){root.innerHTML='';for(let i=0;i<N;i++){const el=document.createElement('div');el.className='tile';root.append(el)}}const drops=new Set(d);for(let i=0;i<N;i++){const t=a[i],el=root.children[i];if(el.dataset.type!==String(t)){el.dataset.type=t;el.style.background=bg[t];el.innerHTML=arts[t]}if(el.getAnimations)for(const anim of el.getAnimations())if(anim.constructor?.name==='Animation')anim.cancel();el.className='tile'+(t===G?' gold':'')+(drops.has(i)?' drop':'')}updateBattleHud()}
function rivalBanner(t){let e=$('rivalBanner');e.textContent=t;e.classList.remove('show');void e.offsetWidth;e.classList.add('show')}
function flight(from,n){
 if(!n||!battle()||ended)return;
 liveAttack={seq:++liveAttackSeq,from,n,at:Date.now()};
 const fx=$('flightFx'),w=fx.clientWidth,h=fx.clientHeight;
 if(!w||!h)return;
 const dir=from==='player'?1:-1,x=w*(dir===1?.16:.84),tx=w*(dir===1?.84:.16),y=h*.64,dx=tx-x,arc=h*.24;
 const hand=document.createElement('div');hand.className='throw-hand';hand.innerHTML=paw;hand.style.left=x+'px';hand.style.top=h+'px';fx.append(hand);
 if(hand.animate)hand.animate([{transform:'translate(-50%,0) rotate('+(-dir*20)+'deg)',opacity:0},{transform:'translate(-50%,-'+(h*.85)+'px) rotate('+(dir*35)+'deg)',opacity:1,offset:.44},{transform:'translate(-50%,0) rotate('+(dir*50)+'deg)',opacity:0}],{duration:450});
 setTimeout(()=>hand.remove(),460);
 const box=document.createElement('div');box.className='throw-box';box.innerHTML=arts[B]+'<b>×'+n+'</b>';box.style.left=x+'px';box.style.top=y+'px';fx.append(box);
 if(box.animate)box.animate([{transform:'translate(-50%,-50%) scale(.55)',opacity:0},{transform:'translate(-50%,-50%) scale(1)',opacity:1,offset:.18},{transform:`translate(calc(-50% + ${dx*.55}px),calc(-50% - ${arc}px)) rotate(${dir*55}deg)`,opacity:1,offset:.6},{transform:`translate(calc(-50% + ${dx}px),-50%) rotate(${dir*110}deg) scale(.65)`,opacity:1}],{duration:650,fill:'both',easing:'linear'});
 setTimeout(()=>box.remove(),680);
}
function laneNotice(to,n){
 const fx=$('flightFx'),el=document.createElement('span');el.className='lane-notice '+(to==='player'?'at-you':'at-cpu');el.textContent='📦 +'+n;fx.append(el);setTimeout(()=>el.remove(),700);
}
function sendAttack(from,n){if(!battle()||!cpu||!n||ended)return;n=R.cancel(queues[from],n);if(n){if(online()){if(from==='player'){conn.attack(n);flight(from,n)}}else{const to=from==='player'?'cpu':'player';queues[to].push({n,at:Date.now()+680});flight(from,n)}}updateBattleHud();scheduleSnapshot()}
function receivePlayer(){
 if(!battle()||ended||busy||drag)return false;
 const now=Date.now();
 if(!R.canLand(now,playerLandingAt,inputGraceAt))return false;
 const n=Math.min(6,R.due(queues.player,now));if(!n)return false;
 const ids=R.land(s.board,n,Math.random,selected);
 // If there is no safe landing cell, leave all remaining boxes in the queue.
 playerLandingAt=now+(ids.length?R.landingGrace:350);
 if(!ids.length)return false;
 R.consume(queues.player,ids.length,now);
 // Update only affected tiles, synchronously; no busy flag, wait, cascade or board transform.
 for(const i of ids){const el=board.children[i];el.classList.remove('drop');el.style.background=bg[B];el.innerHTML=arts[B];el.setAttribute('aria-label','ダンボール');el.setAttribute('data-tile',String(B));el.classList.remove('incoming-box');void el.offsetWidth;el.classList.add('incoming-box');}
 updateBattleHud();laneNotice('player',ids.length);tone(190,.09,'triangle');
 finish();return true
}
const cpuMs=ms=>Math.max(25,Math.round(ms*R.difficulty[difficulty].animation));
async function cpuClear(ids,combo,power,v){if(!active(v)||!cpu)return false;let a=cpu.board,n=R.score(a,ids,power||combo);cpu.score+=n;sendAttack('cpu',R.attack(a,ids,combo,power));for(let i of ids)$('rivalBoard').children[i]?.classList.add(power?'blast':'pop');if(combo>1)rivalBanner(combo+' COMBO!');updateBattleHud();await wait(cpuMs(power?190:145));if(!active(v)||!cpu)return false;for(let i of ids)a[i]=-1;renderRival(E.refill(a));await wait(cpuMs(155));return active(v)}
async function cpuResolve(v,c=1){while(active(v)&&cpu){let ids=E.matches(cpu.board);if(!ids.size)return true;if(!await cpuClear(ids,c++,0,v))return false}return false}
function cpuFinish(v){if(!active(v)||!cpu)return;cpuBusy=false;cpuAt=Date.now()+R.difficulty[difficulty].delay;updateBattleHud();if(!E.hasMove(cpu.board)&&!cpu.board.includes(P)&&cpu.shakes===0)endGame('cpu-stuck')}
function cpuLand(v){if(!active(v)||!cpu||cpuBusy)return false;let now=Date.now(),n=Math.min(6,R.due(queues.cpu,now));if(!n||now<cpuLandingAt)return false;let ids=R.land(cpu.board,n);cpuLandingAt=now+(ids.length?R.landingGrace:350);if(!ids.length)return false;R.consume(queues.cpu,ids.length,now);renderRival(ids);laneNotice('cpu',ids.length);if(!E.hasMove(cpu.board)&&!cpu.board.includes(P)&&cpu.shakes===0)endGame('cpu-stuck');return true}
function rivalPunch(i,power){let e=$('rivalBoard').children[i],h=$('rivalStage').clientHeight,x=e.offsetLeft+e.offsetWidth/2,y=e.offsetTop+e.offsetHeight/2,w=$('rivalStage').clientWidth*Math.min(.65,.34+.09*(power-1));for(let k=0;k<(power>=3?2:1);k++){let arm=$(k?'rivalArm2':'rivalArm');arm.style.width=w+'px';arm.style.left=(x-w/2+(power>=3?(k?.22:-.22)*w:0))+'px';if(arm.animate)arm.animate([{transform:'translateY(0)'},{transform:`translateY(${y-h-h*.19}px) rotate(5deg)`,offset:.4},{transform:`translateY(${y-h-h*.19}px)`,offset:.55},{transform:'translateY(0)'}],{duration:cpuMs(680),fill:'none'})}}
async function cpuPlay(v){
 if(!active(v)||!cpu||cpuBusy)return;cpuBusy=true;
 let cmd=await cpuDecision(cpu,difficulty);if(!active(v)||!cpu)return;if(workerFailed&&!cmd)cmd=R.cpu(cpu,difficulty==='hard'?'normal':difficulty);if(!cmd){endGame('cpu-stuck');return}
 if(cmd.type==='shake'){let b=E.makeShake(cpu.board);if(!b){cpu.shakes=0;cpuFinish(v);return}cpu.shakes--;$('rivalStage').classList.add('rival-shake');rivalBanner('SHAKE!');await wait(cpuMs(850));if(!active(v))return;$('rivalStage').classList.remove('rival-shake');cpu.board=b;renderRival();if(await cpuResolve(v))cpuFinish(v);return}
 if(cmd.type==='blast'){let z=E.blastArea(cpu.board,cmd.i),power=Math.min(4,z.bombs.size);rivalPunch(cmd.i,power);await wait(cpuMs(270));if(!active(v))return;rivalBanner(power>=2?'合体爆弾！':'バンッ！');if(await cpuClear(z.s,1,power,v)&&await cpuResolve(v,2))cpuFinish(v);return}
 let m=E.move(cpu.board,cmd.i,cmd.j);if(!m){cpuFinish(v);return}let nodes=$('rivalBoard').children,a=nodes[cmd.i],b=nodes[cmd.j],dx=b.offsetLeft-a.offsetLeft,dy=b.offsetTop-a.offsetTop;if(a.animate){a.animate([{transform:'none'},{transform:`translate(${dx}px,${dy}px)`}],{duration:cpuMs(85),fill:'both'});b.animate([{transform:'none'},{transform:`translate(${-dx}px,${-dy}px)`}],{duration:cpuMs(85),fill:'both'})}await wait(cpuMs(85));if(!active(v))return;cpu.board=m.board;renderRival();if(!await cpuResolve(v))return;R.advance(cpu);renderRival();if(await cpuResolve(v))cpuFinish(v)
}
function battleTick(){if(!battle()||!cpu||ended)return;if(!busy&&!drag)receivePlayer();if(online())return;if(ended||!cpu||cpuBusy)return;let v=version;if(R.due(queues.cpu,Date.now()))cpuLand(v);if(ended||!cpu)return;if(Date.now()>=cpuAt)cpuPlay(v)}

function start(m,match=null,restored=null){invalidateRankingStart();cleanup();portal.cancel();mode=m;rankingRun=portal.begin(m,restored?.resultId??(m==='online'?'pazu-'+conn.key+'-'+match.round:null));$('rankingStatus').textContent='';$('rankingRetry').hidden=true;s=restored?JSON.parse(JSON.stringify(restored.state)):E.create();if(match)s.board=match.board.slice();difficulty=$('difficulty').value;document.querySelector('main').classList.toggle('battle-mode',battle());document.querySelector('main').classList.toggle('maou',battle()&&difficulty==='hard');$('rival').hidden=!battle();$('attackLane').hidden=!battle();$('ownLabel').hidden=!battle();$('beststat').hidden=battle();$('netStatus').hidden=!online();$('onlineLobby').hidden=true;$('restart').hidden=online();if(battle()){cpu=E.create();cpu.board=s.board.slice();cpuAt=Date.now()+1000;renderRival();updateBattleHud()}best=readBest(m,rankingRun?.uid??null);startBest=restored?.startBest??best;busy=false;ended=false;stuck=false;lastSecond=-1;$('menu').hidden=true;$('game').hidden=false;$('result').hidden=true;$('clock').classList.remove('warn');$('clock').textContent=timed()?'3:00':'∞ エンドレス';$('timebar').hidden=!timed();$('timefill').style.width='100%';if(online()){roundStart=match.startAt;deadline=roundStart+180000;onlineStarted=false;busy=true;$('onlineCountdown').hidden=false;$('onlineCountdown').textContent='3';timer=setInterval(tick,80);render();hud();tone(800,.1);tick()}else{ $('onlineCountdown').hidden=true;if(timed()){deadline=restored?.deadline??Date.now()+180000;timer=setInterval(tick,80)}render();finish();tone(800,.1);tick()}startSpectating()}
function home(){saveSolo();invalidateRankingStart();portal.cancel();rankingRun=null;$('rankingStatus').textContent='';$('rankingRetry').hidden=true;ended=true;busy=false;cleanup();$('retry').hidden=false;$('retry').textContent='もう一度あそぶ';$('home2').textContent='タイトルへ';$('onlineLobby').hidden=true;$('onlineCountdown').hidden=true;$('restart').hidden=false;document.querySelector('main').classList.remove('battle-mode','maou');$('game').hidden=true;$('menu').hidden=false;showSpectateControls();$('bestEnd').textContent='BEST SCORE：'+readBest('endless').toLocaleString();$('bestTime').textContent='BEST SCORE：'+readBest('timed').toLocaleString();refreshSoloButton()}

function scheduleSnapshot(){if(!online()||!conn||!onlineStarted||ended||snapshotTimer)return;snapshotTimer=setTimeout(()=>{snapshotTimer=null;if(online()&&conn&&!ended)conn.publish(snapshot())},100)}
function snapshot(){return {board:s.board.slice(),score:s.score,turn:s.turn,shakes:s.shakes,pending:R.pending(queues.player),done:false,fx:lastFx||{seq:0,type:'none'}}}
function onlineFx(type,i=0,power=0){if(!online()||ended)return;lastFx={seq:++fxSeq,type,i,power};scheduleSnapshot()}
function applyRemote(x){if(!conn||!online()||!cpu||!x||!Number.isInteger(x.seq)||x.seq<=remoteSeq||!Array.isArray(x.board)||x.board.length!==N||!x.board.every(t=>Number.isInteger(t)&&t>=0&&t<=8))return;remoteSeq=x.seq;cpu.board=x.board.slice();cpu.score=Math.max(0,Number(x.score)||0);cpu.turn=Math.max(0,Number(x.turn)||0);cpu.shakes=Math.max(0,Math.min(3,Number(x.shakes)||0));cpu.pending=Math.max(0,Number(x.pending)||0);renderRival();
 if(x.fx&&x.fx.seq>remoteFx){remoteFx=x.fx.seq;let e=x.fx;if(e.type==='blast'&&Number.isInteger(e.i)&&e.i>=0&&e.i<N){rivalPunch(e.i,Math.max(1,Math.min(4,e.power||1)));rivalBanner('バンッ！')}else if(e.type==='combo')rivalBanner(e.i+' COMBO!');else if(e.type==='shake'){const el=$('rivalStage'),v=version;el.classList.add('rival-shake');rivalBanner('SHAKE!');setTimeout(()=>{if(v===version)el.classList.remove('rival-shake')},700)}}
 if(x.done){remoteDone=x;if(!localDone&&(x.reason==='stuck'||x.reason==='quit'))onlineFinish('peer-stuck');else if(!localDone&&x.reason==='disconnect')onlineFinish('disconnect');if(localDone)showOnlineResult()}
}
function applyAttack(n){if(!conn||!online()||ended)return;queues.player.push({n,at:Date.now()+680});flight('cpu',n);updateBattleHud();scheduleSnapshot()}
function onlineFinish(reason){if(localDone||!conn)return;stopSpectating();clearTimeout(snapshotTimer);snapshotTimer=null;ended=true;busy=true;version++;drag=null;selected=-1;cancelArms();stage.classList.remove('mixing');board.classList.remove('shaking','bump');$('onlineCountdown').hidden=true;clearInterval(timer);timer=null;render();localDone={...snapshot(),done:true,reason,at:conn.now()};waitSince=Date.now();conn.publish(localDone);$('resultface').innerHTML=arts[1];$('resulttitle').textContent='結果を確認中…';$('finalscore').textContent=s.score.toLocaleString();$('record').textContent='';$('resultdetail').textContent='相手の結果を待っています';$('retry').hidden=true;$('home2').textContent='ルームを退出';$('result').hidden=false;hud();showOnlineResult()}
function showOnlineResult(){if(!localDone||!remoteDone)return;const result=O.result(localDone,remoteDone);if(!result)return;if(!rankingRun?.record)recordRanking({reason:localDone.reason,peerReason:remoteDone.reason,score:localDone.score,outcome:result});$('resultface').innerHTML=arts[result==='win'?G:1];$('resulttitle').textContent=({win:'WIN！ 勝利！',lose:'LOSE…',draw:'DRAW！ 引き分け',unconfirmed:'結果未確定'})[result];$('finalscore').textContent=localDone.score.toLocaleString();$('resultdetail').textContent='YOU '+localDone.score.toLocaleString()+' ／ '+onlineName()+' '+remoteDone.score.toLocaleString();$('retry').hidden=result==='unconfirmed';$('retry').textContent='ルームへ戻る';$('record').textContent='';$('netStatus').textContent='対戦終了';tone(result==='win'?850:230,.25)}
function onlineError(e){const message=e?.message||String(e),code=e?.code||'';$('onlineError').textContent=(message.toLowerCase().includes('permission_denied')||message.toLowerCase().includes('permission denied')?'Firebaseルールによって拒否されました。':message)+(code?' ['+code+']':'');$('onlineProgress').textContent='接続できませんでした：'+$('onlineError').textContent;if(online()&&!$('game').hidden)$('netStatus').textContent='通信エラー：'+$('onlineError').textContent}
function showOnlineEntry(){home();$('menu').hidden=true;$('onlineLobby').hidden=false;$('onlineEntry').hidden=false;$('roomPanel').hidden=true;$('onlineError').textContent='';$('onlineProgress').textContent='';try{$('onlineName').value=portal.profile?.nickname?.slice(0,20)||localStorage.getItem('nyanpazu-name')||''}catch{}void refreshPortal();const invite=new URLSearchParams(location.search).get('room');if(invite)$('joinCode').value=invite.toUpperCase()}
function lobbyView(){if(!conn||!roomState)return;showSpectateControls();syncSpectating();const m=roomState.members||{},mine=m[conn.seat],other=m[conn.other],p=roomState.presence||{};$('roomCode').textContent=conn.key;$('members').replaceChildren(...['host','guest'].map(k=>{const e=document.createElement('div');e.textContent=m[k]?(m[k].name+(k===conn.seat?'（自分）':'')+' '+(m[k].ready?'準備OK':'準備中')):'参加待ち…';return e}));$('readyRoom').disabled=!mine||!other;$('readyRoom').textContent=mine?.ready?'準備を取り消す':'準備OK！';$('launchRoom').hidden=!conn.host;$('launchRoom').disabled=!mine?.ready||!other?.ready||p[conn.other]?.online!==true||p[conn.seat]?.online!==true;
 const mta=roomState.meta;if(mta?.round>onlineRound&&Array.isArray(mta.board)&&mta.board.length===N){startOnlineRound(mta)}
}
function startOnlineRound(mta){if(!conn||mta.round<=onlineRound)return;onlineRound=mta.round;localDone=remoteDone=null;remoteSeq=remoteFx=fxSeq=0;lastFx=null;waitSince=0;$('retry').textContent='もう一度あそぶ';$('retry').hidden=false;$('home2').textContent='ルームを退出';$('onlineError').textContent='';conn.ready(false).catch(onlineError);start('online',mta);conn.listenRound(onlineRound,{state:applyRemote,attack:applyAttack});$('netStatus').textContent='オンライン対戦中';}
async function openOnline(join){if(roomOpening||conn)return;if(join&&!O.validCode($('joinCode').value.trim().toUpperCase())){$('onlineError').textContent='ルームコードは英数字8文字です';return}roomOpening=true;const epoch=++lobbyEpoch;$('onlineError').textContent='';$('onlineProgress').textContent='通信モジュールを読み込み中…';$('createRoom').disabled=$('joinRoom').disabled=true;try{await Promise.race([refreshPortal(),wait(1500)]);if(epoch!==lobbyEpoch)return;const name=portal.profile?.nickname?.slice(0,20)||$('onlineName').value.trim()||'にゃんこ';try{if(!portal.profile)localStorage.setItem('nyanpazu-name',name)}catch{}let loadTimeout;const {openRoom}=await Promise.race([import('./online.js?v=2.2.0'),new Promise((_,reject)=>{loadTimeout=setTimeout(()=>reject(Error('通信モジュールの読み込みがタイムアウトしました。')),12000)})]).finally(()=>clearTimeout(loadTimeout));if(epoch!==lobbyEpoch)return;let latest=null;const c=await openRoom({name,joinCode:join?$('joinCode').value.trim():null,onRoom:r=>{latest=r;if(epoch===lobbyEpoch&&conn){roomState=r;lobbyView()}},onError:e=>{if(epoch===lobbyEpoch)onlineError(e)},onProgress:t=>{if(epoch===lobbyEpoch)$('onlineProgress').textContent=t}});if(epoch!==lobbyEpoch){c.leave();return}conn=c;resetRoomConsent();roomState=latest||c.room;onlineRound=0;$('onlineEntry').hidden=true;$('roomPanel').hidden=false;$('onlineError').textContent='';$('onlineProgress').textContent='';$('roomCode').textContent=c.key;lobbyView();netTimer=setInterval(checkConnection,1000)}catch(e){if(epoch===lobbyEpoch)onlineError(e)}finally{if(epoch===lobbyEpoch){roomOpening=false;$('createRoom').disabled=$('joinRoom').disabled=false}}}
function checkConnection(){if(!conn||!online()||$('game').hidden)return;if(!conn.connected){livePublisher.stop();$('netStatus').textContent='再接続中…';return}const peer=roomState?.presence?.[conn.other];if(peer?.online===false&&conn.now()-peer.at>15000){$('netStatus').textContent='相手との接続が切れました';if(!localDone)onlineFinish('disconnect');if(!remoteDone){$('resulttitle').textContent='通信切断';$('resultdetail').textContent='対戦結果は未確定です';$('retry').hidden=true}}else if(localDone&&!remoteDone&&waitSince&&Date.now()-waitSince>12000){$('resultdetail').textContent='相手の結果を受信できていません。退出できます'}else if(!ended)$('netStatus').textContent='オンライン対戦中'}
function returnLobby(){if(!conn)return;resetRoomConsent();portal.cancel();rankingRun=null;$('rankingStatus').textContent='';$('rankingRetry').hidden=true;void refreshPortal();ended=true;cleanup();$('game').hidden=true;$('onlineLobby').hidden=false;$('onlineEntry').hidden=true;$('roomPanel').hidden=false;$('retry').textContent='もう一度あそぶ';$('home2').textContent='タイトルへ';document.querySelector('main').classList.remove('battle-mode','maou');lobbyView()}
async function leaveOnline(confirmQuit){if(confirmQuit&&!ended&&online()&&!confirm('対戦を終了して退出しますか？'))return;const c=conn;if(c&&online()&&!ended){onlineFinish('quit');await Promise.race([c.publish(localDone).catch(()=>{}),wait(800)])}++lobbyEpoch;roomOpening=false;conn=null;resetRoomConsent();roomState=null;clearInterval(netTimer);netTimer=null;onlineRound=0;localDone=remoteDone=null;home();$('retry').textContent='もう一度あそぶ';$('retry').hidden=false;$('home2').textContent='タイトルへ';$('createRoom').disabled=$('joinRoom').disabled=false;if(c)c.leave()}
$('createRoom').onclick=()=>openOnline(false);$('joinRoom').onclick=()=>openOnline(true);$('leaveLobby').onclick=()=>leaveOnline(false);$('readyRoom').onclick=()=>{void refreshPortal();return conn?.ready(!roomState?.members?.[conn.seat]?.ready).catch(onlineError)};$('launchRoom').onclick=()=>{void refreshPortal();return conn?.start(E.initial()).catch(onlineError)};
$('copyInvite').onclick=async()=>{if(!conn)return;const u=new URL(location.href);u.search='';u.searchParams.set('room',conn.key);try{await navigator.clipboard.writeText(u.href);$('onlineError').textContent='招待URLをコピーしました！'}catch{$('onlineError').textContent=u.href}};

function difficultyHint(){const level=$('difficulty').value;$('difficultyHint').textContent=({easy:'のんびり練習したいにゃ！',normal:'ほどよい強さのにゃんこ。',hard:'覚悟するにゃ。容赦なしの超高速連鎖！'})[level];$('difficultyHint').classList.toggle('danger',level==='hard')}$('difficulty').onchange=difficultyHint;difficultyHint();$('onlineStart').onclick=showOnlineEntry;$('cpuStart').onclick=()=>startRanked('cpu');$('endless').onclick=()=>startRanked('endless');$('timed').onclick=()=>startRanked('timed');$('shake').onclick=shake;$('restart').onclick=()=>startRanked(mode);$('retry').onclick=()=>online()?returnLobby():startRanked(mode);$('home').onclick=()=>online()?leaveOnline(true):home();$('home2').onclick=()=>online()?leaveOnline(false):home();const soundLabel=()=>$('sound').textContent=sound?'♪ 音 ON':'♪ 音 OFF';$('sound').onclick=()=>{sound=!sound;if(cloud&&portal.profile)cloud.set('settings',portal.profile.uid,{muted:!sound});else try{localStorage.setItem('nyanpazu-muted',sound?'0':'1')}catch{}soundLabel();if(sound)tone(650)};soundLabel();document.addEventListener('visibilitychange',()=>{tick();if(!document.hidden)void refreshPortal()});window.addEventListener('focus',()=>{void refreshPortal()});window.addEventListener('pageshow',()=>{void refreshPortal()});window.addEventListener('resize',()=>{if(drag){drag=null;render();hud()}});if(cloud)window.addEventListener('online',()=>cloud.sync(true));if(cloud){resumeSolo=document.createElement('button');resumeSolo.type='button';resumeSolo.textContent='ソロプレイをつづける';resumeSolo.hidden=true;resumeSolo.onclick=()=>void resumeSavedSolo();$('endless').after(resumeSolo);window.addEventListener('pagehide',saveSolo)}home();void refreshPortal();if(new URLSearchParams(location.search).has('room'))showOnlineEntry();
})(E,A);
