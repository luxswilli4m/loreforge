# QA crawl: opens every sidebar page of the sample world at four layouts (wide, sidebar folded, narrow, phone)
# and reports script errors, sideways page scrolling, text spilling out of its box, and things sticking out of cards.
# Run with a local server on port 8765, e.g.:  python3 -m http.server 8765 &  python3 tools/qa_crawl.py
# Needs: pip install playwright && playwright install chromium
import json, sys
from playwright.sync_api import sync_playwright
OVER = """() => {
  const out = [], seen = new Set();
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  // the page itself scrolling sideways
  if (document.documentElement.scrollWidth > innerWidth + 2) out.push('PAGE scrolls sideways by ' + (document.documentElement.scrollWidth - innerWidth));
  // text that spills out of a box which doesn't clip it
  for (const e of document.querySelectorAll('#main-paper *, #sidebar *, .modal *')) {
    if (!vis(e) || e.children.length > 3) continue;
    const cs = getComputedStyle(e);
    if (e.scrollWidth > e.clientWidth + 3 && cs.overflowX === 'visible' && e.clientWidth > 0 && /\\S/.test(e.textContent) && cs.display !== 'inline') {
      const k = (e.className || e.tagName) + ''; if (seen.has(k)) continue; seen.add(k);
      out.push(`spill <${e.tagName.toLowerCase()} class="${(e.className+'').slice(0,40)}"> "${e.textContent.trim().slice(0,40)}" ${e.scrollWidth}>${e.clientWidth}`);
    }
  }
  // children sticking out past their card
  for (const c of document.querySelectorAll('#main-paper .card, #main-paper .side-box')) {
    if (!vis(c) || getComputedStyle(c).overflow !== 'visible') continue;
    const r = c.getBoundingClientRect();
    for (const k of c.querySelectorAll('button, input, select, img, canvas, span, a')) {
      if (!vis(k)) continue; const q = k.getBoundingClientRect();
      if (q.right > r.right + 4 || q.left < r.left - 4) { const key = 'card:' + (c.className+'').slice(0,30) + (k.className+'').slice(0,30); if (seen.has(key)) continue; seen.add(key); out.push(`sticks out of card "${(c.querySelector('h2,h3,h4')?.textContent||'').trim().slice(0,30)}": <${k.tagName.toLowerCase()} class="${(k.className+'').slice(0,30)}"> by ${Math.round(Math.max(q.right-r.right, r.left-q.left))}px`); }
    }
  }
  return out;
}"""
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1400,'height':900}, service_workers='block'); pg=ctx.new_page()
    ctx.route('**/news/announcements.json', lambda r: r.fulfill(body='{"items":[]}', content_type='application/json'))
    errs=[]; pg.on('pageerror',lambda e:errs.append(('pageerror',pg.url,str(e)[:200]))); pg.on('console',lambda m: m.type=='error' and errs.append(('console',pg.url,m.text[:200])))
    pg.goto('http://localhost:8765/'); pg.wait_for_timeout(800); pg.click('text=Try a sample world'); pg.wait_for_timeout(1500)
    if pg.locator('.modal').count(): pg.keyboard.press('Escape')
    routes = pg.evaluate("[...document.querySelectorAll('#nav a[href^=\"#/\"]')].map(a=>a.getAttribute('href'))")
    routes = list(dict.fromkeys(routes))
    print(len(routes),'routes')
    for label, w, collapse in [('wide',1400,False),('collapsed',1400,True),('narrow',1000,False),('phone',420,False)]:
        pg.set_viewport_size({'width':w,'height':900})
        if collapse != pg.evaluate("document.body.classList.contains('nav-collapsed')") and w>900: pg.click('#nav-toggle')
        for r in routes:
            n0=len(errs)
            pg.goto('http://localhost:8765/'+r); pg.wait_for_timeout(700)
            if pg.locator('.modal').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
            o = pg.evaluate(OVER)
            if o or len(errs)>n0: print(f'[{label}] {r}'); [print('   ',x) for x in o[:8]]; [print('   ERR',e[2]) for e in errs[n0:]]
        if collapse and pg.evaluate("document.body.classList.contains('nav-collapsed')"): pg.click('#nav-toggle')
    print('done', len(errs), 'errors')
