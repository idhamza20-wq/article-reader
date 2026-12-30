// Runs in the article's page, only when the button is clicked.
// Returns the article as simple HTML plus the list of pictures to fetch.
(() => {
  const len = e => (e.innerText || '').trim().length;
  const shown = e => !e.checkVisibility || e.checkVisibility() || getComputedStyle(e).display === 'contents';

  // 1. Find the article: a selection if there is one, else the element holding most paragraphs.
  const sel = getSelection();
  let root, wide = document, picked = null;
  if (sel.rangeCount && String(sel).trim().length > 200) {
    const r = sel.getRangeAt(0);
    root = r.commonAncestorContainer;
    if (root.nodeType !== 1) root = root.parentElement;
    picked = r;
  } else {
    const paras = [...document.querySelectorAll('p,li,blockquote')].filter(p => !p.querySelector('p,li,blockquote') && shown(p) && len(p) > 40);
    const weight = e => paras.reduce((n, p) => n + (e.contains(p) ? len(p) : 0), 0);
    const total = weight(document.body);
    const best = [...document.querySelectorAll('article,main,[role=main]')]
      .map(e => [e, weight(e)]).filter(x => x[1] > total * .5)
      .sort((a, b) => a[1] - b[1] || (a[0].contains(b[0]) ? 1 : -1))[0];   // on a tie, the inner one
    root = best ? best[0] : document.body;
    if (best) {   // step inside while nothing but bylines and counters is left behind
      wide = root;
      const inside = paras.filter(p => root.contains(p)), all = weight(root);
      const media = [...root.querySelectorAll('img,svg,canvas,table')].filter(m => { const r = m.getBoundingClientRect(); return r.width >= 200 && r.height >= 100 && inside[0].compareDocumentPosition(m) & 4; });
      for (let next; (next = [...root.children].find(c => weight(c) > all * .97 && media.every(m => c.contains(m)))) && !/^(P|UL|OL|BLOCKQUOTE)$/.test(next.tagName); ) root = next;
    }
    if (!best) for (let next; (next = [...root.children].find(c => weight(c) > total * .8 && total)); ) root = next;
  }

  // 2. Copy it, leaving out hidden parts, menus and buttons, and turning drawn charts into pictures.
  const DROP = /^(SCRIPT|STYLE|NAV|ASIDE|FOOTER|FORM|BUTTON|NOSCRIPT|IFRAME|VIDEO|AUDIO|TEMPLATE|INPUT|SELECT|TEXTAREA|DIALOG)$/;
  const EXTRA = /(^|[\s_-])(share|social|related|newsletter|subscribe|comments?|promo|cookie|breadcrumbs?|mw-editsection|katex-html|references|reflist|catlinks|hatnote|navbox|toc|noprint|mw-portlet-lang)($|[\s_-])/i;
  const KEEP = { TD: ['colspan'], TH: ['colspan'], };
  const rootLen = len(root) || 1, imgs = [];

  const svgURL = s => {
    const c = s.cloneNode(true), a = [s, ...s.querySelectorAll('*')], b = [c, ...c.querySelectorAll('*')], r = s.getBoundingClientRect();
    a.forEach((e, i) => {
      const cs = getComputedStyle(e);
      for (const p of ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'opacity', 'fill-opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'display', 'visibility'])
        b[i].style.setProperty(p, cs.getPropertyValue(p));
    });
    if (!c.getAttribute('viewBox')) c.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
    c.setAttribute('width', r.width); c.setAttribute('height', r.height);
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(c));
  };
  const picture = (src, alt) => {
    if (!src || imgs.length >= 25) return null;
    const im = document.createElement('img');
    im.setAttribute('alt', alt || '');
    im.setAttribute('data-n', imgs.push(src) - 1);
    return im;
  };

  const copy = n => {
    if (picked && !picked.intersectsNode(n)) return null;
    if (n.nodeType === 3) {
      let s = n.data;
      if (picked && n === picked.endContainer) s = s.slice(0, picked.endOffset);
      if (picked && n === picked.startContainer) s = s.slice(picked.startOffset);
      return document.createTextNode(s);
    }
    if (n.nodeType !== 1) return null;
    const g = n.tagName.toUpperCase(), r = n.getBoundingClientRect();
    if (g === 'IMG') {
      const aw = +n.getAttribute('width') || 0, unloaded = !n.naturalWidth && r.height < 60;   // not loaded yet in a background tab
      const big = unloaded ? (aw ? aw >= 200 : !/avatar|icon|logo|profile|emoji|pixel/i.test(n.src + n.className)) && (!r.width || r.width >= 160) : Math.max(r.width, r.height) >= 160 && Math.min(r.width, r.height) >= 60;
      const set = n.getAttribute('data-srcset') || n.getAttribute('srcset');
      const placeholder = !n.currentSrc || (/^data:/.test(n.currentSrc) && n.naturalWidth < 60);
      const src = placeholder ? n.dataset.src || n.dataset.original || set?.split(/,\s+/).pop().trim().split(/\s+/)[0] || n.src : n.currentSrc;
      if (!big) return null;
      try { return picture(new URL(src, document.baseURI).href, n.alt); } catch { return null; }
    }
    if (g === 'SVG') return r.width >= 220 && r.height >= 120 ? picture(svgURL(n), n.getAttribute('aria-label') || n.querySelector('title')?.textContent) : null;
    if (g === 'CANVAS') { try { return r.width >= 220 && r.height >= 120 ? picture(n.toDataURL('image/png'), n.getAttribute('aria-label')) : null; } catch { return null; } }
    if (g === 'MATH') {
      const m = n.cloneNode(true), s = document.createElement('span');
      m.querySelectorAll('annotation,annotation-xml').forEach(e => e.remove());
      s.textContent = ' ' + m.textContent.replace(/\s+/g, ' ').trim() + ' ';
      return s;
    }
    if (/^H[1-6]$/.test(g) && /^(references|notes|external links|bibliography|works cited|r\u00e9f\u00e9rences)$/i.test(n.textContent.trim())) return null;
    if (DROP.test(g) || (g !== 'BR' && g !== 'WBR' && !n.closest('math') && !shown(n))) return null;
    if (n !== root && EXTRA.test((n.getAttribute('class') || '') + ' ' + n.id) && len(n) < rootLen * .3) return null;
    const out = document.createElement(n === root ? 'div' : (getComputedStyle(n).display === 'inline' || (/^inline/.test(getComputedStyle(n).display) && (n.closest('p') || n.querySelector('math')))) && !/^(BR|LI|P|H[1-6])$/.test(g) ? 'span' : g.toLowerCase());
    for (const a of KEEP[g] || []) if (n.hasAttribute(a)) out.setAttribute(a, n.getAttribute(a));
    for (const c of n.childNodes) { const k = copy(c); if (k) out.append(k); }
    return out;
  };
  const body = copy(root);
  if (!body || body.textContent.trim().length < 80) return { error: 'empty' };

  // 3. Make sure the title comes first.
  if (!body.querySelector('h1') || picked) {
    const h = document.createElement('h1');
    const own = [...wide.querySelectorAll('h1'), ...document.querySelectorAll('h1')].find(e => shown(e) && len(e));
    h.textContent = own?.innerText.trim() || document.querySelector('meta[property="og:title"]')?.content || document.title;
    body.prepend(h);
  }
  return { html: body.outerHTML, text: body.textContent.replace(/\s+/g, ' ').trim(), imgs };
})();
