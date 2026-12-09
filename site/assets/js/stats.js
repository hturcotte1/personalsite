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
 * So that visits can be told apart, each browser keeps a small record in its own storage
 * (localStorage "visitor"): a random nickname such as "amber-fox", when it first came, how
 * many visits it has made, and the name from a personal link it opened, if any. The record
 * goes into the visit emails only, never to GoatCounter, and it can't name anyone who
 * hasn't opened a personal link.
 * Each visit email also says which network the visitor is on and roughly where: the
 * visitor's browser asks ipwho.is (or ipinfo.io as a backup) about its own internet
 * address. Universities and most large companies own their networks, so visitors there
 * show up under the organization's name; others show up as their internet provider and
 * city. Only the network's name and the place go into the email, not the address.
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
  const ADJECTIVES = 'amber azure brisk calm cedar clever coral crisp dusty eager fern gentle golden hazel ivory jade keen lively lunar maple mellow misty noble olive quiet rapid rosy rusty sage silver snowy solar steady sunny swift tawny teal tidy velvet vivid warm witty zesty bright frosty plum stormy honey'.split(' ');
  const ANIMALS = 'badger bison crane deer dove eagle falcon ferret finch fox gecko heron ibis jay koala lark lemur lion lynx marten moose newt otter owl panda puffin quail raven robin seal sloth stork swan tapir tiger toad trout vole walrus wolf wren yak zebra hare crab bee orca'.split(' ');
  const pick = (list) => list[crypto.getRandomValues(new Uint32Array(1))[0] % list.length];
  const LOOKUPS = [
    ['https://ipwho.is/', (j) => j.success !== false && { org: j.connection?.org, isp: j.connection?.isp, domain: j.connection?.domain, city: j.city, region: j.region, country: j.country }],
    ['https://ipinfo.io/json', (j) => ({ org: String(j.org || '').replace(/^AS\d+\s+/, ''), hostname: j.hostname, city: j.city, region: j.region, country: j.country })],
  ];
  const lookUpNetwork = async () => {
    for (const [url, read] of LOOKUPS) {
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), 2500);
      try {
        const res = await fetch(url, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
        const net = res.ok && read(await res.json());
        if (net && (net.org || net.city)) return net;
      } catch { /* blocked or slow: try the next one */ } finally { clearTimeout(timer); }
    }
    return {};
  };
  const emailVisit = () => {
    if (!EMAIL_HOOK || leftOut()) return;
    const now = Date.now();
    // This browser's record. Pages within 30 minutes of the last one are the same visit;
    // a personal link with a new name is worth an email even then.
    let me = {};
    try { me = JSON.parse(localStorage.getItem('visitor')) || {}; } catch { /* none yet, or storage blocked */ }
    if (!/^[a-z]+-[a-z]+$/.test(me.nick || '')) {
      let last = 0;
      try { last = Number(localStorage.getItem('visit-at')) || 0; localStorage.removeItem('visit-at'); } catch { /* storage blocked */ }
      me = { nick: `${pick(ADJECTIVES)}-${pick(ANIMALS)}`, first: last || now, last, visits: last ? 1 : 0 };
    }
    const renamed = Boolean(who) && who !== me.name;
    if (renamed) { me.name = who; me.named = now; }
    const fresh = now - (Number(me.last) || 0) >= 30 * 60 * 1000;
    if (fresh) me.visits = (Number(me.visits) || 0) + 1;
    me.last = now;
    try { localStorage.setItem('visitor', JSON.stringify(me)); } catch { /* storage blocked */ }
    if (!fresh && !renamed) return;
    let referrer = '';
    try { if (document.referrer && new URL(document.referrer).host !== location.host) referrer = document.referrer; } catch { /* bad referrer */ }
    const visit = {
      site: 'henryturcotte',
      page: location.origin + location.pathname,
      who,
      nick: me.nick,
      visits: me.visits,
      first: me.first,
      known: me.name || '',
      named: me.named || 0,
      referrer,
      ua: navigator.userAgent,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      local: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    };
    // Send once the network is known, or straight away if the visitor leaves first.
    let sent = false;
    const post = (net) => {
      if (sent) return;
      sent = true;
      const body = JSON.stringify({ ...visit, net });
      fetch(EMAIL_HOOK, { method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true, body }).catch(() => {});
    };
    addEventListener('pagehide', () => post({}), { once: true });
    lookUpNetwork().then(post, () => post({}));
  };
  emailVisit();

  // GoatCounter's own script, told not to count on its own (we just did).
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://gc.zgo.at/count.js';
  s.dataset.goatcounter = ENDPOINT;
  s.dataset.goatcounterSettings = JSON.stringify({ no_onload: true, no_events: true });
  // If an ad blocker stops GoatCounter (or swaps in an empty script), nothing is counted
  // there, and #toggle-goatcounter still turns visit emails off and on.
  const blocked = () => {
    if (!TOGGLE) return;
    try {
      const off = localStorage.getItem('skipgc') === 't';
      if (off) localStorage.removeItem('skipgc'); else localStorage.setItem('skipgc', 't');
      alert(off ? 'Visits from this browser count again.' : 'Visits from this browser are no longer counted or emailed. Open this address again to undo.');
    } catch { /* storage blocked */ }
  };
  s.onload = () => {
    if (typeof window.goatcounter?.count !== 'function') return blocked();
    ready = true;
    queue.splice(0).forEach((v) => window.goatcounter.count(v));
  };
  s.onerror = blocked;
  document.head.appendChild(s);
})();
