'use strict';
const $ = id => document.getElementById(id);
const sample = () => ({id:crypto.randomUUID(), name:'你好，Python', source:`import argparse
import json

parser = argparse.ArgumentParser()
parser.add_argument('--name', default='工作台')
args = parser.parse_args()
print('你好，' + args.name + '！')
for step in (20, 60, 100):
    print('@swb:' + json.dumps({'type':'progress','value':step}))
print('离线运行成功')
`});
const model = JSON.parse(localStorage.getItem('workbench.v1') || 'null') || {tasks:[sample()],history:[],limit:120,remember:true};
let current, page, worker, timer, started, active, buffer = '', frame;
function persist(patch) {
  const next = {...model,...patch};
  try {localStorage.setItem('workbench.v1',JSON.stringify(next)); Object.assign(model,next); return true;}
  catch {message('本地空间不足，保存失败。请先精简脚本。'); return false;}
}
function message(text=''){ $('alert').hidden=!text; $('alert').textContent=text;if(text)$('alert').scrollIntoView({block:'nearest'}); }
function confirmAction(text,yes) {
  const box=$('dialog'); $('question').textContent=text; box.returnValue='no';
  box.onclose=()=>{ if(box.returnValue==='yes') yes(); }; box.showModal();
}
const scheme = matchMedia('(prefers-color-scheme: dark)');
function appearance() {
  const option=model.appearance || 'auto';
  const dark=option==='dark' || (option==='auto' && scheme.matches);
  document.documentElement.classList.toggle('dark',dark);
  $('appearance').value=option;
  $('theme').replaceChildren(glyph(dark?'sun':'moon'));
  $('theme').setAttribute('aria-label',dark?'切换到浅色':'切换到深色');
}
scheme.addEventListener('change',appearance);
$('theme').onclick=()=>{persist({appearance:document.documentElement.classList.contains('dark')?'light':'dark'});appearance();};
$('appearance').onchange=()=>{persist({appearance:$('appearance').value});appearance();};
appearance();
let originPage='library', editFrom='library', tick;
const lines=t=>t.source.trimEnd().split('\n').length;
function element(tag,cls,text){
  const el=document.createElement(tag);el.className=cls;
  if(text!==undefined)el.textContent=text;
  return el;
}
function empty(id,icon,label){
  const box=element('div','empty',label);box.prepend(glyph(icon));$(id).replaceChildren(box);
}
function row(name,detail,click,icon='file',tone='fileicon') {
  const btn=element('button','row'), title=element('span','desc',name),badge=element('span',tone);
  badge.append(glyph(icon));title.append(element('small','',detail));btn.append(badge,title,glyph('right'));btn.onclick=click;return btn;
}
let pinnedOnly=false;
function renderList(){
  const q=$('filter').value.trim().toLowerCase();
  const rows=model.tasks.filter(t=>(!pinnedOnly||t.pin)&&t.name.toLowerCase().includes(q))
    .sort((a,b)=>Number(!!b.pin)-Number(!!a.pin));
  $('count').textContent=rows.length;
  $('search').hidden=!$('filter').value;
  $('favorites').setAttribute('aria-pressed',String(pinnedOnly));
  $('templates').hidden=!!q||pinnedOnly;
  $('live').hidden=!worker;
  $('tasks').replaceChildren(...rows.map(t=>{
    const box=element('div','task'), pin=element('button','icon pin');
    const recent=model.history.find(h=>h.id===t.id);
    const detail=`Python · ${lines(t)} 行`;
    const entry=row(t.name,detail,()=>openTask(t));
    entry.lastChild.remove();
    const status=active===t.id?'运行中':recent?.status;
    if(status){
      const tag=element('span','result',status);
      if(status==='失败'||status==='已超时')tag.classList.add('fail');
      entry.querySelector('small').append(' · ',tag);
    }
    pin.setAttribute('aria-label',(t.pin?'取消置顶 ':'置顶 ')+t.name);pin.setAttribute('aria-pressed',String(!!t.pin));pin.append(glyph('star'));
    pin.onclick=()=>{
      if(persist({tasks:model.tasks.map(item=>item.id===t.id?{...item,pin:!item.pin}:item)})){
        renderList();
        const target=Array.from($('tasks').children).find(el=>el.dataset.key===t.id);
        (target?.querySelector('.pin')||$('favorites')).focus({preventScroll:true});
      }
    };
    const quick=element('button','icon quick');
    quick.setAttribute('aria-label','无参数运行 '+t.name);
    quick.append(glyph('play'));
    quick.disabled=!!worker;
    quick.onclick=()=>{
      if(worker)return;
      openTask(t);
      $('args').value='';
      $('start').click();
    };
    box.dataset.key=t.id;
    box.append(entry,pin,quick);return box;
  }));
  if(!rows.length)empty('tasks',q?'search':pinnedOnly?'star':'file',
    q?'没有匹配的脚本':pinnedOnly?'还没有置顶脚本，点星标即可置顶。':'新建脚本或从下方模板开始');
}
$('search').onclick=()=>{$('filter').value='';$('filter').focus();renderList();};
$('favorites').onclick=()=>{pinnedOnly=!pinnedOnly;renderList();};
$('live').onclick=()=>{if(worker)openTask(current);};
let listScroll=0;
function show(next){
  if(page==='library'&&next!=='library')listScroll=window.scrollY;
  page=next;message();document.querySelectorAll('main>section').forEach(el=>el.hidden=el.id!==page);
  const detail=page==='editor'||page==='run';
  $('brand').hidden=detail;document.querySelector('nav').hidden=detail;
  document.querySelectorAll('nav button').forEach(b=>{
    const selected=b.dataset.page===(detail?'library':page);
    b.classList.toggle('active',selected);
    if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  if(page==='library')renderList();
  if(page==='history'){
    window.refreshScheduledJob?.();
    $('clear').disabled=!model.history.length;
    $('records').replaceChildren(...model.history.map(h=>{
      const ok=h.status==='已完成', stopped=h.status==='已停止';
      return row(h.name,`${h.status} · ${h.ms} ms · ${h.time}`,()=>{
        const t=model.tasks.find(t=>t.id===h.id);if(t)openTask(t);else message('原任务已删除');
      },ok?'check':stopped?'stop':'close','status'+(ok?'':stopped?' neutral':' fail'));
    }));
    if(!model.history.length)empty('records','history',model.remember?'运行一次脚本后，这里会显示状态和耗时。':'已关闭记录保存，可在设置中开启。');
  }
  window.scrollTo(0,page==='library'?listScroll:0);
}
function leave(fn) {
  if (page==='editor' && (draft.name!==$('name').value || draft.source!==$('code').value || JSON.stringify(draft.modules||[])!==JSON.stringify(editModules) || JSON.stringify(draft.packages||[])!==JSON.stringify(selectedPackages()))) confirmAction('放弃未保存的修改？',fn);
  else fn();
}
window.goBack=()=>{
  if(pendingFeed){cancelFeed();return true;}
  if ($('preview').open) {$('preview').close();return true;}
  if ($('dialog').open) {$('dialog').close('no');return true;}
  if(page==='library') {
    if(!$('filter').value&&!pinnedOnly)return false;
    $('filter').value='';pinnedOnly=false;renderList();return true;
  }
  leave(()=>show(page==='editor'?editFrom:page==='run'?originPage:'library'));return true;
};
function reset(){cancelAnimationFrame(frame);frame=0;$('elapsed').textContent='尚未运行';$('copy').disabled=true;$('state').dataset.phase='';buffer='';$('out').textContent='等待输出…';$('image').hidden=true;$('image').removeAttribute('src');$('progress').hidden=true;$('state').textContent='就绪';}
function openTask(t){
  resetFeed();
  $('jobBox').open=false;$('jobDelay').value='0';window.refreshScheduledJob?.();
  if(worker && t.id!==active){message('请先停止正在运行的任务');return;}
  if(current?.id!==t.id){reset();$('args').value='';}
  if(page!=='editor')originPage=page;
  const count=t.modules?.length||0;
  $('meta').textContent=`Python · ${lines(t)} 行 · 时限 ${model.limit} 秒`+(count?` · ${count} 个模块`:'')+(t.packages?.length?' · '+t.packages.join('、'):'');
  current=t;$('title').textContent=t.name;show('run');
}
let draft,editModules;
function selectedPackages(){
  return Array.from($('packageList').querySelectorAll('input:checked'),box=>box.value).sort();
}
function showPackages(names=[]){
  $('packages').open=!!names.length;
  $('packageCount').textContent=names.length;
  $('packageList').replaceChildren(...Object.entries(bundledPackages).map(([name,spec])=>{
    const label=element('label','');
    const desc=element('span','',name+' '+spec.version);
    desc.append(element('small','',spec.label));
    const box=element('input','');
    box.type='checkbox';box.setAttribute('role','switch');box.value=name;box.checked=names.includes(name);
    box.onchange=()=>{$('packageCount').textContent=selectedPackages().length;};
    label.append(desc,box);
    return label;
  }));
}
function showModules(){
  $('moduleError').hidden=true;
  $('moduleCount').textContent=editModules.length;
  $('moduleList').replaceChildren(...editModules.map((item,i)=>{
    const row=element('div','module');
    const view=element('details','');
    const title=element('summary','',item.name);
    title.append(glyph('down'));
    view.append(title,element('pre','',item.source));
    const remove=element('button','danger','移除');
    remove.setAttribute('aria-label','移除 '+item.name);
    remove.onclick=()=>{editModules.splice(i,1);showModules();};
    row.append(view,remove);
    return row;
  }));
}
$('addModule').onclick=()=>$('moduleFile').click();
$('moduleFile').onchange=async()=>{
  const file=$('moduleFile').files[0], target=editModules;
  $('moduleFile').value='';
  if(!file)return;
  try{
    if(file.size>262144)throw Error('单个模块上限 256 KiB。');
    const source=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    if(page!=='editor'||editModules!==target)return;
    editModules=checkedModules([...target,{name:file.name,source}]);
    showModules();
    $('moduleList').lastElementChild.firstElementChild.open=true;
  }catch(err){
    if(page!=='editor'||editModules!==target)return;
    $('moduleError').textContent=err instanceof TypeError?'请使用 UTF-8 编码的 Python 模块。':err.message;
    $('moduleError').hidden=false;
  }
};
function edit(t) {
  if(worker){message('请先停止正在运行的任务');return;}
  editFrom=page;draft=t;$('name').value=t.name;$('code').value=t.source;
  editModules=[...(t.modules||[])];
  showPackages(t.packages);
  $('dependencies').open=!!editModules.length;showModules();
  $('remove').hidden=!model.tasks.some(x=>x.id===t.id);
  $('editHeading').textContent=$('remove').hidden?'新建脚本':'编辑脚本';
  show('editor');code.setSelectionRange(0,0);code.scrollTop=code.scrollLeft=0;updateCode();
}
function argv(str){
  const args=[];let token='',quote='',has=false;
  for(let i=0;i<str.length;i++){
    const c=str[i];
    if(!quote && /\s/.test(c)){if(has)args.push(token);token='';has=false;continue;}
    has=true;
    if(c==='\\' && ['"',"'",'\\'].includes(str[i+1])) token+=str[++i];
    else if(quote===c) quote='';else if(!quote && (c==='"'||c==="'"))quote=c;else token+=c;
  }
  if(quote)throw Error('请补全参数中的引号');if(has)args.push(token);return args;
}
function append(line){
  $('copy').disabled=false;
  buffer=(buffer+line+'\n').slice(-65536);
  if(!frame) frame=requestAnimationFrame(()=>{frame=0;$('out').textContent=buffer||'无文本输出';$('out').scrollTop=$('out').scrollHeight;});
}
function finish(status){
  if(!worker)return;worker.terminate();worker=null;clearTimeout(timer);active=null;
  $('start').disabled=$('args').disabled=$('edit').disabled=false;$('stop').disabled=true;$('state').textContent=status;
  running(false);$('state').dataset.phase=status==='已完成'?'done':status==='已停止'?'':'fail';
  if(!buffer)$('out').textContent='无文本输出';
  if(model.remember)persist({history:[{id:current.id,name:current.name,status,ms:Date.now()-started,time:new Date().toLocaleString()},...model.history].slice(0,30)});
  if(page==='history')show(page);
  if(page==='library')renderList();
}
let pendingFeed=null;
function resetFeed(){
  $('feed').value='';$('feedLabel').textContent='离线';$('feedBox').open=false;
}
$('feed').onchange=()=>{
  $('feedLabel').textContent=({rates:'美元汇率',countries:'国家列表'})[$('feed').value]||'离线';
};
function cancelFeed(){
  if(pendingFeed)pendingFeed.cancelled=true;
  pendingFeed=null;
  $('start').disabled=$('args').disabled=$('edit').disabled=$('feed').disabled=false;
  $('state').textContent='就绪';$('state').dataset.phase='';resetFeed();
}
let waitingReply=false;
function receiveFeed(result){
  waitingReply=false;
  const request=pendingFeed;
  if(!request)return;
  const {args,key,id}=request;
  cancelFeed();
  if(page!=='run'||current.id!==id||result==='cancel')return;
  try{
    if(!result.startsWith('ok:'))throw Error();
    const data=JSON.parse(result.slice(3));
    if(key==='rates'?data?.base!=='USD'||!data.rates||typeof data.rates!=='object':!Array.isArray(data))throw Error();
    startWorker(args,JSON.stringify(data));
  }catch{message('未能读取公开数据，脚本未运行。请检查网络后重试。');}
}
$('start').onclick=()=>{
  if(worker||pendingFeed)return;
  let args;
  try{args=argv($('args').value);}catch(e){message(e.message);return;}
  const key=$('feed').value;
  if(!key){startWorker(args);return;}
  if(waitingReply){message('上一次请求尚未结束，请稍后再试。');return;}
  message();reset();
  pendingFeed={key,args,id:current.id};waitingReply=true;
  $('start').disabled=$('edit').disabled=$('args').disabled=$('feed').disabled=true;
  $('state').dataset.phase='busy';$('state').textContent='等待读取…';
  $('feedBox').open=false;
  try{window.requestPublicFeed(key);}catch(e){waitingReply=false;cancelFeed();message(e.message);}
};
function startWorker(args,publicData){
  if(worker)return;
  try {worker=new Worker('runner.js');} catch(e){message(e.message);return;}
  const instance=worker;message();reset();active=current.id;started=Date.now();
  $('start').disabled=$('edit').disabled=$('args').disabled=true;$('stop').disabled=false;$('state').textContent='加载 Python…';
  running(true);
  timer=setTimeout(()=>finish('已超时'),model.limit*1000);
  worker.onerror=e=>{if(worker===instance){append(e.message||'运行环境加载失败，请更新 Android System WebView');finish('失败');}};
  worker.onmessage=({data:d})=>{
    if(worker!==instance||!d)return;
    if(d.ready)$('state').textContent='运行中';
    if(typeof d.line==='string')append(d.line);
    if(Number.isFinite(d.progress)){$('progress').hidden=false;$('progress').value=Math.max(0,Math.min(d.progress,100));}
    if(d.png instanceof Uint8Array && d.png.length<=1048576){
      let raw='';for(let i=0;i<d.png.length;i+=8192)raw+=String.fromCharCode(...d.png.subarray(i,i+8192));
      $('image').src='data:image/png;base64,'+btoa(raw);$('image').hidden=false;
    }
    if(d.failed){append(String(d.failed));finish('失败');}else if(d.done)finish('已完成');
  };
  worker.postMessage({source:current.source,args,modules:current.modules,packages:current.packages,publicData});
}
$('stop').onclick=()=>finish('已停止');
$('back').onclick=()=>{if(pendingFeed)cancelFeed();show(originPage);};$('edit').onclick=()=>edit(current);
$('create').onclick=()=>edit({id:crypto.randomUUID(),name:'',source:''});
$('cancel').onclick=()=>window.goBack();$('filter').oninput=renderList;
$('remove').onclick=()=>{
  if(window.hasScheduledCopy?.(draft.id)){message('请先在运行记录中取消此脚本的后台任务。');return;}
  confirmAction('删除此任务的本地副本？',()=>{if(persist({tasks:model.tasks.filter(t=>t.id!==draft.id)}))show('library');});
};
$('save').onclick=()=>{
  const t={id:draft.id,pin:!!draft.pin,name:$('name').value.trim(),source:$('code').value};
  if(editModules.length)t.modules=editModules;
  const packages=selectedPackages();
  try{if(packages.length)t.packages=checkedPackages(packages,editModules);}
  catch(err){message(err.message);return;}
  if(!t.name||!t.source.trim()||new Blob([t.source]).size>524288){message('请填写名称和源码，脚本上限 512 KB。');return;}
  if(persist({tasks:[t,...model.tasks.filter(x=>x.id!==t.id)]})){
    $('filter').value='';pinnedOnly=false;listScroll=0;
    if(editFrom!=='run')originPage=editFrom;
    reset();openTask(t);
  }
};
$('import').onclick=()=>{if(worker)message('请先停止正在运行的任务');else $('file').click();};
$('file').onchange=async()=>{
  const f=$('file').files[0];$('file').value='';if(!f)return;
  if(!/\.py$/i.test(f.name)||f.size>524288){message('请选择 512 KB 以内的 .py 文件。');return;}
  try{const source=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());edit({id:crypto.randomUUID(),name:f.name.slice(0,-3),source});}
  catch{message('读取失败，请选择 UTF-8 脚本。');}
};
$('clear').onclick=()=>confirmAction('清空运行记录？',()=>{if(persist({history:[]}))show('history');});
$('limit').value=model.limit;$('limit').onchange=()=>persist({limit:Number($('limit').value)});
$('remember').checked=model.remember;$('remember').onchange=()=>persist({remember:$('remember').checked});
function running(busy){
  $('start').hidden=busy;$('stop').hidden=!busy;
  const elapsed=()=>$('elapsed').textContent=((Date.now()-started)/1000).toFixed(1)+' 秒';
  clearInterval(tick);elapsed();
  if(busy){$('state').dataset.phase='busy';tick=setInterval(elapsed,200);}
}
$('copy').onclick=async()=>{
  const button=$('copy');
  try {await navigator.clipboard.writeText(buffer);button.replaceChildren(glyph('check'),'已复制');}
  catch {const range=document.createRange();range.selectNodeContents($('out'));const selection=getSelection();selection.removeAllRanges();selection.addRange(range);button.replaceChildren(glyph('copy'),'已选中，请复制');}
  setTimeout(()=>button.replaceChildren(glyph('copy'),'复制输出'),1600);
};
const code=$('code');
function updateCode(){
  const n=code.value.split('\n').length;
  $('size').textContent=`${lines({source:code.value})} 行`;
  $('numbers').textContent=Array.from({length:Math.min(n,5000)},(_,i)=>i+1).join('\n');
  $('numbers').hidden=n>5000;
  highlightPython(code.value,$('syntax'));
  syncScroll();
}
function syncScroll(){
  $('numbers').scrollTop=$('syntax').scrollTop=code.scrollTop;
  $('syntax').scrollLeft=code.scrollLeft;
}
code.oninput=e=>{if(!e.isComposing)updateCode();};code.onscroll=syncScroll;
code.oncompositionstart=()=>{$('syntax').hidden=true;};
code.oncompositionend=updateCode;
function insert(left,right=''){
  const start=code.selectionStart,end=code.selectionEnd;
  const text=code.value.slice(start,end);
  code.focus();code.setRangeText(left+text+right,start,end);code.setSelectionRange(start+left.length,end+left.length);updateCode();
}
$('indent').onclick=()=>insert('    ');$('colon').onclick=()=>insert(':');
$('quotes').onclick=()=>insert("'","'");$('brackets').onclick=()=>insert('(',')');
$('square').onclick=()=>insert('[',']');
$('sample').onclick=()=>edit(sample());
$('textSample').onclick=()=>edit({id:crypto.randomUUID(),name:'文本统计',source:`text = """第一行
第二行"""
print('字符数：', len(text))
print('行数：', len(text.splitlines()))
`});
$('jsonSample').onclick=()=>edit({id:crypto.randomUUID(),name:'JSON 格式化',source:`import json

text = '{"name":"工作台","local":true}'
data = json.loads(text)
print(json.dumps(data, indent=2,
    ensure_ascii=False, sort_keys=True))
`});
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>leave(()=>show(b.dataset.page)));
persist({});show('library');
