const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const ready=require('./navigation.cjs');
const state=p=>p.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready;return {page:a.page,camera:{...a.camera.value},enabled:a.camera.enabled};});
const saved=p=>p.waitForFunction(()=>document.querySelector('#save-status')?.textContent==='Saved');
const settle=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
module.exports=async({page,browser,origin,root})=>{
 const image=(await fs.readdir(path.join(root,'assets'))).find(n=>/\.(png|jpg)$/.test(n));
 const t=(id,text,x,y,extra={})=>({id,type:'text',text,x,y,width:12,height:5,font:'xanh',fontSize:18,...extra});
 const fixture={slug:'index-check',camera:{x:5,y:9,zoom:.8},elements:[
  t('heading','A personal index',-30,-20,{font:'baskerville',fontSize:42}),
  t('intro','An introduction to this notebook. '.repeat(15),-20,-5),
  t('a','Art',-20,0,{href:'/personal/#/art'}),t('b','Notes',-20,4,{href:'/personal/#/field-notes'}),
  {id:'photo',type:'image',src:'/personal/assets/'+image,alt:'Featured image',x:2,y:0,width:18,height:12},
  {id:'other-photo',type:'image',src:'/personal/assets/'+image,alt:'Other image',x:20,y:30,width:6,height:4},t('extra','Additional material remains visible.',20,50),
 ]};
 await fs.writeFile(path.join(root,'pages/index-check.json'),JSON.stringify(fixture));
 await fs.writeFile(path.join(root,'pages/auto-view.json'),JSON.stringify({slug:'auto-view',elements:[t('note','Visible without a saved camera',-100,-200)]}));
 await page.goto(origin+'/personal/?edit5500#/index-check');await ready(page);await page.waitForSelector('#page-mode');
 assert.equal(await page.locator('#page-mode').inputValue(),'canvas');
 await page.locator('#page-mode').selectOption('index');await saved(page);
 let p=(await state(page)).page;assert.equal(p.mode,'index');assert.deepEqual(p.elements,fixture.elements);assert.deepEqual(p.index.links,['a','b']);
 assert.equal(await page.locator('#viewport').isVisible(),true,'local editor keeps the original spatial workspace');
 assert.match(await page.locator('#index-review summary').textContent(),/2 shown/);
 await page.locator('#index-link-list [data-index-id=b] button').filter({hasText:'Up'}).click();await saved(page);
 assert.deepEqual((await state(page)).page.index.links,['b','a']);
 const a=page.locator('#index-link-list [data-index-id=a] input').first();await a.fill('Pictures');await a.press('Tab');await saved(page);
 assert.equal((await state(page)).page.index.labels.a.name,'Pictures');
 assert.equal((await state(page)).page.elements.find(e=>e.id==='a').text,'Art','index labels leave canvas text untouched');
 const code=page.locator('#index-link-list [data-index-id=a] [data-label-field=code]');
 await code.fill('00a');await code.press('Tab');await saved(page);assert.equal((await state(page)).page.index.labels.a.code,'00a');
 await page.locator('#undo').click();await saved(page);assert.equal((await state(page)).page.index.labels.a.code,'01');
 await page.locator('#redo').click();await saved(page);assert.equal((await state(page)).page.index.labels.a.code,'00a');
 await code.fill('oops');await code.press('Tab');assert.equal((await state(page)).page.index.labels.a.code,'00a');
 const href=page.locator('#index-link-list [data-index-id=a] input').nth(2);await href.fill('javascript:alert(1)');await href.press('Tab');
 assert.equal((await state(page)).page.elements.find(e=>e.id==='a').href,'/personal/#/art');
 assert.equal(await href.inputValue(),'/personal/#/art','invalid links are rejected and remain editable');
 await page.locator('#index-image').selectOption('other-photo');await saved(page);assert.equal((await state(page)).page.index.image,'other-photo');
 await page.locator('#index-image').selectOption('photo');await saved(page);
 await page.locator('#index-link-list [data-index-id=a] button').filter({hasText:'Remove from index'}).click();await saved(page);
 assert.ok((await state(page)).page.elements.some(e=>e.id==='a'));assert.deepEqual((await state(page)).page.index.hidden,['a']);
 await page.locator('#index-existing-link').selectOption('a');await saved(page);assert.deepEqual((await state(page)).page.index.links,['b','a']);
 await page.getByRole('button',{name:'New navigation link',exact:true}).click();await saved(page);
 assert.equal((await state(page)).page.index.links.length,3);
 await page.locator('#undo').click();await saved(page);assert.equal((await state(page)).page.index.links.length,2);
 await page.locator('#page-mode').selectOption('canvas');await saved(page);
 assert.deepEqual((await state(page)).page.elements.map(({text,...rest})=>rest),fixture.elements.map(({text,...rest})=>rest));
 await page.locator('#page-mode').selectOption('index');await saved(page);
 const persisted=JSON.parse(await fs.readFile(path.join(root,'pages/index-check.json'),'utf8'));assert.equal(persisted.mode,'index');
 await page.goto(origin+'/personal/#/index-check');await ready(page);await page.waitForSelector('#index-page:not([hidden]) img');
 await page.evaluate(()=>document.fonts.ready);assert.equal(await page.locator('#viewport').isVisible(),false);assert.equal((await state(page)).enabled,false);
 assert.equal(await page.locator('#reset-view').isVisible(),false);assert.equal(await page.locator('#world .object').count(),0);
 assert.equal(await page.locator('#index-page article[data-element-id=extra]').count(),1);
 assert.equal(await page.locator('#index-page [data-element-id=a] .navigation-code').textContent(),'00a');
 assert.equal(await page.getByRole('link',{name:'Pictures',exact:true}).getAttribute('aria-describedby') !== null,true);
 const aligned=await page.locator('#index-page .navigation-code').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().right));
 assert.ok(aligned.every(x=>Math.abs(x-aligned[0])<1));
 const nav=await page.locator('#index-page nav').boundingBox(),photo=await page.locator('.index-image').boundingBox();assert.ok(photo.x>nav.x+nav.width);
 const before=(await state(page)).camera;
 const handled=await page.locator('#index-page').evaluate(n=>{const e=new WheelEvent('wheel',{deltaY:-100,ctrlKey:true,bubbles:true,cancelable:true});n.dispatchEvent(e);return e.defaultPrevented;});
 assert.equal(handled,false);assert.deepEqual((await state(page)).camera,before);
 await page.mouse.move(300,500);await page.mouse.wheel(0,800);await page.waitForTimeout(150);assert.ok(await page.evaluate(()=>scrollY>0));
 await page.screenshot({path:'/tmp/zibaldone-index-desktop.png',fullPage:true});
 await page.getByRole('link',{name:'Pictures',exact:true}).click();await ready(page);assert.equal(new URL(page.url()).hash,'#/index-check/art');
 assert.equal(await page.locator('#reset-view').isVisible(),true);
 const initial=(await state(page)).camera;
 await page.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready;a.camera.pan(100000,-100000);});
 assert.deepEqual((await state(page)).camera,initial);
 await page.locator('#reset-view').click();assert.deepEqual((await state(page)).camera,initial);
 await page.goBack();await ready(page);assert.equal(await page.locator('#index-page').isVisible(),true);
 await page.goForward();await ready(page);assert.deepEqual((await state(page)).camera,initial);
 await page.goto(origin+'/personal/#/auto-view');await ready(page);await settle(page);
 assert.equal((await state(page)).page.camera,undefined);assert.ok((await state(page)).camera.zoom>=.65);
 const note=await page.locator('[data-id=note]').boundingBox();assert.ok(note.x<1200&&note.x+note.width>0&&note.y<800&&note.y+note.height>30);
 const auto=(await state(page)).camera;await page.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready;a.camera.pan(500,300);});
 await page.locator('#reset-view').click();assert.deepEqual((await state(page)).camera,auto);
 // Real desktop pinch signals retain the pointer anchor and use the new gain.
 for(const zoom of [.081,1,7.99]){
  await page.evaluate(async zoom=>{const a=await(await import('/personal/client/main.js')).ready;a.camera.set({...a.camera.fit,zoom});},zoom);
  const result=await page.evaluate(async()=>{
   const a=await(await import('/personal/client/main.js')).ready,{screenToWorld}=await import('/personal/client/model.js');const p={x:a.camera.size.width/2,y:a.camera.size.height/2};
   const before=screenToWorld(p,a.camera.value,a.camera.size),previous=a.camera.value.zoom,r=a.viewport.getBoundingClientRect();a.viewport.dispatchEvent(new WheelEvent('wheel',{clientX:p.x+r.x,clientY:p.y+r.y,deltaY:-40,ctrlKey:true,bubbles:true,cancelable:true}));
   return {before,previous,after:screenToWorld(p,a.camera.value,a.camera.size),zoom:a.camera.value.zoom};
  });
  assert.ok(Math.abs(result.zoom-Math.min(8,result.previous*Math.exp(.12)))<1e-9);assert.ok(Math.abs(result.before.x-result.after.x)<1e-8);assert.ok(Math.abs(result.before.y-result.after.y)<1e-8);
 }
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 try{
  const p=await context.newPage();await p.goto(origin+'/personal/#/index-check');await ready(p);await p.waitForSelector('.index-image img');
  const links=await p.locator('#index-page nav').boundingBox(),imageBox=await p.locator('.index-image').boundingBox();assert.ok(imageBox.y>links.y+links.height);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
  const cdp=await context.newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:200,y:680,id:1}]});
  for(let y=650;y>=200;y-=30)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:200,y,id:1}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await p.waitForTimeout(100);assert.ok(await p.evaluate(()=>scrollY>0));
  await p.screenshot({path:'/tmp/zibaldone-index-mobile.png',fullPage:true});
  await p.goto(origin+'/personal/#/art');await ready(p);const start=(await state(p)).camera;
  await p.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready;a.camera.pan(500,500);});await p.locator('#reset-view').tap();assert.deepEqual((await state(p)).camera,start);
 }finally{await context.close();}
 console.log('Index/canvas verified: reversible mapping, link editing/order/removal, image choice, native desktop/mobile scrolling, no camera interception, history/routes, missing-camera opening, stable panning, Reset View and faster anchored pinch.');
};
module.exports.static=async({page,origin,base})=>{
 await page.goto(origin+base+'?edit5500#/index-check');await ready(page);await page.waitForSelector('#index-page:not([hidden])');
 assert.equal(await page.locator('#editor-tools').count(),0);assert.equal(await page.locator('#reset-view').isVisible(),false);
 assert.match(await page.getByRole('link',{name:'Pictures',exact:true}).getAttribute('href'),new RegExp('^'+base+'#/index-check/art$'));
 await page.getByRole('link',{name:'Pictures',exact:true}).click();await ready(page);await page.locator('#reset-view').click();
 const c=await page.evaluate(async base=>{const a=await(await import(base+'client/main.js')).ready;a.camera.pan(100000,100000);return {camera:a.camera.value,fit:a.camera.fit};},base);
 assert.deepEqual(c.camera,c.fit);
 assert.equal((await page.request.get(origin+base+'client/index-editor.js')).status(),404);
};
