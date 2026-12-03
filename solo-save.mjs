// Solo checkpoint: only settled boards, never animation frames or online rooms.
export function normalizeSoloSave(v){
 if(v===null)return null;
 const n=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
 const s=v?.state;
 if(!v||!['endless','timed'].includes(v.mode)||typeof v.resultId!=='string'||!/^[A-Za-z0-9_-]{8,100}$/.test(v.resultId)||!s||!Array.isArray(s.board)||s.board.length!==63||!s.board.every(x=>n(x,0,8))||!n(s.score,0,1000000000)||!n(s.turn,0,100000000)||s.level!==1+Math.floor(s.turn/15)||!n(s.shakes,0,3)||!['nextP','nextB','nextG'].every(k=>n(s[k],0,100000020))||!n(v.startBest,0,1000000000)||!n(v.deadline,0,Number.MAX_SAFE_INTEGER)||(v.mode==='timed'?v.deadline===0:v.deadline!==0))throw Error('INVALID_SOLO_SAVE');
 return {mode:v.mode,resultId:v.resultId,startBest:v.startBest,deadline:v.deadline,state:{board:s.board.slice(),score:s.score,turn:s.turn,level:s.level,nextP:s.nextP,nextB:s.nextB,nextG:s.nextG,shakes:s.shakes}};
}
