/*
 * Visit and click counting, with GoatCounter: https://henryturcotte.goatcounter.com
 * GoatCounter uses no cookies and keeps counts, not profiles.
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
 * Visit emails: each visit by a person also sends one short message to a Google Apps Script
 * in Henry's account, which emails him (tools/visit-email.gs has the script and its setup).
 *   - When: as the visitor leaves the page (or switches away from it), or after three
 *     minutes if they're still reading, so the email can say what they did: how long they
 *     stayed, whether they watched the intro, which links they clicked.
 *   - Who: the personal link name if there is one. Otherwise the network they're on and
 *     roughly where: the visitor's browser asks ipwho.is (or ipinfo.io as a backup) about
 *     its own internet address. Universities and most large companies own their networks,
 *     so visitors there show up under the organization's name; others show up as their
 *     internet provider and city. Only the network's name and the place are sent, not the
 *     address.
 *   - Not people: automated visits from servers are counted in GoatCounter but not emailed
 *     about. Any visit from a computer moves the mouse, scrolls, clicks or types, so one
 *     that never does is a script. A phone or tablet can be read without touching it, so a
 *     quiet one still counts if it stays 15 seconds or more, on an ordinary network, with
 *     the clock set to the time zone of where it is. Servers' clocks are usually on UTC,
 *     while their network says they're in New Jersey or Madrid. Data-center and proxy
 *     networks are left out too, unless the visitor does something.
 *   - Telling visits apart: each browser keeps a small record in its own storage
 *     (localStorage "visitor"): a random nickname such as "amber-fox", when it first came,
 *     how many visits it has made, and the name from a personal link it opened, if any.
 *     Pages within 30 minutes of each other are one visit and one email.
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

  // What the visitor does on the page, for the visit email.
  const activity = { acted: false, intro: '', replayed: false, clicks: [], visibleMs: 0, since: 0 };
  const clock = () => {
    if (activity.since) activity.visibleMs += performance.now() - activity.since;
    activity.since = document.visibilityState === 'visible' ? performance.now() : 0;
  };
  clock();
  document.addEventListener('visibilitychange', clock);
  const visibleMs = () => activity.visibleMs + (activity.since ? performance.now() - activity.since : 0);
  // Only input a person makes. (Scrolling alone doesn't count: the homepage scrolls itself.)
  const acted = () => { activity.acted = true; };
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(type, acted, { capture: true, passive: true });
  addEventListener('pointermove', (e) => { if (e.movementX || e.movementY) acted(); }, { passive: true });

  // Hold anything recorded before GoatCounter's script has loaded.
  const queue = [];
  let ready = false;
  const send = (vars) => (ready ? window.goatcounter.count(vars) : queue.push(vars));
  window.stat = (name, title) => {
    if (name === 'ui/watched-to-end') activity.intro = 'watched';
    if (name === 'ui/skip') activity.intro = 'skipped';
    if (name === 'ui/replay') activity.replayed = true;
    send({ path: name, title: title || name, event: true });
  };

  // The page view. The homepage retitles itself while it types, so use its real title.
  const title = document.querySelector('meta[property="og:title"]')?.content || document.title;
  send({ path: pathOf(location.pathname), title, referrer: who ? `${who} (personal link)` : undefined });
  if (who) window.stat(`link/${who}`, `Opened ${who}’s personal link`);

  // Every link click, including middle-clicks and links that are typed in after load.
  const onClick = (e) => {
    if (e.type === 'auxclick' && e.button !== 1) return;
    const a = e.target.closest?.('a[href]');
    if (!a) return;
    const text = (a.dataset.stat || a.querySelector('h2')?.textContent || a.textContent || '').trim();
    const name = a.protocol === 'mailto:' ? 'email' : tidy(text) || tidy(a.hostname);
    send({ path: `click/${name}`, title: a.href, event: true });
    const label = a.protocol === 'mailto:' ? 'your email address' : text.replace(/\s+/g, ' ').slice(0, 40) || a.hostname;
    if (!activity.clicks.includes(label) && activity.clicks.length < 8) activity.clicks.push(label);
  };
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);

  // The same exclusions as GoatCounter's, plus bots that say so and test browsers.
  const TOGGLE = location.hash === '#toggle-goatcounter';
  const leftOut = () => {
    try { if (localStorage.getItem('skipgc') === 't') return true; } catch { /* storage blocked */ }
    return TOGGLE || location.protocol === 'file:'
      || /^(localhost|127\.|0\.0\.0\.0|\[::1\]|.*\.local$)/.test(location.hostname)
      || window !== window.top || document.visibilityState === 'prerender' || navigator.webdriver
      || /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly|quora link/i.test(navigator.userAgent);
  };

  // The visitor's network, from their own browser's lookup of its internet address.
  const LOOKUPS = [
    ['https://ipwho.is/', (j) => j.success !== false && { org: j.connection?.org, isp: j.connection?.isp, domain: j.connection?.domain, city: j.city, region: j.region, country: j.country, timezone: j.timezone?.id }],
    ['https://ipinfo.io/json', (j) => ({ org: String(j.org || '').replace(/^AS\d+\s+/, ''), hostname: j.hostname, city: j.city, region: j.region, country: j.country, timezone: j.timezone })],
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

  // What kind of network it is. The first match wins; anything unmatched is taken to be an
  // organization's own network (a company, a lab, a government office…).
  const HOME = /comcast|xfinity|charter comm|spectrum|cox comm|at&t|att services|verizon|centurylink|frontier comm|optimum|altice|cablevision|mediacom|windstream|sparklight|cable one|wideopenwest|\bwow!|\brcn\b|astound|google fiber|starlink|space exploration|hughes network|viasat|ziply|consolidated comm|tds telecom|brightspeed|metronet|sonic telecom|rogers comm|bell canada|shaw comm|telus|videotron|british telecom|virgin media|sky uk|vodafone|orange s\.?a|deutsche telekom|telefonica|\bkpn\b|swisscom|reliance jio|bharti|airtel|optus|telstra|allo comm|wave broadband|grande comm|midco|armstrong cable|breezeline|atlantic broadband|hotwire comm|broadband|telecom|internet service/;
  const MOBILE = /t-mobile|cellco|verizon wireless|at&t mobility|at&t wireless|sprint|us cellular|cricket|boost mobile|mint mobile|metro by t/;
  const BIG_TECH = /\b(google|microsoft|amazon|apple|meta platforms|facebook|oracle|ibm|alibaba|tencent|huawei)\b/;
  const HOSTING = /code200|oxylabs|bright ?data|luminati|smartproxy|decodo|iproyal|netnut|soax|webshare|rayobyte|proxy|hosting|\bhost(ed)?\b|\bservers?\b|data ?cent(er|re)|colocation|\bcolo\b|\bvps\b|dedicated|\bcloud|\bcdn\b|m247|datacamp|\bovh|hetzner|digitalocean|linode|akamai|vultr|choopa|constant company|leaseweb|contabo|scaleway|hostinger|ionos|godaddy|hivelocity|quadranet|colocrossing|psychz|sharktech|datapacket|cdn77|zenlayer|g-?core|selectel|timeweb|aeza|stark industries|ipxo|clouvider|packethub|\bgtt\b|cogent|zayo|hurricane electric|ntt america|ntt communications|arelion|telia carrier|tata communications|pccw|level 3|lightower|cloudflare|fastly|softlayer|rackspace|equinix|tierpoint|flexential|cyxtera|incapsula|imperva|sucuri|kamatera|netcup|hostwinds|dreamhost|bluehost|liquid web|upcloud|exoscale|hostroyale|oculus networks|oculus-technology|cleardocks|hostpapa|hostkey|alexhost|worldstream|serverius|frantech|ponynet|buyvm|ip volume|censys|shodan|shadowserver|driftnet|internet measurement|onyphe|binaryedge/;
  // Server names in reverse DNS (ipinfo.io's "hostname").
  const SERVER_NAME = /amazonaws\.com|googleusercontent\.com|cloudapp\.(net|azure\.com)|linodeusercontent|vultrusercontent|your-server\.de|\.ovh\.|contabo|digitalocean|leaseweb|m247|datacamp|hostroyale|\bvps\b|\bserver\b|dedicated/;
  const KINDS = [
    ['relay', (n) => /icloud|private relay/.test(n.all), 'Apple’s iCloud Private Relay, which hides their real network. The place is roughly right'],
    ['gateway', (n) => /zscaler|netskope|palo alto|prisma access|forcepoint|iboss|menlo security|cisco umbrella|opendns|cato networks/.test(n.all), 'a corporate security gateway, so most likely a work computer at a larger company. The gateway hides which one'],
    ['vpn', (n) => /\bvpn\b|nordvpn|tefincom|expressvpn|mullvad|proton ag|surfshark|private internet access|windscribe|ipvanish|cyberghost/.test(n.all), 'a VPN, which hides their real network and location'],
    ['school', (n) => /universit|college|school|institute of technology|academy|polytechn/.test(n.name) || /\.edu$|\.ac\.[a-z]{2}$|\.edu\.[a-z]{2}$/.test(n.domain), 'a school or university network, so they’re probably on campus'],
    ['mobile', (n) => MOBILE.test(n.name), 'a phone on mobile data'],
    ['home', (n) => HOME.test(n.name), 'a home or public internet connection (their internet provider)'],
    ['bigtech', (n) => BIG_TECH.test(n.name), 'a big tech company’s network: someone who works there, or something running on its cloud'],
    ['hosting', (n) => HOSTING.test(`${n.name} ${n.domain}`) || SERVER_NAME.test(n.hostname), 'a data center or proxy network, so probably someone on a VPN'],
  ];
  const classify = (net) => {
    const name = String(net.org || net.isp || '').toLowerCase();
    if (!name && !net.city) return { kind: 'unknown', note: 'the lookup was blocked, usually by an ad blocker or a privacy setting' };
    const n = { name, domain: String(net.domain || '').toLowerCase(), hostname: String(net.hostname || '').toLowerCase(), all: [name, net.isp, net.domain, net.hostname].join(' ').toLowerCase() };
    const hit = KINDS.find(([, test]) => test(n));
    return hit ? { kind: hit[0], note: hit[2] } : { kind: 'org', note: 'an organization’s own network, so they’re probably there' };
  };

  const ADJECTIVES = 'amber azure brisk calm cedar clever coral crisp dusty eager fern gentle golden hazel ivory jade keen lively lunar maple mellow misty noble olive quiet rapid rosy rusty sage silver snowy solar steady sunny swift tawny teal tidy velvet vivid warm witty zesty bright frosty plum stormy honey'.split(' ');
  const ANIMALS = 'badger bison crane deer dove eagle falcon ferret finch fox gecko heron ibis jay koala lark lemur lion lynx marten moose newt otter owl panda puffin quail raven robin seal sloth stork swan tapir tiger toad trout vole walrus wolf wren yak zebra hare crab bee orca'.split(' ');
  const pick = (list) => list[crypto.getRandomValues(new Uint32Array(1))[0] % list.length];

  // A time zone's offset from UTC right now, in minutes (null if it isn't a real zone).
  const offsetOf = (zone) => {
    try {
      const now = new Date();
      const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
        .formatToParts(now).map(({ type, value }) => [type, Number(value)]));
      return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - now.getTime()) / 60000);
    } catch { return null; }
  };
  // Does the browser's clock look like a server's? Servers mostly run on UTC; a person's
  // phone or laptop is set to where they are, which should match where their network is.
  const clockOf = (net, kind) => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (/^(utc|gmt|etc\/|universal|zulu)/i.test(tz)) return 'utc';
    const there = net.timezone && offsetOf(net.timezone);
    // Phone networks and Private Relay often place people a few states away; allow that.
    if (typeof there === 'number' && kind !== 'mobile' && kind !== 'relay' && Math.abs(there + new Date().getTimezoneOffset()) >= 120) return 'elsewhere';
    return 'ok';
  };
  // Phones and tablets: the main pointer is a finger.
  const touch = () => matchMedia('(pointer: coarse)').matches;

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
    let net = {};
    lookUpNetwork().then((n) => { net = n; }, () => {});

    // Send once, as they leave or switch away, or after three minutes of reading.
    let done = false;
    const finish = (reading) => {
      if (done) return;
      const seconds = Math.round(visibleMs() / 1000);
      const { kind, note } = classify(net);
      // Looks automated, or they haven't really looked yet: no email for now (GoatCounter
      // still counts it). If they come back to the tab and do something, the next check counts.
      if (!who && !me.name) {
        const time = clockOf(net, kind);
        const servers = kind === 'hosting' || kind === 'bigtech';
        if (!activity.acted && (!touch() || seconds < 15 || servers || time !== 'ok')) return;
        if (activity.acted && servers && time === 'utc') return;
      }
      done = true;
      clearInterval(watch);
      const body = JSON.stringify({
        site: 'henryturcotte',
        v: 4,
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
        net: { ...net, kind, note },
        did: { seconds, reading, acted: activity.acted, intro: activity.intro, replayed: activity.replayed, clicks: activity.clicks },
      });
      fetch(EMAIL_HOOK, { method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true, body }).catch(() => {});
    };
    const watch = setInterval(() => { if (visibleMs() >= 180000) finish(true); }, 5000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') finish(false); });
    addEventListener('pagehide', () => finish(false));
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
