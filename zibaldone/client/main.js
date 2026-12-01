import { GRID, validatePage, elementBounds, linePoints, isMaximizable, isInteractive, canInvert, spaceURL, openingCamera } from './model.js';
import { selectedView, fallbackView } from './views.js';
import { pageMode, hexOrder } from './index-layout.js';
import { renderIndex, setNavigationLabel } from './index-view.js';
import { Camera } from './camera.js';
import { parseRoute, canvasURL, routeURL } from './routes.js';
import { createTrail } from './trail.js';
import { makeFileObject, fileContent, fileLink } from './file-view.js';
import { fileKind, isMedia } from './files.js';

export const fonts = {
  xanh: '"Xanh Mono", "Courier New", monospace',
  // Legacy saved selections now share the Xanh face without rewriting page JSON.
  mono: '"Xanh Mono", "Courier New", monospace',
  zenbones: '"Zenbones Mono", monospace',
  baskerville: 'Baskerville, "Baskerville Old Face", "Palatino Linotype", "Book Antiqua", Georgia, serif',
};

export function styleObject(node, element) {
  const box = elementBounds(element);
  Object.assign(node.style, {
    left: `${box.x * GRID}px`, top: `${box.y * GRID}px`,
    width: `${element.type === 'line' ? Math.max(1, box.width * GRID) : box.width * GRID}px`,
    height: `${element.type === 'line' ? Math.max(1, box.height * GRID) : box.height * GRID}px`,
    zIndex: element.zIndex ?? 0,
    fontFamily: fonts[element.font] || fonts.mono,
    fontSize: `${element.fontSize || 16}px`, textAlign: element.align || 'left',
    lineHeight: element.lineHeight ?? 1.4, letterSpacing: `${element.letterSpacing ?? 0}em`,
    boxShadow: element.type !== 'line' && element.shadow ? '0 4px 14px rgba(0,0,0,0.09)' : 'none',
  });
}

function svgNode(tag, attributes) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function updateLine(node, element) {
  const box = elementBounds(element);
  const points = linePoints(element).map(([x, y]) => `${(x - box.x) * GRID},${(y - box.y) * GRID}`).join(' ');
  for (const line of node.querySelectorAll('polyline')) line.setAttribute('points', points);
  const ink = node.querySelector('.line-ink');
  const width = element.strokeWidth ?? 1;
  ink.setAttribute('stroke-width', width);
  ink.setAttribute('stroke-dasharray', element.strokeStyle === 'dashed' ? `${6 * width} ${4 * width}` : element.strokeStyle === 'dotted' ? `0 ${3 * width}` : 'none');
  ink.setAttribute('stroke-linecap', element.strokeStyle === 'dotted' ? 'round' : 'butt');
  ink.setAttribute('marker-end', element.arrowhead && (box.width || box.height) ? `url(#${node.querySelector('marker').id})` : 'none');
}

export class Space {
  constructor(page, revision, trail, viewId) {
    this.trail = trail;
    this.page = page;
    this.requestedViewId = viewId;
    this.base = document.documentElement.dataset.spaceBase || '/personal/';
    this.revision = revision;
    this.viewport = document.querySelector('#viewport');
    this.world = document.querySelector('#world');
    this.nodes = new Map();
    this.localEditor = !!document.querySelector('meta[name=zibaldone-editor-token]');
    this.camera = new Camera(this.viewport, this.world, openingCamera(page, { width: this.viewport.clientWidth, height: this.viewport.clientHeight }), this.localEditor || pageMode(page) === 'canvas');
    this.camera.onChange = () => this.updateFocusControls();
    this.world.addEventListener('pointerover', event => {
      this.hoveredAsset = event.pointerType !== 'touch' && matchMedia('(any-hover: hover)').matches
        ? event.target.closest('.object') : null;
      this.updateAssetFeedback();
    });
    this.world.addEventListener('pointerout', event => {
      if (!this.hoveredAsset?.contains(event.relatedTarget)) {
        this.hoveredAsset = null;
        this.updateAssetFeedback();
      }
    });
    this.world.addEventListener('focusin', () => this.updateAssetFeedback());
    this.world.addEventListener('focusout', () => queueMicrotask(() => this.updateAssetFeedback()));
    this.dialog = document.querySelector('#focus-view');
    document.querySelector('#reset-view').onclick = () => this.resetView();
    document.querySelector('#close-focus').addEventListener('click', () => this.dialog.close());
    this.dialog.addEventListener('close', () => {
      document.querySelector('#focus-content video')?.pause();
      document.querySelector('#focus-content').replaceChildren();
      this.focusReturn?.focus({ preventScroll: true });
    });
    // The editor token is available before editor.js starts: never briefly wrap
    // the local authoring camera while its module is loading.
    if (!document.querySelector('meta[name=zibaldone-editor-token]')) {
      // Public bounds are a selected rectangle, never a wrapping boundary.
      this.boundsObserver = new ResizeObserver(() => this.invalidateBounds());
      this.world.addEventListener('load', () => this.invalidateBounds(), true);
      document.fonts.ready.then(() => this.invalidateBounds());
      document.fonts.addEventListener('loadingdone', () => this.invalidateBounds());
    }
    this.render();
    this.resetView();
    document.title = `${page.slug === 'home' ? 'A place in space' : page.slug.replaceAll('-', ' ')} — Zibaldone`;
  }
  render() {
    for (const video of document.querySelectorAll('#world video, #index-page video')) video.pause();
    this.nodes.clear();
    this.bounds = null;
    this.indexActive = pageMode(this.page) === 'index' && !this.localEditor;
    this.camera.setView(null, false);
    this.camera.setEnabled(!this.indexActive);
    document.querySelector('#canvas-shell').hidden = this.indexActive;
    document.querySelector('#view-navigation').hidden = true;
    document.querySelector('#canvas-shell').classList.remove('has-views');
    this.viewport.hidden = this.indexActive;
    document.querySelector('#index-page').hidden = !this.indexActive;
    document.querySelector('#reset-view').hidden = this.indexActive || this.localEditor;
    document.body.classList.toggle('index-mode', this.indexActive);
    this.boundsObserver?.disconnect();
    document.querySelector('#index-page').replaceChildren();
    if (this.indexActive) { this.world.replaceChildren(); renderIndex(this, fonts); window.scrollTo(0, 0); return; }
    this.world.replaceChildren(...this.page.elements.map(element => this.makeObject(element)));
    if (!this.localEditor) this.selectView(this.requestedViewId);
    this.updateFocusControls();
    if (this.boundsObserver) {
      this.boundsObserver.disconnect(); this.boundsObserver.observe(this.viewport);
      for (const node of this.nodes.values()) this.boundsObserver.observe(node.querySelector('.content') || node);
      this.invalidateBounds();
    }
  }
  invalidateBounds() {
    if (!this.boundsObserver || this.indexActive) return;
    cancelAnimationFrame(this.boundsFrame);
    this.boundsFrame = requestAnimationFrame(() => {
      if (this.indexActive) return;
      const measured = this.measureBounds();
      // Transformed DOM ranges round to device pixels. Ignore sub-layout-pixel
      // measurement noise so repeated fits/reset never walk the camera.
      if (!this.bounds || !measured || Object.keys(measured).some(k => Math.abs(measured[k] - this.bounds[k]) > 1 / (64 * GRID))) this.bounds = measured;
      if (!this.page.views?.length) this.camera.setView(fallbackView(this.bounds), false);
      this.updateViewAccess();
    });
  }
  selectView(id) {
    this.requestedViewId = id;
    if (this.indexActive || this.localEditor) return;
    const view = selectedView(this.page, id);
    this.activeViewId = view?.id;
    const nav = document.querySelector('#view-navigation'), shell = document.querySelector('#canvas-shell');
    const multiple = (this.page.views?.length || 0) > 1;
    nav.hidden = !multiple; shell.classList.toggle('has-views', multiple); nav.replaceChildren();
    if (multiple) {
      const heading = document.createElement('p'); heading.textContent = '@views'; nav.append(heading);
      for (const [position, v] of this.page.views.entries()) {
        const link = document.createElement('a'); setNavigationLabel(link, { name: v.name, code: hexOrder(position) });
        link.href = routeURL(this.trail.ids, this.base, false, v.id);
        if (v.id === this.activeViewId) link.setAttribute('aria-current', 'true');
        link.onclick = event => {
          if (link.href === location.href && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); this.resetView(); }
        };
        nav.append(link);
      }
    }
    this.bounds = this.measureBounds();
    this.camera.setView(view || fallbackView(this.bounds));
    this.updateViewAccess();
  }
  updateViewAccess() {
    const v = this.camera.view;
    for (const [id, node] of this.nodes) {
      const b = this.visualBounds?.get(id);
      node.inert = !!(v && b && (b.maxX <= v.x || b.minX >= v.x + v.width || b.maxY <= v.y || b.minY >= v.y + v.height));
    }
  }
  resetView() {
    if (this.indexActive) return;
    if (this.localEditor) this.camera.set(openingCamera(this.page, this.camera.size, this.bounds));
    else this.camera.setView(this.camera.view);
  }
  measureBounds() {
    this.visualBounds = new Map();
    if (!this.page.elements.length) return null;
    const origin = this.world.getBoundingClientRect(), scale = GRID * this.camera.value.zoom;
    const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const element of this.page.elements) {
      const node = this.nodes.get(element.id), box = elementBounds(element);
      let left = box.x * GRID, top = box.y * GRID, right = left + box.width * GRID, bottom = top + box.height * GRID;
      let margin = 6; // Focus outlines, glyph overhang and antialiasing.
      if (element.type === 'line') {
        // Default SVG miter joins and the rotated 8×8 stroke-unit arrow marker.
        margin += (element.arrowhead ? 9 : 4) * (element.strokeWidth ?? 1);
      } else {
        if (element.type === 'text' || element.type === 'file' && element.display === 'attach') {
          const content = node.querySelector('.content'), range = document.createRange();
          range.selectNodeContents(content);
          const text = range.getBoundingClientRect();
          if (text.width || text.height) {
            left = Math.min(left, (text.left - origin.left) / this.camera.value.zoom);
            top = Math.min(top, (text.top - origin.top) / this.camera.value.zoom);
            right = Math.max(right, (text.right - origin.left) / this.camera.value.zoom);
            bottom = Math.max(bottom, (text.bottom - origin.top) / this.camera.value.zoom);
          }
          right = Math.max(right, box.x * GRID + content.scrollWidth);
          bottom = Math.max(bottom, box.y * GRID + content.scrollHeight);
          margin = Math.max(margin, element.fontSize * 0.25);
        }
        if (element.shadow) margin += 32;
        // Automatic framing includes an asset's existing secondary focus target.
        if (node.querySelector('.focus-object')) {
          right = Math.max(right, (box.x + box.width) * GRID + 40);
          bottom = Math.max(bottom, box.y * GRID + 40);
        }

      }
      this.visualBounds.set(element.id, { minX: (left-margin)/GRID, minY: (top-margin)/GRID, maxX: (right+margin)/GRID, maxY: (bottom+margin)/GRID });
      bounds.minX = Math.min(bounds.minX, (left - margin) / GRID);
      bounds.minY = Math.min(bounds.minY, (top - margin) / GRID);
      bounds.maxX = Math.max(bounds.maxX, (right + margin) / GRID);
      bounds.maxY = Math.max(bounds.maxY, (bottom + margin) / GRID);
    }
    for (const key of Object.keys(bounds)) bounds[key] = Math.round(bounds[key] * GRID * 64) / (GRID * 64);
    return scale > 0 && Object.values(bounds).every(Number.isFinite) ? bounds : null;
  }
  makeObject(element) {
    const node = document.createElement('article');
    node.className = `object ${element.type}-object`;
    node.dataset.id = element.id;
    node.dataset.interactive = isInteractive(element);
    node.classList.toggle('inverts', canInvert(element));
    styleObject(node, element);
    if (element.type === 'file') {
      makeFileObject(node, element, this); this.nodes.set(element.id, node); return node;
    }
    if (element.type === 'line') {
      node.setAttribute('aria-hidden', 'true');
      const svg = svgNode('svg', { class: 'line-drawing', width: '100%', height: '100%', 'aria-hidden': 'true' });
      const defs = svgNode('defs', {});
      const marker = svgNode('marker', { id: `arrow-${this.page.slug}-${element.id}`, viewBox: '0 0 8 8', refX: 8, refY: 4, markerWidth: 8, markerHeight: 8, orient: 'auto' });
      marker.append(svgNode('path', { d: 'M0 0 L8 4 L0 8 Z', fill: 'currentColor' }));
      defs.append(marker);
      svg.append(defs, svgNode('polyline', { class: 'line-ink', stroke: 'currentColor', fill: 'none' }),
        svgNode('polyline', { class: 'line-hit', stroke: 'transparent', fill: 'none', 'stroke-width': 14, 'vector-effect': 'non-scaling-stroke' }));
      node.append(svg);
      updateLine(node, element);
      this.nodes.set(element.id, node);
      return node;
    }
    const content = document.createElement(element.href ? 'a' : 'div');
    content.className = 'content';
    if (element.href) content.href = canvasURL(element.href, this.trail.ids, this.base, false, location.origin);
    else if (isMaximizable(element)) {
      content.tabIndex = 0;
      content.setAttribute('role', 'button');
      content.setAttribute('aria-haspopup', 'dialog');
    }
    if (element.type === 'text') content.textContent = element.text;
    else {
      const img = document.createElement('img');
      img.src = spaceURL(element.src, this.base);
      img.alt = element.alt;
      img.draggable = false;
      img.style.objectFit = element.lockAspect === false ? 'fill' : 'contain';
      content.append(img);
    }
    content.addEventListener('click', e => {
      if (this.editing) { e.preventDefault(); return; }
      if (!element.href) this.focus(element, content);
    });
    content.addEventListener('keydown', e => {
      if (!this.editing && !element.href && e.key === 'Enter') { e.preventDefault(); this.focus(element, content); }
    });
    content.addEventListener('dragstart', e => e.preventDefault());
    node.append(content);
    if (element.href && isMaximizable(element)) {
      const focus = document.createElement('button');
      focus.className = 'focus-object';
      focus.textContent = '↗';
      focus.title = 'View in isolation';
      focus.setAttribute('aria-label', `View ${element.type === 'image' ? element.alt || 'image' : element.text.slice(0, 60) || 'text'} in isolation`);
      focus.addEventListener('click', () => this.focus(element, focus));
      node.append(focus);
    }
    this.nodes.set(element.id, node);
    return node;
  }
  updateFocusControls() {
    const size = matchMedia('(pointer: coarse)').matches ? 40 : 30;
    for (const button of this.world.querySelectorAll('.focus-object')) {
      const box = button.parentElement.style;
      // Keep the arrow in world space, but remove unusably small targets from
      // both pointer hit testing and keyboard navigation.
      button.hidden = Math.min(size, parseFloat(box.width), parseFloat(box.height)) * this.camera.value.zoom < 24;
    }
  }
  update(element) {
    const node = this.nodes.get(element.id);
    styleObject(node, element);
    if (element.type === 'line') updateLine(node, element);
    this.updateAssetFeedback();
    this.invalidateBounds();
  }
  updateAssetFeedback() {
    const active = document.activeElement;
    const focused = this.world.contains(active) && active.matches(':focus-visible') ? active.closest('.object') : null;
    const node = this.hoveredAsset?.isConnected ? this.hoveredAsset : focused;
    const element = !this.editing && this.page.elements.find(e => e.id === node?.dataset.id);
    if (this.indexActive || !element || !canInvert(element)) { delete this.viewport.dataset.feedback; return; }
    for (const key of ['x', 'y', 'width', 'height']) this.viewport.style.setProperty(`--asset-${key}`, element[key]);
    this.viewport.dataset.feedback = element.id;
  }
  focus(element, returnTo = document.activeElement) {
    if (!isMaximizable(element)) return;
    this.camera.releaseSpace();
    this.focusReturn = returnTo;
    const container = document.querySelector('#focus-content');
    container.className = isMedia(element) || element.type === 'file' && ['image','video'].includes(fileKind(element.filename)) ? 'focus-image' : 'focus-text';
    if (element.type === 'file') {
      this.nodes.get(element.id)?.querySelector('video')?.pause();
      const content = fileContent(element, this, true);
      content.style.fontFamily = fonts[element.font];
      content.style.fontSize = `${Math.max(16, Math.min(32, element.fontSize))}px`;
      content.style.lineHeight = element.lineHeight ?? 1.4;
      content.style.letterSpacing = `${element.letterSpacing ?? 0}em`;
      content.style.textAlign = element.align || 'left';
      const download = fileLink(element, this.base, 'Download source'); download.classList.add('file-download');
      container.replaceChildren(content, download);
    } else if (element.type === 'image') {
      const img = document.createElement('img');
      img.src = spaceURL(element.src, this.base);
      img.alt = element.alt;
      container.replaceChildren(img);
    } else {
      const text = document.createElement('div');
      text.textContent = element.text;
      text.style.fontFamily = fonts[element.font];
      text.style.fontSize = `${Math.max(16, Math.min(32, element.fontSize))}px`;
      text.style.textAlign = element.align || 'left';
      text.style.lineHeight = element.lineHeight ?? 1.6;
      text.style.letterSpacing = `${element.letterSpacing ?? 0}em`;
      container.replaceChildren(text);
    }
    this.dialog.showModal();
    this.dialog.scrollTop = 0;
    document.querySelector('#close-focus').focus({ preventScroll: true });
  }
}

export const ready = new Promise(resolve => {
  const base = document.documentElement.dataset.spaceBase || '/personal/';
  const trail = createTrail([], base, new Map());
  let app, request = 0, cachedCatalog;
  trail.load = async hash => {
    const sequence = ++request;
    document.documentElement.dataset.loading = 'true';
    app?.routePending?.(true);
    try {
      let catalog = cachedCatalog;
      const samePage = app && !app.invalid && catalog && parseRoute(hash, new Set(catalog.pages.map(p => p.slug)), catalog.legacy).slug === app.page.slug;
      if (!samePage) {
        const response = await fetch(`${base}catalog.json`, { cache: 'no-cache' });
        if (!response.ok) throw new Error('Could not load the canvas index.');
        catalog = cachedCatalog = await response.json();
      }
      const pages = new Map(catalog.pages.map(page => [page.slug, page]));
      const route = parseRoute(hash, new Set(pages.keys()), catalog.legacy);
      if (sequence !== request) return;
      const notice = document.querySelector('#notice');
      if (route.error) {
        if (app) app.invalid = true;
        app?.beforePageChange?.();
        document.querySelector('#canvas-shell').hidden = true;
        document.querySelector('#viewport').hidden = true;
        document.querySelector('#index-page').hidden = true;
        document.querySelector('#reset-view').hidden = true;
        app?.camera.setEnabled(false);
        for (const id of ['editor-tools', 'properties']) { const node = document.getElementById(id); if (node) node.hidden = true; }
        trail.setRoute([], pages); notice.replaceChildren(document.createTextNode(route.error + ' ')); notice.hidden = false;
        if (route.migration?.professional) {
          const link = document.createElement('a'); link.href = route.migration.professional;
          link.textContent = 'Read the existing professional page'; notice.append(link, document.createTextNode(' · '));
        }
        const home = document.createElement('a'); home.href = routeURL(['home'], base, !!document.querySelector('meta[name=zibaldone-editor-token]')); home.textContent = 'Open home'; notice.append(home);
        return;
      }
      if (app && !app.invalid && app.page.slug === route.slug) {
        const viewId = app.page.views?.some(v => v.id === route.viewId) ? route.viewId : undefined;
        trail.setRoute(route.trail, pages, viewId);
        app.dialog.close(); app.selectView(viewId); app.onViewRoute?.(viewId);
        return;
      }
      const response = await fetch(`${base}pages/${route.slug}.json`, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`Could not open this space (${response.status}).`);
      const page = validatePage(await response.json(), route.slug);
      if (sequence !== request) return;
      app?.beforePageChange?.();
      const viewId = page.views?.some(v => v.id === route.viewId) ? route.viewId : undefined;
      trail.setRoute(route.trail, pages, viewId); notice.hidden = true; notice.replaceChildren();
      document.querySelector('#viewport').hidden = false;
      if (!app) { app = new Space(page, response.headers.get('ETag'), trail, viewId); resolve(app); }
      else {
        app.dialog.close(); app.page = page; app.requestedViewId = viewId; app.revision = response.headers.get('ETag');
        app.hoveredAsset = null; app.render(); app.resetView(); app.updateAssetFeedback();
        app.afterPageChange?.();
      }
      app.invalid = false; document.documentElement.dataset.slug = page.slug;
      document.title = `${page.slug === 'home' ? 'A place in space' : page.slug.replaceAll('-', ' ')} — Zibaldone`;
    } catch (error) {
      if (sequence === request) { const notice = document.querySelector('#notice'); notice.hidden = false; notice.textContent = error.message; }
    } finally { if (sequence === request) { delete document.documentElement.dataset.loading; app?.routePending?.(false); } }
  };
  trail.load(location.hash);
});
