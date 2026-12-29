const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,locale:'zh-CN'});
    const errors=[],files=[];
    let corrupt=false;
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
    await page.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.host!=='appassets.androidplatform.net'||!/^\/(python\/)?[\w.-]+$/.test(u.pathname))return r.abort();
      if(u.pathname.endsWith('.whl')){
        files.push(u.pathname);
        if(corrupt)return r.fulfill({body:'broken'});
      }
      const dir=u.pathname.startsWith('/python/')?'app/build/offline':'app/src/main/assets';
      return r.fulfill({path:path.resolve(dir,u.pathname.slice(1))});
    });
    await page.goto('https://appassets.androidplatform.net/index.html');
    const run=async()=>{
      await page.click('#start');
      await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{timeout:30000});
      await page.waitForFunction(()=>document.querySelector('#out').textContent!=='等待输出…');
      return page.textContent('#out');
    };
    await page.click('#create');await page.fill('#name','二维码与表格');
    await page.fill('#code',`import segno
from tabulate import tabulate
print(tabulate([['Python', 3]], headers=['Name','Version']))
segno.make_qr('Script Workbench').save('demo.png',scale=5)
print('@swb:{"type":"image","path":"demo.png"}')`);
    await page.click('#packages summary');
    for(const key of ['segno','tabulate'])await page.check(`#packages input[value=${key}]`);
    if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,'dependencies.png'),fullPage:true});
    await page.click('#save');assert.equal(files.length,0);
    const output=await run();assert.match(output,/Python\s+3/);assert.equal(await page.textContent('#state'),'已完成',output);
    await page.waitForFunction(()=>document.querySelector('#image').naturalWidth>80);
    if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,'qr.png'),fullPage:true,animations:'disabled'});
    assert.equal(files.length,2);
    corrupt=true;assert.match(await run(),/校验失败/);corrupt=false;
    await page.click('#back');await page.click('#create');await page.fill('#name','无依赖');
    await page.fill('#code','import segno');await page.click('#save');assert.match(await run(),/ModuleNotFoundError/);
    assert.equal(files.length,3);
    await page.click('#back');await page.click('[data-page=prefs]');
    await page.evaluate(()=>{
      const c=new MessageChannel();c.port1.onmessage=e=>{window.archive=JSON.parse(JSON.parse(e.data).text);c.port1.postMessage('saved');};
      window.dispatchEvent(new MessageEvent('message',{data:'workbench-export',ports:[c.port2]}));
    });
    await page.click('#backup');await page.waitForFunction(()=>!!window.archive);
    const archive=await page.evaluate(()=>window.archive);assert.equal(archive.version,3);
    const task=archive.tasks.find(t=>t.packages);assert.deepEqual(task.packages,['segno','tabulate']);
    const upload=()=>page.setInputFiles('#archive',{name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(archive))});
    task.packages=['../unexpected'];await upload();await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('无效'));
    task.packages=['segno'];await upload();await page.waitForSelector('#preview[open]');assert.match(await page.textContent('#summary'),/新增 1 个/);
    await page.click('#merge');await page.waitForSelector('#library');assert.deepEqual(await page.evaluate(()=>model.tasks[0].packages),['segno']);
    assert.equal(files.length,3);assert.deepEqual(errors,[]);
    console.log('PASS: real QR PNG, table, digest rejection, isolation, backup v3 and no execution on import');
  }finally{await browser.close();}
})();
