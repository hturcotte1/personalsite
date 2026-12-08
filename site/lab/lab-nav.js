/*
 * Design lab navigation: a small pill for flipping between variants.
 * Self-contained (shadow DOM) so it never inherits a variant's styles.
 * Add ?clean to any URL to hide it.
 */
(() => {
  if (/[?&]clean\b/.test(location.search)) return;
  const variants = [
    ['draft', 'Draft'],
    ['helios', 'Helios'],
    ['transcription', 'Transcription'],
    ['manifest', 'Manifest'],
    ['marginalia', 'Marginalia'],
    ['billboard', 'Billboard'],
  ];
  const m = location.pathname.match(/\/lab\/([^/]+)\/?/);
  const i = m ? variants.findIndex(([slug]) => slug === m[1]) : -1;
  if (i < 0) return;
  const prev = variants[(i - 1 + variants.length) % variants.length];
  const next = variants[(i + 1) % variants.length];

  const host = document.createElement('div');
  host.setAttribute('aria-label', 'Design lab navigation');
  host.setAttribute('role', 'navigation');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host { all: initial; }
      nav {
        position: fixed; z-index: 2147483000; left: 14px; bottom: max(14px, env(safe-area-inset-bottom));
        display: flex; align-items: center; gap: 2px; padding: 4px;
        font: 500 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .04em;
        background: rgba(20, 20, 20, .82); color: #f2f2f2; border-radius: 999px;
        -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px);
        box-shadow: 0 4px 18px rgba(0,0,0,.18);
        opacity: .55; transition: opacity .2s;
      }
      nav:hover, nav:focus-within { opacity: 1; }
      a { color: inherit; text-decoration: none; padding: 8px 10px; border-radius: 999px; white-space: nowrap; }
      a:hover, a:focus-visible { background: rgba(255,255,255,.14); outline: none; }
      .here { padding: 8px 6px; opacity: .8; white-space: nowrap; }
    </style>
    <nav>
      <a href="../${prev[0]}/" title="Previous: ${prev[1]}">←</a>
      <span class="here">${String(i + 1).padStart(2, '0')}/${String(variants.length).padStart(2, '0')} ${variants[i][1]}</span>
      <a href="../${next[0]}/" title="Next: ${next[1]}">→</a>
      <a href="../" title="All variants">All</a>
    </nav>`;
  const add = () => document.body.appendChild(host);
  if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
})();
