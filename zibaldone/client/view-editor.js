import { fitView } from './views.js';
import { GRID, MIN_ZOOM, snap, validatePage } from './model.js';
import { pageMode } from './index-layout.js';
import { routeURL } from './routes.js';

export function mountViewEditor({ app, begin, changed, pause, resume, snapped, report }) {
  const panel = document.querySelector('#view-settings'), tool = document.querySelector('#add-view');
  let selected, armed = false, layer;
  const current = () => app.page.views?.find(v => v.id === selected);
  const place = (node, v) => Object.assign(node.style, { left: `${v.x*GRID}px`, top: `${v.y*GRID}px`, width: `${v.width*GRID}px`, height: `${v.height*GRID}px` });
  const button = (text, action) => { const b=document.createElement('button'); b.type='button'; b.textContent=text; b.onclick=action; return b; };
  function mutate(action) {
    begin(); const before=structuredClone(app.page);
    try { action(); validatePage(app.page); changed(true); }
    catch(error) { app.page=before; report(error); }
    refresh();
  }
  function outline(v, draft=false) {
    const node=document.createElement('div'); node.className='view-rect'; node.dataset.viewId=v.id; place(node,v);
    node.classList.toggle('selected-view',v.id===selected); if(draft)node.classList.add('view-draft');
    const label=document.createElement('span'); label.className='view-label'; label.textContent=v.name; node.append(label);
    for(const side of ['n','e','s','w']) { const edge=document.createElement('span'); edge.className='view-edge '+side; node.append(edge); }
    if(v.id===selected)for(const corner of ['nw','ne','sw','se']) {
      const handle=document.createElement('span'); handle.className='resize-handle view-handle '+corner; handle.dataset.corner=corner; node.append(handle);
    }
    layer.append(node); return node;
  }
  function cancel() { armed=false; tool.setAttribute('aria-pressed','false'); app.viewport.classList.remove('drawing-view'); }
  function clear() { cancel(); selected=undefined; refresh(); }
  function refresh() {
    layer?.remove(); layer=document.createElement('div');layer.className='view-outlines';app.world.append(layer);
    const canvas=pageMode(app.page)==='canvas'; panel.hidden=!canvas;tool.hidden=!canvas;
    if(!canvas)cancel();
    if(!current())selected=undefined;
    if(canvas)for(const v of app.page.views || [])outline(v);
    panel.replaceChildren(); if(!canvas)return;
    const details=document.createElement('details'); details.open=!!selected;
    const title=document.createElement('summary');title.textContent=`Views (${app.page.views?.length || 0})`;details.append(title);panel.append(details);
    const help=document.createElement('p');help.textContent='View: drag a rectangle. Drag its label/edge to move; use corner handles to resize. Preview after Saved.';details.append(help);
    const list=document.createElement('select');list.id='view-picker';list.setAttribute('aria-label','Edit view');list.add(new Option('Select a view',''));
    for(const v of app.page.views || [])list.add(new Option(v.name,v.id));list.value=selected || '';
    list.onchange=()=>{begin();selected=list.value;const v=current();if(v){const fit=fitView(v,app.camera.size);app.camera.set({...fit,zoom:Math.max(MIN_ZOOM,fit.zoom)});}refresh();};details.append(list);
    const v=current();if(!v)return;
    const name=document.createElement('input');name.id='view-name';name.setAttribute('aria-label','View name');name.value=v.name;
    name.onchange=()=>mutate(()=>{v.name=name.value;});details.append(name);
    const dimensions=document.createElement('div');dimensions.className='tool-row';
    for(const key of ['x','y','width','height']) {
      const label=document.createElement('label');label.textContent=key+' ';
      const input=document.createElement('input');input.type='number';input.step='any';input.value=v[key];input.setAttribute('aria-label','View '+key);
      input.onchange=()=>mutate(()=>{v[key]=Number(input.value);});label.append(input);dimensions.append(label);
    }
    details.append(dimensions);
    const controls=document.createElement('div');controls.className='tool-row';
    const index=app.page.views.indexOf(v);
    const up=button('Up',()=>mutate(()=>{const a=app.page.views;[a[index-1],a[index]]=[a[index],a[index-1]];}));up.disabled=index===0;
    const down=button('Down',()=>mutate(()=>{const a=app.page.views;[a[index+1],a[index]]=[a[index],a[index+1]];}));down.disabled=index===app.page.views.length-1;
    const isDefault=(app.page.defaultViewId || app.page.views[0].id)===v.id;
    const defaultButton=button(isDefault?'Default view':'Make default',()=>mutate(()=>{app.page.defaultViewId=v.id;}));defaultButton.disabled=isDefault;
    const preview=document.createElement('a');preview.textContent='Preview view ↗';preview.id='preview-view';preview.target='_blank';preview.rel='noopener';preview.href=routeURL(app.trail.ids,app.base,false,v.id);
    controls.append(up,down,defaultButton,button('Delete view',()=>mutate(()=>{
      app.page.views=app.page.views.filter(value=>value.id!==v.id);
      if(app.page.defaultViewId===v.id) { if(app.page.views.length)app.page.defaultViewId=app.page.views[0].id;else delete app.page.defaultViewId; }
      selected=undefined;
    })),preview);details.append(controls);
  }
  tool.onclick=()=>{begin();cancel();armed=true;tool.setAttribute('aria-pressed','true');app.viewport.classList.add('drawing-view');};
  function down(event, point) {
    const target=event.target.closest('.view-rect');
    if(!armed&&!target)return undefined;
    begin();event.preventDefault();
    const origin=app.camera.toWorld(point), creating=armed;
    if(target)selected=target.dataset.viewId;
    const v=creating?{id:crypto.randomUUID(),name:'View '+((app.page.views?.length || 0)+1),x:origin.x,y:origin.y,width:1,height:1}:current();
    if(!v)return undefined;
    const before={...v},corner=event.target.closest('[data-corner]')?.dataset.corner;
    // Preserve captured handles throughout the gesture.
    const node=creating?outline(v,true):target;pause();
    return {
      move(point,event) {
        const end=app.camera.toWorld(point),dx=end.x-origin.x,dy=end.y-origin.y,s=snapped(event),minimum=s?1:.1;
        if(creating) {
          const a={x:snap(origin.x,s),y:snap(origin.y,s)},b={x:snap(end.x,s),y:snap(end.y,s)};
          Object.assign(v,{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.max(minimum,Math.abs(a.x-b.x)),height:Math.max(minimum,Math.abs(a.y-b.y))});
        } else if(corner) {
          const right=before.x+before.width,bottom=before.y+before.height;
          v.x=corner.includes('w')?Math.min(right-minimum,snap(before.x+dx,s)):before.x;
          v.y=corner.includes('n')?Math.min(bottom-minimum,snap(before.y+dy,s)):before.y;
          v.width=corner.includes('w')?right-v.x:Math.max(minimum,snap(right+dx,s)-v.x);
          v.height=corner.includes('n')?bottom-v.y:Math.max(minimum,snap(bottom+dy,s)-v.y);
        } else {v.x=snap(before.x+dx,s);v.y=snap(before.y+dy,s);}
        place(node,v);
      },
      end(moved) {
        resume();cancel();
        if(creating&&moved){(app.page.views ||= []).push(v);if(app.page.views.length===1)app.page.defaultViewId=v.id;selected=v.id;}
        if(moved)changed(true);refresh();
        if(creating&&moved){const input=document.querySelector('#view-name');input.focus();input.select();}
      },
      cancel(){resume();if(!creating)Object.assign(v,before);cancel();refresh();},
    };
  }
  app.onViewRoute=id=>{selected=id;refresh();};
  refresh();return {refresh,down,clear,cancel,get active(){return armed;}};
}
