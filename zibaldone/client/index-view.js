import { indexLayout, navigationLabel } from './index-layout.js';
import { canvasURL } from './routes.js';
import { spaceURL, elementBounds, GRID } from './model.js';
import { fileContent } from './file-view.js';

// Ordinary anchors with flexible dot leaders; dots are decorative for readers.
export function setNavigationLabel(link, { name, code, arrow = '' }) {
  link.classList.add('navigation-entry'); link.replaceChildren();
  const title = document.createElement('span'); title.className = 'navigation-name'; title.textContent = name;
  const dots = document.createElement('span'); dots.className = 'navigation-dots'; dots.setAttribute('aria-hidden', 'true'); dots.textContent = '.'.repeat(256);
  const number = document.createElement('span'); number.className = 'navigation-code'; number.textContent = code;
  number.id = 'navigation-code-' + crypto.randomUUID();
  link.setAttribute('aria-label', name); link.setAttribute('aria-describedby', number.id);
  link.append(title, dots, number);
  if (arrow) { const mark = document.createElement('span'); mark.className = 'navigation-arrow'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = arrow; number.append(' ', mark); }
}

export function renderIndex(app, fonts) {
  const root = document.querySelector('#index-page'), layout = indexLayout(app.page);
  root.replaceChildren(); root.classList.toggle('has-image', !!layout.image);
  const type = (node, e) => {
    node.style.fontFamily = fonts[e.font] || fonts.xanh;
    node.style.lineHeight = e.lineHeight ?? 1.4;
    node.style.letterSpacing = `${e.letterSpacing ?? 0}em`;
    node.style.textAlign = e.align || 'left';
  };
  const text = (e, tag = 'p') => {
    const node = document.createElement(tag); node.dataset.elementId = e.id; type(node, e);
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
  for (const [position, e] of layout.links.entries()) {
    const row = text(e, 'li');
    const labels = app.page.index?.labels;
    setNavigationLabel(row.querySelector('a'), navigationLabel(e.text, position, labels && Object.hasOwn(labels, e.id) ? labels[e.id] : undefined));
    links.append(row);
  }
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
