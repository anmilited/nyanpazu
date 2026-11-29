import { E } from '../engine.js';
import { battleRules } from '../battle.js';
const R=battleRules(E);let assertions=0;const check=(x,m)=>{if(!x)throw Error(m);assertions++};
let seed=123;const rng=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
const {B,P,G,N}=E;
let a=E.initial(rng);a[0]=B;a[1]=B;a[2]=B;
check(R.score(a,new Set([0,1,2]),4)===0,"box score");check(R.attack(a,new Set([0,1,2]),4,4)===0,"box attack");a[2]=G;check(R.score(a,new Set([0,1,2]),2)===200,"mixed score");
let q=[{n:3,at:100},{n:4,at:200}];check(R.cancel(q,5)===0&&R.pending(q)===2,"cancel");check(R.due(q,150)===0&&R.due(q,200)===2,"due");R.consume(q,1,200);check(R.pending(q)===1,"consume");check(R.winner(100,200,'cpu-stuck')==='win'&&R.winner(100,100,'time')==='draw',"winner");
for(let g=0;g<12;g++){let s=E.create(rng);for(let n=0;n<45;n++){const cmd=R.cpu(s,['easy','normal','hard'][g%3],rng);if(!cmd)break;if(cmd.type==='move'){let m=E.move(s.board,cmd.i,cmd.j,rng);check(!!m,"legal CPU move");s.board=m.board;R.advance(s,rng)}else if(cmd.type==='blast'){let z=E.blastArea(s.board,cmd.i);check(z.bombs.size>0,"legal bomb");for(let i of z.s)s.board[i]=-1;E.refill(s.board,rng)}else{let b=E.makeShake(s.board,rng);if(!b)break;s.shakes--;s.board=b}if(n%2===0)R.land(s.board,2,rng);let loops=0;while(E.matches(s.board).size){if(++loops>100)throw Error("cascade");let ids=E.matches(s.board);for(let i of ids)s.board[i]=-1;E.refill(s.board,rng)}check(s.board.length===N&&s.board.every(t=>t>=0&&t<=8),"board invariant")}}
check(R.difficulty.easy.label==='びぎにゃー'&&R.difficulty.hard.label==='まおう',"labels");
check(R.difficulty.hard.delay<R.difficulty.normal.delay&&R.difficulty.normal.delay<R.difficulty.easy.delay,"delays");
check(R.difficulty.hard.animation<R.difficulty.normal.animation,"animation");
for(let i=0;i<40;i++){let s=E.create(rng),before=s.board.join();let c=R.cpu(s,'hard',rng);check(s.board.join()===before,"simulation must not mutate board");check(c&&c.type==='move'&&!!E.move(s.board,c.i,c.j,rng),"maou legal move")}
check(R.landingGrace===1000,"input grace");
check(!R.canLand(999,1000,0)&&R.canLand(1000,1000,0),"landing cooldown");
check(!R.canLand(1100,1000,1200)&&R.canLand(1200,1000,1200),"gesture grace");
check(R.difficulty.hard.delay===350,"maou pace");
console.log('PASS: '+assertions+' battle assertions');
