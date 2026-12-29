'use strict';
(() => {
  const format='script-workbench', maxBytes=16*1024*1024;
  let port, jobPort, noticeTimer, plan;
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
    jobPort=event.ports[1];
    if(jobPort){
      jobPort.onmessage=({data})=>{
        if(typeof data==='string'&&data.startsWith('job:'))applyJobStatus(data.slice(4));
      };
      refreshJobStatus();
    }
    port.onmessage=({data})=>{
      if(typeof data==='string'&&data.startsWith('feed:')){
        receiveFeed(data.slice(5));return;
      }
      busy(false);
      if(data==='saved')notice('文件已保存');
      else if(data!=='cancel')notice('导出失败，请检查目标目录和可用空间');
    };
  });
  let scheduledId='',jobBusy=false;
  function refreshJobStatus(){jobPort?.postMessage('job:status');}
  function applyJobStatus(reply){
    if(reply==='error'){notice('安排失败，请刷新状态后检查是否已有任务或存储不足');refreshJobStatus();return;}
    const {name,state,earliest,id,busy}=JSON.parse(reply);
    scheduledId=id;jobBusy=!!busy;
    const when=state==='等待执行'?' · 最早 '+new Date(earliest).toLocaleString():'';
    const text=state?`${name} · ${state}${when}`:'没有后台任务';
    $('jobStatus').textContent=$('jobResult').textContent=text;
    $('jobRecord').hidden=!state;
    $('jobBadge').textContent=busy?state:'仅一次';
    $('cancelJob').hidden=$('stopJob').hidden=!busy;
    $('scheduleJob').disabled=$('jobDelay').disabled=!!busy;
  }
  function sendJob(action){
    if(!jobPort){notice('后台任务接口不可用');return;}
    jobPort.postMessage('job:'+action);
  }
  $('scheduleJob').onclick=()=>{
    if(worker||pendingFeed||jobBusy){notice('请先结束当前任务');return;}
    if($('args').value.trim()||$('feed').value){notice('后台仅支持离线无参数脚本，请先清空参数并选择离线');return;}
    const {id,name,source,modules,packages}=current;
    sendJob(JSON.stringify({id,name,source,modules,packages,minutes:Number($('jobDelay').value)}));
  };
  $('cancelJob').onclick=$('stopJob').onclick=()=>sendJob('cancel');
  $('refreshJob').onclick=$('checkJob').onclick=refreshJobStatus;
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshJobStatus();});
  window.refreshScheduledJob=refreshJobStatus;
  window.hasScheduledCopy=id=>jobBusy&&scheduledId===id;
  window.requestPublicFeed=key=>{
    if(!port)throw Error('当前环境不支持读取公开数据');
    port.postMessage('feed:'+key);
  };
  function save(name,text){
    if(!port){notice('文件选择器不可用，请重新打开应用');return;}
    if(new Blob([text]).size>maxBytes){notice('备份超过 16 MB，请分开导出脚本');return;}
    busy(true);
    try {port.postMessage(JSON.stringify({name,text}));}
    catch {busy(false);notice('未能打开文件选择器');}
  }
  $('exportScript').onclick=()=>{
    const base=current.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100);
    if(current.modules?.length||current.packages?.length){
      confirmAction('单独导出只包含主脚本。要保留模块和依赖选择，请用设置中的导出备份。仍要继续？',()=>save(base+'.py',current.source));
    }else save(base+'.py',current.source);
  };
  $('backup').onclick=()=>{
    if(!model.tasks.length){notice('还没有可备份的脚本');return;}
    const tasks=model.tasks.map(({name,source,pin,modules,packages})=>({name,source,pin:!!pin,modules,packages}));
    const version=tasks.some(t=>t.packages?.length)?3:tasks.some(t=>t.modules?.length)?2:1;
    save('ScriptWorkbench-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify({format,version,tasks}));
  };

  function prepare(data){
    if(data?.format!==format||![1,2,3].includes(data.version)||!Array.isArray(data.tasks)||!data.tasks.length)throw Error();
    const names=new Map(), additions=[];
    let skipped=0, renamed=0;
    function index(name,source){
      if(!names.has(name))names.set(name,new Set());
      names.get(name).add(source);
    }
    const key=(source,modules=[],packages=[])=>JSON.stringify([source,modules.map(m=>[m.name,m.source]).sort(([a],[b])=>a<b?-1:a>b?1:0),packages]);
    for(const task of model.tasks)index(task.name,key(task.source,task.modules,task.packages));
    for(const item of data.tasks){
      const {name,source,pin}=item;
      if(typeof name!=='string'||!name.trim()||name.length>255||typeof source!=='string'||
          !source.trim()||new Blob([source]).size>524288||typeof pin!=='boolean')throw Error();
      if(data.version===1&&item.modules!==undefined)throw Error();
      const modules=checkedModules(item.modules);
      if(data.version<3&&item.packages!==undefined)throw Error();
      const packages=checkedPackages(item.packages,modules);
      const content=key(source,modules,packages);
      let candidate=name, suffix=1;
      while(names.has(candidate)&&!names.get(candidate).has(content)){
        candidate=`${name.slice(0,68)} (副本 ${suffix++})`;
      }
      if(names.has(candidate)){skipped++;continue;}
      if(candidate!==name)renamed++;
      index(candidate,content);
      const task={id:crypto.randomUUID(),name:candidate,source,pin};
      if(modules.length)task.modules=modules;
      if(packages.length)task.packages=packages;
      additions.push(task);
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
      $('names').replaceChildren(...additions.slice(0,50).map(t=>element('li','',t.name+(t.modules?`（${t.modules.length} 个模块）`:'')+(t.packages?' · '+t.packages.join('、'):''))));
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
