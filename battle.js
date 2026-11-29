export function battleRules(E){
 const {P,B,G,N,W}=E;
 const difficulty={easy:{delay:1650,skill:.25},normal:{delay:1050,skill:.65},hard:{delay:550,skill:1}};
 const score=(a,ids,m=1)=>[...ids].reduce((n,i)=>n+(a[i]===B?0:a[i]===G?100:10),0)*m;
 function attack(a,ids,combo=1,power=0){
  const cats=[...ids].filter(i=>a[i]>=0&&a[i]!==B&&a[i]!==P).length;
  if(!cats)return 0;
  return Math.min(8,Math.floor(cats/3)+Math.max(0,combo-1)+(power>0?power-1:0));
 }
 function cancel(queue,n){while(n>0&&queue.length){const k=Math.min(n,queue[0].n);queue[0].n-=k;n-=k;if(!queue[0].n)queue.shift()}return n}
 const pending=q=>q.reduce((n,x)=>n+x.n,0);
 function due(q,now){return q.reduce((n,x)=>n+(x.at<=now?x.n:0),0)}
 function consume(q,n,now){for(let i=0;i<q.length&&n>0;){if(q[i].at>now){i++;continue}let k=Math.min(n,q[i].n);q[i].n-=k;n-=k;if(!q[i].n)q.splice(i,1);else i++}}
 function land(a,n,rng=Math.random){let ids=[];for(let k=0;k<n;k++){let choices=a.map((t,i)=>t>=0&&t<6?i:-1).filter(i=>i>=0);if(!choices.length)break;let top=choices.filter(i=>i<3*W);if(top.length)choices=top;let i=choices[Math.floor(rng()*choices.length)];a[i]=B;ids.push(i)}return ids}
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
  if(s.shakes>0&&a.filter(t=>t===B).length>=19&&rng()<.12)return {type:'shake'};
  choices.sort((a,b)=>b.value-a.value);
  return rng()<cfg.skill?choices[0]:choices[Math.floor(rng()*Math.min(choices.length,12))];
 }
 function winner(a,b,reason){return reason==='player-stuck'?'lose':reason==='cpu-stuck'?'win':a>b?'win':a<b?'lose':'draw'}
 return {difficulty,score,attack,cancel,pending,due,consume,land,advance,cpu,winner}
}
