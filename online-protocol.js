export const O=(function onlineProtocol(){
 const validCode=x=>/^[A-Z2-9]{8}$/.test(x);
 const cleanName=x=>String(x||'').trim().slice(0,20)||'にゃんこ';
 const validBoard=a=>Array.isArray(a)&&a.length===63&&a.every(t=>Number.isInteger(t)&&t>=0&&t<=8);
 const validEvent=e=>e&&Number.isInteger(e.n)&&e.n>=1&&e.n<=8;
 const result=(me,other)=>{
  if(!me?.done||!other?.done)return null;
  if(me.reason==='disconnect'||other.reason==='disconnect')return 'unconfirmed';
  if(me.reason==='stuck'&&other.reason==='stuck')return me.at<other.at?'lose':me.at>other.at?'win':'draw';
  if(me.reason==='stuck'||me.reason==='quit')return 'lose';
  if(other.reason==='stuck'||other.reason==='quit')return 'win';
  return me.score>other.score?'win':me.score<other.score?'lose':'draw';
 };
 function seenAttack(seen,id,event){if(seen.has(id)||!validEvent(event))return 0;seen.add(id);return event.n}
 return {validCode,cleanName,validBoard,validEvent,result,seenAttack}
})();
