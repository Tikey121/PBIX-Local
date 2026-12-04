const CSS = `
.pv-root{--pv-bg:#fff;--pv-fg:#222;--pv-dim:#666;--pv-line:#ddd;--pv-soft:#f4f5f7;--pv-accent:#1a66c2;display:flex;flex-direction:column;height:100%;min-height:0;color:var(--pv-fg);background:var(--pv-bg);font:13px/1.4 system-ui,sans-serif}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .pv-root{--pv-bg:#1c1d20;--pv-fg:#e8e8ea;--pv-dim:#a3a5ab;--pv-line:#3a3c42;--pv-soft:#26282c;--pv-accent:#7ab4ff}}
:root[data-theme=dark] .pv-root{--pv-bg:#1c1d20;--pv-fg:#e8e8ea;--pv-dim:#a3a5ab;--pv-line:#3a3c42;--pv-soft:#26282c;--pv-accent:#7ab4ff}
.pv-root *{box-sizing:border-box}
.pv-root button{font:inherit;color:inherit}
.pv-root :focus-visible{outline:2px solid var(--pv-accent);outline-offset:1px}
.pv-tabs,.pv-pages{display:flex;gap:2px;overflow-x:auto;flex:none;border-bottom:1px solid var(--pv-line);padding:4px 8px 0}
.pv-tab,.pv-page{background:none;border:0;border-bottom:2px solid transparent;padding:8px 12px;cursor:pointer;white-space:nowrap}
.pv-tab[aria-selected=true],.pv-page[aria-current=true]{border-color:var(--pv-accent);font-weight:600}
.pv-body{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.pv-msg{padding:24px;margin:0}.pv-note{margin:0;padding:4px 12px;color:var(--pv-dim);font-size:12px;flex:none}
.pv-stage{flex:1;min-height:0;overflow:auto;padding:8px;background:var(--pv-soft)}
.pv-canvas{color-scheme:light;position:relative;margin:0 auto;background:#fff;color:#222;--pv-bg:#fff;--pv-fg:#222;--pv-dim:#666;--pv-line:#e2e2e2;--pv-soft:#f4f5f7;--pv-accent:#1a66c2;overflow:hidden}
.pv-narrow{overflow:visible;background:none!important;display:flex;flex-direction:column;gap:8px}
.pv-v{position:absolute;background:#fff;overflow:hidden;display:flex;flex-direction:column;padding:5px 6px;border-radius:3px}
.pv-narrow .pv-v{position:relative;max-width:100%}.pv-plain,.pv-flat{background:none}.pv-narrow .pv-flat{background:#fff}.pv-plain{padding:0}
.pv-title{font-weight:600;font-size:13px;line-height:18px;padding-bottom:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}
.pv-inner{flex:1;min-height:0;min-width:0;position:relative;overflow:auto}
.pv-plain .pv-inner{overflow:visible}.pv-plain{overflow:visible}
.pv-svg{display:block;max-width:100%}.pv-t{font-size:11px;fill:currentColor}.pv-dim{fill:currentColor;opacity:.68}.pv-on{fill:#fff;paint-order:stroke;stroke:rgba(0,0,0,.45);stroke-width:2px}
.pv-grid{stroke:currentColor;stroke-opacity:.14}.pv-track{stroke:currentColor;stroke-opacity:.12}.pv-axis{stroke:currentColor;stroke-width:2}.pv-big{font-weight:600;fill:currentColor}
.pv-slice{stroke:#fff;stroke-width:1}.pv-click{cursor:pointer}.pv-off{opacity:.3}.pv-back{position:absolute;inset:0;opacity:.28;pointer-events:none}
.pv-cards{display:flex;flex-direction:column;gap:6px;min-height:100%;justify-content:center}.pv-cardrow{display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;justify-content:center}
.pv-cardname{font-weight:600;flex-basis:100%}.pv-card{text-align:center;min-width:0}.pv-kpi{position:relative;height:100%;display:flex;flex-direction:column;justify-content:center}
.pv-value{font-weight:600;line-height:1.15;white-space:nowrap}.pv-label{font-size:11px;opacity:.75}.pv-good{color:#0b7a3b}.pv-bad{color:#b3261e}
.pv-small{font-size:12px;margin:4px 0;opacity:.85}.pv-warn{color:#8a4b00}:root[data-theme=dark] .pv-doc .pv-warn{color:#ffb86b}
.pv-flag{position:absolute;top:2px;right:2px;width:18px;height:18px;border-radius:50%;background:#8a4b00;color:#fff;font-weight:700;text-align:center;line-height:18px;font-size:12px}
.pv-para{margin:0;white-space:pre-wrap;line-height:1.3}.pv-img{width:100%;height:100%;object-fit:contain}.pv-shape{height:100%}.pv-button{display:flex;height:100%;align-items:center;justify-content:center;text-align:center}
.pv-missed{background:#fff4e5;color:#6b3a00;border-radius:4px;margin:0 0 6px;padding:6px 10px}.pv-tree{display:flex;gap:10px;height:100%;overflow-x:auto}.pv-treecol{flex:0 0 150px;display:flex;flex-direction:column;gap:3px;overflow-y:auto}.pv-treehead{font-size:11px;font-weight:600;opacity:.75;padding-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pv-treenode{display:grid;grid-template-columns:1fr auto;gap:0 6px;text-align:left;border:1px solid transparent;background:none;border-radius:4px;padding:2px 4px;cursor:pointer;font-size:11px}.pv-treenode[aria-pressed=true]{border-color:var(--pv-accent)}.pv-treelabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pv-treeval{font-variant-numeric:tabular-nums}.pv-treetrack{grid-column:1/3;height:8px;background:var(--pv-soft);border-radius:2px}.pv-treebar{display:block;height:100%;background:#118DFF;border-radius:2px}.pv-neg{background:#d64550}.pv-mapbox{height:100%}.pv-map path{transition:opacity .15s}.pv-kiq{font-weight:600;margin:0 0 6px}.pv-ki{display:flex;gap:12px;min-height:0;flex:1}.pv-kilist{flex:1 1 50%;display:flex;flex-direction:column;gap:4px;overflow:auto;min-width:0}.pv-kidetail{flex:1 1 50%;overflow:auto;min-width:0;display:flex;flex-direction:column;gap:3px}.pv-kiitem{display:flex;justify-content:space-between;gap:8px;text-align:left;border:1px solid var(--pv-line);background:var(--pv-bg);border-radius:4px;padding:5px 8px;cursor:pointer;font-size:12px}.pv-kiitem[aria-pressed=true]{border-color:var(--pv-accent);box-shadow:inset 3px 0 0 var(--pv-accent)}.pv-kirow{display:grid;grid-template-columns:1fr auto;gap:0 6px;font-size:11px}.pv-cellimg{display:block;max-height:20px}.pv-linked{cursor:pointer}.pv-linked:hover{filter:brightness(.96)}.pv-navrow{display:flex;flex-wrap:wrap;gap:4px;height:100%;align-content:center}.pv-drill{margin-left:6px;background:var(--pv-accent);color:#fff;border-color:var(--pv-accent)}.pv-tip{position:fixed;z-index:50;background:#fff;color:#222;border:1px solid #ccd;border-radius:6px;box-shadow:0 6px 24px rgba(0,0,0,.18);overflow:hidden;pointer-events:none}.pv-frame{border:0;display:block;background:transparent}.pv-qna{width:100%;margin-bottom:6px}.pv-narr{margin:0 0 6px;font-size:13px}.pv-reset:not(:empty){padding-bottom:6px;text-align:center}
.pv-btn{background:var(--pv-bg);border:1px solid var(--pv-line);border-radius:4px;padding:4px 10px;cursor:pointer;color:var(--pv-fg)}
.pv-tiles{display:flex;flex-wrap:wrap;gap:4px;max-width:100%}.pv-tile{white-space:nowrap}.pv-tile{border:1px solid var(--pv-line);background:var(--pv-bg);border-radius:4px;padding:4px 10px;cursor:pointer}.pv-tile[aria-pressed=true]{background:var(--pv-accent);border-color:var(--pv-accent);color:#fff}.pv-rangebox{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.pv-range,.pv-select{font:inherit;padding:3px 6px;border:1px solid var(--pv-line);border-radius:4px;background:var(--pv-bg);color:var(--pv-fg);max-width:100%}.pv-range{flex:1 1 0;min-width:0;width:0}.pv-slicehead{display:flex;justify-content:space-between;gap:8px;align-items:baseline}.pv-link{background:none;border:0;padding:0 2px;color:var(--pv-accent);cursor:pointer;font-weight:400;text-decoration:underline}.pv-slicer .pv-select{width:100%}.pv-slicer{display:flex;flex-direction:column;gap:1px;align-items:stretch}.pv-opt{display:flex;gap:6px;align-items:center;cursor:pointer;min-height:22px;max-width:100%}
.pv-scroll{overflow:auto;max-height:100%;max-width:100%}.pv-table{border-collapse:collapse;font-size:12px}.pv-table th,.pv-table td{padding:3px 8px;text-align:left;white-space:nowrap;border-bottom:1px solid var(--pv-line);max-width:420px;overflow:hidden;text-overflow:ellipsis}
.pv-table thead th{position:sticky;top:0;background:var(--pv-bg);z-index:1;font-weight:600}.pv-table .pv-num{text-align:right;font-variant-numeric:tabular-nums}.pv-total th,.pv-total td{font-weight:600}.pv-matrix tbody th{font-weight:400}.pv-total th{font-weight:600!important}
.pv-exp{width:18px;height:18px;line-height:14px;padding:0;margin-right:5px;border:1px solid var(--pv-line);background:none;border-radius:3px;cursor:pointer}
.pv-split{display:flex;flex:1;min-height:0}.pv-side{width:220px;flex:none;overflow:auto;border-right:1px solid var(--pv-line);padding:6px}.pv-main{flex:1;min-width:0;display:flex;flex-direction:column;min-height:0}
.pv-item{display:flex;justify-content:space-between;gap:8px;width:100%;text-align:left;background:none;border:0;border-radius:4px;padding:7px 8px;cursor:pointer;overflow-wrap:anywhere}.pv-item[aria-current=true]{background:var(--pv-soft);font-weight:600}
.pv-side summary{padding:7px 8px;cursor:pointer;color:var(--pv-dim)}.pv-dimtext{color:var(--pv-dim);font-weight:400}
.pv-head{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:8px 12px;flex:none}.pv-big-scroll{flex:1;min-height:0}.pv-fixed tbody tr{height:26px}.pv-fixed td{height:26px}.pv-rownum{color:var(--pv-dim);text-align:right!important}
.pv-sort{background:none;border:0;padding:0;cursor:pointer;font-weight:600}th[aria-sort=ascending] .pv-sort::after{content:" ▲"}th[aria-sort=descending] .pv-sort::after{content:" ▼"}
.pv-doc{overflow:auto;padding:8px 16px 32px;flex:1;min-height:0}.pv-doc h3{margin:18px 0 6px;font-size:14px}.pv-f{border-bottom:1px solid var(--pv-line)}.pv-f summary{padding:6px 0;cursor:pointer;overflow-wrap:anywhere}.pv-f pre{margin:0 0 8px;padding:8px;background:var(--pv-soft);overflow:auto;white-space:pre-wrap;font:12px/1.45 ui-monospace,monospace}
.pv-try{width:100%;font:13px/1.45 ui-monospace,monospace;padding:8px;border:1px solid var(--pv-line);border-radius:4px;background:var(--pv-bg);color:var(--pv-fg);display:block;margin-bottom:6px}.pv-answer{font-size:22px;font-weight:600;margin:8px 0}.pv-result .pv-scroll{max-height:320px}.pv-rels{padding-left:18px;margin:0}
@media (max-width:620px){.pv-split{flex-direction:column}.pv-side{width:auto;max-height:34%;border-right:0;border-bottom:1px solid var(--pv-line)}.pv-tab,.pv-page{min-height:44px}.pv-opt,.pv-item{min-height:40px}}
`;
export function ensureStyles() {
  if (document.getElementById('pv-styles')) return;
  const s = document.createElement('style');
  s.id = 'pv-styles';
  s.textContent = CSS;
  document.head.append(s);
}
