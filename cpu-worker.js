import { E } from './engine.js?v=1.1.2';
import { battleRules } from './battle.js?v=1.1.2';
const R=battleRules(E);
self.onmessage=({data})=>{const {id,state,level}=data;try{self.postMessage({id,cmd:R.cpu(state,level)})}catch(error){self.postMessage({id,error:String(error)})}};
