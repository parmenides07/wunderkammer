import { pageMode, suggestIndex, indexLayout, indexImage, navigationLabel, validIndexCode } from './index-layout.js';

export function mountIndexEditor({ app, change, labelInput, textInput, textEnd, report }) {
  const mode = document.querySelector('#page-mode'), panel = document.querySelector('#index-settings');
  const label = e => (e.text || e.label || e.alt || e.filename || e.id).slice(0, 75);
  const button = (text, action) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = () => { try { action(); } catch (error) { report(error); } }; return b; };
  const mutate = operation => {
    try { change(operation); } catch (error) { report(error); }
    refresh(true);
  };
  const mapping = () => app.page.index ||= suggestIndex(app.page);
  const addText = (text, href, fontSize = 18) => {
    const e = { id: crypto.randomUUID(), type: 'text', x: app.camera.value.x, y: app.camera.value.y,
      width: 12, height: 5, font: 'xanh', fontSize, text, ...(href ? { href } : {}) };
    app.page.elements.push(e); return e.id;
  };
  const assign = (role, id) => {
    const m = mapping();
    for (const key of ['heading', 'intro', 'image']) if (m[key] === id) m[key] = null;
    m.links = m.links.filter(value => value !== id); m.hidden = (m.hidden || []).filter(value => value !== id);
    m[role] = id || null;
  };
  mode.onchange = () => mutate(() => {
    app.page.mode = mode.value;
    if (mode.value === 'index') mapping();
  });
  function refresh(force = false) {
    mode.value = pageMode(app.page); panel.hidden = mode.value !== 'index';
    if (panel.hidden) return;
    if (!force && panel.contains(document.activeElement) && document.activeElement.matches('input,textarea,select')) return;
    panel.replaceChildren();
    const help = document.createElement('p');
    help.textContent = 'Index names and hex codes are independent of canvas text. Dots resize automatically. Preview after Saved.';
    panel.append(help);
    const m = app.page.index || suggestIndex(app.page);
    const row = title => { const div = document.createElement('div'); div.className = 'index-setting'; const span = document.createElement('span'); span.textContent = title; div.append(span); panel.append(div); return div; };
    const input = (e, field, multiline = false) => {
      const n = document.createElement(multiline ? 'textarea' : 'input');
      n.value = e[field] || ''; n.setAttribute('aria-label', `${field === 'text' ? 'Text' : 'Link'} for ${label(e)}`);
      if (field === 'text') { n.oninput = () => textInput(e, n.value); n.onchange = textEnd; }
      else { n.setAttribute('list','canvas-links'); n.onchange = () => mutate(() => { e.href = n.value; }); }
      return n;
    };
    for (const [role, title] of [['heading','Heading'],['intro','Introduction'],['image','Featured image']]) {
      const line = row(title), select = document.createElement('select'); select.id = `index-${role}`; select.setAttribute('aria-label',title);
      select.add(new Option('None', ''));
      for (const e of app.page.elements.filter(e => role === 'image' ? indexImage(e) : e.type === 'text')) select.add(new Option(label(e), e.id));
      select.value = m[role] || ''; select.onchange = () => mutate(() => assign(role, select.value)); line.append(select);
      const e = app.page.elements.find(e => e.id === m[role]);
      if (e && role !== 'image') line.append(input(e, 'text', true));
      if (role !== 'image') line.append(button(`New ${title.toLowerCase()}`, () => mutate(() => assign(role, addText(role === 'heading' ? 'Title' : 'Introduction', undefined, role === 'heading' ? 32 : 18)))));
      else line.append(button('Upload image', () => document.querySelector('#add-image').click()));
    }
    const list = row('Navigation links'); list.id = 'index-link-list';
    for (const [i, id] of m.links.entries()) {
      const e = app.page.elements.find(e => e.id === id); if (!e) continue;
      const entry = document.createElement('div'); entry.className = 'tool-row'; entry.dataset.indexId = id;
      const initial = navigationLabel(e.text, i, m.labels && Object.hasOwn(m.labels, id) ? m.labels[id] : undefined);
      for (const field of ['name','code']) {
        const control = document.createElement('input'); control.value = initial[field]; control.dataset.labelField = field;
        control.setAttribute('aria-label', `${field === 'name' ? 'Name' : 'Hex code'} for ${initial.name}`);
        if (field === 'code') { control.className = 'index-code'; control.title = 'Hexadecimal ordering code; leading zeros are preserved'; }
        control.oninput = () => {
          const value = control.value;
          const valid = field === 'name' ? !!value.trim() && value.length <= 1000 : validIndexCode(value);
          control.setCustomValidity(valid ? '' : field === 'name' ? 'Enter a name (up to 1000 characters).' : 'Use hexadecimal digits, optionally prefixed with 0x.');
          if (valid) labelInput(() => {
            const labels = mapping().labels ||= {};
            Object.defineProperty(labels, id, { value: { ...(Object.hasOwn(labels, id) ? labels[id] : { name: initial.name, code: initial.code }), [field]: value }, enumerable: true, writable: true, configurable: true });
          });
        };
        control.onchange = () => { if (!control.checkValidity()) { report(new Error(control.validationMessage)); refresh(true); } else textEnd(); };
        entry.append(control);
      }
      entry.append(input(e,'href'));
      const up = button('Up', () => mutate(() => { const links = mapping().links; [links[i-1],links[i]] = [links[i],links[i-1]]; })); up.disabled = i === 0;
      const down = button('Down', () => mutate(() => { const links = mapping().links; [links[i+1],links[i]] = [links[i],links[i+1]]; })); down.disabled = i === m.links.length - 1;
      entry.append(up,down,button('Remove from index', () => mutate(() => { const m = mapping(); m.links = m.links.filter(value => value !== id); m.hidden = [...(m.hidden || []), id]; })));
      list.append(entry);
    }
    const available = document.createElement('select'); available.id = 'index-existing-link'; available.setAttribute('aria-label','Existing link'); available.add(new Option('Choose an existing link',''));
    for (const e of app.page.elements.filter(e => e.type === 'text' && e.href && !m.links.includes(e.id))) available.add(new Option(label(e),e.id));
    available.onchange = () => { if (available.value) mutate(() => {
      const id = available.value, m = mapping();
      for (const role of ['heading','intro','image']) if (m[role] === id) m[role] = null;
      m.hidden = (m.hidden || []).filter(value => value !== id); m.links.push(id);
    }); };
    list.append(available,button('New navigation link', () => mutate(() => { mapping().links.push(addText('New link','/personal/#/home')); })));
    const { extras } = indexLayout(app.page);
    const other = document.createElement('details'); other.id = 'index-review';
    const summary = document.createElement('summary'); summary.textContent = `Other elements: ${extras.length} shown below the index, ${(m.hidden || []).length} hidden`;
    other.append(summary);
    for (const e of extras) {
      const line = document.createElement('div'); line.append(document.createTextNode(label(e) + ' '),button('Hide from index', () => mutate(() => { const m=mapping(); m.hidden=[...(m.hidden || []),e.id]; }))); other.append(line);
    }
    for (const id of m.hidden || []) {
      const e = app.page.elements.find(e => e.id === id); if (!e) continue;
      const line = document.createElement('div'); line.append(document.createTextNode(label(e) + ' '),button('Restore', () => mutate(() => { mapping().hidden = mapping().hidden.filter(value => value !== id); }))); other.append(line);
    }
    panel.append(other);
  }
  refresh(true); return { refresh };
}
