const p=new URLSearchParams(location.search);
if(p.has('watch')||p.has('host')){
 document.getElementById('playMain').hidden=true;
 document.getElementById('watchMain').hidden=false;
 import('./spectator.js?v=2.2.0').then(m=>m.startSpectator()).catch(()=>{document.getElementById('watchStatus').textContent='観戦モジュールを読み込めませんでした。'});
}else import('./app.js?v=cloud-beta1');
