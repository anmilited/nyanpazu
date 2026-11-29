import { E } from '../engine.js';
import { battleRules } from '../battle.js';
import { readFileSync } from 'node:fs';
const R=battleRules(E);
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const src=app.slice(app.indexOf('function receivePlayer(){'),app.indexOf('\nconst cpuMs=',app.indexOf('function receivePlayer(){'))).trim();
const landingTests=function landingTests(E,R,receiveSource){
 let count=0;const assert=(x,m)=>{if(!x)throw Error(m);count++};const {B,P,G,N}=E;
 let seed=731;const rng=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 for(let t=0;t<120;t++){let a=E.initial(rng),p=Math.floor(rng()*N),before=a[p];for(let k=0;k<7;k++){let old=a.slice(),ids=R.land(a,6,rng,p);assert(new Set(ids).size===ids.length&&ids.length<=6,"batch size");assert(!E.matches(a).size,"no forced cascade");assert(a[p]===before,"selected cell protected");assert(a.every((x,i)=>ids.includes(i)?x===B&&old[i]<6:x===old[i]),"only affected cats replaced")}}
 let a=Array(N).fill(P);a[0]=B;a[1]=B;a[2]=0;assert(R.land(a,1,rng).length===0&&a[2]===0,"blocked placement stays pending");a[0]=P;assert(R.land(a,1,rng).length===1,"safe placement resumes");
 // Exercise the actual UI landing function with a minimal DOM and state fixture.
 const fixture=Function("R","E","source",`const {B,N}=E;const bg=Array(9).fill('bg'),arts=Array(9).fill('art');let ended=false,busy=false,drag=null,selected=-1,playerLandingAt=0,inputGraceAt=0;const queues={player:[{n:6,at:0}]},s={board:E.initial()},board={children:Array.from({length:N},()=>({classList:{add(){},remove(){}},style:{},setAttribute(){},offsetWidth:40}))};let finishCalls=0;const battle=()=>true,updateBattleHud=()=>{},banner=()=>{},laneNotice=()=>{},tone=()=>{},finish=()=>{finishCalls++};${receiveSource}
 return {run:receivePlayer,get busy(){return busy},get finishCalls(){return finishCalls},get remaining(){return R.pending(queues.player)},setDrag(x){drag=x},get nodes(){return board.children.slice()}}`)(R,E,receiveSource);
 const nodes=fixture.nodes;fixture.setDrag({});assert(!fixture.run()&&fixture.remaining===6,"drag defers landing");fixture.setDrag(null);assert(fixture.run(),"landing performed");assert(!fixture.busy,"landing never sets busy");assert(fixture.nodes.every((n,i)=>n===nodes[i]),"nodes retained");assert(fixture.finishCalls===1&&fixture.remaining===0,"queue consumed once");assert(!fixture.run(),"no repeated landing");
 return count;
};
console.log('PASS: '+landingTests(E,R,src)+' landing assertions');
