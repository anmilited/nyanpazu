export function battleRules(E){
 const {P,B,G,N,W}=E;
 const difficulty={easy:{label:'びぎにゃー',delay:2400,skill:.12,animation:1.2},normal:{label:'ふつう',delay:1050,skill:.65,animation:1},hard:{label:'まおう',delay:350,skill:1,animation:.65}};
 const score=(a,ids,m=1)=>[...ids].reduce((n,i)=>n+(a[i]===B?0:a[i]===G?100:10),0)*m;
 function attack(a,ids,combo=1,power=0){
  const cats=[...ids].filter(i=>a[i]>=0&&a[i]!==B&&a[i]!==P).length;
  if(!cats)return 0;
  return Math.min(8,Math.floor(cats/3)+Math.max(0,combo-1)+(power>0?power-1:0));
 }
 function cancel(queue,n){while(n>0&&queue.length){const k=Math.min(n,queue[0].n);queue[0].n-=k;n-=k;if(!queue[0].n)queue.shift()}return n}
 const landingGrace=1000;
 const canLand=(now,next,grace)=>now>=next&&now>=grace;
 const pending=q=>q.reduce((n,x)=>n+x.n,0);
 function due(q,now){return q.reduce((n,x)=>n+(x.at<=now?x.n:0),0)}
 function consume(q,n,now){for(let i=0;i<q.length&&n>0;){if(q[i].at>now){i++;continue}let k=Math.min(n,q[i].n);q[i].n-=k;n-=k;if(!q[i].n)q.splice(i,1);else i++}}
 // A landed box must not trigger an involuntary match/animation on either board.
 function boxWouldMatch(a,i){const x=i%W,y=Math.floor(i/W),h=N/W;
  const count=(dx,dy)=>{let n=0,xx=x+dx,yy=y+dy;while(xx>=0&&xx<W&&yy>=0&&yy<h&&a[yy*W+xx]===B){n++;xx+=dx;yy+=dy}return n};
  return count(-1,0)+count(1,0)>=2||count(0,-1)+count(0,1)>=2;
 }
 function land(a,n,rng=Math.random,protectedIndex=-1){let ids=[];for(let k=0;k<n;k++){let choices=a.map((t,i)=>t>=0&&t<6&&i!==protectedIndex&&!boxWouldMatch(a,i)?i:-1).filter(i=>i>=0);if(!choices.length)break;let top=choices.filter(i=>i<3*W);if(top.length)choices=top;let i=choices[Math.floor(rng()*choices.length)];a[i]=B;ids.push(i)}return ids}
 function advance(s,rng=Math.random){s.turn++;s.level=1+Math.floor(s.turn/15);let events=[];if(s.turn>=s.nextP&&E.spawn(s.board,P,rng)){s.nextP=s.turn+6;events.push(P)}if(s.turn>=s.nextG&&E.spawn(s.board,G,rng)){s.nextG=s.turn+20;events.push(G)}return events}
 function cpu(s,level='normal',rng=Math.random){
  const a=s.board,choices=[],cfg=difficulty[level]||difficulty.normal;
  const rank=(b,ids)=>score(b,ids)+attack(b,ids)*12+[...ids].filter(i=>b[i]===B).length*22;
  for(let i=0;i<N;i++){
   if(a[i]===P){let z=E.blastArea(a,i);choices.push({type:'blast',i,value:rank(a,z.s)*(z.bombs.size>=2?1.4:.65)});continue}
   const targets=a[i]===G?Array.from({length:N},(_,j)=>j):[i+1,i+W];
   for(let j of targets){if(i===j||j>=N||a[i]===a[j]&&a[i]!==G)continue;let m=E.move(a,i,j,()=>.3);if(!m)continue;let ids=E.matches(m.board);choices.push({type:'move',i,j,value:rank(m.board,ids)+(m.gold? -15:0)})}
   // A paw can be moved by dragging a neighboring ordinary cat, as in solo.
  }
  if(!choices.length)return s.shakes>0?{type:'shake'}:null;
  if(level!=='hard'&&s.shakes>0&&a.filter(t=>t===B).length>=19&&rng()<.12)return {type:'shake'};
  choices.sort((a,b)=>b.value-a.value);
  if(level!=='hard')return rng()<cfg.skill?choices[0]:choices[Math.floor(rng()*(level==='easy'?choices.length:Math.min(choices.length,12)))];
  // Maou: Monte Carlo evaluation of plausible random refills, not actual future tiles.
  // Use a separate deterministic simulation RNG so prediction does not consume the real board RNG.
  const candidates=choices.slice(0,8);
  // Keep strong bomb combinations and golden swaps in consideration.
  for(const type of ['blast','move']){const c=choices.find(x=>x.type===type&&(type==='blast'||a[x.i]===G));if(c&&!candidates.includes(c))candidates.push(c)}
  let best=null,bestValue=-Infinity;
  for(const c of candidates){
   let total=0;
   for(let trial=0;trial<5;trial++){
    let seed=(0x9e3779b9+trial*7919)>>>0;
    const sim=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
    let b=a.slice(),ids,power=0,combo=1,value=0;
    if(c.type==='blast'){let z=E.blastArea(b,c.i);ids=z.s;power=Math.min(4,z.bombs.size)}
    else{let m=E.move(b,c.i,c.j,sim);if(!m)continue;b=m.board;ids=E.matches(b)}
    while(ids.size&&combo<=8){
     const boxes=[...ids].filter(i=>b[i]===B).length;
     value+=score(b,ids,power||combo)+attack(b,ids,combo,power)*30+boxes*32;
     for(const i of ids)b[i]=-1;
     E.refill(b,sim);ids=E.matches(b);power=0;combo++;
    }
    if(!E.hasMove(b)&&!b.includes(P))value-=150;
    // Reward preserving bombs and building a future multi-paw explosion.
    let future=0;
    for(let i=0;i<N;i++)if(b[i]===P){let z=E.blastArea(b,i);future=Math.max(future,z.bombs.size>=2?z.s.size*3+z.bombs.size*35:12)}
    total+=value+future-(c.type==='move'&&a[c.i]===G?20:0);
   }
   const value=total/5;
   if(value>bestValue){best=c;bestValue=value}
  }
  return best||choices[0];
 }
 function winner(a,b,reason){return reason==='player-stuck'?'lose':reason==='cpu-stuck'?'win':a>b?'win':a<b?'lose':'draw'}
 return {difficulty,score,attack,cancel,pending,due,consume,land,advance,cpu,winner,landingGrace,canLand}
}
