import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fitView,clampView,fallbackView,selectedView} from '../client/views.js';
import {validatePage,zoomAt,screenToWorld,validHref} from '../client/model.js';
import {parseRoute,routeURL,canvasURL,internalTarget,internalView} from '../client/routes.js';
import {History} from '../client/history.js';
const rect={id:'intro',name:'Introduction',x:-30,y:-20,width:80,height:60};
test('views are backward compatible, ordered, undoable and persisted independently of elements',()=>{
 const p={slug:'home',elements:[]};validatePage(p);assert.equal(p.views,undefined);
 const h=new History(p);p.views=[{...rect},{...rect,id:'detail',name:'Detail',x:5000}];p.defaultViewId='intro';h.commit(p);
 const id=p.views[0].id;p.views[0].name='Renamed';p.views[0].width=30;p.views.reverse();p.defaultViewId='detail';h.commit(p);
 assert.equal(selectedView(p,'missing').id,'detail');assert.equal(selectedView(p,id).name,'Renamed');
 assert.deepEqual(h.undo().views[0],rect);assert.equal(h.redo().views[1].id,id);validatePage(JSON.parse(JSON.stringify(p)));assert.deepEqual(p.elements,[]);
 for(const extra of [{views:[rect,rect]},{defaultViewId:'missing'},{views:[{...rect,width:0}]},{views:[{...rect,x:NaN}]},{views:[{...rect,name:''}]}])assert.throws(()=>validatePage({...p,...extra}));
});
test('fitting and clamping handle aspect ratios, tiny/huge/negative views and mobile sizes',()=>{
 for(const r of [rect,{...rect,width:10000,height:2},{...rect,width:2,height:10000},{...rect,width:.1,height:.1},{...rect,x:1e9,y:-1e9,width:1e8,height:2e8}])for(const size of [{width:1000,height:700},{width:390,height:500}]) {
  const fit=fitView(r,size);assert.ok(fit.zoom>0&&fit.zoom<=8);assert.ok(r.width*24*fit.zoom<=size.width+1e-7);assert.ok(r.height*24*fit.zoom<=size.height+1e-7);
  for(const x of [-1e12,1e12])for(const y of [-1e12,1e12])assert.deepEqual(clampView({x,y,zoom:fit.zoom/2},r,size),fit);
  const z=Math.min(8,fit.zoom*4),c=clampView({x:-1e12,y:1e12,zoom:z},r,size);assert.ok(Object.values(c).every(Number.isFinite));
  for(const [axis,length,pixels] of [['x','width',size.width],['y','height',size.height]]) {
   const half=pixels/(48*z);if(half*2>=r[length])assert.equal(c[axis],r[axis]+r[length]/2);
   else {assert.ok(c[axis]-half>=r[axis]-1e-6);assert.ok(c[axis]+half<=r[axis]+r[length]+1e-6);}
  }
 }
});
test('bounded zoom anchors away from edges and fits below the old minimum',()=>{
 const size={width:900,height:600},r={x:-10000,y:-10000,width:20000,height:20000};const fit=fitView(r,size);assert.ok(fit.zoom<.08);
 for(const point of [{x:300,y:200},{x:750,y:500}]) {
  const c={x:0,y:0,zoom:1},anchor=screenToWorld(point,c,size);let next=clampView(zoomAt(c,point,size,2,fit.zoom),r,size);
  assert.deepEqual(screenToWorld(point,next,size),anchor);next=clampView(zoomAt(next,point,size,fit.zoom/10,fit.zoom),r,size);assert.deepEqual(next,fit);
 }
 assert.deepEqual(fallbackView(null),{x:-1,y:-1,width:2,height:2});assert.deepEqual(fallbackView({minX:-20,maxX:5,minY:-10,maxY:5}),{x:-20.5,y:-10.5,width:26,height:16});
});
test('view URLs preserve breadcrumbs, stable IDs and deployment bases',()=>{
 const known=new Set(['home','art']),href='/personal/#/home/art?view=sketches';assert.equal(validHref(href),true);assert.equal(validHref('/personal/#/art?view=<script>'),false);
 assert.deepEqual(parseRoute('#/home/art?view=sketches',known),{trail:['home','art'],slug:'art',viewId:'sketches'});
 assert.equal(internalTarget(href),'art');assert.equal(internalView(href),'sketches');assert.equal(canvasURL(href,['home'],'/repo/personal/'),'/repo/personal/#/home/art?view=sketches');
 assert.equal(routeURL(['home','art'],'/personal/',true,'sketches'),'/personal/?edit5500#/home/art?view=sketches');assert.equal(parseRoute('#/home/art?view=%3Cbad%3E',known).slug,'art');assert.equal(internalTarget('https://example.com/personal/#/art?view=sketches'),null);
});
