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
      if(!['offline-job.invalid','appassets.androidplatform.net'].includes(u.host)||!/^\/(python\/)?[\w.-]+$/.test(u.pathname)){errors.push(u.host);return r.abort();}
      const dir=u.pathname.startsWith('/python/')?'app/build/offline':'app/src/main/assets';
      const headers=u.host==='offline-job.invalid'?{'Content-Security-Policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src "+(u.pathname==='/job.html'?"'self'":"'none'")}:{};
      return r.fulfill({path:path.resolve(dir,u.pathname.slice(1)),headers});
    });
    await page.goto('https://appassets.androidplatform.net/index.html');
    await page.evaluate(()=>{
      const c=new MessageChannel();window.sent=[];let state={};
      c.port1.onmessage=({data})=>{
        if(data==='job:cancel')state={state:'已取消',busy:false};
        else if(data!=='job:status'){
          const task=JSON.parse(data.slice(4));sent.push(task);
          state={state:'等待执行',busy:true,id:task.id,name:task.name,earliest:Date.now()+60000};
        }
        c.port1.postMessage('job:'+JSON.stringify(state));
      };
      window.dispatchEvent(new MessageEvent('message',{data:'workbench-export',ports:[new MessageChannel().port2,c.port2]}));
    });
    await page.click('.row');await page.click('#jobBox summary');await page.selectOption('#jobDelay','1');
    await page.fill('#args','secret');await page.click('#scheduleJob');assert.equal(await page.evaluate(()=>sent.length),0);
    await page.fill('#args','');await page.click('#scheduleJob');await page.waitForSelector('#cancelJob');
    const snap=await page.evaluate(()=>sent[0]);assert.equal(snap.minutes,1);assert.ok(!('args' in snap)&&!('publicData' in snap));
    assert.ok(await page.isDisabled('#scheduleJob'));await page.click('#back');await page.click('[data-page=history]');await page.waitForSelector('#stopJob');
    await page.evaluate(()=>document.getElementById('notice').hidden=true);
    if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,'jobs.png'),animations:'disabled'});
    await page.click('#stopJob');await page.waitForSelector('#stopJob',{state:'hidden'});
    for(const [source,expected] of [[`import sys,os,helper,tabulate
assert len(sys.argv)==1 and not os.path.exists('public_data.json') and helper.n==42`, 'done'],['raise ValueError()','failed']]){
      await page.goto('https://offline-job.invalid/job.html');
      const state=await page.evaluate(job=>new Promise(resolve=>{
        const c=new MessageChannel();c.port1.onmessage=e=>resolve(e.data);
        window.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(job),ports:[c.port2]}));
      }),{source,modules:[{name:'helper.py',source:'n=42'}],packages:['tabulate'],args:['unused'],publicData:'unused'});
      assert.equal(state,expected);
    }
    assert.deepEqual(errors,[]);console.log('PASS: simulated scheduling and cancellation, real offline job worker, success/error, module and wheel, no args or feed');
  }finally{await browser.close();}
})();
