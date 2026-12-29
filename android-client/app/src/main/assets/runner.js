// Also loaded by the Node integration test. Allocate one worker per run.
if(typeof module==='undefined')importScripts('modules.js');
const validateModules=typeof module==='undefined'?checkedModules:require('./modules.js').checkedModules;
async function loadWheels(py,job,modules){
  if(job.packages===undefined)return;
  const names=checkedPackages(job.packages,modules);
  for(const name of names){
    const spec=bundledPackages[name];
    const file=`${name}-${spec.version}-py3-none-any.whl`;
    const response=await fetch(file);
    if(!response.ok)throw Error(`未找到离线包 ${name}`);
    const bytes=new Uint8Array(await response.arrayBuffer());
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==spec.sha256)throw Error(`离线包校验失败：${name}`);
    py.FS.writeFile('/tmp/'+file,bytes);
    py.runPython(`import sys; sys.path.append('/tmp/${file}')`);
  }
}
async function execute(py, job, emit) {
  py.setStdout({batched: text => emit({line: text})});
  py.setStderr({batched: text => emit({line: text, error: true})});
  py.setStdin({error: true});
  const root = '/home/pyodide';
  py.FS.chdir(root);
  const modules=validateModules(job.modules);
  await loadWheels(py,job,modules);
  if(typeof job.publicData==='string')py.FS.writeFile('public_data.json',job.publicData,{encoding:'utf8'});
  if(modules.length)py.FS.mkdir('local_modules');
  for(const item of modules)py.FS.writeFile('local_modules/'+item.name,item.source,{encoding:'utf8'});
  py.FS.writeFile('task.py', job.source, {encoding:'utf8'});
  py.globals.set('_args', JSON.stringify(job.args));
  try {
    await py.runPythonAsync(`
import sys, json, runpy
import os
if os.path.isdir('local_modules'):
    sys.path.append(os.path.abspath('local_modules'))
sys.argv = ['task.py', *json.loads(_args)]
try:
    runpy.run_path('task.py', run_name='__main__')
except SystemExit as exc:
    if exc.code not in (0, None):
        raise RuntimeError('退出码: ' + str(exc.code)) from None
finally:
    sys.stdout.flush()
    sys.stderr.flush()
`);
  } finally { py.globals.delete('_args'); }
}
if (typeof module !== 'undefined') module.exports = {execute};
else self.onmessage = async ({data}) => {
  self.onmessage = null;
  const send = self.postMessage.bind(self);
  let count = 0, size = 0;
  try {
    importScripts('python/pyodide.js');
    const py = await loadPyodide({indexURL:new URL('python/', self.location.href).href});
    send({ready:true});
    await execute(py, data, msg => {
      const text = msg.line;
      if (text.startsWith('@swb:') && text.length < 4096) {
        try {
          const event = JSON.parse(text.slice(5));
          if (event?.type === 'progress' && Number.isFinite(event.value)) {
            if (++count < 5000) send({progress:event.value});
            return;
          }
          if (['image','qrcode'].includes(event?.type) && typeof event.path === 'string' && /\.png$/i.test(event.path)) {
            const path = py.FS.lookupPath(event.path, {follow:true}).path;
            if (path.startsWith('/home/pyodide/') && py.FS.stat(path).size <= 1048576 && ++count < 100) {
              send({png:py.FS.readFile(path)}); return;
            }
          }
        } catch { /* Unrecognized output remains ordinary text. */ }
      }
      if (++count <= 5000 && size < 131072) {
        msg.line = text.slice(0, 131072 - size); size += msg.line.length;
        send(msg);
      } else if (size !== -1) { send({line:'[已达到输出上限]'}); size = -1; count = 6000; }
    });
    send({done:true});
  } catch (e) { send({failed:String(e).slice(-8000)}); }
};
