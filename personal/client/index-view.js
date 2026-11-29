import { indexLayout } from './index-layout.js';
import { canvasURL } from './routes.js';
import { spaceURL, elementBounds, GRID } from './model.js';
import { fileContent } from './file-view.js';

export function renderIndex(app, fonts) {
  const root = document.querySelector('#index-page'), layout = indexLayout(app.page);
  root.replaceChildren(); root.classList.toggle('has-image', !!layout.image);
  const type = (node, e, heading = false) => {
    node.style.fontFamily = fonts[e.font] || fonts.xanh;
    node.style.fontSize = `${Math.max(16, Math.min(heading ? 56 : 28, e.fontSize || 18))}px`;
    node.style.lineHeight = e.lineHeight ?? 1.4;
    node.style.letterSpacing = `${e.letterSpacing ?? 0}em`;
    node.style.textAlign = e.align || 'left';
  };
  const text = (e, tag = 'p') => {
    const node = document.createElement(tag); node.dataset.elementId = e.id; type(node, e, tag === 'h1');
    if (e.href) {
      const a = document.createElement('a'); a.href = canvasURL(e.href, app.trail.ids, app.base, false, location.origin); a.textContent = e.text; node.append(a);
    } else node.textContent = e.text;
    return node;
  };
  const picture = e => {
    const img = new Image(); img.src = spaceURL(e.src, app.base); img.alt = e.alt ?? e.label ?? e.filename ?? '';
    img.dataset.elementId = e.id;
    if (!e.href) return img;
    const a = document.createElement('a'); a.href = canvasURL(e.href, app.trail.ids, app.base, false, location.origin); a.append(img); return a;
  };
  const main = document.createElement('div'); main.className = 'index-copy';
  if (layout.heading) main.append(text(layout.heading, 'h1'));
  if (layout.intro) main.append(text(layout.intro));
  const nav = document.createElement('nav'); nav.setAttribute('aria-label', 'Page links');
  const links = document.createElement('ol');
  for (const e of layout.links) links.append(text(e, 'li'));
  nav.append(links); if (layout.links.length) main.append(nav); root.append(main);
  if (layout.image) { const figure = document.createElement('div'); figure.className = 'index-image'; figure.append(picture(layout.image)); root.append(figure); }
  const extras = document.createElement('div'); extras.className = 'index-extras';
  for (const e of layout.extras) {
    const article = document.createElement('article'); article.dataset.elementId = e.id; type(article, e);
    if (e.type === 'text') article.append(text(e));
    else if (e.type === 'image') article.append(picture(e));
    else if (e.type === 'file') article.append(fileContent(e, app, e.display === 'render'));
    else {
      const node = app.makeObject(e), svg = node.querySelector('svg'), box = elementBounds(e);
      const margin = 10 * (e.strokeWidth || 1), width = Math.max(1, box.width * GRID) + margin * 2, height = Math.max(1, box.height * GRID) + margin * 2;
      svg.setAttribute('viewBox', `${-margin} ${-margin} ${width} ${height}`);
      svg.style.aspectRatio = `${width} / ${height}`;
      article.append(svg);
    }
    extras.append(article);
  }
  if (layout.extras.length) root.append(extras);
}
