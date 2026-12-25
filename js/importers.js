// Import tekstu z plików: txt, md, docx, odt, rtf, srt, vtt, pdf.
export const ACCEPT = '.txt,.md,.markdown,.docx,.odt,.rtf,.srt,.vtt,.pdf,.json,text/plain,application/pdf';

export async function importFile(file) {
  const ext = (file.name.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
  const title = file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const buf = await file.arrayBuffer();
  let text;
  if (ext === 'docx') text = docx(await unzip(buf, 'word/document.xml'));
  else if (ext === 'odt') text = odt(await unzip(buf, 'content.xml'));
  else if (ext === 'pdf') text = await pdf(buf);
  else if (ext === 'doc') throw new Error('Stary format .doc zapisz najpierw jako .docx.');
  else { text = decode(buf); if (ext === 'rtf' || text.startsWith('{\\rtf')) text = rtf(text); else if (ext === 'srt' || ext === 'vtt') text = subtitles(text); }
  text = tidy(text);
  if (!text) throw new Error(ext === 'pdf' ? 'W tym PDF nie ma tekstu, są same obrazy.' : 'Ten plik jest pusty.');
  return { title, text };
}

export const tidy = t => t.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').replace(/[\u200b\u00ad]/g, '').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// UTF-8, a gdy się nie zgadza, stare polskie kodowanie Windows.
export function decode(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1250').decode(buf); }
}

// Wyciąga jeden plik z archiwum ZIP (docx i odt to archiwa).
export async function unzip(buf, name) {
  const v = new DataView(buf), dec = new TextDecoder();
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Plik jest uszkodzony.');
  let o = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0; n--) {
    const method = v.getUint16(o + 10, true), size = v.getUint32(o + 20, true), nl = v.getUint16(o + 28, true), xl = v.getUint16(o + 30, true), cl = v.getUint16(o + 32, true), at = v.getUint32(o + 42, true);
    if (dec.decode(new Uint8Array(buf, o + 46, nl)) === name) {
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = new Uint8Array(buf, start, size);
      if (method === 0) return dec.decode(data);
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    o += 46 + nl + xl + cl;
  }
  throw new Error('W pliku nie ma tekstu.');
}

const xml = s => new DOMParser().parseFromString(s, 'application/xml');

function docx(s) {
  const out = [];
  for (const p of xml(s).getElementsByTagName('w:p')) {
    const style = p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') || '';
    let line = '';
    for (const n of p.getElementsByTagName('*')) {
      if (n.nodeName === 'w:t') line += n.textContent;
      else if (n.nodeName === 'w:tab') line += ' ';
      else if (n.nodeName === 'w:br' || n.nodeName === 'w:cr') line += '\n';
    }
    if (line.trim() && /^(heading|nag|title|tytu)/i.test(style)) line = `# ${line.trim()}`;
    out.push(line);
  }
  return out.join('\n\n');
}

function odt(s) {
  const out = [];
  for (const p of xml(s).getElementsByTagName('*')) if (p.nodeName === 'text:p' || p.nodeName === 'text:h') out.push((p.nodeName === 'text:h' ? '# ' : '') + p.textContent);
  return out.join('\n\n');
}

export function rtf(s) {
  const cp = +(s.match(/\\ansicpg(\d+)/) || [])[1] || 1250, dec = new TextDecoder(cp === 1252 ? 'windows-1252' : 'windows-1250');
  const skip = /^\\(?:\*|fonttbl|colortbl|stylesheet|info|pict|header|footer|generator|listtable|listoverridetable|rsidtbl|themedata|datastore|latentstyles)/;
  let out = '', depth = 0, off = Infinity;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{') { depth++; if (depth < off && skip.test(s.slice(i + 1, i + 30))) off = depth; continue; }
    if (c === '}') { if (depth === off) off = Infinity; depth--; continue; }
    if (depth >= off) { if (c === '\\') i++; continue; }
    if (c !== '\\') { if (c !== '\n' && c !== '\r') out += c; continue; }
    const h = s.slice(i).match(/^\\'([0-9a-f]{2})/i);
    if (h) { out += dec.decode(new Uint8Array([parseInt(h[1], 16)])); i += 3; continue; }
    const m = s.slice(i, i + 40).match(/^\\([a-z]+)(-?\d+)? ?/i);
    if (!m) { const x = s[i + 1]; out += x === '~' ? ' ' : '\\{}'.includes(x) ? x : ''; i++; continue; }
    i += m[0].length - 1;
    if (m[1] === 'u') { out += String.fromCharCode((+m[2] + 65536) % 65536); const f = s.slice(i + 1).match(/^(?:\\'[0-9a-f]{2}|[^\\{}])/i); if (f) i += f[0].length; } else if (m[1] === 'par') out += '\n\n'; else if (m[1] === 'line') out += '\n'; else if (m[1] === 'tab') out += ' '; else if (m[1] === 'emdash') out += '—'; else if (m[1] === 'endash') out += '–'; else if (m[1] === 'ldblquote') out += '„'; else if (m[1] === 'rdblquote') out += '”';
  }
  return out;
}

// Napisy: same słowa, zdania złożone z powrotem w akapity.
export function subtitles(s) {
  const lines = s.replace(/\r/g, '').split('\n').filter(l => l.trim() && !/^\d+$/.test(l.trim()) && !l.includes('-->') && !/^(WEBVTT|NOTE|Kind:|Language:)/.test(l)).map(l => l.replace(/<[^>]+>|\{\\[^}]+\}/g, '').trim());
  const out = [];
  for (const l of lines) if (l && l !== out[out.length - 1]) out.push(l);
  return out.join(' ').replace(/([.!?…])\s+(?=\p{Lu})/gu, '$1\n').split('\n').reduce((a, x, i) => a + (i ? (i % 3 ? ' ' : '\n\n') : '') + x, '');
}

async function pdf(buf) {
  const lib = await import('../lib/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = new URL('../lib/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await lib.getDocument({ data: buf, isEvalSupported: false }).promise, pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const items = (await (await doc.getPage(i)).getTextContent()).items;
    let out = '', y = null, h = 12;
    for (const t of items) {
      const ty = t.transform[5];
      if (y !== null && Math.abs(ty - y) > 2) out += Math.abs(ty - y) > h * 1.7 ? '\n\n' : (/-$/.test(out) ? '' : ' ');
      if (t.str.trim()) { y = ty; h = t.height || h; }
      out += t.str;
    }
    pages.push(out.replace(/ {2,}/g, ' '));
  }
  return pages.join('\n\n');
}
