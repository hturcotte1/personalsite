/**
 * Emails you each time someone opens the site. It runs as a Google Apps Script in your
 * own Google account, so the emails come from your Gmail to your Gmail and nothing else
 * is involved. site/assets/js/stats.js sends it one short message per visit.
 *
 * Set it up once (about two minutes):
 *  1. Signed in to Google as henrylachtur@gmail.com, open https://script.google.com and
 *     click "New project".
 *  2. Delete what's in Code.gs, paste this whole file in, and save (Cmd/Ctrl + S).
 *  3. In the toolbar, choose "sendTestEmail" from the function menu and click Run.
 *     Google asks for permission the first time: Review permissions → pick your account →
 *     Advanced → Go to (your project) → Allow. It warns because the script is yours and
 *     unreviewed. A test email arrives a few seconds later.
 *  4. Deploy → New deployment → the gear next to "Select type" → Web app.
 *     Execute as: Me. Who has access: Anyone. Click Deploy.
 *  5. Copy the "Web app" URL (it ends in /exec) into EMAIL_HOOK in site/assets/js/stats.js.
 *
 * If you change this script later (or paste in a newer copy of this file), use
 * Deploy → Manage deployments → edit (pencil) → Version: New version → Deploy, so the
 * URL stays the same.
 */

const TO = 'henrylachtur@gmail.com';
const STATS = 'https://henryturcotte.goatcounter.com';
// A script may send 100 emails a day from a regular Gmail account. Past this many visits
// in a day it sends one note saying so and stays quiet until tomorrow.
const DAILY_LIMIT = 90;

function doPost(e) {
  try {
    const visit = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (visit.site === 'henryturcotte') notify(visit);
  } catch (err) {
    console.warn(err);
  }
  return ContentService.createTextOutput('ok');
}

// Visiting the web app URL in a browser just says it's running.
function doGet() {
  return ContentService.createTextOutput('Visit emails are on (version 3). They go to ' + TO + '.');
}

function sendTestEmail() {
  notify({
    site: 'henryturcotte',
    page: 'https://henryturcotte.com/',
    nick: 'amber-fox',
    visits: 1,
    first: Date.now(),
    referrer: 'https://www.linkedin.com/',
    net: { org: 'Stanford University', isp: 'Stanford University', domain: 'stanford.edu', city: 'Stanford', region: 'California', country: 'United States' },
    tz: 'America/Los_Angeles',
    local: '3:41 PM',
  }, true);
}

function notify(visit, test) {
  const zone = Session.getScriptTimeZone();
  const today = Utilities.formatDate(new Date(), zone, 'yyyy-MM-dd');
  let n;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    n = (props.getProperty('day') === today ? Number(props.getProperty('visits')) || 0 : 0) + 1;
    if (!test) props.setProperties({ day: today, visits: String(n) });
  } finally {
    lock.releaseLock();
  }
  if (n > DAILY_LIMIT + 1) return;
  if (n === DAILY_LIMIT + 1) {
    MailApp.sendEmail({
      to: TO,
      name: 'Your site',
      subject: 'Lots of visitors today, so emails are paused until tomorrow',
      body: 'Your site has had more than ' + DAILY_LIMIT + ' visits today. Gmail limits how '
        + 'many emails a script can send, so the rest of today\'s visits won\'t be emailed.\n\n'
        + 'Every visit is still counted at ' + STATS,
    });
    return;
  }
  const email = describe(visit, n, zone);
  MailApp.sendEmail({ to: TO, name: 'Your site', subject: (test ? '[Test] ' : '') + email.subject, body: email.body });
}

// Everything below only formats the message. What arrives in a POST could come from
// anyone, so each field is cut down to the characters it should contain.
function describe(v, n, zone) {
  const who = tidy(v.who, 40);
  const known = tidy(v.known, 40);
  const nick = /^[a-z]{2,12}-[a-z]{2,12}$/.test(String(v.nick)) ? String(v.nick) : '';
  const visits = Math.floor(Number(v.visits)) > 0 ? Math.min(Math.floor(Number(v.visits)), 99999) : 0;
  const when = (ms) => {
    ms = Number(ms);
    return ms > Date.UTC(2026, 0, 1) && ms < Date.now() + 86400000 ? Utilities.formatDate(new Date(ms), zone, 'MMM d, yyyy') : '';
  };
  const page = /^https?:\/\/[a-z0-9.-]+(:\d+)?\/[\w\-./~%]*$/i.test(String(v.page)) ? String(v.page).slice(0, 200) : '';
  const where = page.replace(/^https?:\/\//, '');
  const path = where.replace(/^[^/]+/, '').replace(/^\/personalsite(?=\/)/, '');
  const sub = path && path !== '/' ? ' (' + path + ')' : '';
  const from = source(v.referrer, appOf(clip(v.ua, 400)));
  const net = networkOf(v.net && typeof v.net === 'object' ? v.net : {}, v.tz);
  const local = /^[\w :.]{3,16}$/.test(String(v.local)) ? String(v.local) : '';

  // Who it is, as far as anyone can tell: the personal link opened now, or one this browser
  // opened before. Otherwise, where they are: an organization's network, or a place.
  const name = who || known;
  const back = visits > 1 ? ' is back (visit ' + visits + ')' : '';
  let subject;
  if (name) subject = name + (back || ' opened your site') + (net.org ? ' · ' + net.org : '');
  else subject = net.who + (back || ' opened your site' + (from.name ? ' via ' + from.name : ''));
  subject += sub;

  const named = when(v.named);
  const lines = [
    ['Who', who ? who + ' (opened your ?r=' + who + ' link)'
      : known ? known + ' (this browser opened your ?r=' + known + ' link' + (named ? ' on ' + named : '') + ')'
      : 'unknown (no personal link)'],
    ['Network', net.text],
    ['Location', net.location],
    ['Came from', from.text],
    ['Page', where],
    ['Visits from this browser', visits === 1 ? 'this is the first'
      : visits > 1 ? visits + ', the first on ' + (when(v.first) || 'an earlier day') : ''],
    ['When', Utilities.formatDate(new Date(), zone, 'EEE MMM d, h:mm a') + (local ? ' (' + local + ' for them)' : '')],
  ].filter((l) => l[1]).map((l) => l[0] + ': ' + l[1]);

  const body = lines.join('\n') + '\n\n'
    + (nick ? 'This browser\'s nickname is ' + nick + '. Search your email for it to see all of its visits.\n' : '')
    + 'That\'s visit ' + n + ' today. Clicks and totals: ' + STATS;
  return { subject: subject, body: body };
}

// The network a visitor is on, looked up from their internet address by their own browser
// (ipwho.is, or ipinfo.io as a backup). Universities and most large companies own their
// networks, so a visitor there shows up under the organization's name; everyone else shows
// up under their internet provider, with a city.
const HOME_ISP = /comcast|xfinity|charter comm|spectrum|cox comm|at&t|att services|verizon|centurylink|lumen tech|frontier comm|optimum|altice|cablevision|mediacom|windstream|sparklight|cable one|wideopenwest|\bwow!|\brcn\b|astound|google fiber|starlink|space exploration|hughes network|viasat|ziply|consolidated comm|tds telecom|brightspeed|metronet|sonic telecom|rogers comm|bell canada|shaw comm|telus|videotron|british telecom|virgin media|sky uk|vodafone|orange s\.?a|deutsche telekom|telefonica|\bkpn\b|swisscom|reliance jio|bharti|airtel|optus|telstra|allo comm|wave broadband|grande comm|midco|armstrong cable|breezeline|atlantic broadband|hotwire comm|broadband|telecom|internet service/;
const MOBILE = /t-mobile|cellco|verizon wireless|at&t mobility|at&t wireless|sprint|us cellular|cricket|boost mobile|mint mobile|metro by t/;
const CLOUD = /amazon|aws|google|microsoft|digitalocean|linode|akamai|ovh|hetzner|oracle|alibaba|tencent|vultr|choopa|leaseweb|contabo|scaleway|cloudflare|fastly|hostinger|ionos|godaddy|apple/;

function networkOf(n, tzRaw) {
  const text = (s, max) => clip(s, max || 80).replace(/[<>"]/g, '').trim();
  const org = text(n.org), isp = text(n.isp), host = text(n.hostname, 120).toLowerCase();
  const domain = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(String(n.domain || '')) ? String(n.domain).toLowerCase().slice(0, 60) : '';
  const city = text(n.city, 50), region = text(n.region, 50), country = text(n.country, 50);
  const us = /^(us|united states)$/i.test(country);
  const place = [city, us ? region : country].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', ');
  const tz = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(String(tzRaw)) ? String(tzRaw) : '';
  if (!org && !isp && !place) {
    return { who: 'Someone', org: '', location: tz && 'unknown; their time zone is ' + tz,
      text: 'Unknown: the lookup was blocked, usually by an ad blocker or a privacy setting' };
  }
  const name = org || isp;
  const o = name.toLowerCase();
  const all = [o, isp.toLowerCase(), domain, host].join(' ');
  let kind, says;
  if (/icloud|private relay/.test(all)) {
    kind = 'relay'; says = 'a privacy relay that hides their real network. Only the rough location is known';
  } else if (/zscaler|netskope|palo alto|prisma access|forcepoint|iboss|menlo security|cisco umbrella|opendns|cato networks/.test(all)) {
    kind = 'gateway'; says = 'a corporate security gateway, so most likely a work computer at a larger company. The gateway hides which one';
  } else if (/\bvpn\b|nordvpn|tefincom|expressvpn|mullvad|proton ag|surfshark|m247|datacamp|private internet access|windscribe|ipvanish|cyberghost|packethub|clouvider/.test(all)) {
    kind = 'vpn'; says = 'a VPN, which hides their real network and location';
  } else if (/universit|college|school|institute of technology|academy|polytechn/.test(o) || /\.edu$|\.ac\.[a-z]{2}$|\.edu\.[a-z]{2}$/.test(domain)) {
    kind = 'school'; says = 'a school or university network, so they\'re probably on campus';
  } else if (MOBILE.test(o)) {
    kind = 'mobile'; says = 'a phone on mobile data';
  } else if (HOME_ISP.test(o)) {
    kind = 'home'; says = 'a home or public internet connection (their internet provider)';
  } else if (CLOUD.test(o)) {
    kind = 'cloud'; says = 'a big tech network. That can be someone who works there, or a server, bot or VPN running on its cloud';
  } else {
    kind = 'org'; says = 'an organization\'s own network, so they\'re probably there';
  }
  const showDomain = domain && (kind === 'org' || kind === 'school') && o.indexOf(domain.split('.')[0]) === -1;
  const who = kind === 'org' || kind === 'school' ? 'Someone at ' + name
    : kind === 'cloud' ? 'Someone on the ' + name + ' network'
    : kind === 'gateway' ? 'Someone on a work network' + (place ? ' in ' + place : '')
    : kind === 'vpn' ? 'Someone on a VPN'
    : 'Someone' + (place ? ' in ' + place : '');
  return {
    who: who,
    org: kind === 'org' || kind === 'school' ? name : '',
    location: [city, region, country].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', ')
      + (kind === 'vpn' ? ' (the VPN\'s location, not theirs)' : ' (approximate)'),
    text: name + (showDomain ? ' (' + domain + ')' : '') + ': ' + says + '.' + (host ? ' Network name: ' + host : ''),
  };
}

function source(ref, app) {
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^\/?#:@\s]+)/i.exec(String(ref || ''));
  if (!m) {
    if (app) return { name: app, text: 'the ' + app + ' app (they tapped a link there)' };
    return { name: '', text: 'No referring site: they typed the address, used a bookmark, or tapped a link in an email or text' };
  }
  let host = m[1].toLowerCase().replace(/^(www|m|l|lm|mobile)\./, '');
  const known = {
    't.co': 'X', 'x.com': 'X', 'twitter.com': 'X',
    'lnkd.in': 'LinkedIn', 'linkedin.com': 'LinkedIn', 'com.linkedin.android': 'LinkedIn',
    'facebook.com': 'Facebook', 'instagram.com': 'Instagram', 'threads.net': 'Threads',
    'google.com': 'Google', 'bing.com': 'Bing', 'duckduckgo.com': 'DuckDuckGo',
    'news.ycombinator.com': 'Hacker News', 'reddit.com': 'Reddit', 'old.reddit.com': 'Reddit',
    'github.com': 'GitHub', 'mail.google.com': 'Gmail', 'com.google.android.gm': 'Gmail',
    'irrigant.xyz': 'irrigant.xyz', 'zelcast.com': 'zelcast.com', 'nqb8.com': 'nqb8.com',
  };
  if (/^google\.[a-z.]+$/.test(host)) host = 'google.com';
  host = host.replace(/[^a-z0-9.-]/g, '').slice(0, 80);
  const name = known[host] || host;
  return { name: name, text: name === host ? host : name + ' (' + host + ')' };
}

// In-app browsers name the app the link was tapped in, which is the best "came from" when
// the app sends no referrer.
function appOf(ua) {
  const apps = [
    [/LinkedInApp/i, 'LinkedIn'], [/Instagram/, 'Instagram'], [/FBAN|FBAV|FB_IAB/, 'Facebook'],
    [/Twitter/i, 'X'], [/Slack/, 'Slack'], [/Snapchat/, 'Snapchat'],
    [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'], [/Discord/, 'Discord'], [/GSA\//, 'Google'],
  ];
  const hit = apps.filter((a) => a[0].test(ua))[0];
  return hit ? hit[1] : '';
}

function tidy(s, max) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max);
}

function clip(s, max) {
  return String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, max);
}
