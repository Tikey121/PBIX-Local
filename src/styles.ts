const CSS = `
.pv-frame-border::after{content:"";position:absolute;inset:0;box-sizing:border-box;border:var(--pv-frame-border);border-radius:inherit;pointer-events:none;z-index:1}
.pv-choice-dialog{position:fixed;inset:0;margin:auto;width:min(380px,94vw);max-height:90dvh;border:1px solid var(--pv-line);border-radius:12px;background:var(--pv-bg);color:var(--pv-fg);padding:16px;box-shadow:0 12px 40px #0003;font:14px/1.4 "Segoe UI",sans-serif}
.pv-choice-dialog[open]{display:flex;flex-direction:column;gap:10px}
.pv-choice-dialog::backdrop{background:#0b23355c}
.pv-choice-dialog strong{font-size:17px;overflow-wrap:anywhere}
.pv-choice-dialog input[type=search]{width:100%;padding:7px;border:1px solid var(--pv-line);border-radius:5px;color:inherit;background:var(--pv-bg)}
.pv-choice-list{min-height:36px;max-height:46dvh;overflow:auto;border-block:1px solid var(--pv-line)}
.pv-choice-list label:not([hidden]){display:flex;align-items:center;padding:7px 3px;gap:9px;cursor:pointer;overflow-wrap:anywhere}
.pv-choice-list label:hover{background:var(--pv-soft)}
.pv-choice-list input{flex:none;accent-color:var(--pv-accent);height:16px;width:16px}
.pv-choice-actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.pv-choice-actions button:first-child{margin-right:auto}
.pv-choice-actions .pv-btn:last-child{background:var(--pv-accent);color:white}
.pv-action-icon{display:grid;place-items:center;flex-shrink:0;pointer-events:none}
.pv-action-icon svg{height:100%;width:100%;display:block}
.pv-root button.pv-ask{position:absolute;inset:0;cursor:pointer;background:none;padding:0;border:0}
.pv-action-content{display:flex;position:relative;width:100%;height:100%;justify-content:center;align-items:center;gap:5px;overflow:hidden;line-height:normal}
.pv-action-speech{clip-path:polygon(0 0,100% 0,100% 92%,27% 92%,13% 100%,13% 92%,0 92%);padding-bottom:8%}
.pv-action-bg{position:absolute;inset:0;z-index:0}
.pv-action-hover,.pv-with-hover:is(:hover,:focus-visible) .pv-action-content:not(.pv-action-hover){display:none}
.pv-with-hover:is(:hover,:focus-visible) .pv-action-hover{display:flex}
.pv-narrow .pv-action,.pv-narrow .pv-action-content,.pv-narrow .pv-plain:has(.pv-action){min-height:36px}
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
.pv-subtitle,.pv-title{font-weight:600;font-size:13px;line-height:18px;padding-bottom:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}
.pv-inner{flex:1;min-height:0;min-width:0;position:relative;overflow:auto}
.pv-plain .pv-inner{overflow:hidden}.pv-plain{overflow:hidden}.pv-narrow .pv-plain,.pv-narrow .pv-plain .pv-inner{overflow:visible}
.pv-svg{display:block;max-width:100%}.pv-t{font-size:11px;fill:currentColor}.pv-dim{fill:currentColor;opacity:.68}.pv-lab{font-size:10px;paint-order:stroke;stroke:var(--pv-bg,#fff);stroke-width:3px;stroke-linejoin:round}.pv-on{fill:#fff;paint-order:stroke;stroke:rgba(0,0,0,.45);stroke-width:2px}
.pv-grid{stroke:currentColor;stroke-opacity:.14;stroke-dasharray:2 3}.pv-track{stroke:currentColor;stroke-opacity:.12}.pv-axis{stroke:currentColor;stroke-width:2}.pv-big{font-weight:600;fill:currentColor}
.pv-slice{stroke:#fff;stroke-width:1}.pv-click{cursor:pointer}.pv-off{opacity:.3}.pv-back{position:absolute;inset:0;opacity:.28;pointer-events:none}
.pv-cards{display:flex;flex-direction:column;gap:6px;min-height:100%;justify-content:center}.pv-cardrow{display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;justify-content:center}
.pv-cardname{font-weight:600;flex-basis:100%}.pv-card{text-align:center;min-width:0}.pv-kpi{position:relative;height:100%;display:flex;flex-direction:column;justify-content:center}
.pv-value{font-weight:600;line-height:1.15;white-space:nowrap}.pv-label{font-size:11px;opacity:.75}.pv-good{color:#0b7a3b}.pv-bad{color:#b3261e}
.pv-small{font-size:12px;margin:4px 0;opacity:.85}.pv-warn{color:#8a4b00}:root[data-theme=dark] .pv-doc .pv-warn{color:#ffb86b}
.pv-flag{position:absolute;top:2px;right:2px;width:18px;height:18px;border-radius:50%;background:#8a4b00;color:#fff;font-weight:700;text-align:center;line-height:18px;font-size:12px}
.pv-para{margin:0;white-space:pre-wrap;line-height:normal;overflow-wrap:anywhere}
.pv-text-link{cursor:pointer;text-decoration:underline;color:#1f3a93}.pv-live-text{display:inline-block;max-width:100%;border-bottom:1px solid #118dff}
.pv-decor-stack{display:flex;flex-direction:column}
.pv-decor-title{line-height:normal;flex:none;text-overflow:ellipsis;overflow:hidden}
.pv-decor-body{position:relative;min-height:0;min-width:0;flex:1;overflow:hidden}
.pv-linked[aria-disabled=true]{cursor:default;filter:none}
.pv-text-editor{height:100%;overflow:hidden auto;scrollbar-width:thin;scrollbar-color:#ccc transparent}
.pv-text-editor ul,.pv-text-editor ol{margin:0;padding-inline-start:2em;list-style:disc}
.pv-text-editor ol{list-style:decimal}
.pv-fluent-nav.pv-navrow{--nv-sel:#0a5599;--nv-line:#d1d1d1;--nv-fg:#242424;border:0}
.pv-fluent-nav.pv-navrow .pv-tile{border-radius:4px;font-size:14px;line-height:normal;padding:5px 11px 7px;white-space:normal}
.pv-fluent-nav.pv-navrow .pv-tile[aria-pressed=true]{border-color:var(--nv-sel);font-weight:600}
.pv-fluent-nav.pv-navrow.pv-navtabs .pv-tile{background:transparent;color:#242424;border:0;border-radius:4px;padding-inline:6px;font-weight:400}
.pv-fluent-nav.pv-navrow.pv-navtabs .pv-tile[aria-pressed=true]{box-shadow:inset 0 -2px 0 #0e71cc}
.pv-fluent-nav.pv-navrow .pv-tile:hover{filter:brightness(.95)}
.pv-img{width:100%;height:100%;object-fit:contain}.pv-shape{height:100%}.pv-button{display:flex;position:relative;height:100%;white-space:pre-wrap;align-items:center;justify-content:center;text-align:center}
.pv-missed{background:#fff4e5;color:#6b3a00;border-radius:4px;margin:0 0 6px;padding:6px 10px}
.pv-tree{position:relative;display:flex;height:100%;gap:var(--tree-space,32px);overflow:auto;padding:0 0 0 25px;scrollbar-width:none;color:#333;font-family:"Segoe UI",sans-serif}
.pv-tree>svg{position:absolute;top:0;left:0;height:100%;pointer-events:none;fill:none;stroke:var(--tree-line);stroke-width:1}
.pv-tree .pv-treeactive,.pv-tree .pv-tree-suggested-link{stroke:var(--tree-accent);stroke-dasharray:3 2;stroke-width:2}
.pv-treecol{flex:0 0 var(--tree-width,130px);min-width:0;display:flex;flex-direction:column;min-height:0}
.pv-treebody{margin-right:-22px;padding-right:22px;flex:1;min-height:0;overflow-y:auto;scrollbar-width:none;display:flex;flex-direction:column}
.pv-treebody:hover{scrollbar-width:thin}
.pv-treecol:last-child .pv-treebody:not(:has(.pv-treesplit)){margin-right:0;padding-right:0}
.pv-tree-more{border:0;background:none;color:#888;cursor:pointer;font-size:16px;flex:none;padding:0;height:18px}
.pv-treehead{flex:none;font-size:12px;height:56px;padding-top:5px}
.pv-treeheading{position:relative;display:flex;min-height:25px;align-items:center;gap:5px;font-size:13px;border-bottom:2px solid var(--tree-accent);margin-bottom:3px}
.pv-treeai{position:absolute;left:-17px;top:6px;border-radius:50%;border:1.5px solid var(--tree-accent);width:10px;height:11px;flex:none}
.pv-treeai:after{content:"";position:absolute;left:1px;right:1px;bottom:-5px;border-bottom:3px double var(--tree-accent)}
.pv-treeheading button{margin-left:auto;padding:0;background:none;border:0;cursor:pointer;opacity:.65}
.pv-treerow{position:relative;flex:none;display:flex;height:var(--tree-step,48px);font-size:12px;line-height:14px}
.pv-root .pv-treenode{flex:1;min-width:0;text-align:left;background:none;border:0;padding:0;cursor:pointer;display:grid;grid-template-columns:100%;align-content:start;font:inherit}
.pv-treenode:focus-visible,.pv-treesplit:focus-within{outline:2px solid var(--tree-accent);outline-offset:-2px}
.pv-treenode[aria-pressed=true] .pv-treelabel,.pv-treenode:hover .pv-treelabel,.pv-tree-suggested .pv-treelabel{font-weight:700}
.pv-tree .pv-treetrack{position:relative;grid-column:1;height:10px;background:var(--track-bg,#ededed);margin-bottom:1px;border-radius:0}
.pv-tree .pv-treebar{position:absolute;border-radius:0}
.pv-mixed:after{content:"";position:absolute;left:50%;top:-1px;bottom:-1px;border-left:1px solid #888}
.pv-tree .pv-treeval,.pv-tree .pv-treenode .pv-treelabel{padding-left:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pv-tree .pv-treeval{opacity:.75}
.pv-treesplit{text-align:center;width:18px;height:20px;font-size:19px;color:#777;position:absolute;left:100%;top:0}
.pv-treesplit select{position:absolute;inset:0;opacity:0;width:100%;cursor:pointer}
.pv-treelabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pv-treeval{font-variant-numeric:tabular-nums}.pv-treetrack{grid-column:1/3;height:8px;background:var(--pv-soft);border-radius:2px}.pv-treebar{display:block;height:100%;background:#118DFF;border-radius:2px}.pv-neg{background:#d64550}.pv-mapbox{height:100%}.pv-map path{transition:opacity .15s}

.pv-qa-hint{border:1px solid #c8c6c4;background:#faf9f8;color:#323130;padding:8px 12px;margin-bottom:20px;font-size:13px}
.pv-qa-input{display:flex;align-items:center;gap:6px;margin:8px 14px}
.pv-qa-input .pv-qna{margin:0;border:1px solid #a19f9d;height:30px;border-radius:0;flex:1;min-width:0}
.pv-qa-input button{border:0;background:none;color:var(--pv-dim);font-size:18px;cursor:pointer}
.pv-questions{padding:0 8px;font-size:16px}
.pv-question-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px}
.pv-question-tiles button{border:0;border-radius:2px;min-height:57px;box-shadow:0 1px 5px #0003;text-align:left;font-size:13px;font-weight:600;cursor:pointer;padding:10px 16px}
.pv-question-tiles button:hover{filter:brightness(1.15)}
.pv-questions .pv-link{float:right;margin:20px 0;color:#00796b;font-size:13px;text-decoration:none}
.pv-influence{height:100%;min-height:0;display:flex;flex-direction:column;color:#323130}
.pv-ki-tabs,.pv-ki-question{display:flex;align-items:center;gap:12px;padding:4px 11px 8px;min-width:0;flex-shrink:0}
.pv-ki-tabs button{border:0;border-bottom:2px solid transparent;font-size:16px;font-weight:600;color:inherit;background:none;padding:4px 0;cursor:pointer}
.pv-ki-tabs button[aria-pressed=true]{border-color:var(--pv-accent)}
.pv-ki-help{margin-left:auto;font-size:11px;color:#605e5c;cursor:help}
.pv-ki-question{font-size:13px;padding-bottom:14px}
.pv-ki-question select{max-width:38%;width:145px}
.pv-ki{flex:1;display:flex;min-height:0;gap:10px;background:#f5f5f5;padding:12px}
.pv-kilist{min-width:0;flex:1;overflow:auto;padding-right:6px}
.pv-ki-header{display:grid;grid-template-columns:55% 45%;gap:6px;font-size:12px;margin-bottom:8px}
.pv-kidetail{min-width:0;flex:0 0 47%;background:#fff;box-shadow:0 1px 7px #0002;border:1px solid #ddd;overflow:auto;padding:8px}
.pv-ki-caption{margin:0 0 6px;font-size:12px}
.pv-ki-check{display:flex;align-items:center;gap:5px;font-size:11px}
.pv-kiitem{display:flex;align-items:center;width:100%;min-height:62px;gap:5px;background:none;text-align:left;font-size:12px;padding:5px;border:0;border-left:3px solid transparent;cursor:pointer;color:inherit}
.pv-kiitem>span:first-child{flex:0 1 43%;min-width:0;overflow-wrap:anywhere}
.pv-ki-line{border-bottom:1px solid #ccc}
.pv-ki-score{display:grid;place-items:center;border-radius:50%;background:#ccc;flex:0 0 50px;height:50px;white-space:nowrap;font-size:11px}
.pv-kiitem[aria-pressed=true]{border-color:var(--pv-accent);font-weight:600}
.pv-kiitem[aria-pressed=true] .pv-ki-score{background:var(--pv-accent);color:#fff}
.pv-cellimg{display:block;max-height:20px}.pv-icon{margin:0 4px;font-size:11px}.pv-online{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;background:var(--pv-soft);border-radius:4px;padding:4px 8px;margin:2px 0}.pv-online-over{position:absolute;left:6px;right:6px;bottom:6px}.pv-webimg{font-size:16px;text-decoration:none}.pv-rolebar{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;margin:0 0 6px}.pv-rolebar .pv-select{width:auto}.pv-multi{display:grid;gap:6px;height:100%;overflow:auto}.pv-multicell{min-width:0}.pv-multihead{font-size:11px;font-weight:600;text-align:center;opacity:.8}.pv-drillbar{display:flex;gap:6px;align-items:center;font-size:12px;margin:-2px 0 2px}.pv-drillbar .pv-link{text-decoration:none;font-size:14px}.pv-drillbar .pv-link:disabled{opacity:.3;cursor:default}.pv-linked{cursor:pointer}.pv-linked:hover{filter:brightness(.96)}.pv-navrow{display:grid;gap:4px;height:100%;grid-auto-rows:minmax(0,1fr)}.pv-navrow .pv-tile{min-width:0;overflow:hidden;text-overflow:ellipsis;padding:2px 8px;background:var(--nv-bg,var(--pv-bg));color:var(--nv-fg,inherit);border-color:var(--nv-line,var(--pv-line))}.pv-navrow .pv-tile[aria-pressed=true]{background:var(--nv-sel,var(--pv-accent));color:var(--nv-selfg,#fff);border-color:var(--nv-line,var(--nv-sel,var(--pv-accent)));font-weight:600}.pv-navtabs{gap:2px;border-bottom:2px solid var(--nv-sel,var(--pv-accent))}.pv-navtabs .pv-tile{border-radius:6px 6px 0 0;border-bottom:0}.pv-narrow .pv-navrow{display:flex;flex-wrap:wrap;height:auto}.pv-narrow .pv-navrow .pv-tile{flex:1 1 auto;min-height:40px}.pv-drill{margin-left:6px;background:var(--pv-accent);color:#fff;border-color:var(--pv-accent)}.pv-tip{position:fixed;z-index:50;background:#fff;color:#222;border:1px solid #ccd;border-radius:6px;box-shadow:0 6px 24px rgba(0,0,0,.18);overflow:hidden;pointer-events:none}.pv-frame{border:0;display:block;background:transparent}.pv-qna{width:100%;margin-bottom:6px}.pv-narr{margin:0 0 6px;font-size:13px}.pv-reset:not(:empty){padding-bottom:6px;text-align:center}
.pv-reveal{max-width:52%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pv-bottombar{flex:none;display:flex;align-items:center;gap:6px;padding:5px 8px;border-top:1px solid var(--pv-line);background:var(--pv-soft)}.pv-grow{flex:1}.pv-zoombox{display:flex;align-items:center;gap:6px}.pv-zoom{width:96px;min-width:48px;accent-color:var(--pv-accent)}.pv-zoomlabel{min-width:3.2em;text-align:right;color:var(--pv-dim);font-variant-numeric:tabular-nums}.pv-bbtn{width:30px;height:30px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:1px solid var(--pv-line);border-radius:5px;background:var(--pv-bg);cursor:pointer}.pv-bbtn:hover{border-color:var(--pv-accent)}
.pv-touchtip{position:fixed;z-index:60;max-width:80vw;white-space:pre-line;background:#222;color:#fff;font:13px/1.35 system-ui,sans-serif;border-radius:6px;padding:6px 10px;box-shadow:0 4px 16px rgba(0,0,0,.3);pointer-events:none}
.pv-btn{background:var(--pv-bg);border:1px solid var(--pv-line);border-radius:4px;padding:4px 10px;cursor:pointer;color:var(--pv-fg)}

.pv-cards.pv-single{height:100%;min-height:0;text-align:center;overflow:hidden}
.pv-cards .pv-cardrow{min-width:0;flex-wrap:nowrap}
.pv-cards .pv-card{min-width:0;max-width:100%;overflow:hidden}
.pv-cards .pv-value,.pv-cards .pv-label{font-weight:400;overflow:hidden;text-overflow:ellipsis;line-height:1.32;opacity:1}
.pv-single .pv-label{margin-top:4px}
.pv-cards.pv-multicard{justify-content:flex-start;gap:12px;min-height:0;height:100%}
.pv-multicard .pv-cardrow{justify-content:flex-start;gap:8px}
.pv-multicard .pv-card{text-align:left}.pv-card-image{height:100%;max-width:100%;object-fit:contain}
.pv-modern-cards{display:grid;gap:16px;scrollbar-width:thin;overflow:auto;height:100%;color:#242424}
.pv-tileset{display:flex;align-items:stretch;gap:12px;min-width:0;min-height:0}
.pv-tilename{font-size:16px;font-weight:600;writing-mode:vertical-rl;transform:rotate(180deg);text-align:center;line-height:1.35}
.pv-tileset-row{flex-direction:column;gap:5px;overflow:hidden}.pv-tileset-row .pv-tilename{writing-mode:horizontal-tb;transform:none}
.pv-tilesgrid{min-width:0;display:grid;gap:8px;flex:1}
.pv-modern-tile{display:flex;align-items:stretch;flex-direction:column;border:1px solid #e6e6e6;border-radius:8px;background:#fff;padding:0 16px;overflow:hidden}
.pv-tiletop{display:flex;flex:1;align-items:center;gap:12px;min-height:0;min-width:0}
.pv-tiletop>img{width:24px;height:24px}
.pv-modern-tile .pv-card{text-align:left;min-width:0;flex:1}
.pv-modern-tile .pv-value,.pv-modern-tile .pv-label,.pv-tile-reference>div{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.pv-modern-tile .pv-value{font-size:28px;font-weight:600;line-height:1.44}
.pv-modern-tile .pv-label{font-size:16px;line-height:1.44;opacity:1;color:#616161}
.pv-tile-reference{display:flex;gap:5px;color:#616161;font-size:14px;align-items:baseline;min-width:0}
.pv-ref-value{color:#242424;font-weight:600}.pv-ref-detail{background:#ededed}
.pv-tiletop .pv-tile-reference{flex-direction:column;gap:1px;justify-content:center;max-width:43%;height:100%;padding-left:16px;border-left:1px solid #e6e6e6}
.pv-spark{flex:none;width:100%;height:24%;margin-bottom:12px}
.pv-smalltiles .pv-tile-reference{font-size:10.67px}.pv-smalltiles .pv-tiletop .pv-tile-reference{padding-left:0;border:none}
.pv-smalltiles .pv-label{font-size:13.33px}.pv-smalltiles .pv-value{font-size:20px}
.pv-smalltiles .pv-tiletop>img{width:20px;height:20px}

.pv-tiles{display:grid;gap:4px;min-height:0;flex:1;overflow:auto;grid-auto-rows:minmax(28px,1fr)}
.pv-tile{overflow:hidden;border:1px solid var(--pv-line);background:var(--pv-bg);color:var(--item-color);padding:3px 6px;cursor:pointer;text-align:center;line-height:1.15;font-size:var(--item-font)}
.pv-tile:hover{background:#e6e6e6}.pv-tile[aria-pressed=true]{background:#252423;color:#fff}
.pv-button-slicer{gap:8px}.pv-button-slicer .pv-tile{display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:4px;gap:4px;font-weight:600;border-color:#d1d1d1}
.pv-button-slicer img{width:45px;height:45px;margin-bottom:12px;object-fit:contain}
.pv-button-slicer small{font-weight:400;opacity:.8;font-size:11px}
.pv-rangebox{display:flex;gap:6px;align-items:center;flex-wrap:nowrap}
.pv-range,.pv-select{font:inherit;padding:3px 6px;border:1px solid var(--pv-line);border-radius:3px;background:var(--pv-bg);color:var(--pv-fg);max-width:100%}
.pv-slicer .pv-range{height:26px;max-width:74px;min-width:0;width:47%;font-size:12px;font-family:"Segoe UI",sans-serif;color:#252423;border-color:#d1d1d1;background-color:transparent;line-height:1.2}
.pv-range[type=date]{max-width:105px}.pv-range:disabled{opacity:.4}.pv-slicehead{display:flex;justify-content:space-between;align-items:center;gap:4px;padding:0 8px 4px;flex-shrink:0}
.pv-slicehead span,.pv-opt span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.pv-link{background:none;border:0;padding:0 2px;color:var(--pv-accent);cursor:pointer;font-weight:400;text-decoration:underline}
.pv-slicehead .pv-slicer-clear{margin-left:auto;text-decoration:none;color:inherit;font-size:15px;line-height:15px;flex:none}
.pv-slicer{display:flex;flex-direction:column;align-items:stretch;height:100%;min-height:0;gap:2px}
.pv-dropdown{justify-content:flex-start}.pv-dropdown:not(:has(.pv-slicehead)){justify-content:center}
.pv-slicer .pv-select{width:100%;min-height:26px;color:var(--item-color);font-size:var(--item-font);border-radius:2px;background-color:transparent}
.pv-slicer .pv-select option{background:var(--pv-bg);color:var(--pv-fg)}

.pv-period-status{padding:0 8px;min-height:0;overflow:auto}
.pv-period-open{display:flex;flex-direction:column;align-items:flex-start;gap:3px;background:none;color:inherit;font:16px/1.28 "Segoe UI",sans-serif;text-align:left;cursor:pointer;padding:2px;border:0}
.pv-period-open:before{content:'▣';position:absolute;color:#888}
.pv-period-label,.pv-period-caption{padding-left:28px}
.pv-period-caption{color:#666;white-space:normal}
.pv-period-status small{display:block;font-size:12px;margin-top:5px}
.pv-period-edit .pv-rangebox,.pv-period-opened .pv-period-caption{display:none}
.pv-period-opened .pv-rangebox{display:flex}
.pv-period-edit .pv-range-tracks{margin-top:6px}
.pv-slice-branch{display:flex;align-items:center;gap:5px}
.pv-slice-branch button{border:none;background:none;width:18px;padding:0;color:#555;font:21px/1 "Segoe UI";cursor:pointer}
.pv-slice-children{margin-left:22px}
.pv-slice-children[hidden]{display:none}
.pv-sliceitems{overflow:auto;min-height:0;padding-left:8px}
.pv-opt,.pv-all-opt{display:flex;gap:8px;align-items:center;cursor:pointer;color:var(--item-color);font-size:var(--item-font);min-height:1.32em;line-height:1.32;padding:var(--item-space) 2px;max-width:100%}
.pv-opt:hover,.pv-all-opt:hover{background:#8882}
.pv-opt input,.pv-all-opt input{margin:0;flex:none;height:1em;width:1em;appearance:none;border:1px solid currentColor;background:transparent;cursor:pointer}
.pv-opt input:checked,.pv-all-opt input:checked{background:currentColor;box-shadow:inset 0 0 0 1px var(--pv-bg)}
.pv-slicer .pv-tile:focus-visible,.pv-sliceitems input:focus-visible{outline:2px solid #1a66c2;outline-offset:-2px}
.pv-root .pv-slider-control{height:100%;display:flex;flex-direction:column;padding:4px 8px;gap:4px}
.pv-slider-control .pv-slicehead{padding:0 0 4px}
.pv-slider-control .pv-range{width:82px;max-width:82px;background:#fff;color:#000;font-size:13px}
.pv-v:has(.pv-slider-control){pointer-events:none}
.pv-slider-control input,.pv-slider-control button{pointer-events:auto}
.pv-v:has(.pv-slider-control) .pv-inner{overflow:hidden}
.pv-range-control{padding:3px 7px 0;min-width:0}
.pv-range-tracks{position:relative;height:26px;margin:12px 0 0}
.pv-range-tracks:before{content:"";position:absolute;top:12px;left:12px;right:12px;height:3px;background:linear-gradient(to right,#ccc var(--from),var(--range-color) var(--from),var(--range-color) var(--to),#ccc var(--to))}
.pv-range-tracks input,.pv-parameter{appearance:none;height:26px;margin:0;min-height:10px;width:100%;background:transparent;cursor:pointer}
.pv-range-tracks input{position:absolute;inset:0;pointer-events:none}
.pv-range-tracks input::-webkit-slider-thumb,.pv-parameter::-webkit-slider-thumb{pointer-events:auto;appearance:none;height:25px;width:25px;border-radius:50%;border:2px solid var(--range-color);background:#fff;cursor:grab}
.pv-parameter{margin-top:8px;background:linear-gradient(var(--range-color),var(--range-color)) no-repeat center/94% 3px}
.pv-searchbox{flex-direction:row;border:1px solid #d1d1d1;border-radius:4px;max-height:40px}
.pv-searchbox input.pv-select{border:0;min-width:0;flex:1;font-size:14px;padding:8px 12px}
.pv-searchbox button{border:none;background:none;cursor:pointer;font-size:24px;color:#8a8886;padding:0 8px}

.pv-inner:has(>.pv-tabletools){display:flex;flex-direction:column}
.pv-tabletools{display:flex;align-items:center;justify-content:safe flex-end;gap:6px;flex:none;min-width:0;min-height:19px;padding:0;overflow:auto}
.pv-focusbtn+.pv-inner>.pv-tabletools{margin-right:28px}
.pv-focus>.pv-inner:has(>.pv-flag)>.pv-tabletools{margin-right:24px}
.pv-focusbtn+.pv-inner:not(.pv-table-rail):has(>.pv-flag)>.pv-tabletools{margin-right:52px}
.pv-focusbtn+.pv-inner:not(.pv-table-rail):has(.pv-tabletools)>.pv-flag{right:30px}
.pv-tabletools :is(.pv-xlsx,.pv-matrix-export){flex:none;padding:1px 6px;font:11px/15px 'Segoe UI',sans-serif;color:#176b3a;border-color:#a9d7ba;background:#f2faf5}
.pv-tabletools :is(.pv-xlsx,.pv-matrix-export):disabled{opacity:.65;cursor:wait}
.pv-tabletools .pv-export-error{min-width:60%;white-space:normal;overflow-wrap:anywhere}
.pv-fluent-tools{gap:8px;min-height:54px;padding:8px;align-items:flex-start;flex-wrap:wrap}
.pv-v:has(>.pv-title) .pv-fluent-tools{min-height:40px;align-items:center}
.pv-table-order,.pv-table-filter,.pv-fluent-tools .pv-btn{display:inline-flex;justify-content:center;align-items:center;gap:5px;flex:none;padding:0 9px;max-width:100%;height:24px;border:1px solid #d1d1d1;border-radius:4px;background:white;color:#242424;cursor:pointer;font:12px/1.2 'Segoe UI',sans-serif}
.pv-table-filter::before{content:'';display:inline-block;width:14px;height:12px;background:linear-gradient(currentColor,currentColor) center 1px / 14px 1px no-repeat,linear-gradient(currentColor,currentColor) center 5px / 9px 1px no-repeat,linear-gradient(currentColor,currentColor) center 9px / 4px 1px no-repeat}
.pv-table-order{appearance:none;width:121px;text-align:center}
.pv-table-order:hover,.pv-table-filter:hover{background:#f6f6f6}
.pv-table-conditions{margin:auto;padding:18px 22px;background:white;color:#242424;border:none;border-radius:8px;box-shadow:0 12px 42px #0003;width:min(470px,90vw);max-height:65vh;overflow:auto;overflow-wrap:anywhere}
.pv-table-conditions p{margin:12px 0}
.pv-table-conditions::backdrop{background:#0003}
.pv-url-cell{text-decoration:underline;cursor:pointer}
.pv-scroll:has(>.pv-report-table){min-height:0;min-width:0;scrollbar-width:thin}
.pv-v:has(>.pv-title):has(>.pv-inner>.pv-tabletools):not(:has(.pv-export-error)){display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto minmax(0,1fr)}
.pv-v:has(>.pv-title)>.pv-inner:has(>.pv-tabletools):not(:has(.pv-export-error)){display:contents;overflow:visible}
.pv-v:has(>.pv-title)>.pv-inner:has(>.pv-tabletools):not(:has(.pv-export-error))>:is(.pv-scroll,.pv-small){grid-column:1/-1}
.pv-v:has(>.pv-title):has(>.pv-subtitle):has(.pv-tabletools):not(:has(.pv-export-error)){grid-template-rows:auto auto minmax(0,1fr)}
.pv-v:has(>.pv-title):has(.pv-tabletools)>.pv-subtitle{grid-row:2;grid-column:1}
.pv-v:has(>.pv-title):has(>.pv-subtitle)>.pv-inner>.pv-tabletools{grid-row:1/3;grid-column:2}
.pv-inner.pv-table-rail:not(:has(.pv-export-error)){display:grid;grid-template-columns:minmax(0,1fr) 19px;grid-template-rows:minmax(0,1fr)}
.pv-inner.pv-table-rail:not(:has(.pv-export-error))>.pv-scroll{grid-column:1;grid-row:1}
.pv-inner.pv-table-rail:not(:has(.pv-export-error))>.pv-tabletools{grid-column:2;grid-row:1;margin:0;justify-content:flex-end;align-items:flex-start}
.pv-header-tools>.pv-btn,.pv-inner.pv-table-rail:not(:has(.pv-export-error)) .pv-tabletools>.pv-btn{width:18px;height:18px;padding:0;overflow:hidden;font-size:0;border-radius:3px;background:#217346;color:#fff}
.pv-header-tools>.pv-btn::before,.pv-inner.pv-table-rail:not(:has(.pv-export-error)) .pv-tabletools>.pv-btn::before{content:'X';font:700 12px/16px 'Segoe UI',sans-serif}
.pv-tabletools.pv-header-tools{display:inline-flex;float:right;min-height:0;width:18px;height:18px;overflow:visible;margin:0 0 0 4px}
.pv-inner:has(.pv-tabletools.pv-header-tools)>.pv-scroll{height:100%;overflow:auto}
.pv-v:has(>.pv-table-rail:not(.pv-wait))>.pv-focusbtn{right:5px;top:26px;width:18px;height:18px}
.pv-inner.pv-table-rail .pv-flag{right:0;top:44px}
.pv-scroll{overflow:auto;max-height:100%;max-width:100%}.pv-table{border-collapse:collapse;font-size:12px}.pv-table th,.pv-table td{padding:3px 8px;text-align:left;white-space:nowrap;border-bottom:1px solid var(--pv-line);max-width:420px;overflow:hidden;text-overflow:ellipsis}
.pv-table thead th{position:sticky;top:0;background:var(--pv-bg);z-index:1;font-weight:600}.pv-table .pv-num{text-align:right;font-variant-numeric:tabular-nums}.pv-total th,.pv-total td{font-weight:600}.pv-matrix tbody th{font-weight:400}.pv-total th{font-weight:600!important}
.pv-table.pv-report-table{border-collapse:separate;border-spacing:0;font:13.33px/normal 'Segoe UI',sans-serif;color:var(--pv-table-ink);font-variant-numeric:normal}
.pv-report-table :is(td,th){padding:var(--pv-table-padding) 5px;vertical-align:top;max-width:var(--pv-table-max-width);border:0}
.pv-report-table :is(td,th):not(:last-child){border-right:var(--pv-table-v)}
.pv-report-table tr:not(:last-child)>:is(td,th){border-bottom:var(--pv-table-h)}
.pv-report-table thead{position:sticky;top:0;z-index:3;background:var(--pv-table-head-bg)}
.pv-report-table thead th{position:static;font-weight:400;vertical-align:top;background-color:var(--pv-table-head-bg)}
.pv-report-table thead tr:last-child th{position:relative;z-index:auto;padding-bottom:calc(var(--pv-table-padding) + var(--pv-table-sort-gap));border-bottom:var(--pv-table-head-line)}
.pv-report-table.pv-clear-head.pv-scrolled thead{background-color:var(--pv-table-sticky-bg)}
.pv-report-table.pv-clear-head thead tr:last-child th{position:relative}
.pv-report-table.pv-tabular .pv-total{position:static}
.pv-report-table .pv-tabular-group{display:none}
.pv-report-table.pv-tabular tbody tr th.pv-ancestor{background:var(--pv-table-row-bg);border-bottom:none;font-weight:400;color:#605e5c}
.pv-report-table .pv-exp[hidden]{display:none}
.pv-report-table thead th[aria-sort]::after{display:block;position:absolute;bottom:var(--pv-table-padding);content:"";margin:0 0 2px;width:0;border:5px solid transparent;border-top:0;border-bottom-color:currentColor}
.pv-report-table thead th[aria-sort=descending]::after{transform:rotate(180deg)}
.pv-report-table tbody tr:nth-child(odd of :not([hidden])){--pv-band:var(--pv-table-odd);--pv-ink:var(--pv-table-odd-ink)}
.pv-report-table tbody tr:nth-child(even of :not([hidden])){--pv-band:var(--pv-table-even);--pv-ink:var(--pv-table-even-ink)}
.pv-report-table tbody td,.pv-report-table.pv-banded-head tbody th{background-color:var(--pv-band);color:var(--pv-ink)}
.pv-report-table.pv-matrix:not(.pv-banded-head) tbody th{background-color:var(--pv-table-row-bg)}
.pv-report-table.pv-matrix tbody th:last-of-type:not(:last-child){border-right:var(--pv-table-row-line)}
.pv-report-table.pv-matrix tbody .pv-parent>:is(th,td),.pv-report-table .pv-column-total{font-weight:700;background-color:var(--pv-table-total-bg)}
.pv-report-table.pv-matrix .pv-parent-open td{color:transparent!important;background:var(--pv-table-total-bg)!important}
.pv-report-table.pv-matrix .pv-parent-open td>*{visibility:hidden}
.pv-report-table .pv-total{position:sticky;bottom:0;z-index:2;background:var(--pv-table-total-bg)}
.pv-report-table .pv-total>:is(td,th),.pv-report-table .pv-column-total{color:var(--pv-table-total-ink)}
.pv-report-table .pv-total>:is(td,th){border-top:var(--pv-table-total-line);background:var(--pv-table-total-bg);font-weight:700}
.pv-report-table .pv-num{font-variant-numeric:normal}
.pv-report-table.pv-auto-width :is(td,th){padding-right:6px}
.pv-report-table.pv-auto-width thead th.pv-column-total{padding-right:6px}
.pv-report-table.pv-auto-width .pv-col-exp{margin-right:9px}
.pv-report-table.pv-fluent-table.pv-auto-width .pv-exp{margin-right:8px}
.pv-report-table.pv-matrix:not(.pv-wrap-rows) tbody th{white-space:pre}
.pv-report-table.pv-no-expand tbody .pv-parent td{color:#000}
.pv-v:has(>.pv-inner>.pv-tabletools)>.pv-title:empty{min-height:24px}
.pv-scroll:has(>.pv-report-table:not(.pv-matrix)){padding-left:1px}
.pv-report-table.pv-matrix:not(.pv-banded-head) tbody tr:not(.pv-parent,.pv-total) th{color:var(--pv-table-row-ink,inherit)}
.pv-report-table .pv-empty-total td{background:#fff}
.pv-report-table.pv-fluent-table .pv-table-icon{width:19px;height:19px}
.pv-report-table.pv-values-on-row tbody tr:last-child>:is(th,td){border-bottom:var(--pv-table-h)}
.pv-report-table.pv-fluent-table .pv-column-total{font-weight:700}
.pv-report-table.pv-wrap-values td:not(.pv-num),.pv-report-table.pv-wrap-head thead th,.pv-report-table.pv-wrap-rows tbody th{white-space:pre-wrap;overflow-wrap:anywhere;text-overflow:clip}
.pv-report-table .pv-collapsed-column{padding:0;visibility:hidden}
.pv-report-table .pv-image-column{vertical-align:middle;text-align:center}
.pv-report-table .pv-image-slot,.pv-report-table .pv-image-column .pv-webimg{display:block;width:100%;height:var(--pv-table-img);padding:0;border:none;background:none;opacity:0}
.pv-report-table .pv-image-column .pv-webimg:is(:hover,:focus-visible){opacity:1}
.pv-report-table.pv-wrap-values .pv-parent td.pv-num{white-space:normal;overflow-wrap:anywhere}
.pv-report-table.pv-no-expand .pv-parent td.pv-num{white-space:normal;overflow-wrap:anywhere}
.pv-report-table.pv-grid-clear :is(.pv-parent,.pv-total)>:is(th,td){background-color:var(--pv-table-total-bg)}
.pv-report-table .pv-col-exp{display:inline-grid;place-items:center;vertical-align:2px;width:9px;height:9px;padding:0;margin-right:10px;color:#777;border:1px solid #888;background:none;font:10px/.65 'Segoe UI',sans-serif;cursor:pointer}
.pv-report-table .pv-col-exp:focus-visible{outline-offset:2px}
.pv-report-table thead tr:last-child th.pv-column-total{vertical-align:top}
.pv-report-table.pv-values-on-row thead th{line-height:1.3}
.pv-report-table.pv-values-on-row tbody th{background-color:var(--pv-band)}
.pv-report-table.pv-values-on-row tbody td{font-weight:400}
.pv-report-table .pv-cellimg{max-width:100%;height:var(--pv-table-img);max-height:var(--pv-table-img);object-fit:contain}
.pv-report-table .pv-exp{display:inline-grid;place-items:center;width:var(--pv-table-icon-size);height:var(--pv-table-icon-size);vertical-align:1px;font:700 var(--pv-table-icon-size)/.7 'Segoe UI',sans-serif;padding:0;margin-right:9px;border:1px solid;border-radius:0;background:none;color:var(--pv-table-icon-color);cursor:pointer}
.pv-report-table .pv-table-icon{display:inline-block;vertical-align:middle;width:1.29em;height:1.29em;margin:0 5px 0 0;position:relative;overflow:hidden;font-size:inherit;line-height:1.2;text-align:center;box-sizing:border-box}
.pv-report-table .pv-table-icon:last-child{margin:0 0 0 5px}
.pv-report-table .pv-exp:focus-visible{text-decoration:underline;outline-offset:1px}
.pv-report-table .pv-blank-before>:is(td,th){border-top:calc(1.36em + 2 * var(--pv-table-padding)) solid var(--pv-table-row-bg)}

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
