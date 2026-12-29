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
function message(text=''){ $('alert').hidden=!text; $('alert').textContent=text; }
function confirmAction(text,yes) {
  const box=$('dialog'); $('question').textContent=text; box.returnValue='no';
  box.onclose=()=>{ if(box.returnValue==='yes') yes(); }; box.showModal();
}
function row(name,detail,click) {
  const btn=document.createElement('button'), title=document.createElement('span'), note=document.createElement('small'), mark=document.createElement('b');
  btn.className='row'; title.textContent=name; note.textContent=detail; title.append(note); mark.textContent='›';btn.append(title,mark);btn.onclick=click;return btn;
}
function renderList(){
  const rows=model.tasks.filter(t=>t.name.toLowerCase().includes($('filter').value.trim().toLowerCase()));
  $('count').textContent=model.tasks.length;
  $('tasks').replaceChildren(...rows.map(t=>row(t.name,active===t.id?'运行中':'Python · '+t.source.split('\n').length+' 行',()=>openTask(t))));
  if(!rows.length) $('tasks').textContent='没有匹配的任务';
}
function show(next){
  page=next;message();document.querySelectorAll('main>section').forEach(el=>el.hidden=el.id!==page);
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===page||(['run','editor'].includes(page)&&b.dataset.page==='library')));
  if(page==='library') renderList();
  if(page==='history') {
    $('records').replaceChildren(...model.history.map(h=>row(h.name,`${h.status} · ${h.time} · ${h.ms} ms`,()=>{
      const t=model.tasks.find(t=>t.id===h.id); if(t) openTask(t); else message('原任务已删除');
    })));
    if(!model.history.length) $('records').textContent='暂无运行记录';
  }
  window.scrollTo(0,0);
}
function leave(fn) {
  if (page==='editor' && (current.name!==$('name').value || current.source!==$('code').value)) confirmAction('放弃未保存的修改？',fn);
  else fn();
}
window.goBack=()=>{
  if ($('dialog').open) {$('dialog').close('no');return true;}
  if(page==='library') return false;
  leave(()=>show('library'));return true;
};
function reset(){buffer='';$('out').textContent='等待输出…';$('image').hidden=true;$('image').removeAttribute('src');$('progress').hidden=true;$('state').textContent='就绪';}
function openTask(t){
  if(worker && t.id!==active){message('请先停止正在运行的任务');return;}
  if(current?.id!==t.id){reset();$('args').value='';}
  current=t;$('title').textContent=t.name;show('run');
}
function edit(t) {
  if(worker){message('请先停止正在运行的任务');return;}
  reset();$('args').value='';current=t;$('name').value=t.name;$('code').value=t.source;
  $('remove').hidden=!model.tasks.some(x=>x.id===t.id);$('editHeading').textContent=$('remove').hidden?'新建任务':'编辑任务';show('editor');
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
  buffer=(buffer+line+'\n').slice(-65536);
  if(!frame) frame=requestAnimationFrame(()=>{frame=0;$('out').textContent=buffer||'无文本输出';$('out').scrollTop=$('out').scrollHeight;});
}
function finish(status){
  if(!worker)return;worker.terminate();worker=null;clearTimeout(timer);active=null;
  $('start').disabled=$('args').disabled=$('edit').disabled=false;$('stop').disabled=true;$('state').textContent=status;
  if(!buffer)$('out').textContent='无文本输出';
  if(model.remember)persist({history:[{id:current.id,name:current.name,status,ms:Date.now()-started,time:new Date().toLocaleString()},...model.history].slice(0,30)});
  if(page==='history'||page==='library')show(page);
}
$('start').onclick=()=>{
  if(worker)return;
  let args;try {args=argv($('args').value);worker=new Worker('runner.js');} catch(e){message(e.message);return;}
  const instance=worker;message();reset();active=current.id;started=Date.now();
  $('start').disabled=$('edit').disabled=$('args').disabled=true;$('stop').disabled=false;$('state').textContent='加载 Python…';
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
  worker.postMessage({source:current.source,args});
};
$('stop').onclick=()=>finish('已停止');
$('back').onclick=()=>show('library');$('edit').onclick=()=>edit(current);
$('create').onclick=()=>edit({id:crypto.randomUUID(),name:'',source:''});
$('cancel').onclick=()=>window.goBack();$('filter').oninput=renderList;
$('remove').onclick=()=>confirmAction('删除此任务的本地副本？',()=>{if(persist({tasks:model.tasks.filter(t=>t.id!==current.id)}))show('library');});
$('save').onclick=()=>{
  const t={id:current.id,name:$('name').value.trim(),source:$('code').value};
  if(!t.name||!t.source.trim()||new Blob([t.source]).size>524288){message('请填写名称和源码，脚本上限 512 KB。');return;}
  if(persist({tasks:[t,...model.tasks.filter(x=>x.id!==t.id)]})){$('filter').value='';openTask(t);}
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
$('sample').onclick=()=>edit(sample());
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>leave(()=>show(b.dataset.page)));
persist({});show('library');
