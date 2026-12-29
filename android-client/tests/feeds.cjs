const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try{
    const page=await browser.newPage({viewport:{width:360,height:780},isMobile:true,locale:'zh-CN'});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(9000);
    await page.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.host!=='appassets.androidplatform.net'||!/^\/(python\/)?[\w.-]+$/.test(u.pathname)){errors.push(u.host);return r.abort();}
      const dir=u.pathname.startsWith('/python/')?'app/build/offline':'app/src/main/assets';
      const headers=u.pathname==='/runner.js'?{'Content-Security-Policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'none'"}:{};
      return r.fulfill({path:path.resolve(dir,u.pathname.slice(1)),headers});
    });
    await page.goto('https://appassets.androidplatform.net/index.html');
    await page.evaluate(()=>{
      const c=new MessageChannel();window.messages=[];window.reply=data=>c.port1.postMessage('feed:'+data);
      c.port1.onmessage=e=>window.messages.push(e.data);
      window.dispatchEvent(new MessageEvent('message',{data:'workbench-export',ports:[c.port2]}));
    });
    await page.click('#create');await page.fill('#name','汇率示例');
    await page.fill('#code',`import os, json
if os.path.exists('public_data.json'):
    with open('public_data.json') as f:
        print('CNY',json.load(f)['rates']['CNY'])
else:
    print('offline')`);
    await page.click('#save');await page.fill('#args','private');
    const request=async(key='rates')=>{
      const before=await page.evaluate(()=>window.messages.length);
      await page.click('#feedBox summary');await page.selectOption('#feed',key);
      if(process.env.SHOTS&&before===0)await page.screenshot({path:path.join(process.env.SHOTS,'feed.png'),animations:'disabled'});
      await page.click('#start');await page.waitForFunction(n=>window.messages.length>n,before);
      assert.equal(await page.evaluate(()=>window.messages.at(-1)),'feed:'+key);
      assert.equal(await page.evaluate(()=>!!worker),false);
    };
    const reply=async data=>{await page.evaluate(d=>window.reply(d),data);await page.waitForFunction(()=>!waitingReply);};
    for(const result of ['cancel','error','ok:bad','ok:[]']){
      await request();await reply(result);assert.equal(await page.inputValue('#feed'),'');
      assert.equal(await page.evaluate(()=>!!worker||model.history.length!==0),false);
    }
    await request('countries');await page.click('#back');await reply('ok:[]');
    assert.equal(await page.evaluate(()=>!!worker||model.history.length!==0),false);
    await page.locator('.row').first().click();await request();await reply('ok:{"base":"USD","rates":{"CNY":7.01}}');
    const finished=async()=>{
      await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{timeout:30000});
      await page.waitForFunction(()=>document.querySelector('#out').textContent!=='等待输出…');
      return page.textContent('#out');
    };
    assert.match(await finished(),/CNY 7.01/);assert.equal(await page.inputValue('#feed'),'');
    await page.click('#back');await page.locator('.quick').first().click();assert.match(await finished(),/offline/);
    assert.equal(await page.evaluate(()=>window.messages.length),6);
    assert.equal(await page.evaluate(()=>localStorage.getItem('workbench.v1').includes('7.01')),false);
    assert.deepEqual(errors,[]);console.log('PASS: simulated native port, no args in request, cancel, invalid/error, stale reply, one-shot Python access, offline quick run');
  }finally{await browser.close();}
})();
