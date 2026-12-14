// Inline the theme in each TanStack pane, including panes mounted in a shadow root.
export const theme = `
.flyck-pane {
  --bg:#10151f; --surface:#161d29; --raised:#202a3a; --rule:#293244; --dim:#97a6bf;
  --ink:#e2e8f3; --accent:#67dfbf; --blue:#91b9ff;
  height:100%; width:100%; min-width:0; overflow:auto; box-sizing:border-box; color-scheme:dark;
  font:13px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
  background:var(--bg); color:var(--ink); padding:16px; scrollbar-color:#3d4860 transparent;
}
.flyck-pane * {box-sizing:border-box;scrollbar-width:thin;scrollbar-color:#3d4860 transparent}
.flyck-pane :is(code,pre,table,.mono){font:12px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace}
.flyck-pane :is(button,select,input) {font:inherit;color:inherit;border:1px solid #354157;background:var(--raised);border-radius:6px;padding:6px 10px;cursor:pointer}
.flyck-pane input {cursor:text}
.flyck-pane button:hover {background:#2a3850}
.flyck-pane :focus-visible {outline:2px solid var(--blue);outline-offset:-2px}
.flyck-pane table {width:100%;margin:10px 0 20px;border-collapse:collapse}
.flyck-pane :is(td,th) {padding:8px 12px!important;border-bottom:1px solid var(--rule);text-align:left;overflow-wrap:anywhere}
.flyck-pane th {color:var(--dim);background:var(--surface);font:600 12px system-ui;position:sticky;top:0}
.flyck-pane tr:hover td {background:var(--surface)}
.flyck-pane pre {white-space:pre-wrap;overflow-wrap:anywhere}
.flyck-pane[data-panel=Router] {padding:0;container-type:inline-size;overflow:hidden}
.flyck-pane .inspector {height:100%;display:flex;flex-direction:column}
.inspector .top,.inspector .section,.inspector .tabs,.inspector .item,.inspector .pair,.inspector .brand,.inspector .signal {display:flex;align-items:center;gap:8px}
.inspector .top {min-height:51px;padding:0 15px;border-bottom:1px solid var(--rule);background:var(--surface)}
.inspector .brand {font-weight:650;font-size:14px;letter-spacing:-.25px}
.inspector .mark {width:25px;height:25px}
.inspector .path {flex:1;min-width:0;margin:0 6px;border-left:1px solid #394559;padding-left:15px;color:#d0deef;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.inspector .signal {font-size:12px;color:var(--accent);white-space:nowrap}
.inspector .status-dot {display:inline-block;flex:none;width:8px;height:8px;border-radius:50%;background:currentColor;box-shadow:0 0 0 3px #71e4c017}
.inspector .grid {display:grid;grid-template-columns:26% 38% 36%;flex:1;min-height:0}
.inspector .column {min-width:0;overflow:auto;border-right:1px solid var(--rule)}
.inspector .column:last-child {border:0}
.inspector .list {display:flex;flex-direction:column;min-height:0}
.inspector .items {overflow:auto;position:relative;flex:1}
.inspector .tabs,.inspector .path-input {flex-shrink:0}
.inspector .section {position:sticky;top:0;z-index:1;min-height:44px;padding:0 13px;background:var(--surface);border-bottom:1px solid var(--rule);font-size:12px;font-weight:600}
.inspector .muted {color:var(--dim)}

.inspector .tabs {padding:0 10px;gap:14px;overflow:auto;scrollbar-width:none}
.inspector .tabs button,.inspector .item {font-size:12px;border:0;background:transparent;border-radius:0}
.inspector .tabs button {padding:0;height:43px;border-bottom:2px solid transparent;color:var(--dim);font-weight:550}
.inspector .tabs button[aria-pressed=true] {color:var(--accent);border-color:currentColor}
.inspector .tabs button:hover {color:white}
.inspector .item {border-bottom:1px solid #222b3b;padding:10px 13px;width:100%;text-align:left;min-height:40px;gap:10px}
.inspector .item:hover {background:#192334}
.inspector .item[aria-pressed=true] {background:#1c3040;box-shadow:inset 3px 0 var(--accent);color:white}
.inspector .item .mono {white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1}
.inspector .item small {color:var(--dim);font-size:11px}
.inspector .pad {padding:13px}
.inspector .badge {display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:550;padding:4px 10px;border-radius:5px;background:#ffffff08;border:1px solid currentColor;margin:0 0 9px}
.inspector .good {color:var(--accent)}
.inspector .bad {color:#ff938f}
.inspector .wait {color:#f6c073}
.inspector .pair {justify-content:space-between;align-items:baseline;padding:6px 0;gap:12px;border-bottom:1px solid #ffffff0d;font-size:12px}
.inspector .pair code {text-align:right;overflow-wrap:anywhere;min-width:0;color:#c7d5ea}
.inspector details {padding:3px 0 3px 10px;border-left:1px solid var(--rule);margin-left:3px}
.inspector summary {color:var(--ink);cursor:pointer;font:12px/2 ui-monospace,monospace;overflow-wrap:anywhere}
.inspector summary::marker {color:var(--dim)}
.inspector summary span {color:var(--dim);font-size:11px;margin-left:6px}
.inspector .value {color:#b8a6ff;overflow-wrap:anywhere;white-space:pre-wrap}
.inspector .string {color:var(--blue)}
.inspector .field {font:12px/1.9 ui-monospace,monospace;overflow-wrap:anywhere;padding-left:5px;color:#a8b8ce}
.inspector .path-input {display:block;width:calc(100% - 22px);margin:10px 11px;padding:6px 9px;background:#0c111b;font-size:12px}
.inspector .empty {padding:20px 14px;color:var(--dim)}
.inspector .top select {max-width:24%;font-size:12px;padding:3px}
.inspector .mobile {display:none}
@container (max-width: 880px) {
  .inspector .grid {grid-template-columns:48% 52%}
  .inspector .state {display:none}
  .inspector .mobile {display:block;padding:3px 8px;font-size:12px}
  .inspector[data-state=open] .state {display:block}
  .inspector[data-state=open] .list {display:none}
}
@container (max-width: 580px) {
  .inspector .top {padding:0 9px;gap:6px}
  .inspector .brand span:last-child,.inspector .signal span:last-child {display:none}
  .inspector .grid {display:flex;flex-direction:column}
  .inspector .column {flex:1;border:0;border-bottom:1px solid var(--rule)}
  .inspector .column:last-child {flex:1.1}
  .inspector .tabs {gap:12px}
}
`;
