import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePage, openingCamera, screenToWorld } from '../client/model.js';
import { pageMode, suggestIndex, indexLayout, navigationLabel, hexOrder } from '../client/index-layout.js';
import { History } from '../client/history.js';
import { Camera, WRAP_MODE, WHEEL_ZOOM_SENSITIVITY, TRACKPAD_PINCH_SENSITIVITY } from '../client/camera.js';
const text = (id, x, y, extra={}) => ({id,type:'text',text:id,x,y,width:12,height:5,font:'xanh',fontSize:18,...extra});
const page = () => ({slug:'home',elements:[text('heading',-30,-20,{fontSize:36}),text('intro',-20,0),text('b',2,4,{href:'/personal/#/art'}),text('a',2,2,{href:'/personal/#/home'}),{id:'photo',type:'image',src:'/personal/assets/zion.png',alt:'image',x:40,y:0,width:20,height:12},text('extra',-10,10)]});
test('index labels preserve handwritten codes and allow independent validated overrides',()=>{
 assert.deepEqual(navigationLabel('ak_sha..........................000 →',9),{name:'ak_sha',code:'000',arrow:'→'});
 assert.deepEqual(navigationLabel('label... 0x0A',0),{name:'label',code:'0x0A',arrow:''});
 assert.deepEqual(navigationLabel('thinking... about things',10),{name:'thinking... about things',code:'0a',arrow:''});
 assert.deepEqual(navigationLabel('old....011 →',0,{name:'new',code:'ff'}),{name:'new',code:'ff',arrow:'→'});
 assert.equal(hexOrder(15),'0f');assert.equal(hexOrder(16),'10');
 const p=page(),original=structuredClone(p.elements);p.index=suggestIndex(p);const history=new History(p);
 p.index.labels={a:{name:'Pictures',code:'00a'}};validatePage(p);history.commit(p);
 assert.equal(history.undo().index.labels,undefined);assert.equal(history.redo().index.labels.a.code,'00a');
 assert.deepEqual(JSON.parse(JSON.stringify(p)).elements,original);
 for(const labels of [[],{a:{name:'',code:'0'}},{a:{name:'A',code:'oops'}},{a:{name:'A',code:1}}])assert.throws(()=>validatePage({...p,index:{...p.index,labels}}));
});
test('page modes and index references preserve every spatial element through history and JSON roundtrip',()=>{
 const p=page(), original=JSON.stringify(p.elements);validatePage(p);assert.equal(pageMode(p),'canvas');assert.equal(p.mode,undefined);
 const history=new History(p);p.mode='index';p.index=suggestIndex(p);history.commit(p);
 assert.deepEqual(p.index,{heading:'heading',intro:'intro',links:['a','b'],image:'photo'});
 assert.equal(indexLayout(p).extras[0].id,'extra');assert.equal(JSON.stringify(p.elements),original);
 assert.equal(pageMode(history.undo()),'canvas');assert.equal(pageMode(history.redo()),'index');
 validatePage(JSON.parse(JSON.stringify(p)));p.mode='canvas';assert.equal(JSON.stringify(p.elements),original);
 p.index.hidden=['extra'];assert.equal(indexLayout(p).extras.length,0);
 for(const change of [{mode:'auto'},{index:{links:'a'}},{index:{links:['a','a']}},{index:{heading:'a',links:['a']}}])assert.throws(()=>validatePage({...p,...change}));
 p.elements=p.elements.filter(e=>e.id!=='heading');validatePage(p);assert.equal(indexLayout(p).heading,null);
});
test('saved entry views are exact; missing camera uses material without shrinking vast pages to tiny text',()=>{
 const p=page(), saved={x:1000,y:-999,zoom:.081};p.camera=saved;
 assert.deepEqual(openingCamera(p,{width:400,height:800}),saved);assert.notEqual(openingCamera(p,{width:400,height:800}),saved);
 delete p.camera;const before=JSON.stringify(p), c=openingCamera(p,{width:400,height:800});assert.ok(c.zoom>=.65);assert.equal(JSON.stringify(p),before);
 const small={slug:'small',elements:[text('one',-100,-200)]};const v=openingCamera(small,{width:1200,height:900});assert.deepEqual(v,{x:-94,y:-197.5,zoom:1});
 const huge={slug:'huge',elements:[text('one',-100,-100),text('two',100000,100000)]};assert.equal(openingCamera(huge,{width:400,height:800}).x,-94);
 assert.deepEqual(openingCamera({elements:[]},{width:1,height:1}),{x:0,y:0,zoom:1});
});
test('wrapping is off and desktop pinch doubles logarithmic sensitivity without drift or changing wheel sensitivity',()=>{
 assert.equal(WRAP_MODE,'off');assert.equal(WHEEL_ZOOM_SENSITIVITY,.0015);assert.equal(TRACKPAD_PINCH_SENSITIVITY,.003);
 const camera=Object.create(Camera.prototype);Object.assign(camera,{value:{x:0,y:0,zoom:1},draw(){},panBounds:()=>({minX:-1,maxX:1,minY:-1,maxY:1}),viewport:{clientWidth:900,clientHeight:600,getBoundingClientRect:()=>({left:0,top:30})},pointers:new Map(),touchDevice:{matches:false},wheelMode:'mouse'});
 camera.pan(1e6,-1e6);assert.deepEqual(camera.value,{x:1e6,y:-1e6,zoom:1});
 for(const zoom of [.08,.081,1,7.99,8])for(const point of [{x:10,y:30},{x:880,y:550}])for(const ctrlKey of [false,true])for(const deltaY of [-40,40]){
  camera.set({x:-90,y:100,zoom});const anchor=screenToWorld(point,camera.value,camera.size);
  const event={target:{closest:()=>null},clientX:point.x,clientY:point.y+30,deltaX:0,deltaY,deltaMode:0,timeStamp:1,ctrlKey,preventDefault(){}};
  camera.wheel(event);assert.ok(Math.abs(camera.value.zoom-Math.max(.08,Math.min(8,zoom*Math.exp(-deltaY*(ctrlKey?.003:.0015)))))<1e-10);
  const after=screenToWorld(point,camera.value,camera.size);assert.ok(Math.abs(after.x-anchor.x)<1e-9);assert.ok(Math.abs(after.y-anchor.y)<1e-9);
 }
 camera.enabled=false;const before={...camera.value};camera.wheel({});camera.pan(200,200);assert.deepEqual(camera.value,before);
});
