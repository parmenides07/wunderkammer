const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const ready=require('./navigation.cjs');
const settle=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const state=p=>p.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready;return {page:a.page,camera:{...a.camera.value},fit:a.camera.fit,view:a.camera.view,size:a.camera.size,active:a.activeViewId};});
const saved=p=>p.waitForFunction(()=>document.querySelector('#save-status')?.textContent==='Saved');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
module.exports=async({page,browser,origin,root})=>{
 const image=(await fs.readdir(path.join(root,'assets'))).find(n=>/\.(png|jpg)$/.test(n));
 const t=(id,text,x,y,w=8,h=3)=>({id,type:'text',text,x,y,width:w,height:h,font:'xanh',fontSize:18});
 const fixture={slug:'view-check',camera:{x:-999,y:-999,zoom:1},views:[
  {id:'intro',name:'introduction',x:0,y:0,width:40,height:20},
  {id:'sketches',name:'sketches',x:1000,y:1000,width:20,height:30},
  {id:'overlap',name:'overlap',x:10,y:0,width:40,height:20}],defaultViewId:'intro',elements:[
  t('title','A framed composition',2,2),t('partial','Boundary',5,-2,5,4),t('overflow','Overflowing words. '.repeat(60),35,18,4,1),
  {id:'photo',type:'image',src:'/personal/assets/'+image,alt:'Photograph',x:15,y:2,width:10,height:8},
  t('distant','Only in sketches',1002,1002),{id:'arrow',type:'line',points:[[0,15],[8,16],[40,16]],arrowhead:true,strokeWidth:2}]};
 await fs.writeFile(path.join(root,'pages/view-check.json'),JSON.stringify(fixture));
 await fs.writeFile(path.join(root,'pages/view-edit.json'),JSON.stringify({slug:'view-edit',camera:{x:0,y:0,zoom:1},elements:[]}));
 await fs.writeFile(path.join(root,'pages/view-index.json'),JSON.stringify({slug:'view-index',mode:'index',elements:[{...t('target','See sketches',0,0),href:'/personal/#/view-check?view=sketches'}]}));
 await page.goto(origin+'/personal/#/view-check');await ready(page);await page.evaluate(()=>document.fonts.ready);await settle(page);
 let s=await state(page);assert.deepEqual(s.camera,s.fit);assert.equal(s.active,'intro');assert.equal(s.camera.zoom,Math.min(s.size.width/960,s.size.height/480));
 assert.equal(await page.locator('.object').count(),fixture.elements.length);assert.equal(await page.locator('.view-rect').count(),0);
 assert.ok(await page.locator('[data-id=distant]').evaluate(n=>n.inert));
 await page.evaluate(async()=>{window.originalPhoto=document.querySelector('[data-id=photo]');const a=await(await import('/personal/client/main.js')).ready;a.camera.pan(100000,-100000);});
 assert.deepEqual((await state(page)).camera,s.fit,'no roaming at fitted zoom');
 const nav=await page.locator('#view-navigation').boundingBox(),viewport=await page.locator('#viewport').boundingBox();assert.ok(nav.x>=viewport.x+viewport.width);
 assert.equal(await page.locator('#view-navigation p').textContent(),'@views');
 assert.deepEqual(await page.locator('#view-navigation .navigation-code').allTextContents(),['00','01','02']);
 await page.locator('[data-id=photo] img').hover();assert.equal(await page.locator('[data-id=photo] img').evaluate(n=>getComputedStyle(n).transform),'none');
 await page.locator('[data-id=photo] .content').click();assert.equal(await page.locator('#focus-view').evaluate(n=>n.open),true);await page.keyboard.press('Escape');assert.deepEqual((await state(page)).camera,s.camera);
 // Pixel inspection in letterboxing: partial objects and overflowing text must
 // not paint above/below the exact selected world rectangle.
 await page.evaluate(()=>{document.querySelector('[data-id=partial]').style.background='rgb(255,0,0)';document.querySelector('[data-id=overflow]').style.background='rgb(255,0,0)';});
 const screenshot=(await page.screenshot()).toString('base64');
 const pixels=await page.evaluate(async ({screenshot,s,viewport})=>{
  const b=await createImageBitmap(new Blob([Uint8Array.from(atob(screenshot),c=>c.charCodeAt(0))],{type:'image/png'}));const canvas=new OffscreenCanvas(b.width,b.height),ctx=canvas.getContext('2d');ctx.drawImage(b,0,0);
  const read=(x,y)=>[...ctx.getImageData(Math.round(x),Math.round(y),1,1).data].slice(0,3);
  const sx=x=>viewport.x+s.size.width/2+(x-s.camera.x)*24*s.camera.zoom;
  const sy=y=>viewport.y+s.size.height/2+(y-s.camera.y)*24*s.camera.zoom;
  return [read(sx(6),sy(-1)),read(sx(6),sy(1)),read(sx(36),sy(21))];
 },{screenshot,s,viewport});assert.deepEqual(pixels[0],[255,255,255]);assert.deepEqual(pixels[1],[255,0,0]);assert.deepEqual(pixels[2],[255,255,255]);
 await page.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready;a.camera.set({...a.camera.fit,zoom:a.camera.fit.zoom*3});});
 const before=(await state(page)).camera;await page.mouse.move(500,400);await page.mouse.wheel(20,10);await settle(page);let after=(await state(page)).camera;near(after.x,before.x+20/(24*before.zoom));near(after.y,before.y+10/(24*before.zoom));
 const anchored=await page.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready,{screenToWorld}=await import('/personal/client/model.js');const p={x:a.camera.size.width/2,y:a.camera.size.height/2},r=a.viewport.getBoundingClientRect();const before=screenToWorld(p,a.camera.value,a.camera.size),z=a.camera.value.zoom;
 a.viewport.dispatchEvent(new WheelEvent('wheel',{clientX:p.x+r.x,clientY:p.y+r.y,ctrlKey:true,deltaY:-25,bubbles:true,cancelable:true}));return {before,after:screenToWorld(p,a.camera.value,a.camera.size),z,next:a.camera.value.zoom};});near(anchored.before.x,anchored.after.x);near(anchored.before.y,anchored.after.y);near(anchored.next,Math.min(8,anchored.z*Math.exp(.075)));
 await page.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready;a.camera.pan(1e6,-1e6);});s=await state(page);near(s.camera.x,40-s.size.width/(48*s.camera.zoom));near(s.camera.y,s.size.height/(48*s.camera.zoom));
 await page.locator('#reset-view').click();assert.deepEqual((await state(page)).camera,(await state(page)).fit);
 await page.getByRole('link',{name:'sketches',exact:true}).click();await ready(page);s=await state(page);assert.equal(s.active,'sketches');assert.equal(new URL(page.url()).hash,'#/view-check?view=sketches');assert.deepEqual(s.camera,s.fit);
 await page.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready;a.camera.set({...a.camera.fit,zoom:8});});await page.getByRole('link',{name:'sketches',exact:true}).click();assert.deepEqual((await state(page)).camera,(await state(page)).fit);
 assert.equal(await page.evaluate(()=>window.originalPhoto===document.querySelector('[data-id=photo]')),true,'view switches retain one DOM instance');
 assert.equal(await page.locator('#breadcrumbs li').count(),1);await page.reload();await ready(page);assert.equal((await state(page)).active,'sketches');
 await page.goBack();await ready(page);assert.equal((await state(page)).active,'intro');await page.goForward();await ready(page);assert.equal((await state(page)).active,'sketches');
 await page.locator('#reset-view').click();assert.equal((await state(page)).active,'sketches');
 await page.goto(origin+'/personal/#/view-check?view=missing');await ready(page);assert.equal((await state(page)).active,'intro');
 await page.goto(origin+'/personal/#/view-index');await ready(page);assert.equal(await page.evaluate(async()=>(await(await import('/personal/client/main.js')).ready).camera.events?.signal.aborted ?? true),true,'index disconnects camera listeners');await page.reload();await ready(page);assert.equal(await page.evaluate(async()=>!!(await(await import('/personal/client/main.js')).ready).camera.events),false,'fresh index does not connect camera listeners');
 await page.getByRole('link',{name:'See sketches',exact:true}).click();await ready(page);assert.equal((await state(page)).active,'sketches');assert.equal(await page.locator('#breadcrumbs li').count(),2);
 // Draw, rename, move, resize and undo in the unrestricted local editor.
 await page.goto(origin+'/personal/?edit5500#/view-edit');await ready(page);await page.waitForSelector('#add-view');
 const draw=async(x,y,w,h)=>{await page.locator('#add-view').click();await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+w,y+h,{steps:6});await page.mouse.up();await saved(page);};
 await draw(800,420,240,192);let v=(await state(page)).page.views[0];assert.equal(v.width,10);assert.equal(v.height,8);assert.ok(Number.isInteger(v.x)&&Number.isInteger(v.y));const stableId=v.id;
 await page.locator('#view-picker').selectOption(stableId);assert.equal((await state(page)).view,null);await page.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready;a.camera.set(a.page.camera);});
 await page.locator('#view-name').fill('First composition');await page.locator('#view-name').press('Tab');await saved(page);assert.equal((await state(page)).page.views[0].id,stableId);
 let box=await page.locator('.view-label').boundingBox();await page.mouse.move(box.x+20,box.y+5);await page.mouse.down();await page.mouse.move(box.x+68,box.y+29,{steps:5});await page.mouse.up();await saved(page);
 let moved=(await state(page)).page.views[0];near(moved.x,v.x+2);near(moved.y,v.y+1);
 box=await page.locator('.view-handle.se').boundingBox();await page.mouse.move(box.x+7,box.y+7);await page.mouse.down();await page.mouse.move(box.x+55,box.y+31,{steps:5});await page.mouse.up();await saved(page);assert.equal((await state(page)).page.views[0].width,12);
 await page.locator('#undo').click();await saved(page);assert.deepEqual((await state(page)).page.views[0],moved);await page.locator('#redo').click();await saved(page);
 await draw(820,620,240,120);const second=(await state(page)).page.views[1].id;await page.locator('#view-name').fill('Second composition');await page.locator('#view-name').press('Tab');await saved(page);
 await page.locator('#view-settings').getByRole('button',{name:'Make default',exact:true}).click();await saved(page);assert.equal((await state(page)).page.defaultViewId,second);
 await page.locator('#view-settings').getByRole('button',{name:'Up',exact:true}).click();await saved(page);assert.equal((await state(page)).page.views[0].id,second);
 assert.match(await page.locator('#preview-view').getAttribute('href'),new RegExp('view='+second));
 await page.locator('#view-settings').getByRole('button',{name:'Delete view',exact:true}).click();await saved(page);assert.equal((await state(page)).page.views.length,1);await page.locator('#undo').click();await saved(page);assert.equal((await state(page)).page.views.length,2);
 const persisted=JSON.parse(await fs.readFile(path.join(root,'pages/view-edit.json'),'utf8'));assert.equal(persisted.views[0].id,second);assert.deepEqual(persisted.elements,[]);
 await page.evaluate(async()=>{const a=await(await import('/personal/client/main.js')).ready;a.camera.pan(100000,100000);});assert.ok((await state(page)).camera.x>99999);assert.equal((await state(page)).view,null);
 const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 try{const p=await mobile.newPage();await p.goto(origin+'/personal/#/view-check');await ready(p);await settle(p);
 const n=await p.locator('#view-navigation').boundingBox(),b=await p.locator('#viewport').boundingBox();assert.ok(n.y+n.height<=b.y+.1);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 const initial=(await state(p)).camera,cdp=await mobile.newCDPSession(p),y=b.y+b.height/2;
 const send=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y,id])=>({x,y,id}))});
 await send('touchStart',[[150,y,1]]);await send('touchMove',[[150,y+60,1]]);await send('touchEnd',[]);assert.deepEqual((await state(p)).camera,initial);
 await send('touchStart',[[140,y,1],[240,y,2]]);await send('touchMove',[[90,y,1],[290,y,2]]);let pinch=(await state(p)).camera;near(pinch.zoom,initial.zoom*2);
 await send('touchEnd',[[290,y,2]]);const prior=(await state(p)).camera;await send('touchMove',[[280,y,2]]);assert.ok((await state(p)).camera.x>=prior.x);await send('touchEnd',[]);
 await p.locator('#reset-view').tap();assert.deepEqual((await state(p)).camera,initial);await p.screenshot({path:'/tmp/zibaldone-views-mobile.png'});
 await p.getByRole('link',{name:'sketches',exact:true}).tap();await ready(p);assert.equal((await state(p)).active,'sketches');
 }finally{await mobile.close();}
 await page.goto(origin+'/personal/#/view-check');await ready(page);await page.screenshot({path:'/tmp/zibaldone-views-desktop.png'});
 console.log('Bounded views verified: editor drawing/manipulation/history/autosave, strict pixel clipping, one DOM instance, fitted/clamped camera, mobile pinch/handoff, view links/history, native index and no image enlargement.');
};
module.exports.static=async({page,origin,base})=>{
 await page.goto(origin+base+'?edit5500#/view-index');await ready(page);assert.equal(await page.locator('#editor-tools').count(),0);
 await page.getByRole('link',{name:'See sketches',exact:true}).click();await ready(page);
 assert.equal(new URL(page.url()).hash,'#/view-index/view-check?view=sketches');assert.equal(await page.locator('#view-navigation [aria-current] .navigation-name').textContent(),'sketches');
 assert.equal((await page.request.get(origin+base+'client/view-editor.js')).status(),404);
 assert.equal(await page.locator('.view-rect').count(),0);
};
