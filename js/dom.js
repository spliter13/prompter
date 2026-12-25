// Drobne narzędzia do budowania strony.
export const $ = id => document.getElementById(id);
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', `#i-${name}`); s.append(u); s.setAttribute('aria-hidden', 'true');
  return s;
}
export const setIcon = (btn, name) => btn.querySelector('use').setAttribute('href', `#i-${name}`);

let timer;
export function toast(text, action, run, ms = 4500) {
  const t = $('toast'), [span, btn] = t.children;
  // w otwartym oknie dialogowym komunikat musi być w jego wnętrzu, inaczej by go zasłoniło
  (document.querySelector('dialog[open]') || document.body).append(t);
  span.textContent = text; btn.hidden = !action; btn.textContent = action || '';
  btn.onclick = () => { t.hidden = true; run?.(); };
  t.hidden = false;
  clearTimeout(timer); timer = setTimeout(() => { t.hidden = true; }, ms);
}

// Pytanie w środku strony. Zwraca wartość wybranego przycisku albo null.
export function ask(text, buttons) {
  const d = $('ask');
  $('ask-text').textContent = text;
  return new Promise(ok => {
    let out = null;
    $('ask-buttons').replaceChildren(...buttons.map(([label, value, main]) => h('button', { class: main ? 'main' : '', onclick: () => { out = value; d.close(); } }, label)));
    d.addEventListener('close', () => ok(out), { once: true });
    d.showModal();
  });
}
for (const d of document.querySelectorAll('dialog')) {
  d.querySelector('[data-close]')?.addEventListener('click', () => d.close());
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
}
