'use strict';
(() => {
  const format='script-workbench', maxBytes=16*1024*1024;
  let port, noticeTimer, plan;
  function notice(text){
    clearTimeout(noticeTimer);
    $('notice').textContent=text;
    $('notice').hidden=false;
    noticeTimer=setTimeout(()=>$('notice').hidden=true,3200);
  }
  function busy(value){
    $('backup').disabled=$('exportScript').disabled=value;
  }
  window.addEventListener('message',event=>{
    if(event.data!=='workbench-export'||port||!event.ports[0]||event.source)return;
    port=event.ports[0];
    port.onmessage=({data})=>{
      busy(false);
      if(data==='saved')notice('文件已保存');
      else if(data!=='cancel')notice('导出失败，请检查目标目录和可用空间');
    };
  });
  function save(name,text){
    if(!port){notice('文件选择器不可用，请重新打开应用');return;}
    if(new Blob([text]).size>maxBytes){notice('备份超过 16 MB，请分开导出脚本');return;}
    busy(true);
    try {port.postMessage(JSON.stringify({name,text}));}
    catch {busy(false);notice('未能打开文件选择器');}
  }
  $('exportScript').onclick=()=>{
    const base=current.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100);
    save(base+'.py',current.source);
  };
  $('backup').onclick=()=>{
    if(!model.tasks.length){notice('还没有可备份的脚本');return;}
    const tasks=model.tasks.map(({name,source,pin})=>({name,source,pin:!!pin}));
    save('ScriptWorkbench-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify({format,version:1,tasks}));
  };

  function prepare(data){
    if(data?.format!==format||data.version!==1||!Array.isArray(data.tasks)||!data.tasks.length)throw Error();
    const names=new Map(), additions=[];
    let skipped=0, renamed=0;
    function index(name,source){
      if(!names.has(name))names.set(name,new Set());
      names.get(name).add(source);
    }
    for(const task of model.tasks)index(task.name,task.source);
    for(const item of data.tasks){
      const {name,source,pin}=item;
      if(typeof name!=='string'||!name.trim()||name.length>255||typeof source!=='string'||
          !source.trim()||new Blob([source]).size>524288||typeof pin!=='boolean')throw Error();
      let candidate=name, suffix=1;
      while(names.has(candidate)&&!names.get(candidate).has(source)){
        candidate=`${name.slice(0,68)} (副本 ${suffix++})`;
      }
      if(names.has(candidate)){skipped++;continue;}
      if(candidate!==name)renamed++;
      index(candidate,source);
      additions.push({id:crypto.randomUUID(),name:candidate,source,pin});
    }
    return {additions,skipped,renamed};
  }
  $('restore').onclick=()=>$('archive').click();
  $('archive').onchange=async()=>{
    const file=$('archive').files[0];
    $('archive').value='';
    if(!file)return;
    if(file.size>maxBytes){notice('请选择 16 MB 以内的备份');return;}
    $('restore').disabled=true;
    try {
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      if(page!=='prefs')return;
      plan=prepare(JSON.parse(raw));
      const {additions,skipped,renamed}=plan;
      $('summary').textContent=`新增 ${additions.length} 个，跳过重复 ${skipped} 个。同名另存 ${renamed} 个。`;
      $('names').replaceChildren(...additions.slice(0,50).map(t=>element('li','',t.name)));
      if(additions.length>50)$('names').append(element('li','','仅列出前 50 个脚本'));
      $('merge').disabled=!additions.length;
      $('preview').showModal();
    } catch {notice('备份无效或版本不支持，未更改脚本库');}
    finally {$('restore').disabled=false;}
  };
  $('dismiss').onclick=()=>$('preview').close();
  $('preview').onclose=()=>{plan=null;$('names').replaceChildren();};
  $('merge').onclick=()=>{
    if(!plan?.additions.length)return;
    const additions=plan.additions;
    $('preview').close();
    if(!persist({tasks:[...additions,...model.tasks]}))return;
    $('filter').value='';pinnedOnly=false;listScroll=0;
    show('library');notice(`已恢复 ${additions.length} 个脚本`);
  };
})();
