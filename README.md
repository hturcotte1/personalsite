# henry turcotte — grown, not built

Personal site for Henry Turcotte. The page is a living petri dish: a GPU simulation of
*Physarum polycephalum* (a yellow slime mold) grows the name out of its own veins, then
builds a transport network between everything on the page.

- **Links are food.** Every `[data-food]` element feeds the organism, so it wires them together.
- **Text is salt.** Every `[data-repel]` element repels it, so reading areas stay clear.
- **The cursor is a light.** *Physarum* avoids light. Click (or tap) to drop oats.
- **Scrolling** moves the dish with the page; newly exposed territory gets colonised fresh.
- **Lab controls** (bottom right after you scroll): `P` pause, `M` mutate the genome, `R` reinoculate.

Why a slime mold: it has no brain, yet it re-derived the Tokyo rail network from oat
flakes. That puts it right on top of three of Henry's interests: minds, supply chains
and biology.

## Structure

```
site/                      ← everything that gets deployed (no build step)
  index.html               ← all the copy lives here
  404.html                 ← "This path was pruned."
  assets/js/physarum.js    ← the organism: WebGL2 agent sim (Jones, 2010) + renderer
  assets/js/main.js        ← page ↔ organism wiring, controls, easter eggs
  assets/css/style.css
  assets/fonts/            ← Fraunces + IBM Plex Mono (SIL OFL), self-hosted
  assets/img/              ← social preview + touch icon (generated, see below)
tools/render-images.cjs    ← regenerates og.jpg and apple-touch-icon.png from the live sim
.github/workflows/deploy.yml
```

No framework, no bundler, no dependencies at runtime. Browsers without WebGL2 (or with
reduced motion on) get a still version.

## Run it locally

```bash
python3 -m http.server 8000 --directory site
```

Then open http://localhost:8000. ES modules need a server; opening the file directly won't work.

## Edit the words

All copy is in `site/index.html`. Each project is an `<article class="colony">`, and
its `.marker` is a food source. Add or remove articles freely; the organism re-routes on its own.

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`, which publishes `site/` to the
`gh-pages` branch. GitHub Pages serves that branch at
https://hturcotte1.github.io/personalsite/.

## Custom domain (once it's bought)

1. Add a file named `CNAME` at the repo root containing just the domain, e.g. `henryturcotte.com`.
   The deploy workflow copies it into the published site.
2. At the registrar, point DNS at GitHub Pages:
   - apex (`henryturcotte.com`): `A` records → `185.199.108.153`, `185.199.109.153`,
     `185.199.110.153`, `185.199.111.153` (optionally `AAAA` → `2606:50c0:8000::153`,
     `2606:50c0:8001::153`, `2606:50c0:8002::153`, `2606:50c0:8003::153`)
   - `www`: `CNAME` → `hturcotte1.github.io`
3. In the repo's **Settings → Pages**, confirm the custom domain and tick **Enforce HTTPS**.
4. Update the absolute `og:image` / `twitter:image` URLs in `site/index.html` to the new domain.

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
