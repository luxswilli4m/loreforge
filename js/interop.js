// Moving worlds in and out of Loreforge.
// Import: World Anvil and Kanka exports (zip), Obsidian vaults and Markdown folders (a folder or a zip), and
// Loreforge backups. Everything becomes "pages" first, so the preview can show what's coming and let you choose
// which category each group lands in; then entries are made, [[links]] become @mentions, and pictures are kept.
// Export: the world as Markdown files in folders, readable anywhere and ready to open as an Obsidian vault.
import { W, state, uid, save, TYPES, createWorld, openWorld, importWorld, importFiles, normalizeWorld } from './store.js';
import { assetPut } from './db.js';
import * as A from './assets.js';

let Z = null; const zipLib = () => Z ||= import('./vendor/fflate.js');
const IMG = /\.(png|jpe?g|webp|gif|avif|svg)$/i;
const base = p => p.split('/').pop();
const stem = p => base(p).replace(/\.[^.]+$/, '');
const dec = u8 => new TextDecoder().decode(u8);

// ---------- reading what was picked: files, a folder, or zips, into one map of path → bytes ----------
export async function readPicked(fileList) {
  const files = {};
  for (const f of fileList) {
    const path = f.webkitRelativePath || f.name, buf = new Uint8Array(await f.arrayBuffer());
    if (/\.zip$/i.test(f.name)) { const { unzipSync } = await zipLib(); const z = unzipSync(buf); for (const [p, v] of Object.entries(z)) if (!p.endsWith('/') && !/(^|\/)(__MACOSX|\.obsidian|\.trash)\//.test(p)) files[p] = v; }
    else if (!/(^|\/)(\.obsidian|\.trash)\//.test(path)) files[path] = buf;
  }
  return files;
}

// ---------- what kind of export is it? ----------
export function detect(files) {
  const paths = Object.keys(files), jsons = paths.filter(p => /\.json$/i.test(p)), mds = paths.filter(p => /\.md$/i.test(p) && !/(^|\/)info\.md$/i.test(p));
  if (paths.length === 1 && jsons.length === 1) { try { const d = JSON.parse(dec(files[jsons[0]])); if (d.app === 'loreforge' || d.world?.entries) return 'loreforge'; } catch { /* not ours */ } }
  if (paths.some(p => /(^|\/)info\.md$/i.test(p)) && /kanka/i.test(dec(files[paths.find(p => /(^|\/)info\.md$/i.test(p))]))) return 'kanka';
  const sample = jsons.slice(0, 40).map(p => { try { return JSON.parse(dec(files[p])); } catch { return null; } }).filter(Boolean);
  if (sample.some(d => d.entityClass || d.templateType || (d.title && typeof d.content === 'string' && ('template' in d || 'world' in d)))) return 'worldanvil';
  if (sample.some(d => d.entity?.name || (d.name && ('entry' in d || 'entity_id' in d)))) return 'kanka';
  if (mds.length) return 'markdown';
  return null;
}
export const SOURCE = { loreforge: 'Loreforge backup', worldanvil: 'World Anvil export', kanka: 'Kanka export', markdown: 'Markdown or Obsidian vault' };

// ---------- guessing a category from a folder, template or module name ----------
const GUESS = [
  ['character', /character|person|people|npc|pc\b|hero|villain|noble|member|famil(?!iar)|^families$/i],
  ['location', /location|place|settlement|city|cities|town|village|region|countr|kingdom|building|landmark|geograph|world|planet|dungeon|map|realm|nation|province/i],
  ['faction', /faction|organi[sz]ation|guild|order|religio|church|cult|militar|famil|house|clan|compan|government/i],
  ['item', /item|artifact|artefact|object|weapon|armou?r|vehicle|material|technolog|treasure|equipment/i],
  ['creature', /creature|monster|bestiar|beast|species|animal|race(?!s?$)/i],
  ['culture', /culture|ethnic|races?$|tradition|languag/i],
];
export function guessType(name) {
  const n = String(name || '');
  for (const [k, re] of GUESS) if (re.test(n) && TYPES[k] && !TYPES[k].removed) return k;
  // the world's own categories, by name
  for (const [k, t] of Object.entries(TYPES)) if (t && !t.removed && (n.toLowerCase() === String(t.label).toLowerCase() || n.toLowerCase() === String(t.plural).toLowerCase())) return k;
  return TYPES.lore && !TYPES.lore.removed ? 'lore' : Object.keys(TYPES)[0];
}

// ---------- text formats into Markdown ----------
export function htmlToMd(html) {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const walk = (n, ctx = {}) => {
    if (n.nodeType === 3) return n.textContent.replace(/\s+/g, ' ');
    if (n.nodeType !== 1) return '';
    const t = n.tagName.toLowerCase(), inner = () => [...n.childNodes].map(c => walk(c, ctx)).join('');
    if (/^h[1-6]$/.test(t)) return `\n\n${'#'.repeat(Math.min(4, +t[1] + 1))} ${inner().trim()}\n\n`;
    if (t === 'p' || t === 'div' || t === 'section') return `\n\n${inner().trim()}\n\n`;
    if (t === 'br') return '\n';
    if (t === 'strong' || t === 'b') { const x = inner().trim(); return x ? `**${x}**` : ''; }
    if (t === 'em' || t === 'i') { const x = inner().trim(); return x ? `*${x}*` : ''; }
    if (t === 'blockquote') return '\n\n' + inner().trim().split('\n').map(l => '> ' + l).join('\n') + '\n\n';
    if (t === 'li') return `\n- ${inner().trim()}`;
    if (t === 'ul' || t === 'ol') return '\n' + inner() + '\n\n';
    if (t === 'hr') return '\n\n---\n\n';
    if (t === 'img' || t === 'script' || t === 'style' || t === 'iframe') return '';
    if (t === 'a') { const x = inner().trim(), h = n.getAttribute('href') || ''; if (n.dataset.id || /entity-mention|mention/.test(n.className)) return x ? `[[${x}]]` : ''; return x && /^https?:/.test(h) ? `[${x}](${h})` : x; }
    if (t === 'table') return '\n\n' + [...n.querySelectorAll('tr')].map(tr => [...tr.children].map(td => td.textContent.trim()).join(' · ')).join('\n') + '\n\n';
    return inner();
  };
  return tidyMd(walk(doc.body.firstChild));
}
export function bbToMd(s) {
  if (!s) return '';
  s = String(s).replace(/\r\n?/g, '\n');
  // links are set aside first, so tidying away the formatting codes can't eat them
  const keep = [], hold = x => `\u0001${keep.push(x) - 1}\u0002`;
  s = s.replace(/@\[([^\]]+)\]\([^)]*\)/g, (_, n) => hold(`[[${n}]]`));     // World Anvil mentions
  s = s.replace(/\[h(\d)\]([\s\S]*?)\[\/h\1\]/gi, (_, n, x) => `\n\n${'#'.repeat(Math.min(4, +n + 1))} ${x.trim()}\n\n`);
  s = s.replace(/\[(b|strong)\]([\s\S]*?)\[\/\1\]/gi, '**$2**').replace(/\[(i|em)\]([\s\S]*?)\[\/\1\]/gi, '*$2*').replace(/\[s\]([\s\S]*?)\[\/s\]/gi, '~~$1~~');
  s = s.replace(/\[url[=:]([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_, u, t) => hold(`[${t}](${u})`)).replace(/\[url\]([\s\S]*?)\[\/url\]/gi, '$1');
  s = s.replace(/\[quote(?:[^\]]*)\]([\s\S]*?)\[\/quote\]/gi, (_, x) => '\n\n' + x.trim().split('\n').map(l => '> ' + l).join('\n') + '\n\n');
  s = s.replace(/\[\*\]\s*/g, '\n- ').replace(/\[li\]([\s\S]*?)\[\/li\]/gi, '\n- $1');
  s = s.replace(/\[br\]/gi, '\n').replace(/\[\/?p\]/gi, '\n\n').replace(/\[hr\]/gi, '\n\n---\n\n');
  s = s.replace(/\[img[^\]]*\][\s\S]*?\[\/img\]/gi, '').replace(/\[(articleblock|mapblock|timelineblock|img|embed|statblock|block)[^\]]*\]/gi, '');
  s = s.replace(/\[\/?[a-z]+(?:[=:|][^\]]*)?\]/gi, '');                   // anything else: keep the words, drop the tags
  return tidyMd(s.replace(/\u0001(\d+)\u0002/g, (_, i) => keep[+i]));
}
const tidyMd = s => String(s).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^\s+|\s+$/g, '');

// ---------- each source into pages ----------
// page = { name, group, type, summary, body, secret, fields: {k: v}, tags: [], img: path in files | url, parent: name, key }
function yaml(src) {
  const out = {}; let k = null;
  for (const line of src.split('\n')) {
    let m;
    if ((m = line.match(/^([A-Za-z0-9_ -]+):\s*(.*)$/))) { k = m[1].trim(); let v = m[2].trim(); if (v.startsWith('[') && v.endsWith(']')) v = v.slice(1, -1).split(',').map(x => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean); else v = v.replace(/^["']|["']$/g, ''); out[k] = v === '' ? [] : v; }
    else if ((m = line.match(/^\s*-\s+(.*)$/)) && k) { if (!Array.isArray(out[k])) out[k] = out[k] ? [out[k]] : []; out[k].push(m[1].trim().replace(/^["']|["']$/g, '')); }
  }
  return out;
}
function fromMarkdown(files) {
  const mds = Object.keys(files).filter(p => /\.md$/i.test(p));
  const root = mds.length && mds.every(p => p.split('/')[0] === mds[0].split('/')[0] && p.includes('/')) ? mds[0].split('/')[0] + '/' : '';
  return mds.map(p => {
    let text = dec(files[p]).replace(/\r\n?/g, '\n'), fm = {};
    const m = text.match(/^---\n([\s\S]*?)\n---\n?/); if (m) { fm = yaml(m[1]); text = text.slice(m[0].length); }
    const name = fm.title || fm.name || stem(p);
    text = text.replace(new RegExp(`^#\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\n`), '');
    // the first picture becomes the entry's picture
    let img = ''; const im = text.match(/!\[\[([^\]|]+?)(?:\|[^\]]*)?\]\]|!\[[^\]]*\]\(([^)\s]+)\)/);
    if (im) { const ref = decodeURIComponent(im[1] || im[2]); img = /^https?:/.test(ref) ? ref : Object.keys(files).find(f => IMG.test(f) && (f.endsWith('/' + ref) || f === ref || base(f) === base(ref))) || ''; }
    text = text.replace(/!\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)]*\)/g, '');
    let secret = ''; const sm = text.match(/\n#{1,3}\s*(GM secret|GM notes|Secret|Secrets|DM notes)\s*\n([\s\S]*?)(?=\n#{1,3}\s|$)/i); if (sm) { secret = sm[2].trim(); text = text.replace(sm[0], '\n'); }
    const folder = p.slice(root.length).split('/').slice(0, -1).join('/');
    const skip = new Set(['title', 'name', 'tags', 'type', 'category', 'summary', 'description', 'excerpt', 'aliases', 'alias', 'cssclass', 'cssclasses', 'created', 'updated', 'date created', 'date modified', 'publish']);
    const fields = Object.fromEntries(Object.entries(fm).filter(([k, v]) => !skip.has(k.toLowerCase()) && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : String(v)]));
    const tags = [...(Array.isArray(fm.tags) ? fm.tags : fm.tags ? String(fm.tags).split(/[ ,]+/) : [])].map(t => t.replace(/^#/, '')).filter(Boolean);
    const group = fm.type || fm.category || folder.split('/').pop() || 'Notes';
    return { name, group, summary: String(fm.summary || fm.description || fm.excerpt || ''), body: tidyMd(text), secret, fields, tags, img, key: p, parent: folder.split('/').length > 1 ? '' : '' };
  });
}
function fromWorldAnvil(files) {
  const out = [];
  for (const p of Object.keys(files).filter(f => /\.json$/i.test(f))) {
    let d; try { d = JSON.parse(dec(files[p])); } catch { continue; }
    if (!d || !d.title || typeof d.content !== 'string') continue;
    let body = bbToMd(d.content);
    for (const [k, v] of Object.entries(d.sections || {})) { const c = typeof v === 'string' ? v : v?.content; if (typeof c === 'string' && c.trim().length > 10) body += `\n\n## ${k.replace(/_/g, ' ').replace(/\b\w/g, x => x.toUpperCase())}\n\n${bbToMd(c)}`; }
    const tpl = d.template || d.templateType || d.entityClass || (p.split('/').slice(-2, -1)[0]) || 'article';
    const cover = d.cover?.url || d.portrait?.url || '';
    out.push({ name: String(d.title), group: String(tpl), summary: bbToMd(d.excerpt || d.subheading || '').slice(0, 400), body: tidyMd(body), secret: bbToMd(d.secrets || d.gmNotes || ''), fields: {}, tags: Array.isArray(d.tags) ? d.tags : String(d.tags || '').split(',').map(t => t.trim()).filter(Boolean), img: cover, key: d.id || p });
  }
  return out;
}
function fromKanka(files) {
  const out = [], idName = {}, rows = [];
  for (const p of Object.keys(files).filter(f => /\.json$/i.test(f))) {
    let d; try { d = JSON.parse(dec(files[p])); } catch { continue; }
    const e = d.entity || {}, name = d.name || e.name; if (!name) continue;
    const module = p.split('/').slice(-2, -1)[0] || e.type || 'notes';
    if (/^(calendars?|timelines?|tags?|maps?|dice_rolls|conversations|attribute_templates|bookmarks|gallery)$/i.test(module)) continue;
    for (const id of [d.id, e.id, d.entity_id]) if (id != null) idName[module + ':' + id] = idName['*:' + id] = name;
    rows.push({ d, e, name, module, p });
  }
  for (const { d, e, name, module, p } of rows) {
    const html = String(d.entry || e.entry || d.entry_parsed || '').replace(/\[([a-z_]+):(\d+)(?:\|([^\]]+))?\]/gi, (_, kind, id, alias) => `[[${alias || idName[kind + 's:' + id] || idName['*:' + id] || 'unknown'}]]`);
    const attrs = e.attributes || d.attributes || [];
    const fields = Object.fromEntries(attrs.filter(a => a?.name && a.value != null && a.value !== '' && !a.is_private).map(a => [a.name, String(a.value)]));
    if (d.type) fields.Kind = d.type; if (d.title) fields.Title = d.title; if (d.age) fields.Age = String(d.age); if (d.sex) fields.Sex = d.sex;
    const imgRef = e.image_path || d.image_path || e.image || d.image || '';
    const img = imgRef ? (Object.keys(files).find(f => IMG.test(f) && (f.endsWith(imgRef) || base(f) === base(imgRef))) || '') : '';
    const body = htmlToMd(html), priv = !!(d.is_private || e.is_private);
    const parentId = d.location_id ?? d.parent_location_id ?? d.organisation_id ?? null;
    out.push({ name, group: module, summary: '', body: priv ? '' : body, secret: priv ? body : '', fields, tags: (e.tags || d.tags || []).map(t => t.name || t).filter(x => typeof x === 'string'), img, key: p, parent: parentId != null ? idName['locations:' + parentId] || idName['*:' + parentId] || '' : '' });
  }
  return out;
}
export function toPages(kind, files) { return kind === 'worldanvil' ? fromWorldAnvil(files) : kind === 'kanka' ? fromKanka(files) : fromMarkdown(files); }

// ---------- making entries ----------
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif' };
export async function makeEntries(pages, files, { into, worldName, typeOf }) {
  let w;
  if (into === 'new') { w = await createWorld(worldName || 'Imported world'); openWorld(w.id); } else w = W();
  const byName = new Map(), made = [];
  for (const pg of pages) {
    const type = typeOf(pg.group) || guessType(pg.group);
    const e = { id: uid(), type, name: pg.name.slice(0, 200), summary: pg.summary || '', body: pg.body || '', secret: pg.secret || '', tags: pg.tags || [], image: '', created: Date.now(), updated: Date.now(),
      fields: (TYPES[type]?.fields || []).map(k => ({ k, v: '' })) };
    for (const [k, v] of Object.entries(pg.fields || {})) { const f = e.fields.find(x => x.k.toLowerCase() === k.toLowerCase()); if (f) f.v = v; else e.fields.push({ k, v }); }
    if (pg.img && /^https?:/.test(pg.img)) e.image = pg.img;
    else if (pg.img && files[pg.img]) { const id = uid(), ext = pg.img.split('.').pop().toLowerCase(); await assetPut('img:' + id, new Blob([files[pg.img]], { type: MIME[ext] || 'image/png' })); e.image = 'asset:' + id; }
    w.entries.push(e); made.push([e, pg]);
    if (!byName.has(e.name.toLowerCase())) byName.set(e.name.toLowerCase(), e);
  }
  // [[links]] become @mentions, and places inside places become sub-places
  const link = s => String(s || '').replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, t, alias) => { const hit = byName.get(t.trim().toLowerCase()); return hit ? `@[${alias || hit.name}](${hit.id})` : (alias || t.trim()); });
  for (const [e, pg] of made) {
    e.body = link(e.body); e.secret = link(e.secret); e.summary = link(e.summary);
    if (pg.parent) { const par = byName.get(pg.parent.toLowerCase()); if (par && par.id !== e.id && par.type === 'location') e.parentId = par.id; }
  }
  save();
  return { world: w, count: made.length };
}

// ---------- the Markdown export ----------
const safe = s => String(s || 'Untitled').replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled';
const yamlStr = v => /^[\w .,'()-]*$/.test(v) ? v : JSON.stringify(v);
export async function exportMarkdown({ secrets = true, pictures = true } = {}) {
  const w = W(), { zipSync, strToU8 } = await zipLib(), out = {}, used = new Set(), root = safe(w.name) + '/';
  const fileFor = (dir, name, ext = 'md') => { let f = `${dir}/${safe(name)}`, n = 2; while (used.has((f + '.' + ext).toLowerCase())) f = `${dir}/${safe(name)} ${n++}`; used.add((f + '.' + ext).toLowerCase()); return f + '.' + ext; };
  const nameOf = new Map(w.entries.map(e => [e.id, e.name]));
  const unmention = s => String(s || '').replace(/@\[([^\]]+)\]\(([a-z0-9]+)\)/g, (_, n, id) => `[[${nameOf.get(id) || n}]]`);
  const picture = async (ref, name) => {
    if (!pictures || !ref) return '';
    if (!A.isAsset(ref)) return /^https?:/.test(ref) ? `![](${ref})` : '';
    const b = await A.getBlob(ref); if (!b) return '';
    const ext = (b.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg'), f = fileFor('Pictures', name, ext);
    out[root + f] = new Uint8Array(await b.arrayBuffer()); return `![[${base(f)}]]`;
  };
  const contents = {};
  for (const e of [...w.entries].sort((a, b) => a.name.localeCompare(b.name))) {
    const t = TYPES[e.type], dir = safe(t?.plural || e.type), f = fileFor(dir, e.name);
    const fm = ['---', `type: ${yamlStr(t?.label || e.type)}`];
    if (e.tags?.length) fm.push('tags:', ...e.tags.map(x => `  - ${yamlStr(x)}`));
    for (const fl of e.fields || []) if (String(fl.v || '').trim() && /^[A-Za-z][\w ]*$/.test(fl.k)) fm.push(`${fl.k}: ${yamlStr(unmention(fl.v).replace(/\n/g, ' '))}`);
    const parent = e.parentId && nameOf.get(e.parentId); if (parent) fm.push(`part of: "[[${parent}]]"`);
    fm.push('---');
    const pic = await picture(e.image, e.name);
    const parts = [fm.join('\n'), `# ${e.name}`, pic, e.summary && `*${unmention(e.summary)}*`, unmention(e.body), secrets && e.secret ? `## GM secret\n\n${unmention(e.secret)}` : ''];
    out[root + f] = strToU8(parts.filter(Boolean).join('\n\n') + '\n');
    (contents[dir] ||= []).push(e.name);
  }
  for (const j of w.journals || []) { const f = fileFor('Journals', j.title); out[root + f] = strToU8(`---\ntype: Journal\ncategory: ${yamlStr(j.category || 'Notes')}\n---\n\n# ${j.title}\n\n${unmention(j.body)}\n`); (contents.Journals ||= []).push(j.title); }
  for (const m of w.maps || []) { if (!m.image || m.layerOf) continue; const pic = await picture(m.image, m.name); if (pic) (contents.Maps ||= []).push(m.name); }
  if (w.events?.length) {
    let fmt = null; try { fmt = (await import('./store.js')).formatDate; } catch { /* plain numbers */ }
    out[root + 'Timeline.md'] = strToU8(`# Timeline\n\n${[...w.events].sort((a, b) => (+a.date || 0) - (+b.date || 0)).map(ev => { let d = ''; try { d = fmt ? fmt(ev.date, false, ev.cal) : String(ev.date); } catch { d = String(ev.date ?? ''); } return `- **${d}**: ${ev.title}${ev.desc ? ` — ${unmention(ev.desc)}` : ''}`; }).join('\n')}\n`);
  }
  out[root + 'README.md'] = strToU8(`# ${w.name}\n\n${w.description || ''}\n\nExported from Loreforge on ${new Date().toLocaleDateString()}. Each entry is a Markdown file in its category's folder; links between entries are [[wikilinks]], so this folder opens as an Obsidian vault.\n\n${Object.entries(contents).map(([d, list]) => `## ${d}\n\n${list.map(n => `- [[${n}]]`).join('\n')}`).join('\n\n')}\n`);
  const zip = zipSync(out, { level: 6 });
  return { blob: new Blob([zip], { type: 'application/zip' }), name: safe(w.name) + ' (Markdown).zip', files: Object.keys(out).length };
}
export { importWorld, importFiles, normalizeWorld, state };
// a single picked Loreforge backup's text
export const strFromBytes = files => dec(Object.values(files)[0]);
