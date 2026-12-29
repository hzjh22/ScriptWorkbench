const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
const {checkedModules}=require('../app/src/main/assets/modules.js');
for(const name of ['task.py','../x.py','bad-name.py','0.py','mod.py/abc.py']){
  assert.throws(()=>checkedModules([{name,source:'pass'}]));
}
assert.throws(()=>checkedModules([{name:'big.py',source:'x'.repeat(262145)}]));
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,locale:'zh-CN'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.host!=='appassets.androidplatform.net'||!/^\/(python\/)?[\w.-]+$/.test(u.pathname))return r.abort();
      const dir=u.pathname.startsWith('/python/')?'app/build/offline':'app/src/main/assets';
      return r.fulfill({path:path.resolve(dir,u.pathname.slice(1))});
    });
    await page.goto('https://appassets.androidplatform.net/index.html');
    const add=value=>page.setInputFiles('#moduleFile',{name:'helper.py',mimeType:'text/plain',buffer:Buffer.from(`message = "${value}"`)});
    for(const value of ['第一份','第二份']){
      await page.click('#create');await page.fill('#name',value);
      await page.fill('#code','import helper\nprint(helper.message)');
      await page.click('#dependencies > summary');await add(value);await page.waitForSelector('.module pre');
      if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,'modules.png'),fullPage:true,animations:'disabled'});
      await add('重复');await page.waitForSelector('#moduleError');assert.equal(await page.locator('.module').count(),1);
      await page.click('#save');await page.click('#start');
      await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{timeout:30000});
      await page.waitForFunction(()=>document.querySelector('#out').textContent.includes('份'));
      assert.equal((await page.textContent('#out')).trim(),value);
      await page.click('#back');
    }
    await page.reload();await page.locator('#tasks .row').first().click();await page.click('#edit');
    await page.click('.module button');await page.click('#cancel');await page.click('[value=yes]');
    await page.waitForSelector('#run');await page.click('#back');await page.click('[data-page=prefs]');
    await page.evaluate(()=>{
      const c=new MessageChannel();c.port1.onmessage=e=>{window.backupData=JSON.parse(JSON.parse(e.data).text);c.port1.postMessage('saved');};
      window.dispatchEvent(new MessageEvent('message',{data:'workbench-export',ports:[c.port2]}));
    });
    await page.click('#backup');await page.waitForFunction(()=>!!window.backupData);
    const archive=await page.evaluate(()=>window.backupData);
    assert.equal(archive.version,2);assert.match(archive.tasks[0].modules[0].source,/第二份/);
    const upload=()=>page.setInputFiles('#archive',{name:'modules.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(archive))});
    archive.tasks[0].modules[0].source='message = "副本"';
    await upload();await page.waitForSelector('#preview[open]');assert.match(await page.textContent('#summary'),/新增 1 个，跳过重复 2 个/);
    await page.click('#merge');await page.waitForSelector('#library');
    assert.equal(await page.evaluate(()=>model.tasks[0].modules[0].source),'message = "副本"');
    await page.click('[data-page=prefs]');archive.tasks[0].modules[0].name='../bad.py';await upload();
    await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('无效'));
    assert.deepEqual(errors,[]);console.log('PASS: isolated same-name modules, invalid inputs, cancel changes, archive v2 and module conflicts');
  }finally{await browser.close();}
})();
