import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sharedTests=function sharedTests(app,html,css,battle){
 let n=0;const check=(b,m)=>{if(!b)throw Error(m);n++};
 const fn=(a,b)=>app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
 const start=fn("function start(m,match=null)","function home()");
 const flight=fn("function flight(","function sendAttack(");
 const receive=fn("function receivePlayer(){","const cpuMs=");
 const send=fn("function sendAttack(","function receivePlayer(");
 const tick=fn("function battleTick()","function start(m,match=null)");
 for(const difficulty of ["easy","normal","hard"]){
   const flags={};const $=id=>({set hidden(v){flags[id]=v},get hidden(){return flags[id]}});
   const source=start.slice(start.indexOf("$('rival').hidden"),start.indexOf("if(battle()){cpu=E.create()"));
   Function("$","battle","difficulty","online",source)($,()=>true,difficulty,()=>false);
   check(flags.rival===false&&flags.attackLane===false&&flags.ownLabel===false,"shared visible "+difficulty);
   Function("$","battle","difficulty","online",source)($,()=>false,difficulty,()=>false);
   check(flags.rival===true&&flags.attackLane===true,"solo hidden "+difficulty);
 }
 check(!flight.includes("difficulty")&&flight.includes("fx.clientWidth")&&!flight.includes("getBoundingClientRect"),"lane geometry shared");
 check(!receive.includes("difficulty")&&!/\bbusy\s*=\s*true/.test(receive)&&receive.includes("if(!battle()||ended||busy||drag)"),"shared landing does not lock");
 check(receive.includes("laneNotice('player'")&&receive.includes("R.land(s.board,n,Math.random,selected)"),"landing preserves selection");
 check(send.includes("R.cancel(queues[from],n)")&&send.includes("flight(from,n)")&&!send.includes("difficulty"),"shared attack cancellation");
 check(tick.includes("receivePlayer()"),"shared battle tick");
 check(html.indexOf('id="attackLane"')<html.indexOf('id="stage"'),"lane above board");
 check(css.includes("contain:layout paint;overflow:hidden;height:43px"),"clipped attack lane");
 check(battle.includes("a[i]===B?0")&&battle.includes("a[i]!==B&&a[i]!==P"),"zero box points and attack");
 return n;
};
console.log('PASS: '+sharedTests(read('app.js'),read('index.html'),read('style.css'),read('battle.js'))+' shared battle assertions');
