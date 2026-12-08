/*
 * Visit and click counting, with GoatCounter: https://henryturcotte.goatcounter.com
 * No cookies and nothing that identifies a person; GoatCounter keeps counts, not profiles.
 *
 * What gets recorded
 *   - one page view per visit to a page (paths are the same on github.io and a custom domain)
 *   - every link click, as an event named after the link: click/hiring, click/email, click/news…
 *   - personal links: add ?r=<name> to a URL you send someone, e.g. …/personalsite/?r=sarah.
 *     The visit is recorded with "sarah (personal link)" as its referrer, plus an event
 *     link/sarah, and the tag is taken out of the address bar so the visitor never sees it.
 *   - anything else a page reports with window.stat('ui/skip'), etc.
 *
 * Not counted: localhost, and any browser that has opened the site with #toggle-goatcounter
 * at the end of the URL (do that once on each of your own devices to leave yourself out).
 */
(() => {
  const ENDPOINT = 'https://henryturcotte.goatcounter.com/count';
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

  // GoatCounter's own script, told not to count on its own (we just did).
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.js';
  s.dataset.goatcounter = ENDPOINT;
  s.dataset.goatcounterSettings = JSON.stringify({ no_onload: true, no_events: true });
  s.onload = () => { ready = true; queue.splice(0).forEach((v) => window.goatcounter.count(v)); };
  document.head.appendChild(s);
})();
