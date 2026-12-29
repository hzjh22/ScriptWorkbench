const assert = require('node:assert/strict');
const {loadPyodide}=require('pyodide');
const {execute}=require('../app/src/main/assets/runner.js');
(async()=>{
  const py=await loadPyodide();let log=[];const emit=m=>log.push(m);
  await execute(py,{source:'import argparse\np=argparse.ArgumentParser()\np.add_argument("--name")\nprint(p.parse_args().name)',args:['--name','小 明']},emit);
  assert.equal(log[0].line,'小 明');
  await execute(py,{source:'import sys\nprint("err",file=sys.stderr)\nsys.exit(0)',args:[]},emit);
  assert.equal(log[1].error,true);
  await assert.rejects(execute(py,{source:'raise ValueError("demo")',args:[]},emit),/ValueError: demo/);
  console.log('Python: argv, unicode, stderr, exit and exception OK');
})();
