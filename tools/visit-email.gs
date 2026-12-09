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
  return ContentService.createTextOutput('Visit emails are on (version 2). They go to ' + TO + '.');
}

function sendTestEmail() {
  notify({
    site: 'henryturcotte',
    page: 'https://hturcotte1.github.io/personalsite/',
    who: '',
    nick: 'amber-fox',
    visits: 3,
    first: Date.now() - 2 * 86400000,
    known: 'test',
    named: Date.now() - 2 * 86400000,
    referrer: 'https://www.linkedin.com/',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]',
    touch: 5,
    screen: '390×844',
    lang: 'en-US',
    tz: 'America/New_York',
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
  const from = source(v.referrer);
  const device = deviceOf(clip(v.ua, 400), Number(v.touch) || 0);
  const tz = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(String(v.tz)) ? String(v.tz) : '';
  const local = /^[\w :.]{3,16}$/.test(String(v.local)) ? String(v.local) : '';
  const screen = /^\d{2,5}×\d{2,5}$/.test(String(v.screen)) ? String(v.screen).replace('×', ' × ') : '';
  const lang = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(String(v.lang)) ? String(v.lang) : '';
  const where = page.replace(/^https?:\/\//, '');
  const path = where.replace(/^[^/]+/, '').replace(/^\/personalsite(?=\/)/, '');
  const sub = path && path !== '/' ? ' (' + path + ')' : '';

  // Who it is, as far as anyone can tell: the personal link opened now, one this browser
  // opened before, or else just this browser's nickname.
  const name = who || known;
  const label = name || nick;
  let subject;
  if (visits > 1 && label) subject = label + ' is back (visit ' + visits + ')';
  else if (who) subject = who + ' opened your site';
  else {
    subject = nick ? 'New visitor: ' + nick : 'Someone opened your site';
    if (from.name) subject += ' from ' + from.name;
    else if (device.app) subject += ' in the ' + device.app + ' app';
  }
  subject += sub;

  const named = when(v.named);
  const lines = [
    ['Who', who ? who + ' (opened your ?r=' + who + ' link)'
      : known ? known + ' (this browser opened your ?r=' + known + ' link' + (named ? ' on ' + named : '') + ')'
      : 'Unknown. Only someone who opens a personal link can be named'],
    ['Browser nickname', nick && nick + ' (search your email for it to see every visit from this browser)'],
    ['Visits from this browser', visits === 1 ? 'this is the first' : visits > 1 ? visits + ', the first on ' + (when(v.first) || 'an earlier day') : ''],
    ['Page', where],
    ['Came from', from.text],
    ['Device', device.text],
    ['Screen', screen],
    ['Language', lang],
    ['Their time zone', tz && tz + (local ? ', where it was ' + local : '')],
    ['When', Utilities.formatDate(new Date(), zone, 'EEE MMM d, h:mm a')],
  ].filter((l) => l[1]).map((l) => l[0] + ': ' + l[1]);

  const body = lines.join('\n') + '\n\n'
    + 'That\'s visit ' + n + ' today. Clicks and totals: ' + STATS + '\n\n'
    + 'Browser details: ' + (clip(v.ua, 400) || 'none');
  return { subject: subject, body: body };
}

function source(ref) {
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^\/?#:@\s]+)/i.exec(String(ref || ''));
  if (!m) return { name: '', text: 'No referring site: they typed the address, used a bookmark, or tapped a link in an app, email or text' };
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

function deviceOf(ua, touch) {
  const os = /iPhone/.test(ua) ? 'iPhone'
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1) ? 'iPad'
    : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet')
    : /CrOS/.test(ua) ? 'Chromebook'
    : /Macintosh|Mac OS X/.test(ua) ? 'Mac'
    : /Windows/.test(ua) ? 'Windows PC'
    : /Linux/.test(ua) ? 'Linux computer' : '';
  const apps = [
    [/LinkedInApp/i, 'LinkedIn'], [/Instagram/, 'Instagram'], [/FBAN|FBAV|FB_IAB/, 'Facebook'],
    [/Twitter/i, 'X'], [/Slack/, 'Slack'], [/Snapchat/, 'Snapchat'],
    [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'], [/Discord/, 'Discord'], [/GSA\//, 'Google'],
  ];
  const hit = apps.filter((a) => a[0].test(ua))[0];
  const app = hit ? hit[1] : '';
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? 'Edge'
    : /OPR\/|Opera/.test(ua) ? 'Opera'
    : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /CriOS|Chrome\//.test(ua) ? 'Chrome'
    : /Safari/.test(ua) ? 'Safari' : '';
  const text = [os, app ? app + ' app' : browser].filter(Boolean).join(', ');
  return { app: app, text: text || 'Unknown' };
}

function tidy(s, max) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max);
}

function clip(s, max) {
  return String(s || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, max);
}
