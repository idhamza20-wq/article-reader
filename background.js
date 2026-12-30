const READER = chrome.runtime.getURL('reader.html');

const wait = ms => new Promise(r => setTimeout(r, ms));
const badge = (text, color = '#793f5d') => { chrome.action.setBadgeText({ text }); chrome.action.setBadgeBackgroundColor({ color }); };
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
async function dataURL(blob) {
  const b = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return `data:${blob.type};base64,${btoa(s)}`;
}

// Fetch one picture and shrink it. Returns '' if the site refuses.
async function getPicture(src) {
  try {
    if (/^data:image\/svg/.test(src)) return src.length < 600000 ? src : '';
    if (!/^(https?|data):/.test(src)) return '';
    const res = await fetch(src, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) return '';
    const blob = await res.blob();
    if (/svg/.test(blob.type)) return blob.size < 400000 ? await dataURL(new Blob([blob], { type: 'image/svg+xml' })) : '';
    const bmp = await createImageBitmap(blob), f = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
    const c = new OffscreenCanvas(Math.max(1, bmp.width * f | 0), Math.max(1, bmp.height * f | 0)), x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    return await dataURL(await c.convertToBlob({ type: 'image/jpeg', quality: .78 }));
  } catch { return ''; }
}

// Send something to one reader tab, waiting until it has loaded.
async function tellReader(to, message) {
  for (let i = 0; i < 40; i++) {
    try { if ((await chrome.runtime.sendMessage({ to, ...message }))?.ok) return true; } catch {}
    await wait(250);
  }
  return false;
}
const sendToReader = (to, html, text) => tellReader(to, { html, text });

// Bring an open reader forward, or open a new one.
async function showReader(index) {
  const [open] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [READER] });
  if (!open) return (await chrome.tabs.create({ url: READER, ...(index == null ? {} : { index }) })).id;
  await chrome.tabs.update(open.tabId, { active: true });
  await chrome.windows.update(open.windowId, { focused: true });
  return open.tabId;
}
async function finish(got) {
  const pics = await Promise.all(got.imgs.map(getPicture));
  return got.html.replace(/data-n="(\d+)"/g, (_, n) => `src="${esc(pics[n] || (/^https?:/.test(got.imgs[n]) ? got.imgs[n] : ''))}"`);
}
const grab = async tabId => (await chrome.scripting.executeScript({ target: { tabId }, files: ['grab.js'] }))[0].result;

// Wait until the article has finished appearing: two looks in a row that agree.
async function settle(tabId, ms) {
  let last = -1, got = null;
  for (const end = Date.now() + ms; Date.now() < end; await wait(700)) {
    try { got = await grab(tabId); } catch { got = null; }
    const n = got?.text?.length || 0;
    if (n > 400 && n === last) return got;
    last = n;
  }
  return got && !got.error ? got : null;
}

// A link pasted in the reader: open it behind the reader, collect it, close it.
async function openLink(url, reader) {
  let tab;
  try {
    tab = await chrome.tabs.create({ url, active: false, index: reader.index + 1 });
    let got = await settle(tab.id, 7000);
    if (!got) {   // some sites only draw while visible
      await chrome.tabs.update(tab.id, { active: true });
      got = await settle(tab.id, 10000);
      if (!got) return { why: 'empty' };   // leave it open so you can sign in or look
    }
    const html = await finish(got);
    await chrome.tabs.update(reader.id, { active: true });
    chrome.tabs.remove(tab.id).catch(() => {});
    return await sendToReader(reader.id, html, got.text) ? { done: true } : { why: 'other' };
  } catch { return { why: 'other' }; }
}
chrome.runtime.onMessage.addListener((m, from, reply) => {
  const mine = from.id === chrome.runtime.id && from.tab && from.url?.split(/[?#]/)[0] === READER;
  if (!mine || !/^https?:\/\/[^\s]+$/.test(m?.link || '')) return;
  openLink(m.link, from.tab).then(reply);
  return true;
});

// The toolbar button: read the page you are looking at.
let working = false;
async function listen(tab) {
  if (working) return;
  working = true; badge('…');
  try {
    let got = null, why = 'No article text was found on that page. If you can see the text, select it with the mouse and click the button again.';
    try { got = await grab(tab.id); }
    catch { why = 'Paste a link or an article above to start. The browser does not let add-ons read some pages, such as PDFs and new tabs.'; }
    if (!got || got.error) { await tellReader(await showReader(tab.index + 1), { say: why }); return badge(''); }
    const html = await finish(got);
    if (await sendToReader(await showReader(tab.index + 1), html, got.text)) badge('✓', '#2e6b4f'); else badge('!', '#b3261e');
  } catch { badge('!', '#b3261e'); }
  finally { working = false; setTimeout(() => badge(''), 6000); }
}
chrome.action.onClicked.addListener(listen);
chrome.runtime.onInstalled.addListener(d => { if (d.reason === 'install') showReader(); });
