const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try {
    const page=await browser.newPage({viewport:{width:360,height:760},isMobile:true,locale:'zh-CN'});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.fulfill({path:path.resolve('app/src/main/assets',path.basename(r.request().url()))}));
    await page.goto('https://appassets.androidplatform.net/index.html');
    await page.evaluate(()=>{
      const channel=new MessageChannel();
      window.exports=[];
      channel.port1.onmessage=e=>{window.exports.push(JSON.parse(e.data));channel.port1.postMessage('saved');};
      window.dispatchEvent(new MessageEvent('message',{data:'workbench-export',ports:[channel.port2]}));
    });
    const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('workbench.v1')));
    const upload=data=>page.setInputFiles('#archive',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
    await page.click('.pin');await page.click('.row');await page.click('#exportScript');
    await page.waitForFunction(()=>window.exports.length===1);
    const initial=await read();
    assert.equal(await page.evaluate(()=>window.exports[0].text),initial.tasks[0].source);
    await page.click('#back');await page.click('[data-page=prefs]');await page.click('#backup');
    await page.waitForFunction(()=>window.exports.length===2);
    const archive=await page.evaluate(()=>JSON.parse(window.exports[1].text));
    assert.deepEqual(Object.keys(archive.tasks[0]).sort(),['name','pin','source']);
    assert.equal(archive.tasks[0].pin,true);
    const restore={...archive,tasks:[...archive.tasks,{...archive.tasks[0],source:'print(2)'},{name:'新脚本',source:'print(3)',pin:false}]};
    await upload(restore);await page.waitForSelector('#preview[open]');
    assert.match(await page.textContent('#summary'),/新增 2 个，跳过重复 1 个。同名另存 1 个/);
    if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,'restore.png'),animations:'disabled'});
    await page.click('#dismiss');assert.deepEqual(await read(),initial);
    await upload({...restore,tasks:[...restore.tasks,null]});
    await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('无效'));
    assert.deepEqual(await read(),initial);
    await upload(restore);await page.click('#merge');await page.waitForSelector('#library');
    const merged=await read();assert.equal(merged.tasks.length,3);assert.deepEqual(merged.tasks[2],initial.tasks[0]);
    assert.equal(merged.history.length,0);assert.equal(await page.evaluate(()=>!!worker),false);
    await page.click('[data-page=prefs]');await upload(restore);await page.waitForSelector('#preview[open]');
    assert.ok(await page.isDisabled('#merge'));await page.click('#dismiss');
    await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw Error('quota');};});
    await upload({...archive,tasks:[{name:'配额测试',source:'print(4)',pin:false}]});await page.click('#merge');
    assert.deepEqual(await read(),merged);assert.ok(await page.isVisible('#alert'));
    assert.deepEqual(errors,[]);console.log('PASS: export port simulation, preview, cancellation, duplicate, conflict, malformed file, quota rollback');
  }finally{await browser.close();}
})();
