/*
 * Visit and click counting, with GoatCounter: https://henryturcotte.goatcounter.com
 * No cookies and nothing that identifies a person; GoatCounter keeps counts, not profiles.
 *
 * What gets recorded
 *   - one page view per visit to a page (paths are the same on github.io and a custom domain)
 *   - every link click, as an event named after the link: click/hiring, click/email, click/news…
 *   - personal links: add ?r=<name> to a URL you send someone, e.g. henryturcotte.com/?r=sarah.
 *     The visit is recorded with "sarah (personal link)" as its referrer, plus an event
 *     link/sarah, and the tag is taken out of the address bar so the visitor never sees it.
 *   - anything else a page reports with window.stat('ui/skip'), etc.
 *
 * Not counted: localhost, and any browser that has opened the site with #toggle-goatcounter
 * at the end of the URL (do that once on each of your own devices to leave yourself out).
 *
 * Visit emails: each new visit also sends one short message to a Google Apps Script in
 * Henry's account, which emails him (tools/visit-email.gs has the script and its setup).
 * A visit is one browser on the site; pages viewed within 30 minutes of each other belong
 * to the same visit. Bots and the same people left out above are never emailed about.
 */
(() => {
  const ENDPOINT = 'https://henryturcotte.goatcounter.com/count';
  // The Apps Script web app URL (ends in /exec). Empty means no visit emails.
  const EMAIL_HOOK = 'https://script.google.com/macros/s/AKfycbwg_YVzcvPCw3kmtfL6lQWZ_A0g-f2n_vgIzCTt8eQxO0Ym5nYWLU9OY2Zu2A42rDS-wg/exec';
  const tidy = (s, max = 40) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max);
  const pathOf = (p) => p.replace(/^\/personalsite(?=\/|$)/, '') || '/';

  // A personal link: remember who it was for, then clean the address bar.
  const params = new URLSearchParams(location.search);
  const who = tidy(params.get('r') || '');
  if (params.has('r')) {
    params.delete('r');
    const q = params.toString();
    history.replaceState(history.state, '', location.pathname + (q ? `?${q}` : '') + location.hash);
  }

  // Hold anything recorded before GoatCounter's script has loaded.
  const queue = [];
  let ready = false;
  const send = (vars) => (ready ? window.goatcounter.count(vars) : queue.push(vars));
  window.stat = (name, title) => send({ path: name, title: title || name, event: true });

  // The page view. The homepage retitles itself while it types, so use its real title.
  const title = document.querySelector('meta[property="og:title"]')?.content || document.title;
  send({ path: pathOf(location.pathname), title, referrer: who ? `${who} (personal link)` : undefined });
  if (who) window.stat(`link/${who}`, `Opened ${who}’s personal link`);

  // Every link click, including middle-clicks and links that are typed in after load.
  const onClick = (e) => {
    if (e.type === 'auxclick' && e.button !== 1) return;
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    const name = a.protocol === 'mailto:' ? 'email'
      : tidy(a.dataset.stat || a.querySelector('h2')?.textContent || a.textContent) || tidy(a.hostname);
    send({ path: `click/${name}`, title: a.href, event: true });
  };
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);

  // One email per visit. The same exclusions as GoatCounter's, plus bots and test browsers.
  const TOGGLE = location.hash === '#toggle-goatcounter';
  const leftOut = () => {
    try { if (localStorage.getItem('skipgc') === 't') return true; } catch { /* storage blocked */ }
    return TOGGLE || location.protocol === 'file:'
      || /^(localhost|127\.|0\.0\.0\.0|\[::1\]|.*\.local$)/.test(location.hostname)
      || window !== window.top || document.visibilityState === 'prerender' || navigator.webdriver
      || /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly|quora link/i.test(navigator.userAgent);
  };
  const emailVisit = () => {
    if (!EMAIL_HOOK || leftOut()) return;
    const now = Date.now();
    let last = 0;
    try { last = Number(localStorage.getItem('visit-at')) || 0; localStorage.setItem('visit-at', String(now)); } catch { /* storage blocked */ }
    if (now - last < 30 * 60 * 1000) return;
    let referrer = '';
    try { if (document.referrer && new URL(document.referrer).host !== location.host) referrer = document.referrer; } catch { /* bad referrer */ }
    const body = JSON.stringify({
      site: 'henryturcotte',
      page: location.origin + location.pathname,
      who,
      referrer,
      ua: navigator.userAgent,
      touch: navigator.maxTouchPoints || 0,
      screen: `${screen.width}×${screen.height}`,
      lang: navigator.language,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      local: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    });
    fetch(EMAIL_HOOK, { method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true, body }).catch(() => {});
  };
  emailVisit();

  // GoatCounter's own script, told not to count on its own (we just did).
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.js';
  s.dataset.goatcounter = ENDPOINT;
  s.dataset.goatcounterSettings = JSON.stringify({ no_onload: true, no_events: true });
  s.onload = () => { ready = true; queue.splice(0).forEach((v) => window.goatcounter.count(v)); };
  // If an ad blocker stops GoatCounter, #toggle-goatcounter still turns visit emails off and on.
  s.onerror = () => {
    if (!TOGGLE) return;
    try {
      const off = localStorage.getItem('skipgc') === 't';
      if (off) localStorage.removeItem('skipgc'); else localStorage.setItem('skipgc', 't');
      alert(off ? 'Visits from this browser count again.' : 'Visits from this browser are no longer counted or emailed. Open this address again to undo.');
    } catch { /* storage blocked */ }
  };
  document.head.appendChild(s);
})();
