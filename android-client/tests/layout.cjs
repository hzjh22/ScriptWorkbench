const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
 try {
 const page=await browser.newPage({viewport:{width:390,height:820},isMobile:true,locale:'zh-CN',hasTouch:true});
 page.setDefaultTimeout(5500);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.host!=='appassets.androidplatform.net'||!/^\/(python\/)?[\w.-]+$/.test(u.pathname))return r.abort();
   const dir=u.pathname.startsWith('/python/')?'app/build/offline':'app/src/main/assets';
   return r.fulfill({path:path.resolve(dir,u.pathname.slice(1))});
 });
 const snap=async name=>{if(process.env.SHOTS)await page.screenshot({animations:'disabled',path:path.join(process.env.SHOTS,name+'.png')});};
 const check=async()=>{
  assert.deepEqual(await page.evaluate(()=>{
   const bugs=[];if(document.documentElement.scrollWidth>innerWidth)bugs.push('horizontal overflow');
   for(const btn of document.querySelectorAll('button,summary')){
    const b=btn.getBoundingClientRect();if(!b.width)continue;
    if(b.width<47.9||b.height<47.9||b.left<0||b.right>innerWidth+.2)bugs.push(btn.id||btn.textContent);
   }return bugs;
  }),[]);
 };
 await page.goto('https://appassets.androidplatform.net/index.html');
 await snap('home');await check();await page.click('.row');await page.click('#start');
 await page.waitForFunction(()=>document.querySelector('#state').textContent==='已完成',null,{timeout:20000});
 await page.waitForFunction(()=>document.querySelector('#out').textContent.includes('离线运行成功'));
  await snap('terminal');await page.click('#edit');await snap('edit');
  assert.equal(await page.textContent('#syntax'),await page.inputValue('#code')+'\n');
  assert.ok(await page.isVisible('#syntax .keyword'));
  await page.fill('#code',`print('<img onerror="throw 42">')`);
  assert.equal(await page.locator('#syntax img').count(),0);
  await page.fill('#code','a'.repeat(33000));assert.ok(await page.isHidden('#syntax'));
  await page.fill('#code','abc');await page.click('#indent');assert.equal(await page.inputValue('#code'),'abc    ');
 await page.click('#cancel');await page.click('button[value=no]');assert.equal(await page.inputValue('#code'),'abc    ');
 await page.click('#cancel');await page.click('button[value=yes]');assert.ok(await page.isVisible('#run'));await page.click('#back');
 await page.click('#textSample');await page.click('#save');await page.click('#back');await page.locator('.pin').last().click();await page.click('#theme');await page.reload();
 assert.match(await page.locator('.row').first().textContent(),/你好/);await snap('dark');
  await page.click('#favorites');assert.equal(await page.locator('#tasks .row').count(),1);
  await page.fill('#filter','文本');assert.ok(await page.isVisible('.empty'));
  await page.click('#favorites');assert.equal(await page.locator('#tasks .row').count(),1);await page.click('#search');
  await page.click('[data-page=history]');await snap('history');await page.click('#records .row');await page.click('#back');assert.ok(await page.isVisible('#history'));
 await page.click('[data-page=prefs]');await snap('preferences');await page.selectOption('#appearance','auto');
 await page.evaluate(()=>localStorage.setItem('workbench.v1',JSON.stringify({tasks:[{id:'legacy',name:'兼容性测试'.repeat(14),source:'print(42)'}],history:[],remember:true,limit:30})));
 await page.reload();assert.match(await page.locator('.row').first().textContent(),/兼容性/);
 for(const [width,height] of [[320,640],[375,812],[430,900],[812,375],[768,1024],[1024,768]]){
   await page.setViewportSize({width,height});await page.emulateMedia({colorScheme:width%2?'light':'dark',reducedMotion:'reduce'});
   for(const font of [16,24]){
     await page.evaluate(v=>document.documentElement.style.fontSize=v+'px',font);
     await page.click('[data-page=library]');await check();await page.click('.row');await check();await page.click('#edit');await check();await page.click('#cancel');await page.click('#back');await page.click('[data-page=prefs]');await check();await page.click('[data-page=history]');await check();
   }
 }
 assert.deepEqual(errors,[]);console.log('PASS: 6 viewports, both themes, reduced motion, scaled text, legacy data, pin, navigation, search, edit and execution');
 }finally{await browser.close();}
})();
