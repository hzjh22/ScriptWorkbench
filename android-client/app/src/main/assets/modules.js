'use strict';
// Only fixed, bundled wheels. Backup data cannot supply a URL or package path.
const bundledPackages=Object.freeze({
  segno:{version:'1.6.6',label:'二维码生成',sha256:'28c7d081ed0cf935e0411293a465efd4d500704072cdb039778a2ab8736190c7'},
  tabulate:{version:'0.9.0',label:'文本表格',sha256:'024ca478df22e9340661486f85298cff5f6dcdba14f3813e8830015b9ed1948f'}
});
function checkedPackages(names=[],modules=[]){
  if(!Array.isArray(names)||names.length>Object.keys(bundledPackages).length||new Set(names).size!==names.length)throw Error('无效的依赖列表');
  for(const name of names){
    if(typeof name!=='string'||!Object.prototype.hasOwnProperty.call(bundledPackages,name))throw Error('不支持的依赖');
    if(modules.some(m=>m.name===name+'.py'))throw Error(`本地模块 ${name}.py 与所选依赖同名，请先移除其中一项。`);
  }
  return [...names].sort();
}
// Shared by the editor, backup reader and the worker. Only flat module names
// are accepted; no user supplied paths are passed to the runtime.
function checkedModules(items=[]){
  if(!Array.isArray(items)||items.length>12)throw Error('每个脚本最多添加 12 个模块。');
  const seen=new Set();
  let total=0;
  return items.map(item=>{
    const {name,source}=item||{};
    if(typeof name!=='string'||!/^[_a-zA-Z][_a-zA-Z0-9]{0,63}\.py$/.test(name)||
       ['task.py','__init__.py','__main__.py'].includes(name)){
      throw Error('请使用英文、数字或下划线命名 .py 文件，不能以数字开头或使用保留文件名。');
    }
    if(seen.has(name))throw Error('该模块已存在。如需替换，请先移除原模块。');
    seen.add(name);
    if(typeof source!=='string'||!source.trim()||source.includes('\0'))throw Error('模块内容无效。');
    const size=new TextEncoder().encode(source).length;
    total+=size;
    if(size>262144||total>1048576)throw Error('单个模块上限 256 KiB，合计上限 1 MiB。');
    return {name,source};
  });
}
if(typeof module!=='undefined')module.exports={checkedModules};
