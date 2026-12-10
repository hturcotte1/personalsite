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
  return ContentService.createTextOutput('Visit emails are on (version 4). They go to ' + TO + '.');
}

function sendTestEmail() {
  notify({
    site: 'henryturcotte',
    page: 'https://henryturcotte.com/',
    nick: 'amber-fox',
    visits: 1,
    first: Date.now(),
    referrer: 'https://www.linkedin.com/',
    net: { org: 'Stanford University', domain: 'stanford.edu', city: 'Stanford', region: 'California', country: 'United States',
      kind: 'school', note: 'a school or university network, so they’re probably on campus' },
    did: { seconds: 130, acted: true, intro: 'watched', clicks: ['Irrigant', 'LinkedIn'] },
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

// Everything below only formats the message. The site works out what kind of network the
// visitor is on and what they did (see site/assets/js/stats.js); this turns it into words.
// What arrives in a POST could come from anyone, so each field is cut down to what it
// should contain, and nothing that looks like a link gets through.
function describe(v, n, zone) {
  const who = tidy(v.who, 40);
  const known = tidy(v.known, 40);
  const nick = /^[a-z]{2,12}-[a-z]{2,12}$/.test(String(v.nick)) ? String(v.nick) : '';
  const visits = count(v.visits, 99999);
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
  const did = v.did && typeof v.did === 'object' ? v.did : null;
  const local = /^[\w :.]{3,16}$/.test(String(v.local)) ? String(v.local) : '';

  // Who it is, as far as anyone can tell: the personal link opened now, or one this browser
  // opened before. Otherwise, where they are: an organization's network, or a place.
  const name = who || known;
  let subject = name ? name : net.who;
  let doing = ' opened your site';
  let summary = '';
  if (did) {
    const seconds = count(did.seconds, 86400);
    const clicks = (Array.isArray(did.clicks) ? did.clicks : []).slice(0, 8).map((c) => words(c, 40)).filter(Boolean);
    doing = did.reading === true ? ' has been reading your site for ' + duration(seconds) : ' spent ' + duration(seconds) + ' on your site';
    if (clicks.length) doing += ' and clicked ' + list(clicks.slice(0, 3)) + (clicks.length > 3 ? ' and more' : '');
    const parts = [did.reading === true ? 'Still reading after ' + duration(seconds) : 'Stayed ' + duration(seconds)];
    if (did.intro === 'watched') parts.push('watched the intro type itself to the end');
    if (did.intro === 'skipped') parts.push('skipped the intro');
    if (did.replayed === true) parts.push('replayed it');
    if (clicks.length) parts.push('clicked ' + list(clicks));
    if (did.acted !== true && !clicks.length) parts.push('didn\'t tap, type or move the mouse');
    summary = list(parts) + '.';
  }
  subject += doing + (name && net.org ? ' · ' + net.org : '') + (visits > 1 ? ' (visit ' + visits + ')' : '') + sub;

  const named = when(v.named);
  const lines = [
    ['Who', who ? who + ' (opened your ?r=' + who + ' link)'
      : known ? known + ' (this browser opened your ?r=' + known + ' link' + (named ? ' on ' + named : '') + ')'
      : 'unknown (no personal link)'],
    ['Network', net.text],
    ['Location', net.location],
    ['What they did', summary],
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

const KINDS = ['org', 'school', 'gateway', 'vpn', 'relay', 'mobile', 'home', 'bigtech', 'hosting', 'unknown'];

function networkOf(n, tzRaw) {
  const org = words(n.org || n.isp, 80);
  const domain = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(String(n.domain || '')) ? String(n.domain).toLowerCase().slice(0, 60) : '';
  const city = words(n.city, 50), region = words(n.region, 50), country = words(n.country, 50);
  const us = /^(us|united states)$/i.test(country);
  const place = [city, us ? region : country].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', ');
  const tz = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(String(tzRaw)) ? String(tzRaw) : '';
  const kind = KINDS.indexOf(n.kind) >= 0 ? n.kind : (org ? 'org' : 'unknown');
  const note = words(n.note, 160);
  if (kind === 'unknown' || !org) {
    return {
      who: 'Someone' + (place ? ' in ' + place : ''), org: '',
      location: place ? [city, region, country].filter(Boolean).join(', ') + ' (approximate)' : tz && 'unknown; their time zone is ' + tz,
      text: 'unknown' + (note ? ': ' + note : ''),
    };
  }
  const showDomain = domain && (kind === 'org' || kind === 'school') && org.toLowerCase().indexOf(domain.split('.')[0]) === -1;
  const who = kind === 'org' || kind === 'school' ? 'Someone at ' + org
    : kind === 'bigtech' ? 'Someone on the ' + org + ' network'
    : kind === 'gateway' ? 'Someone on a work network' + (place ? ' in ' + place : '')
    : kind === 'vpn' || kind === 'hosting' ? 'Someone on a VPN'
    : 'Someone' + (place ? ' in ' + place : '');
  return {
    who: who,
    org: kind === 'org' || kind === 'school' ? org : '',
    location: [city, region, country].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', ')
      + (kind === 'vpn' || kind === 'hosting' ? ' (the VPN\'s location, not theirs)' : ' (approximate)'),
    text: org + (showDomain ? ' (' + domain + ')' : '') + (note ? ': ' + note + '.' : ''),
  };
}

// Plain words only: no control characters, nothing that looks like a link or an address.
function words(s, max) {
  return clip(s, 400)
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S*|www\.\S*|\S+@\S+|\S+\.(com|net|org|io|co|xyz|info|ru|cn)\b\S*/gi, '')
    .replace(/[<>"`{}\[\]\\|^]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function count(x, max) {
  const v = Math.floor(Number(x));
  return v > 0 ? Math.min(v, max) : 0;
}

function duration(s) {
  if (s < 60) return s + 's';
  const m = Math.floor(s / 60), r = s % 60;
  return m + 'm' + (r ? ' ' + r + 's' : '');
}

function list(items) {
  return items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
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
