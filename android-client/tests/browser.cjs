// Use the merged APK assets at the same origin as the Android app.
const {chromium}=require('playwright-core');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
 try {
 const page=await browser.newPage({viewport:{width:380,height:800},isMobile:true});
 page.setDefaultTimeout(10000);
 page.on('pageerror',e=>console.error(e.message));page.on('console',m=>console.log(m.text().slice(0,180)));
 await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.host!=='appassets.androidplatform.net'||!/^\/(python\/)?[\w.-]+$/.test(u.pathname))return r.abort();
   const dir=u.pathname.startsWith('/python/')?'app/build/offline':'app/src/main/assets';
   return r.fulfill({path:path.resolve(dir,u.pathname.slice(1))});
 });
 await page.goto('https://appassets.androidplatform.net/index.html');
 await page.locator('.row').first().click();await page.fill('#args','--name "小 明"');await page.click('#start');
 await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{timeout:26000});
 await page.waitForTimeout(100);
 const log=await page.textContent('#out');console.log('Output:',log.slice(-480));assert.match(log,/小 明/);
 assert.equal(await page.locator('#progress').evaluate(el=>el.value),100);
 await page.click('#back');await page.click('#create');await page.fill('#name','stop demo');await page.fill('#code','print("ready")');await page.click('#save');await page.click('#start');await page.click('#stop');
 assert.equal(await page.textContent('#state'),'已停止');await page.reload();assert.equal(await page.locator('.row').count(),2);
  await page.click('[data-page="history"]');assert.equal(await page.locator('#records .row').count(),2);
  await page.click('[data-page=library]');await page.locator('#tasks .row').first().click();
  await page.fill('#args','--name old');await page.click('#back');
  await page.locator('.quick').first().click();assert.equal(await page.inputValue('#args'),'');
  await page.click('#back');await page.fill('#filter','no matches');await page.click('#live');
  await page.waitForFunction(()=>document.querySelector('#state').textContent==='已完成',null,{timeout:26000});
  assert.match(await page.textContent('#out'),/ready/);
  await page.click('#back');assert.ok(await page.evaluate(()=>window.goBack()));
  assert.equal(await page.inputValue('#filter'),'');
 console.log('mobile UI + CPython + persistence + stop passed');
 } finally {await browser.close()}
})();
