// Rectangles use the same grid units as authored objects (24 CSS px at zoom 1).
export function validateViews(page) {
  if (page.views !== undefined && (!Array.isArray(page.views) || page.views.length > 200)) throw new Error('A page supports up to 200 views.');
  const ids = new Set();
  for (const v of page.views || []) {
    if (!v || typeof v.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v.id) || v.id.length > 100 || ids.has(v.id)) throw new Error('Views need unique, stable IDs.');
    ids.add(v.id);
    if (typeof v.name !== 'string' || !v.name.trim() || v.name.length > 200) throw new Error('Give each view a name (up to 200 characters).');
    if (!['x','y','width','height'].every(k => Number.isFinite(v[k]) && Number.isFinite(v[k] * 24)) || v.width <= 0 || v.height <= 0 || !Number.isFinite(v.x + v.width) || !Number.isFinite(v.y + v.height)) throw new Error('Views need finite coordinates and positive width and height.');
  }
  if (page.defaultViewId !== undefined && !ids.has(page.defaultViewId)) throw new Error('The default view must exist on this page.');
}
export function selectedView(page, id) {
  return page.views?.find(v => v.id === id) || page.views?.find(v => v.id === page.defaultViewId) || page.views?.[0];
}
export function fallbackView(bounds) {
  // Bounds already include actual text overflow, strokes and shadows. Half a
  // grid unit adds a compact white margin, without changing any saved content.
  if (!bounds) return { x: -1, y: -1, width: 2, height: 2 };
  return { x: bounds.minX - .5, y: bounds.minY - .5, width: Math.max(1, bounds.maxX - bounds.minX) + 1, height: Math.max(1, bounds.maxY - bounds.minY) + 1 };
}
export function fitView(rect, size) {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2,
    zoom: Math.min(8, Math.max(1, size.width) / (24 * rect.width), Math.max(1, size.height) / (24 * rect.height)) };
}
export function clampView(camera, rect, size) {
  const fit = fitView(rect, size), zoom = Math.max(fit.zoom, Math.min(8, camera.zoom));
  if (zoom === fit.zoom) return fit;
  const clamp = (value, start, length, pixels) => {
    const half = pixels / (48 * zoom);
    return half * 2 >= length * (1 - 1e-12) ? start + length / 2 : Math.max(start + half, Math.min(start + length - half, value));
  };
  return { x: clamp(camera.x, rect.x, rect.width, size.width), y: clamp(camera.y, rect.y, rect.height, size.height), zoom };
}
