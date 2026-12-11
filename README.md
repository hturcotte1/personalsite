# henry turcotte

Personal site for Henry Turcotte. The homepage is a plain text document that writes
itself every time it loads, the way a real draft gets written:

- The name is mistyped, the spellchecker underlines it, and it gets fixed.
- "making" is selected and typed over with "building"; "(broad)" is slipped in afterwards.
- "working on a secret" is selected word by word and deleted.
- The email autocompletes, link underlines draw in once each link is typed, and new
  letters land in fresh ink.
- It ends on "Saving… Saved ✓". Click, press any key or hit Skip to jump to the end;
  Replay runs it again. Visitors with reduced motion on (and search engines) get the
  finished text straight away.

## Structure

```
site/                      ← everything that gets deployed (no build step)
  index.html               ← the homepage: copy, styles and the typing script in one file
  404.html                 ← a short draft of its own
  lab/                     ← earlier directions, kept for comparison (noindex)
    physarum/              ← the first homepage: a slime mold grows the name (WebGL2)
    manifest/              ← a shipping label that prints itself
  assets/js/stats.js       ← visit and click counting (GoatCounter) and visit emails, on every page
  assets/js/, assets/css/  ← the rest is used by lab/physarum
  assets/fonts/            ← IBM Plex Mono, Fraunces, Archivo, Inter (SIL OFL), self-hosted
  assets/img/              ← social preview + touch icon (generated, see below)
tools/render-images.cjs    ← regenerates og.jpg and apple-touch-icon.png
tools/render-lab-thumbs.cjs← regenerates the lab index thumbnails
tools/visit-email.gs       ← the Google Apps Script that emails you about each visit
.github/workflows/deploy.yml
```

## Edit the words

Everything is in `site/index.html`. The words appear twice: once as the finished text
(the hidden `<div class="sr-only final">`, which screen readers, search engines and
no-JavaScript visitors get), and once as the typing script near the bottom
(`t('…')` types, `bs(n)` backspaces, `sel(…)` selects, `p(ms)` pauses). Change both.

## Design lab

`site/lab/` keeps the directions that didn't become the homepage, so they can still be
compared. The index is at `/lab/`; each page has a small switcher in the corner (add `?clean`
to the URL to hide it). The lab pages are `noindex`.

- **Physarum** (`physarum/`): the first homepage. The name is grown live by a GPU
  simulation of *Physarum polycephalum*, a slime mold; the cursor is a light it avoids.
- **Manifest** (`manifest/`): a thermal shipping label prints, tears off and settles. The
  tracking dots fill in, the `???` on the route shuffles like a departure board (hover it),
  a stamp lands, and a scanner line sweeps the barcode, which is a real Code 128 of the
  email. The label leans slightly toward the cursor; the packing slip below carries the
  full text.

Thumbnails on the lab index come from `tools/render-lab-thumbs.cjs` (same setup as the
preview images below). The lab's extra fonts (Archivo, Inter) are self-hosted under the
SIL Open Font License.

## Run it locally

```bash
python3 -m http.server 8000 --directory site
```

Then open http://localhost:8000.

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`, which publishes `site/` to the
`gh-pages` branch. GitHub Pages serves that branch at **https://henryturcotte.com**
(the old address, https://hturcotte1.github.io/personalsite/, redirects there).

## Analytics

Visits and clicks are counted by [GoatCounter](https://www.goatcounter.com/), a small
analytics service with no cookies, through `site/assets/js/stats.js`. See them at
**https://henryturcotte.goatcounter.com**.

GoatCounter shows visits per page, where visitors came from (referring site), and their
country, browser, device and screen size. It doesn't record who someone is, and nothing
can identify a visitor by name.

- **Personal links.** Add `?r=` and a name to the address, e.g.
  `https://henryturcotte.com/?r=sarah`. When that link is opened, the
  visit's referrer reads `sarah (personal link)` and an event `link/sarah` is recorded.
  The `?r=` part is removed from the address bar as the page loads, so it isn't passed on
  when the link is shared again. Give each person or place their own name: `?r=yc-app`,
  `?r=twitter-bio`.
- **Events** (under *Events* in the dashboard):
  - `click/<link text>` for each link clicked, e.g. `click/hiring`, `click/news`,
    `click/linkedin`; `click/email` for the email address.
  - `ui/skip`, `ui/replay`, `ui/watched-to-end` for the homepage's typing.
  - `link/<name>` for personal links, as above.
- **Leave yourself out.** Open the site once with `#toggle-goatcounter` at the end of the
  address, on each browser you use. Your visits stop counting there; doing it again turns
  counting back on. Nothing is counted from `localhost` either.

To count a new event from a page, call `window.stat?.('name', 'Description')`. A link can
choose its own event name with `data-stat="name"`.

### Visit emails

Each visit by a person also sends an email to henrylachtur@gmail.com saying who it was as
far as can be told, and what they did. Subjects read like "Someone at Stanford University
spent 2m 10s on your site and clicked LinkedIn", "Someone in Boise, Idaho spent 45s on your
site" or "sarah has been reading your site for 3m (visit 4)". The body adds the network,
the place, where they came from, whether they watched the intro, and the visit count.
The emails are sent by a Google Apps Script in your own Google account,
`tools/visit-email.gs` (the "Site visit emails" project at script.google.com), which also
holds the setup steps. Its web app URL is `EMAIL_HOOK` at the top of
`site/assets/js/stats.js`; emptying it turns the emails off. After changing the script,
deploy a new version (Deploy → Manage deployments → edit → New version) so the URL stays.

- **When.** As the visitor leaves the page or switches away from it, or after three minutes
  if they're still reading.
- **Network and location.** The visitor's browser looks up its own internet address with
  ipwho.is (ipinfo.io as a backup). Universities and most large companies own their
  networks, so visitors there show up by name: "Stanford University", "Goldman Sachs".
  People at home or on a phone show up as their internet provider plus a city. Corporate
  security gateways (Zscaler and the like), VPNs and Apple's Private Relay hide the real
  network, and an ad blocker can block the lookup; the email says so when that happens.
  Only the network's name and the place are sent, never the address itself. The rules
  for what kind of network it is are in `stats.js` (`KINDS`), so they can change without
  touching the Apps Script.
- **Not people.** A new domain attracts plenty of automated visits from servers. They're
  still counted in GoatCounter, but they aren't emailed about:
  - A visit from a computer that never moves the mouse, scrolls, clicks or types is a script.
  - A phone or tablet can be read without touching it. A quiet one is emailed about only
    if it stays at least 15 seconds on an ordinary network, with its clock set to the time
    zone of where its network is. Servers usually run on UTC while their network says New
    Jersey or Madrid. Phone networks are allowed to be a few states off.
  - Data-center and proxy networks are left out unless the visitor does something. Even
    then they're left out if the browser's clock is on UTC.

  If a visitor switches away before doing anything, then comes back and does something,
  the email goes out when they leave. Personal-link visits are always emailed about.
- A visit is one browser on the site. More pages within 30 minutes of each other don't
  send more emails.
- **Telling visitors apart.** Each browser gets a random nickname on its first visit, such
  as "amber-fox", kept in its own storage. Returning browsers are marked "is back (visit 3)",
  and the email names the nickname, so searching your email for it shows every visit from
  that browser. Once a browser has opened a personal link, later visits carry that name
  even without the link: "sarah is back (visit 4)". A nickname belongs to one browser, so the same
  person on a phone and a laptop shows up twice, and private windows or cleared storage
  start over. Nicknames go into the emails only, never to GoatCounter.
- Bots, automated browsers, `localhost` and browsers left out with `#toggle-goatcounter`
  are never emailed about.
- Gmail lets a script send 100 emails a day. After 90 visits in a day you get one email
  saying so, and the rest of that day's visits are only counted in GoatCounter.
- The script's URL is public in the page source, so someone could send it fake visits.
  At worst that means junk emails, up to the daily limit; it can't read your mail or
  send to anyone else.

GoatCounter can also email you a summary: in the GoatCounter dashboard, open your user
settings, check the email address is henrylachtur@gmail.com and pick how often under
*Email reports*.

## Domain

The site lives at `henryturcotte.com`. The `CNAME` file at the repo root names it; the
deploy workflow copies it into the published site, which is how GitHub Pages knows the
domain. The domain's DNS (at the registrar) points at GitHub Pages:

- apex (`henryturcotte.com`): `A` records → `185.199.108.153`, `185.199.109.153`,
  `185.199.110.153`, `185.199.111.153`, and `AAAA` → `2606:50c0:8000::153`,
  `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`
- `www`: `CNAME` → `hturcotte1.github.io` (GitHub redirects it to the apex)

In the repo's **Settings → Pages**, **Enforce HTTPS** should be ticked. The absolute URLs
in `site/index.html` (`og:url`, `og:image`, `twitter:image`, canonical link, JSON-LD) use
the domain too; change them all if the domain ever changes.

Analytics carried over unchanged: page paths are recorded without the old `/personalsite`
prefix, so stats from before and after the move line up.

## Regenerate the preview images

```bash
python3 -m http.server 8765 --directory site &
node tools/render-images.cjs http://127.0.0.1:8765/
```

Needs Playwright with Chromium.

## Credits

- Agent model: J. Jones, “Characteristics of pattern formation and evolution in approximations of
  *Physarum* transport networks,” *Artificial Life* 16, 2010.
- Tero et al., “Rules for Biologically Inspired Adaptive Network Design,” *Science* 327, 2010.
- Nakagaki, Yamada & Tóth, “Maze-solving by an amoeboid organism,” *Nature* 407, 2000.
- Type: Fraunces by Undercase Type; IBM Plex Mono by IBM. Both under the SIL Open Font License.
  The lab also uses Archivo and Inter (© their respective project authors; license files
  sit next to the fonts), both SIL OFL.
