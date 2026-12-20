const CSS = `
.pv-action-icon{display:grid;place-items:center;position:absolute;inset:0;pointer-events:none}
.pv-action-icon svg{height:68%;max-height:38px;max-width:92%;aspect-ratio:1}
.pv-root button.pv-ask{position:absolute;inset:0;cursor:pointer;background:none;border:0}
.pv-root .pv-slider-control{height:100%;display:flex;justify-content:flex-end;flex-direction:column}
.pv-slider-control .pv-rangebox{order:-1}
.pv-slider-control input[type=range]{min-height:14px;margin:0}
.pv-slider-ticks{display:flex;justify-content:space-between;font-size:10px;color:var(--pv-dim);line-height:1.1}
.pv-v:has(.pv-slider-control){z-index:2;background:transparent!important;pointer-events:none}
.pv-slider-control input,.pv-slider-control button{pointer-events:auto}
.pv-v:has(.pv-slider-control) .pv-inner{overflow:hidden}
.pv-v:has(.pv-slider-control) .pv-rangebox{visibility:hidden}
.pv-v:has(.pv-slider-control):focus-within .pv-rangebox{visibility:visible;min-height:20px;width:78px;margin-left:auto}
.pv-slider-control:focus-within input[type=range]{outline-offset:0}
.pv-v:has(.pv-slider-control):focus-within{z-index:3}
.pv-v:has(.pv-slider-control) .pv-slider-ticks{background:var(--pv-bg)}
.pv-v:has(.pv-slider-control) .pv-slicehead:empty{display:none}
.pv-table.pv-matrix{min-width:100%;font-family:'Segoe UI',sans-serif;font-size:13px}
.pv-matrix.pv-table td,.pv-matrix.pv-table th{padding:var(--pv-matrix-pad,3px) 6px}
.pv-table.pv-matrix thead{position:sticky;top:0;z-index:2;background:var(--pv-bg)}
.pv-table.pv-matrix thead th{position:static}
.pv-matrix.pv-table tr:not(.pv-total):nth-child(odd) td,.pv-banded-head tr:nth-child(odd) th{background-color:var(--pv-row-first)}
.pv-matrix.pv-table tr:not(.pv-total):nth-child(even) td,.pv-banded-head tr:nth-child(even) th{background-color:var(--pv-row-second)}
.pv-matrix tr.pv-parent-open td{visibility:hidden}
.pv-matrix.pv-table tr:has(.pv-exp) th{font-weight:600}
.pv-matrix .pv-total{position:sticky;bottom:0;background:var(--pv-bg)}
.pv-canvas .pv-v .pv-drillbar{position:absolute;right:0;z-index:2;opacity:0;background:var(--pv-bg);padding:3px 6px}
.pv-canvas .pv-v .pv-inner:hover .pv-drillbar,.pv-canvas .pv-v .pv-drillbar:focus-within{opacity:1}
@media(hover:none){.pv-canvas .pv-v .pv-drillbar{opacity:1!important;position:static!important}}

.pv-progress{position:fixed;z-index:2147483646;left:50%;bottom:48px;transform:translateX(-50%);display:flex;align-items:center;gap:14px;background:#09252e;color:white;border-radius:10px;padding:12px 16px;font:600 13px system-ui;box-shadow:0 4px 24px #0003;max-width:95vw}.pv-progress progress{width:min(22vw,200px);accent-color:#cfdc40}.pv-progress button{border:1px solid #b8d7dd;border-radius:6px;background:transparent;color:white;padding:5px 10px;cursor:pointer}
.pv-root{--pv-bg:#fff;--pv-fg:#222;--pv-dim:#666;--pv-line:#ddd;--pv-soft:#f4f5f7;--pv-accent:#1a66c2;display:flex;flex-direction:column;height:100%;min-height:0;color:var(--pv-fg);background:var(--pv-bg);font:13px/1.4 "Segoe UI",system-ui,sans-serif}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .pv-root{--pv-bg:#1c1d20;--pv-fg:#e8e8ea;--pv-dim:#a3a5ab;--pv-line:#3a3c42;--pv-soft:#26282c;--pv-accent:#7ab4ff}}
:root[data-theme=dark] .pv-root{--pv-bg:#1c1d20;--pv-fg:#e8e8ea;--pv-dim:#a3a5ab;--pv-line:#3a3c42;--pv-soft:#26282c;--pv-accent:#7ab4ff}
.pv-root *{box-sizing:border-box}
.pv-root button{font:inherit;color:inherit}
.pv-root :focus-visible{outline:2px solid var(--pv-accent);outline-offset:1px}
.pv-spill{display:none!important}.pv-more{margin-left:auto;font-weight:700;letter-spacing:1px}.pv-menu{position:fixed;z-index:50;min-width:180px;max-width:min(90vw,360px);max-height:60vh;overflow-y:auto;display:flex;flex-direction:column;padding:4px 0;background:var(--pv-bg);color:var(--pv-fg);border:1px solid var(--pv-line);border-radius:6px;box-shadow:0 6px 20px rgba(0,0,0,.25)}.pv-menuitem{background:none;border:0;color:inherit;font:inherit;text-align:left;padding:10px 14px;min-height:44px;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pv-menuitem:hover,.pv-menuitem:focus-visible{background:var(--pv-line)}.pv-menuitem[aria-current=true]{font-weight:600;box-shadow:inset 3px 0 var(--pv-accent)}.pv-tabs,.pv-pages{display:flex;gap:2px;overflow-x:hidden;flex:none;border-bottom:1px solid var(--pv-line);padding:4px 8px 0}.pv-tabs{overflow-x:auto}
.pv-tab,.pv-page{background:none;border:0;border-bottom:2px solid transparent;padding:8px 12px;cursor:pointer;white-space:nowrap}
.pv-tab[aria-selected=true],.pv-page[aria-current=true]{border-color:var(--pv-accent);font-weight:600}
.pv-body{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden;position:relative}.pv-focus{position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;gap:6px;padding:8px 10px;color-scheme:light;background:#fff;color:#222;--pv-bg:#fff;--pv-fg:#222;--pv-dim:#666;--pv-line:#e2e2e2;--pv-soft:#f4f5f7;--pv-accent:#1a66c2}.pv-focushead{display:flex;align-items:center;gap:12px;flex:none}.pv-focus>.pv-inner{flex:1;min-height:0}.pv-focusbtn{position:absolute;top:3px;right:3px;z-index:2;display:flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:1px solid var(--pv-line);border-radius:4px;background:var(--pv-bg);color:var(--pv-fg);cursor:pointer;opacity:0;transition:opacity .15s}.pv-v:hover>.pv-focusbtn,.pv-focusbtn:focus-visible{opacity:.9}@media (hover:none){.pv-focusbtn{opacity:.75;width:32px;height:32px}}
.pv-msg{padding:24px;margin:0}.pv-wait{height:100%;min-height:20px;border-radius:4px;background:linear-gradient(90deg,transparent,rgba(127,127,127,.12),transparent);background-size:200% 100%;animation:pv-wait 1.2s linear infinite}@keyframes pv-wait{from{background-position:100% 0}to{background-position:-100% 0}}@media (prefers-reduced-motion:reduce){.pv-wait{animation:none;background:rgba(127,127,127,.08)}}.pv-note{margin:0;padding:4px 12px;color:var(--pv-dim);font-size:12px;flex:none}
.pv-stage{flex:1;min-height:0;overflow:auto;padding:8px;background:var(--pv-soft)}
.pv-canvas{color-scheme:light;position:relative;margin:0 auto;background:#fff;color:#222;--pv-bg:#fff;--pv-fg:#222;--pv-dim:#666;--pv-line:#e2e2e2;--pv-soft:#f4f5f7;--pv-accent:#1a66c2;overflow:hidden}
.pv-narrow{overflow:visible;display:flex;flex-direction:column;gap:8px;padding:8px;border-radius:4px;box-sizing:border-box}
.pv-narrow .pv-v:not(.pv-plain){box-shadow:0 0 0 1px rgba(0,0,0,.12)}
.pv-narrow .pv-fit{height:auto!important}.pv-narrow .pv-fit .pv-scroll{max-height:420px}
.pv-v{position:absolute;background:#fff;overflow:hidden;display:flex;flex-direction:column;padding:5px 6px;border-radius:3px}
.pv-narrow .pv-v{position:relative;max-width:100%}.pv-plain,.pv-flat{background:none}.pv-narrow .pv-flat{background:#fff}.pv-plain{padding:0}
.pv-title{font-weight:600;font-size:13px;line-height:18px;padding-bottom:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}
.pv-inner{flex:1;min-height:0;min-width:0;position:relative;overflow:auto}
.pv-plain .pv-inner{overflow:visible}.pv-plain{overflow:visible}
.pv-svg{display:block;max-width:100%}.pv-t{font-size:11px;fill:currentColor}.pv-dim{fill:currentColor;opacity:.68}.pv-lab{font-size:10px;paint-order:stroke;stroke:var(--pv-bg,#fff);stroke-width:3px;stroke-linejoin:round}.pv-on{fill:#fff;paint-order:stroke;stroke:rgba(0,0,0,.45);stroke-width:2px}
.pv-grid{stroke:currentColor;stroke-opacity:.14;stroke-dasharray:2 3}.pv-track{stroke:currentColor;stroke-opacity:.12}.pv-axis{stroke:currentColor;stroke-width:2}.pv-big{font-weight:600;fill:currentColor}
.pv-slice{stroke:#fff;stroke-width:1}.pv-click{cursor:pointer}.pv-off{opacity:.3}.pv-back{position:absolute;inset:0;opacity:.28;pointer-events:none}
.pv-cards{display:flex;flex-direction:column;gap:6px;min-height:100%;justify-content:center}.pv-cardrow{display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;justify-content:center}
.pv-cardname{font-weight:600;flex-basis:100%}.pv-card{text-align:center;min-width:0}.pv-kpi{position:relative;height:100%;display:flex;flex-direction:column;justify-content:center}
.pv-value{font-weight:600;line-height:1.15;white-space:nowrap}.pv-label{font-size:11px;opacity:.75}.pv-good{color:#0b7a3b}.pv-bad{color:#b3261e}
.pv-small{font-size:12px;margin:4px 0;opacity:.85}.pv-warn{color:#8a4b00}:root[data-theme=dark] .pv-doc .pv-warn{color:#ffb86b}
.pv-flag{position:absolute;top:2px;right:2px;width:18px;height:18px;border-radius:50%;background:#8a4b00;color:#fff;font-weight:700;text-align:center;line-height:18px;font-size:12px}
.pv-para{margin:0;white-space:pre-wrap;line-height:1.3}.pv-img{width:100%;height:100%;object-fit:contain}.pv-shape{height:100%}.pv-button{display:flex;height:100%;align-items:center;justify-content:center;text-align:center}
.pv-missed{background:#fff4e5;color:#6b3a00;border-radius:4px;margin:0 0 6px;padding:6px 10px}
.pv-tree{position:relative;display:flex;height:100%;gap:5.5%;overflow:auto;padding:8px 4% 0;color:#333;font-family:"Segoe UI",sans-serif}
.pv-tree>svg{position:absolute;top:0;left:0;height:100%;pointer-events:none;fill:none;stroke:var(--tree-line);stroke-width:1}
.pv-tree .pv-treeactive{stroke:var(--tree-accent);stroke-dasharray:3 2;stroke-width:2}
.pv-treecol{flex:0 0 clamp(136px,24%,180px);display:flex;flex-direction:column;min-height:0}
.pv-treebody{margin-right:-22px;padding-right:22px;flex:1;min-height:0;overflow-y:auto;scrollbar-width:thin;display:flex;flex-direction:column}
.pv-treebody:has(>.pv-treerow:only-child){justify-content:center}
.pv-treehead{flex:none;font-size:11px;height:78px}
.pv-treeheading{display:flex;align-items:center;gap:5px;font-size:13px;border-bottom:2px solid var(--tree-accent);margin-bottom:3px}
.pv-treeai{position:relative;border-radius:50%;border:1.5px solid var(--tree-accent);width:10px;height:11px;flex:none}
.pv-treeai:after{content:"";position:absolute;left:1px;right:1px;bottom:-5px;border-bottom:3px double var(--tree-accent)}
.pv-treeheading button{margin-left:auto;padding:0;background:none;border:0;cursor:pointer;opacity:.65}
.pv-treerow{position:relative;flex:none;display:flex;padding-bottom:4px;font-size:13px;line-height:15px}
.pv-root .pv-treenode{flex:1;min-width:0;text-align:left;background:none;border:0;padding:2px 0;cursor:pointer;display:grid;grid-template-columns:100%}
.pv-treenode:focus-visible,.pv-treesplit:focus-within{outline:2px solid var(--tree-accent);outline-offset:-2px}
.pv-treenode[aria-pressed=true] .pv-treelabel,.pv-treenode:hover .pv-treelabel{font-weight:700}
.pv-tree .pv-treetrack{position:relative;grid-column:1;height:10px;background:#ededed;margin-bottom:2px;border-radius:0}
.pv-tree .pv-treebar{position:absolute;border-radius:0}
.pv-mixed:after{content:"";position:absolute;left:50%;top:-1px;bottom:-1px;border-left:1px solid #888}
.pv-tree .pv-treeval,.pv-tree .pv-treenode .pv-treelabel{padding-left:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pv-tree .pv-treeval{opacity:.75}
.pv-treesplit{text-align:center;width:18px;height:20px;font-size:19px;color:#777;position:absolute;left:100%;top:0}
.pv-treesplit select{position:absolute;inset:0;opacity:0;width:100%;cursor:pointer}
.pv-treelabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pv-treeval{font-variant-numeric:tabular-nums}.pv-treetrack{grid-column:1/3;height:8px;background:var(--pv-soft);border-radius:2px}.pv-treebar{display:block;height:100%;background:#118DFF;border-radius:2px}.pv-neg{background:#d64550}.pv-mapbox{height:100%}.pv-map path{transition:opacity .15s}.pv-kiq{font-weight:600;margin:0 0 6px}.pv-ki{display:flex;gap:12px;min-height:0;flex:1}.pv-kilist{flex:1 1 50%;display:flex;flex-direction:column;gap:4px;overflow:auto;min-width:0}.pv-kidetail{flex:1 1 50%;overflow:auto;min-width:0;display:flex;flex-direction:column;gap:3px}.pv-kiitem{display:flex;justify-content:space-between;gap:8px;text-align:left;border:1px solid var(--pv-line);background:var(--pv-bg);border-radius:4px;padding:5px 8px;cursor:pointer;font-size:12px}.pv-kiitem[aria-pressed=true]{border-color:var(--pv-accent);box-shadow:inset 3px 0 0 var(--pv-accent)}.pv-kirow{display:grid;grid-template-columns:1fr auto;gap:0 6px;font-size:11px}.pv-cellimg{display:block;max-height:20px}.pv-icon{margin:0 4px;font-size:11px}.pv-online{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;background:var(--pv-soft);border-radius:4px;padding:4px 8px;margin:2px 0}.pv-online-over{position:absolute;left:6px;right:6px;bottom:6px}.pv-webimg{font-size:16px;text-decoration:none}.pv-rolebar{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;margin:0 0 6px}.pv-rolebar .pv-select{width:auto}.pv-multi{display:grid;gap:6px;height:100%;overflow:auto}.pv-multicell{min-width:0}.pv-multihead{font-size:11px;font-weight:600;text-align:center;opacity:.8}.pv-drillbar{display:flex;gap:6px;align-items:center;font-size:12px;margin:-2px 0 2px}.pv-drillbar .pv-link{text-decoration:none;font-size:14px}.pv-drillbar .pv-link:disabled{opacity:.3;cursor:default}.pv-linked{cursor:pointer}.pv-linked:hover{filter:brightness(.96)}.pv-navrow{display:grid;gap:4px;height:100%;grid-auto-rows:minmax(0,1fr)}.pv-navrow .pv-tile{min-width:0;overflow:hidden;text-overflow:ellipsis;padding:2px 8px;background:var(--nv-bg,var(--pv-bg));color:var(--nv-fg,inherit);border-color:var(--nv-line,var(--pv-line))}.pv-navrow .pv-tile[aria-pressed=true]{background:var(--nv-sel,var(--pv-accent));color:var(--nv-selfg,#fff);border-color:var(--nv-line,var(--nv-sel,var(--pv-accent)));font-weight:600}.pv-navtabs{gap:2px;border-bottom:2px solid var(--nv-sel,var(--pv-accent))}.pv-navtabs .pv-tile{border-radius:6px 6px 0 0;border-bottom:0}.pv-narrow .pv-navrow{display:flex;flex-wrap:wrap;height:auto}.pv-narrow .pv-navrow .pv-tile{flex:1 1 auto;min-height:40px}.pv-drill{margin-left:6px;background:var(--pv-accent);color:#fff;border-color:var(--pv-accent)}.pv-tip{position:fixed;z-index:50;background:#fff;color:#222;border:1px solid #ccd;border-radius:6px;box-shadow:0 6px 24px rgba(0,0,0,.18);overflow:hidden;pointer-events:none}.pv-frame{border:0;display:block;background:transparent}.pv-qna{width:100%;margin-bottom:6px}.pv-narr{margin:0 0 6px;font-size:13px}.pv-reset:not(:empty){padding-bottom:6px;text-align:center}
.pv-bottombar{flex:none;display:flex;align-items:center;gap:6px;padding:5px 8px;border-top:1px solid var(--pv-line);background:var(--pv-soft)}.pv-grow{flex:1}.pv-zoombox{display:flex;align-items:center;gap:6px}.pv-zoom{width:96px;min-width:48px;accent-color:var(--pv-accent)}.pv-zoomlabel{min-width:3.2em;text-align:right;color:var(--pv-dim);font-variant-numeric:tabular-nums}.pv-bbtn{width:30px;height:30px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:1px solid var(--pv-line);border-radius:5px;background:var(--pv-bg);cursor:pointer}.pv-bbtn:hover{border-color:var(--pv-accent)}
.pv-touchtip{position:fixed;z-index:60;max-width:80vw;white-space:pre-line;background:#222;color:#fff;font:13px/1.35 system-ui,sans-serif;border-radius:6px;padding:6px 10px;box-shadow:0 4px 16px rgba(0,0,0,.3);pointer-events:none}
.pv-btn{background:var(--pv-bg);border:1px solid var(--pv-line);border-radius:4px;padding:4px 10px;cursor:pointer;color:var(--pv-fg)}
.pv-tiles{display:flex;flex-wrap:wrap;gap:4px;max-width:100%}.pv-tile{white-space:nowrap}.pv-tile{border:1px solid var(--pv-line);background:var(--pv-bg);border-radius:4px;padding:4px 10px;cursor:pointer}.pv-tile[aria-pressed=true]{background:var(--pv-accent);border-color:var(--pv-accent);color:#fff}.pv-rangebox{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.pv-range,.pv-select{font:inherit;padding:3px 6px;border:1px solid var(--pv-line);border-radius:4px;background:var(--pv-bg);color:var(--pv-fg);max-width:100%}.pv-range{flex:1 1 0;min-width:0;width:0}.pv-slicehead{display:flex;justify-content:space-between;gap:8px;align-items:baseline}.pv-link{background:none;border:0;padding:0 2px;color:var(--pv-accent);cursor:pointer;font-weight:400;text-decoration:underline}.pv-slicer .pv-select{width:100%}.pv-slicer{display:flex;flex-direction:column;gap:1px;align-items:stretch}.pv-opt{display:flex;gap:6px;align-items:center;cursor:pointer;min-height:22px;max-width:100%}
.pv-inner:has(>.pv-tabletools){display:flex;flex-direction:column}
.pv-tabletools{display:flex;align-items:center;justify-content:safe flex-end;gap:6px;flex:none;min-height:28px;padding:2px 0;overflow:auto}
.pv-focusbtn+.pv-inner>.pv-tabletools{margin-right:32px}
.pv-tabletools :is(.pv-xlsx,.pv-matrix-export){flex:none;padding:2px 6px;font-size:11px;color:#176b3a;border-color:#a9d7ba;background:#f2faf5}
.pv-tabletools :is(.pv-xlsx,.pv-matrix-export):disabled{opacity:.65;cursor:wait}
.pv-tabletools .pv-export-error{min-width:60%;white-space:normal;overflow-wrap:anywhere}
.pv-tabletools+.pv-scroll{min-height:36px}
.pv-wrap-values .pv-table td{vertical-align:top}
.pv-wrap-values .pv-table td:not(.pv-num),.pv-wrap-head .pv-table th{white-space:pre-wrap;overflow-wrap:break-word;text-overflow:clip}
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
