'use strict';
// A dedicated page with no app storage, export channel or public feed handler.
window.addEventListener('message', event=>{
  const port=event.ports[0];
  if(!port||event.source)return;
  let worker,closed=false;
  function finish(state){
    if(closed)return;
    closed=true;
    worker?.terminate();
    port.postMessage(state);
  }
  try{
    const {source,modules,packages}=JSON.parse(event.data);
    if(typeof source!=='string'||!source.trim())throw Error();
    worker=new Worker('runner.js');
    worker.onerror=()=>finish('failed');
    worker.onmessage=({data})=>{
      if(data?.failed)finish('failed');
      else if(data?.done)finish('done');
    };
    worker.postMessage({source,modules,packages,args:[]});
  }catch{finish('failed');}
},{once:true});
