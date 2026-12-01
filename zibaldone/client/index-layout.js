import { fileKind } from './files.js';

export const pageMode = page => page.mode || 'canvas';
export const indexImage = e => e.type === 'image' || e.type === 'file' && fileKind(e.filename, e.plainText) === 'image';
const readingOrder = (a, b) => a.y - b.y || a.x - b.x;
export const validIndexCode = code => typeof code === 'string' && /^(?:0x)?[0-9a-f]{1,16}$/i.test(code);
export const hexOrder = position => position.toString(16).padStart(2, '0');
export function navigationLabel(text, position, override) {
  // Existing handwritten leaders retain their codes, including case/zeroes.
  const match = text.match(/^([\s\S]+?)\.{2,}\s*((?:0x)?[0-9a-f]+)\s*(→|↗)?\s*$/i);
  return { name: override?.name ?? (match ? match[1].trimEnd() : text),
    code: override?.code ?? (match ? match[2] : hexOrder(position)), arrow: match?.[3] || '' };
}

export function suggestIndex(page) {
  const text = page.elements.filter(e => e.type === 'text' && !e.href);
  const heading = [...text].sort((a, b) => b.fontSize - a.fontSize || readingOrder(a, b))[0];
  return {
    heading: heading?.id || null,
    intro: text.filter(e => e !== heading).sort(readingOrder)[0]?.id || null,
    links: page.elements.filter(e => e.type === 'text' && e.href).sort(readingOrder).map(e => e.id),
    image: page.elements.filter(indexImage).sort((a, b) => b.width * b.height - a.width * a.height)[0]?.id || null,
  };
}
export function indexLayout(page) {
  const mapping = page.index || suggestIndex(page), byId = new Map(page.elements.map(e => [e.id, e]));
  const heading = byId.get(mapping.heading)?.type === 'text' ? byId.get(mapping.heading) : null;
  const intro = byId.get(mapping.intro)?.type === 'text' ? byId.get(mapping.intro) : null;
  const image = byId.has(mapping.image) && indexImage(byId.get(mapping.image)) ? byId.get(mapping.image) : null;
  const links = (mapping.links || []).map(id => byId.get(id)).filter(e => e?.type === 'text' && e.href);
  const used = new Set([heading?.id, intro?.id, image?.id, ...links.map(e => e.id), ...(mapping.hidden || [])]);
  return { heading, intro, image, links, extras: page.elements.filter(e => !used.has(e.id)) };
}
export function validateIndex(page) {
  if (page.mode !== undefined && !['canvas', 'index'].includes(page.mode)) throw new Error('Page mode must be canvas or index.');
  const m = page.index;
  if (m === undefined) return;
  if (!m || typeof m !== 'object' || Array.isArray(m) || !Array.isArray(m.links)) throw new Error('Index layout needs an ordered links list.');
  const used = new Set();
  if (m.labels !== undefined) {
    if (!m.labels || typeof m.labels !== 'object' || Array.isArray(m.labels)) throw new Error('Index labels must be keyed by element ID.');
    for (const [id, label] of Object.entries(m.labels)) {
      if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id) || !label || typeof label.name !== 'string' || !label.name.trim() || label.name.length > 1000 || !validIndexCode(label.code))
        throw new Error('Index labels need a name and a hexadecimal code (up to 16 digits).');
    }
  }
  if (m.hidden !== undefined && !Array.isArray(m.hidden)) throw new Error('Hidden index elements must be a list.');
  for (const [role, ids] of [['heading', [m.heading]], ['intro', [m.intro]], ['image', [m.image]], ['links', m.links], ['hidden', m.hidden || []]]) {
    for (const id of ids) {
      if (id == null && role !== 'links') continue;
      if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id) || used.has(id)) throw new Error('Index roles must reference distinct element IDs.');
      used.add(id);
      // Deleted or repurposed elements leave harmless references; the renderer
      // ignores incompatible roles and preserves remaining material as extras.
    }
  }
}
