import { BRAND } from '../brand.js';
import { PROFILES } from '../profiles.js';
import { SEARCH_DBS } from '../seo/search.js';
import { normalizeResult, viewResult, impactIn, MODULE_NAMES } from '../score.js';
import type { AuditResult, BotResult, Check, ContentGaps, Guide, IssueGroup, ModuleId, Status } from '../types.js';
import type { Batch, Job } from './jobs.js';
import { MAX_BATCH } from './jobs.js';

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const fmt = (iso: string) =>
  new Date(iso).toLocaleString('en-SG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Singapore' });

const hostOf = (u: string) => new URL(u).hostname.replace(/^www\./, '');

/** Score band → CSS class used for colour. */
const band = (s: number) => (s >= 85 ? 'strong' : s >= 70 ? 'good' : s >= 50 ? 'work' : 'risk');

const CSS = `
/* MajorView design tokens (DESIGN.md section 4) */
:root{
  --bg:#edf2f7;--surface:#ffffff;--surface-hover:#f8fafc;--surface-alt:#f1f5f9;--border:#e2e8f0;--border-strong:#cbd5e1;
  --text-primary:#0f172a;--text-secondary:#475569;--text-muted:#94a3b8;
  /* Plum accent theme (DESIGN.md 4.3) */
  --accent:#7c3aed;--accent-solid:#7c3aed;--accent-light:#ede9fe;--accent-grad-from:#7c3aed;--accent-grad-to:#c026d3;--chart:#7c3aed;
  --sb-bg:#23123a;--sb-hover:#2e1a4b;--sb-active:#3c2461;--sb-border:#2e1a4b;--sb-text:#b39ad6;--sb-text-active:#ffffff;--sb-label:#7a5ea3;--sb-accent:#a78bfa;
  --good:#15803d;--good-bg:#dcfce7;--bad:#b91c1c;--bad-bg:#fee2e2;--warn:#c2410c;--warn-bg:#fef3c7;--info:#1d4ed8;--info-bg:#dbeafe;--neutral:#64748b;--neutral-bg:#f1f5f9;
  --font-ui:'DM Sans',system-ui,sans-serif;--font-display:'Space Grotesk','DM Sans',sans-serif;
  --r-card:14px;--r-tile:10px;--r-control:8px;--r-nav:9px;--r-badge:6px;--r-pill:999px;
  --shadow-tooltip:0 6px 20px rgba(8,13,26,.18);--shadow-drawer:-12px 0 32px rgba(8,13,26,.18);--shadow-dialog:0 20px 60px rgba(8,13,26,.35);--shadow-selected:0 1px 3px rgba(15,23,42,.12);
  --code-bg:#23123a;--code-text:#e2e8f0;
}
[data-theme="dark"]{
  --bg:#080d1a;--surface:#111827;--surface-hover:#1a2235;--surface-alt:#162032;--border:#1f2d45;--border-strong:#2d3f5a;
  --text-primary:#f1f5f9;--text-secondary:#94a3b8;--text-muted:#64748b;--accent:#a78bfa;--accent-light:#3b2a5c;--chart:#a78bfa;
  --good:#34d399;--good-bg:rgba(52,211,153,.15);--bad:#f87171;--bad-bg:rgba(248,113,113,.15);--warn:#fbbf24;--warn-bg:rgba(251,191,36,.15);
  --info:#93c5fd;--info-bg:rgba(96,165,250,.15);--neutral:#94a3b8;--neutral-bg:rgba(148,163,184,.15);
  --code-bg:#080d1a;
}
*{box-sizing:border-box}
[hidden]{display:none !important}
html,body{margin:0}
body{background:var(--bg);color:var(--text-primary);font-family:var(--font-ui);font-size:13px;line-height:1.5;-webkit-font-smoothing:antialiased}
a{color:inherit}
h1,h2,h3,h4{margin:0;font-family:var(--font-display);font-weight:700;letter-spacing:-0.01em}
h1{font-size:18px} h2{font-size:15px} h3{font-size:13.5px}
p{margin:0}
.muted{color:var(--text-secondary)} .subtle{color:var(--text-muted)} .small{font-size:12px}
code{font-family:ui-monospace,Menlo,monospace;font-size:12px}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
a,button,.btn,.tab,.alert-row,.nav-item,tr{transition:background-color .12s,color .12s,border-color .12s}
@media (prefers-reduced-motion:reduce){*{transition:none !important;animation:none !important}}

/* Shell: dark sidebar + main column (DESIGN.md section 3) */
.shell{display:flex;min-height:100vh}
.sidebar{width:240px;flex:none;background:var(--sb-bg);color:var(--sb-text);display:flex;flex-direction:column;position:sticky;top:0;height:100vh;z-index:30}
.sb-logo{display:flex;align-items:center;gap:10px;padding:18px 16px 16px;text-decoration:none;color:var(--sb-text-active)}
.sb-mark{width:32px;height:32px;border-radius:9px;background:linear-gradient(135deg,var(--accent-grad-from),var(--accent-grad-to));display:grid;place-items:center;flex:none}
.sb-word{font-family:var(--font-display);font-weight:700;font-size:16px;letter-spacing:-0.01em}
.sb-word small{display:block;font-family:var(--font-ui);font-weight:500;font-size:11px;color:var(--sb-text)}
.sb-label{font-family:var(--font-display);font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--sb-label);padding:14px 16px 6px}
.sb-select{margin:0 12px;padding:8px 10px;border-radius:var(--r-control);border:1px solid var(--sb-border);background:var(--sb-hover);color:var(--sb-text-active);font:inherit;font-size:13px;font-weight:600;display:flex;justify-content:space-between;align-items:center}
.sb-nav{display:flex;flex-direction:column;gap:2px;padding:0 10px}
.nav-item{position:relative;display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:var(--r-nav);color:var(--sb-text);text-decoration:none;font-size:13px;font-weight:500;background:none;border:0;font-family:inherit;cursor:pointer;width:100%;text-align:left}
.nav-item svg{width:17px;height:17px;flex:none}
.nav-item:hover{background:var(--sb-hover);color:var(--sb-text-active)}
.nav-item.on{background:var(--sb-active);color:var(--sb-text-active)}
.nav-item.on::before{content:'';position:absolute;left:0;top:8px;bottom:8px;width:3px;border-radius:0 3px 3px 0;background:var(--sb-accent)}
.nav-item.on::after{content:'';position:absolute;right:12px;top:50%;width:6px;height:6px;margin-top:-3px;border-radius:50%;background:var(--sb-accent)}
.nav-item .ellip{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px}
.sb-bottom{margin-top:auto;border-top:1px solid var(--sb-border);padding:10px}
.main{flex:1;min-width:0;display:flex;flex-direction:column}
.topbar{position:sticky;top:0;z-index:20;background:var(--surface);border-bottom:1px solid var(--border);padding:12px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.topbar .tt{display:flex;align-items:center;gap:10px;min-width:0}
.topbar h1{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.topbar .sub{font-size:12px;color:var(--text-secondary);margin-top:1px}
.topbar .actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.btn.menu-btn{display:none}
.page{padding:20px;max-width:1280px;width:100%}
.scrim{display:none}

/* Controls */
.btn{font:inherit;font-weight:600;font-size:12.5px;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:var(--r-control);border:1px solid var(--border);background:var(--surface);color:var(--text-primary);cursor:pointer;text-decoration:none;white-space:nowrap}
.btn:hover{background:var(--surface-hover);border-color:var(--border-strong)}
.btn.primary{background:var(--accent-solid);border-color:var(--accent-solid);color:#fff}
.btn.primary:hover{filter:brightness(1.08)}
.btn.sm{height:28px;padding:0 10px;font-size:12px}
.btn.disabled{opacity:.5;pointer-events:none}
.btn.icon{width:32px;padding:0;justify-content:center}
.btn svg{width:15px;height:15px}
input,select{font:inherit;font-size:13px;height:34px;padding:0 10px;border-radius:var(--r-control);border:1px solid var(--border-strong);background:var(--surface);color:var(--text-primary);width:100%}
input::placeholder{color:var(--text-muted)}
label{display:block;font-family:var(--font-display);font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted);margin-bottom:6px}
.field-hint{font-size:12px;color:var(--text-muted);margin-top:6px}
.seg{display:inline-flex;background:var(--surface-alt);border-radius:9px;padding:3px;gap:2px}
.seg button,.seg a{font:inherit;font-size:12.5px;font-weight:600;border:0;background:none;padding:6px 12px;border-radius:7px;cursor:pointer;color:var(--text-secondary);text-decoration:none;white-space:nowrap}
.seg button[aria-pressed=true],.seg a[aria-pressed=true]{background:var(--surface);color:var(--accent);box-shadow:var(--shadow-selected)}
.chip{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--text-secondary);background:var(--surface);border:1px solid var(--border);padding:3px 11px;border-radius:var(--r-pill);text-decoration:none}
.chip:hover{border-color:var(--border-strong)}

/* Cards */
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-card)}
.card-pad{padding:18px 20px}
.card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 18px;border-bottom:1px solid var(--border)}
.stack>*+*{margin-top:20px}
.alert{border-radius:var(--r-tile);padding:10px 12px;font-size:13px;margin-bottom:12px;border-left:4px solid}
.alert.err{background:#fee2e2;color:#991b1b;border-color:var(--bad)}
.alert.note{background:var(--info-bg);color:var(--info);border-color:var(--info)}
.alert.warn-alert{background:var(--warn-bg);color:var(--warn);border-color:var(--warn)}
.empty{padding:28px 20px;text-align:center;color:var(--text-secondary)}

/* Badges and status */
.badge{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:var(--r-badge);white-space:nowrap;line-height:1.6}
.badge.pass{background:var(--good-bg);color:var(--good)}
.badge.warn{background:var(--warn-bg);color:var(--warn)}
.badge.fail{background:var(--bad-bg);color:var(--bad)}
.badge.info,.badge.mod{background:var(--neutral-bg);color:var(--neutral)}
.badge.outline{background:transparent;border:1px solid var(--border-strong);color:var(--text-secondary)}
.badge.both,.badge.accent{background:var(--accent-light);color:var(--accent)}
.dot{width:7px;height:7px;border-radius:50%;background:currentColor;display:inline-block}
.lead-tag{font-size:11px;font-weight:600;color:var(--good);background:var(--good-bg);border-radius:var(--r-badge);padding:1px 7px;white-space:nowrap}

/* Scores */
.score-num{font-family:var(--font-display);font-weight:700;font-variant-numeric:tabular-nums}
.meter{height:6px;border-radius:99px;background:var(--surface-alt);overflow:hidden}
.meter span{display:block;height:100%;border-radius:99px}
.meter .strong,.meter .good{background:var(--good)} .meter .work{background:var(--warn)} .meter .risk{background:var(--bad)}
.score-cell{display:flex;align-items:center;gap:10px;min-width:130px}
.score-cell .score-num{width:28px;text-align:right;color:var(--text-primary)}
.score-cell .meter{flex:1;max-width:90px}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.score-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--border);border-radius:var(--r-pill);padding:2px 10px 2px 9px;font-size:12px;background:var(--surface)}
.score-chip .lbl{color:var(--text-muted);font-family:var(--font-display);font-weight:700;font-size:10px;letter-spacing:.06em}
.dotband{width:7px;height:7px;border-radius:50%}
.dotband.strong,.dotband.good{background:var(--good)} .dotband.work{background:var(--warn)} .dotband.risk{background:var(--bad)}

/* KPI tiles (DESIGN.md: KPI tile) */
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:20px}
.kpi{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-tile);padding:12px 14px;display:flex;flex-direction:column;gap:2px;text-align:left;font:inherit;color:inherit}
.kpi .k-label,.kpi span:not(.score-num):not(.badge):first-child{font-family:var(--font-display);font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted)}
.kpi b,.kpi .k-val{font-family:var(--font-display);font-weight:700;font-size:22px;line-height:1.15;color:var(--text-primary)}
.kpi span{font-size:12px;font-weight:600;color:var(--text-secondary)}
.kpi small{font-size:11.5px;color:var(--text-muted)}
.kpi.edge{border-left:4px solid var(--accent)}
.kpi.edge.strong,.kpi.edge.good{border-left-color:var(--good)} .kpi.edge.work{border-left-color:var(--warn)} .kpi.edge.risk{border-left-color:var(--bad)}
button.kpi{cursor:pointer} button.kpi:hover{background:var(--surface-hover)}
.kpi .meter{margin-top:6px}

/* Headline callout */
.headline{display:flex;justify-content:space-between;gap:16px;align-items:center;flex-wrap:wrap;background:var(--surface);border:1px solid var(--border);border-left:4px solid var(--bad);border-radius:var(--r-tile);padding:14px 18px;margin-bottom:20px}
.headline .h-label{font-family:var(--font-display);font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--bad)}
.headline .h-fig{font-family:var(--font-display);font-size:24px;font-weight:700;line-height:1.2}
.headline p{color:var(--text-secondary);max-width:760px}
.headline a{font-weight:600;color:var(--accent);text-decoration:none;white-space:nowrap}

/* Score groups */
.sc-group{margin-bottom:20px}
.sc-group h2{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--text-muted);margin-bottom:8px}
.cat-tiles{display:grid;grid-template-columns:200px repeat(auto-fit,minmax(140px,1fr));gap:10px}

/* Tabs */
.tabs{display:flex;gap:2px;border-bottom:1px solid var(--border);margin-bottom:16px;overflow-x:auto;scrollbar-width:none}
.tabs::-webkit-scrollbar{display:none}
.tab{font:inherit;font-size:13px;font-weight:600;color:var(--text-secondary);background:none;border:0;border-bottom:2px solid transparent;padding:10px 12px;cursor:pointer;white-space:nowrap;margin-bottom:-1px}
.tab:hover{color:var(--text-primary)}
.tab[aria-selected=true]{color:var(--accent);border-bottom-color:var(--accent)}
.tab .count{font-weight:500;color:var(--text-muted);margin-left:5px;font-size:12px}

/* Tables (DESIGN.md: data table) */
.table-scroll{overflow:auto;max-height:none}
table{width:100%;border-collapse:collapse;font-size:12px}
th{text-align:left;font-family:var(--font-display);font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--text-muted);padding:8px 10px;background:var(--surface-alt);border-bottom:1px solid var(--border);white-space:nowrap;position:sticky;top:0;z-index:1}
td{padding:8px 10px;border-bottom:1px solid var(--border);vertical-align:middle;color:var(--text-primary)}
td.num,th.num{text-align:right} td.num{color:var(--text-secondary);font-variant-numeric:tabular-nums}
tbody tr:last-child td{border-bottom:0}
tbody tr:hover td{background:var(--surface-hover)}
tbody tr.link{cursor:pointer}
table.sortable th{cursor:pointer;user-select:none}
table.sortable th:hover{color:var(--text-secondary)}
table.sortable th[aria-sort]{color:var(--accent)}
table.sortable th[aria-sort=ascending]::after{content:' ↑'} table.sortable th[aria-sort=descending]::after{content:' ↓'}
.row-title{font-weight:600;text-decoration:none;color:var(--text-primary)}
.row-title:hover{color:var(--accent)}
.url-cell{max-width:420px}
.url-cell a{text-decoration:none;font-weight:500;word-break:break-all}
.url-cell a:hover{color:var(--accent)}
.ellip{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:360px}
.ext{color:var(--text-muted);font-size:11px}
table.compact td{padding:7px 10px}

/* Alert rows (priorities) */
.alert-list{display:grid;gap:8px}
.alert-row{display:grid;grid-template-columns:28px 1fr auto;gap:12px;align-items:center;width:100%;text-align:left;font:inherit;color:inherit;background:var(--surface);border:1px solid var(--border);border-left:4px solid var(--neutral);border-radius:12px;padding:12px 14px;cursor:pointer}
.alert-row:hover{background:var(--surface-hover)}
a.alert-row{text-decoration:none}
.alert-row.fail{border-left-color:var(--bad)} .alert-row.warn{border-left-color:var(--warn)} .alert-row.info{border-left-color:var(--neutral)}
.alert-row .rank{font-family:var(--font-display);font-weight:700;font-size:13px;color:var(--text-muted);text-align:center}
.alert-row .ar-top{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:3px}
.alert-row .ar-name{font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.alert-row .ar-detail{font-size:12px;color:var(--text-secondary);display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.alert-row .ar-tag{font-size:12px;font-weight:600;white-space:nowrap}
.alert-row .ar-tag.fail{color:var(--bad)} .alert-row .ar-tag.warn{color:var(--warn)} .alert-row .ar-tag.info{color:var(--neutral)}
.alert-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}

/* Drawer */
.drawer-scrim{position:fixed;inset:0;background:rgba(8,13,26,.35);z-index:40}
.drawer{position:fixed;top:0;right:0;bottom:0;width:min(480px,100vw);background:var(--surface);box-shadow:var(--shadow-drawer);z-index:41;display:flex;flex-direction:column;transform:translateX(100%);transition:transform .2s ease}
.drawer.open{transform:none}
.drawer-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:16px 18px;border-bottom:1px solid var(--border)}
.drawer-head h2{font-size:16px}
.drawer-close{width:32px;height:32px;border-radius:8px;border:0;background:var(--surface-alt);color:var(--text-secondary);font-size:18px;cursor:pointer;flex:none}
.drawer-body{padding:16px 18px;overflow:auto;display:grid;gap:14px}
.drawer-body h4,.guide h4{font-family:var(--font-display);font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:var(--text-muted);margin-bottom:4px}
.drawer-meta{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.drawer-body .fixbox{background:var(--good-bg);border-left:4px solid var(--good);border-radius:var(--r-tile);padding:10px 12px}
.drawer-body .fixbox h4{color:var(--good)}

/* Checks list */
.toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid var(--border)}
.toolbar select{width:auto;height:30px;font-size:12.5px}
.check{display:grid;grid-template-columns:76px 1fr;gap:12px;padding:12px 14px;border-bottom:1px solid var(--border)}
.check:last-child{border-bottom:0}
.check h3{font-size:13px}
.check .cat-label{font-family:var(--font-ui);font-size:11.5px;color:var(--text-muted);font-weight:500;margin-left:6px}
.check p{color:var(--text-secondary);margin-top:2px}
.check .fixline{margin-top:6px}
.check .fixline b{color:var(--good)}
.check details{margin-top:6px}
.check details summary{font-size:12px;color:var(--text-muted);cursor:pointer}
.check ul{margin:6px 0 0;padding:0;list-style:none;font-family:ui-monospace,Menlo,monospace;font-size:11.5px;color:var(--text-secondary)}
.check li{word-break:break-all;padding:1px 0}
.urls-link{display:inline-block;margin-top:6px;font-size:12px;font-weight:600;color:var(--accent);text-decoration:none}
.urls-link:hover{text-decoration:underline}
details.howto summary{font-size:12px;font-weight:600;color:var(--accent);cursor:pointer}

/* Guides and code */
.guide{display:grid;gap:12px}
.guide-what p{color:var(--text-secondary)}
ol.howsteps{margin:0;padding-left:20px;color:var(--text-primary)}
ol.howsteps li{margin-bottom:4px}
.snippet{border:1px solid var(--border);border-radius:var(--r-tile);overflow:hidden}
.snippet-h{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px 6px 12px;background:var(--surface-alt);border-bottom:1px solid var(--border);font-size:12px;font-weight:600;color:var(--text-secondary)}
.snippet pre{margin:0;padding:12px 14px;background:var(--code-bg);color:var(--code-text);font-size:11.5px;line-height:1.55;overflow:auto;max-height:360px}
.snippet-n{font-size:12px;color:var(--text-secondary);padding:8px 12px;background:var(--surface-alt);border-top:1px solid var(--border)}

/* Forms */
.form-grid{display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:12px}
.audit-types{border:0;padding:0;margin:18px 0 0;display:grid;grid-template-columns:1fr 1fr;gap:10px}
.audit-types legend{font-family:var(--font-display);font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted);margin-bottom:6px;padding:0}
.type-card{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--border);border-radius:var(--r-tile);padding:12px 14px;cursor:pointer;margin:0;text-transform:none;letter-spacing:0;font-family:var(--font-ui);font-size:13px;color:var(--text-primary)}
.type-card:has(input:checked){border-color:var(--accent);background:var(--accent-light)}
.type-card input{width:16px;height:16px;margin-top:2px;accent-color:var(--accent);flex:none}
.type-card b{display:block;font-size:13px}
.type-card small{display:block;color:var(--text-secondary);font-size:12px;line-height:1.45;margin-top:2px;font-weight:400}
.seo-opts{display:grid;grid-template-columns:180px 1fr 200px;gap:12px;align-items:end;margin-top:10px;padding:12px 14px;background:var(--surface-alt);border-radius:var(--r-tile)}
label.check{display:flex;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-family:var(--font-ui);font-weight:500;font-size:13px;color:var(--text-primary);margin-bottom:8px;cursor:pointer}
label.check input{width:16px;height:16px;accent-color:var(--accent)}
label.check.disabled{color:var(--text-muted);cursor:not-allowed}
.compete{margin-top:16px;border-top:1px solid var(--border);padding-top:12px}
.compete summary{cursor:pointer;font-weight:600;font-size:13px}
.comp-inputs{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.form-actions{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:18px;padding-top:14px;border-top:1px solid var(--border)}

/* Home */
.greeting{font-family:var(--font-display);font-size:40px;font-weight:700;letter-spacing:-0.02em;line-height:1.1;margin:8px 0 6px;min-height:44px}
.caret{display:inline-block;width:3px;height:36px;background:var(--accent);margin-left:4px;vertical-align:-4px;animation:blink 1s steps(1) infinite}
@keyframes blink{50%{opacity:0}}
.intro{font-size:15px;color:var(--text-secondary);margin-bottom:20px}

/* Progress */
.steps{list-style:none;margin:0;padding:0}
.steps li{display:flex;align-items:center;gap:12px;padding:8px 0;color:var(--text-muted)}
.steps li .ic{width:20px;height:20px;border-radius:50%;border:1.5px solid var(--border-strong);display:grid;place-items:center;flex:none;font-size:11px}
.steps li.done{color:var(--text-primary)}
.steps li.done .ic{background:var(--accent-solid);border-color:var(--accent-solid);color:#fff}
.steps li.active{color:var(--text-primary);font-weight:600}
.steps li.active .ic{border-color:var(--accent);border-top-color:transparent;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.skel{background:var(--surface-alt);border-radius:var(--r-tile);animation:pulse 1.5s ease-in-out infinite}
@keyframes pulse{50%{opacity:.4}}
pre.log{font-family:ui-monospace,Menlo,monospace;font-size:11.5px;color:var(--text-secondary);background:var(--surface-alt);border-radius:var(--r-tile);padding:10px 12px;max-height:220px;overflow:auto;white-space:pre-wrap;margin:8px 0 0}

/* Business type bar */
.biz{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:12px 16px;margin-bottom:20px}
.biz form{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.biz select{width:auto;height:30px;font-size:12.5px}
.biz label{margin:0}

/* SEO panels */
.status-kpi{gap:6px;justify-content:center}
.sb{display:grid;grid-template-columns:84px 1fr 32px;gap:8px;align-items:center;font-size:12px}
.sb b{font-size:12px;text-align:right;font-family:inherit}
.sb-bar{height:8px;background:var(--surface-alt);border-radius:99px;overflow:hidden}
.sb-bar i{display:block;height:100%;border-radius:99px}
.sb-bar i.ok{background:var(--good)} .sb-bar i.mid{background:var(--warn)} .sb-bar i.bad{background:var(--bad)}
.issue{display:inline-block;font-size:11px;font-weight:600;background:var(--warn-bg);color:var(--warn);border-radius:var(--r-badge);padding:1px 6px;margin:1px 0;white-space:nowrap}
.vital{font-weight:600;padding:1px 7px;border-radius:var(--r-badge);font-size:12px}
.vital.good{background:var(--good-bg);color:var(--good)} .vital.ok{background:var(--warn-bg);color:var(--warn)} .vital.poor{background:var(--bad-bg);color:var(--bad)}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.trend{display:flex;align-items:flex-end;gap:6px;height:120px;padding-bottom:20px}
.tb{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;position:relative}
.tb i{display:block;width:100%;background:var(--chart);border-radius:4px 4px 0 0}
.tb span{position:absolute;bottom:-18px;font-size:10.5px;color:var(--text-muted)}

/* Competitors */
.compare-card{margin-bottom:20px}
.compare-card tr.you td{background:var(--accent-light)}
.cat-compare{border-top:1px solid var(--border)}
.cat-compare summary{cursor:pointer;padding:12px 18px;font-weight:600;font-size:12.5px;color:var(--text-secondary)}
.cat-compare .lead{font-weight:700;color:var(--good)}

/* Affected URLs */
.urls-layout{display:grid;grid-template-columns:280px 1fr;gap:20px;align-items:start}
.issue-nav{padding:6px;position:sticky;top:76px;max-height:calc(100vh - 96px);overflow:auto}
.issue-item{display:grid;grid-template-columns:10px 1fr auto;gap:10px;align-items:center;width:100%;text-align:left;font:inherit;font-size:12.5px;background:none;border:0;border-radius:var(--r-control);padding:8px 10px;cursor:pointer;color:var(--text-primary)}
.issue-item:hover{background:var(--surface-hover)}
.issue-item.on{background:var(--accent-light);color:var(--accent);font-weight:600}
.issue-item small{display:block;font-size:11px;color:var(--text-muted);font-weight:500}
.issue-item .ic{font-size:11.5px;font-weight:600;color:var(--text-secondary);background:var(--surface-alt);border-radius:var(--r-pill);padding:1px 8px}
.sev{width:8px;height:8px;border-radius:50%}
.sev.fail{background:var(--bad)} .sev.warn{background:var(--warn)} .sev.info{background:var(--neutral)}
.issue-main{min-width:0}
.issue-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;padding:14px 16px;border-bottom:1px solid var(--border)}
.issue-head .actions{display:flex;gap:8px}

/* AI vs visitors */
.pg-head{display:grid;grid-template-columns:minmax(0,1.4fr) 260px minmax(0,1fr) 20px;gap:16px;padding:8px 18px;font-family:var(--font-display);font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--text-muted);background:var(--surface-alt);border-bottom:1px solid var(--border)}
.pg{border-bottom:1px solid var(--border)}
.pg:last-child{border-bottom:0}
.pg summary{list-style:none;display:grid;grid-template-columns:minmax(0,1.4fr) 260px minmax(0,1fr) 20px;gap:16px;align-items:center;padding:12px 18px;cursor:pointer}
.pg summary::-webkit-details-marker{display:none}
.pg summary:hover{background:var(--surface-hover)}
.pg .pg-name{display:flex;flex-direction:column;min-width:0}
.pg .pg-name a{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-decoration:none}
.pg .pg-ratio{display:flex;align-items:center;gap:10px}
.chev{color:var(--text-muted);transition:transform .12s}
.pg[open] .chev{transform:rotate(90deg)}
.pg-body{padding:0 18px 16px}
.compare{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.side{border:1px solid var(--border);border-radius:var(--r-tile);padding:12px 14px;min-width:0;background:var(--surface-alt)}
.side.vis{background:var(--good-bg);border-color:transparent}
.side-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.side-head h4{font-size:13px}
.side-note{font-size:12px;color:var(--text-muted);margin:2px 0 10px}
.excerpt{font-size:12px;line-height:1.6;color:var(--text-secondary);max-height:300px;overflow:auto;white-space:pre-wrap;word-break:break-word}
.blocks{list-style:none;margin:0;padding:0;max-height:300px;overflow:auto;display:flex;flex-wrap:wrap;gap:6px;align-content:flex-start}
.blocks li{font-size:12px;background:var(--surface);border:1px solid var(--border);border-radius:var(--r-badge);padding:3px 8px;max-width:100%;overflow-wrap:anywhere}
.good-note{font-size:13px;color:var(--good)}
mark{border-radius:4px;padding:0 4px;font-weight:600}
mark.ai{background:var(--bad-bg);color:var(--bad)} mark.vis{background:var(--good-bg);color:var(--good)}

/* Responsive (DESIGN.md section 10) */
@media (max-width:1100px){
  .cat-tiles{grid-template-columns:repeat(auto-fit,minmax(140px,1fr))}
  .form-grid{grid-template-columns:1fr 1fr}
}
@media (max-width:768px){
  .sidebar{position:fixed;left:0;top:0;bottom:0;transform:translateX(-100%);transition:transform .2s ease}
  .shell.nav-open .sidebar{transform:none}
  .shell.nav-open .scrim{display:block;position:fixed;inset:0;background:rgba(8,13,26,.35);z-index:25}
  .btn.menu-btn{display:inline-flex}
  .topbar{padding:10px 16px}
  .topbar .actions{width:100%}
  .page{padding:16px}
  .greeting{font-size:30px}
  .alert-grid,.grid2,.compare,.urls-layout,.comp-inputs,.form-grid,.audit-types,.seo-opts{grid-template-columns:1fr}
  .issue-nav{position:static;max-height:260px}
  .alert-row{grid-template-columns:22px 1fr}
  .alert-row .ar-tag{display:none}
  .check{grid-template-columns:1fr;gap:6px}
  .pg summary,.pg-head{grid-template-columns:minmax(0,1fr) 150px 20px}
  .pg .pg-notes,.pg-head span:nth-child(3){display:none}
  .hide-sm{display:none}
}
`;

const ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  stack: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
  signal: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M5 18v-3M10 18v-7M15 18V8M20 18V4"/></svg>',
};

export const APP_NAME = 'Signal AI';

interface LayoutOpts {
  logo?: string;
  nav?: 'home' | 'new' | 'bulk' | 'audit';
  /** Sticky header bar content */
  header?: { title: string; subtitle?: string; actions?: string };
  /** Current audit, shown in the sidebar */
  current?: { id: string; name: string };
}

function layout(title: string, body: string, opts: LayoutOpts = {}) {
  const h = opts.header ?? { title };
  return `<!doctype html>
<html lang="en-SG">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${APP_NAME}</title>
<script>try{if(localStorage.getItem('theme')==='dark')document.documentElement.setAttribute('data-theme','dark')}catch(e){}</script>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,300;0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
<div class="shell" id="shell">
  <aside class="sidebar" aria-label="Main navigation">
    <a class="sb-logo" href="/"><span class="sb-mark">${ICONS.signal}</span><span class="sb-word">${APP_NAME}<small>SEO and AI visibility</small></span></a>
    <div class="sb-label">Workspace</div>
    <div class="sb-select"><span>${esc(BRAND.name)}</span><span aria-hidden="true">▾</span></div>
    <div class="sb-label">Main menu</div>
    <nav class="sb-nav">
      <a class="nav-item${opts.nav === 'home' ? ' on' : ''}" href="/">${ICONS.home}<span>Audits</span></a>
      <a class="nav-item${opts.nav === 'new' ? ' on' : ''}" href="/new">${ICONS.plus}<span>New audit</span></a>
      <a class="nav-item${opts.nav === 'bulk' ? ' on' : ''}" href="/bulk">${ICONS.stack}<span>Bulk audit</span></a>
      ${opts.current ? `<a class="nav-item${opts.nav === 'audit' ? ' on' : ''}" href="/audits/${esc(opts.current.id)}" title="${esc(opts.current.name)}">${ICONS.doc}<span class="ellip">${esc(opts.current.name)}</span></a>` : ''}
    </nav>
    <div class="sb-bottom"><button class="nav-item" type="button" id="themebtn" aria-pressed="false">${ICONS.moon}<span>Dark mode</span></button></div>
  </aside>
  <div class="scrim" id="scrim"></div>
  <div class="main">
    <header class="topbar">
      <div class="tt">
        <button class="btn icon menu-btn" type="button" id="menubtn" aria-label="Open menu">${ICONS.menu}</button>
        <div style="min-width:0"><h1>${esc(h.title)}</h1>${h.subtitle ? `<div class="sub">${h.subtitle}</div>` : ''}</div>
      </div>
      ${h.actions ? `<div class="actions">${h.actions}</div>` : ''}
    </header>
    ${body}
  </div>
</div>
<script>
(function(){
  var shell=document.getElementById('shell');
  document.getElementById('menubtn').addEventListener('click',function(){shell.classList.add('nav-open')});
  document.getElementById('scrim').addEventListener('click',function(){shell.classList.remove('nav-open')});
  var tb=document.getElementById('themebtn');
  function sync(){var d=document.documentElement.getAttribute('data-theme')==='dark';tb.setAttribute('aria-pressed',d);tb.querySelector('span').textContent=d?'Light mode':'Dark mode'}
  tb.addEventListener('click',function(){var d=document.documentElement.getAttribute('data-theme')==='dark';if(d)document.documentElement.removeAttribute('data-theme');else document.documentElement.setAttribute('data-theme','dark');try{localStorage.setItem('theme',d?'light':'dark')}catch(e){}sync()});
  sync();
  // Sortable tables: click a header to sort (DESIGN.md: data table)
  document.querySelectorAll('table.sortable').forEach(function(t){
    t.querySelectorAll('th').forEach(function(th,ci){th.addEventListener('click',function(){
      var asc=th.getAttribute('aria-sort')!=='ascending';
      t.querySelectorAll('th').forEach(function(x){x.removeAttribute('aria-sort')});th.setAttribute('aria-sort',asc?'ascending':'descending');
      var tb=t.tBodies[0],rows=[].slice.call(tb.rows);
      function v(r){var c=r.cells[ci];if(!c)return '';var s=(c.getAttribute('data-sort')||c.textContent).trim();var n=parseFloat(s.replace(/[^0-9.\\-]/g,''));return /^[\\s$SGD.,0-9%\\-]+$/.test(s)&&!isNaN(n)?n:s.toLowerCase()}
      rows.sort(function(a,b){var x=v(a),y=v(b);return (x>y?1:x<y?-1:0)*(asc?1:-1)});rows.forEach(function(r){tb.appendChild(r)});
    })});
  });
})();
</script>
</body>
</html>`;
}

function businessSelect(name: string, selected = 'auto') {
  return `<select name="${name}" id="${name}">
    <option value="auto"${selected === 'auto' ? ' selected' : ''}>Detect automatically</option>
    ${PROFILES.map((p) => `<option value="${p.id}"${p.id === selected ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}
  </select>`;
}

function scoreCell(score: number) {
  return `<div class="score-cell"><span class="score-num">${score}</span><div class="meter"><span class="${band(score)}" style="width:${score}%"></span></div></div>`;
}

function statusBadge(j: Job) {
  if (j.status === 'failed') return '<span class="badge fail"><span class="dot"></span>Failed</span>';
  if (j.status === 'running') return '<span class="badge warn"><span class="dot"></span>Running</span>';
  if (j.status === 'queued') return '<span class="badge info"><span class="dot"></span>Queued</span>';
  return '';
}

// ---------------------------------------------------------------- Home

export interface HomeOptions {
  error?: string;
  url?: string;
  client?: string;
  businessType?: string;
  modules?: ModuleId[];
  crawlLimit?: number;
  searchData?: boolean;
  searchDb?: string;
  logo?: string;
  /** Apify token configured on the server */
  searchAvailable?: boolean;
  competitors?: string[];
  /** Recent bulk batches, for the home page */
  batches?: { id: string; title: string; createdAt: string; total: number; done: number; failed: number }[];
}

function scoreChips(j: Job) {
  if (j.status !== 'done') return statusBadge(j);
  const scores = j.scores ?? { ai: j.overall };
  return `<div class="chips">${(['ai', 'seo'] as ModuleId[])
    .filter((m) => scores[m] !== undefined)
    .map((m) => `<span class="score-chip"><span class="lbl">${m === 'ai' ? 'AI' : 'SEO'}</span><span class="score-num">${scores[m]}</span><span class="dotband ${band(scores[m]!)}"></span></span>`)
    .join('')}</div>`;
}

export function homePage(jobs: Job[], opts: HomeOptions = {}) {
  const done = jobs.filter((j) => j.status === 'done');
  const running = jobs.filter((j) => j.status === 'running' || j.status === 'queued');
  const avg = (m: ModuleId) => {
    const v = done.map((j) => (j.scores ?? { ai: j.overall })[m]).filter((x): x is number => typeof x === 'number');
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : undefined;
  };
  const lowest = (j: Job) => Math.min(...Object.values(j.scores ?? { ai: j.overall ?? 100 }).filter((x): x is number => typeof x === 'number'));
  const recent = [...running, ...done].slice(0, 6);
  const rows = jobs
    .map((j) => {
      const name = j.clientName ?? j.client ?? hostOf(j.url);
      const search = `${name} ${hostOf(j.url)} ${j.businessLabel ?? ''}`.toLowerCase();
      const sc = j.scores ?? { ai: j.overall };
      return `<tr class="link" data-href="/audits/${esc(j.id)}" data-search="${esc(search)}">
        <td><a class="row-title" href="/audits/${esc(j.id)}">${esc(name)}</a><div class="subtle small">${esc(hostOf(j.url))}</div></td>
        <td class="hide-sm muted">${esc(j.businessLabel ?? '—')}</td>
        <td class="num" data-sort="${sc.ai ?? -1}">${j.status === 'done' ? (sc.ai !== undefined ? scoreCell(sc.ai) : '—') : statusBadge(j)}</td>
        <td class="num" data-sort="${sc.seo ?? -1}">${j.status === 'done' ? (sc.seo !== undefined ? scoreCell(sc.seo) : '—') : ''}</td>
        <td class="muted" data-sort="${esc(j.createdAt)}">${esc(fmt(j.createdAt))}</td>
        <td class="num">${j.status === 'done' ? `<a class="btn sm" href="/audits/${esc(j.id)}/report.pdf" title="Download the client report">PDF</a>` : ''}</td>
      </tr>`;
    })
    .join('');
  const cards = recent
    .map((j) => {
      const name = j.clientName ?? j.client ?? hostOf(j.url);
      if (j.status !== 'done')
        return `<a class="alert-row info" href="/audits/${esc(j.id)}"><span class="rank">·</span><div style="min-width:0"><div class="ar-top"><span class="badge accent">${j.status === 'running' ? 'Running' : 'Queued'}</span><span class="subtle small">${esc(hostOf(j.url))}</span></div><div class="ar-name">${esc(name)}</div><div class="ar-detail">Started ${esc(fmt(j.createdAt))}</div></div></a>`;
      const sc = j.scores ?? { ai: j.overall };
      const low = lowest(j);
      const sev = low < 50 ? 'fail' : low < 70 ? 'warn' : 'info';
      return `<a class="alert-row ${sev}" href="/audits/${esc(j.id)}">
        <span class="rank">${low}</span>
        <div style="min-width:0">
          <div class="ar-top"><span class="badge accent">${esc(j.businessLabel ?? 'Audit')}</span><span class="subtle small">${esc(hostOf(j.url))}</span></div>
          <div class="ar-name" title="${esc(name)}">${esc(name)}</div>
          <div class="ar-detail">${[sc.ai !== undefined ? `AI readiness ${sc.ai}` : '', sc.seo !== undefined ? `SEO ${sc.seo}` : '', fmt(j.createdAt)].filter(Boolean).join(' · ')}</div>
        </div>
        <span class="ar-tag ${sev}">${esc(j.grade ?? '')}</span>
      </a>`;
    })
    .join('');
  const kpi = (label: string, value: string, note: string) => `<div class="kpi" title="${esc(note)}"><span class="k-label">${esc(label)}</span><b>${value}</b><small>${esc(note)}</small></div>`;
  return layout(
    'Audits',
    `<main class="page">
  <div class="greeting" id="greet" data-text=""></div>
  <p class="intro">Check a website's SEO and how easily ChatGPT, Claude, Gemini and Perplexity can find, read and understand it.</p>
  <div class="kpis">
    ${kpi('Audits run', String(done.length), running.length ? `${running.length} in progress` : 'all time')}
    ${kpi('Avg AI readiness', avg('ai') !== undefined ? String(avg('ai')) : '—', 'across completed audits')}
    ${kpi('Avg SEO score', avg('seo') !== undefined ? String(avg('seo')) : '—', 'across audits that included SEO')}
    ${kpi('Needs attention', String(done.filter((j) => lowest(j) < 50).length), 'audits scoring under 50')}
  </div>
  ${
    recent.length
      ? `<div class="card-head" style="padding:0 0 10px;border:0"><h2>Recent audits</h2><a class="btn sm" href="/new">New audit</a></div><div class="alert-grid" style="margin-bottom:20px">${cards}</div>`
      : `<div class="card card-pad" style="margin-bottom:20px"><p class="muted">No audits yet. <a href="/new" style="color:var(--accent);font-weight:600">Run your first audit →</a></p></div>`
  }
  ${
    opts.batches?.length
      ? `<section class="card" style="margin-bottom:20px">
    <div class="card-head"><h2>Bulk batches</h2><a class="btn sm" href="/bulk">Bulk audit</a></div>
    <div class="table-scroll"><table>
      <thead><tr><th>Batch</th><th>Progress</th><th class="num">Failed</th><th>Started</th></tr></thead>
      <tbody>${opts.batches
        .map(
          (b) => `<tr class="link" data-href="/batches/${esc(b.id)}"><td><a class="row-title" href="/batches/${esc(b.id)}">${esc(b.title)}</a></td>
          <td><div class="score-cell"><span class="score-num" style="width:48px">${b.done}/${b.total}</span><div class="meter"><span class="good" style="width:${b.total ? Math.round(((b.done + b.failed) / b.total) * 100) : 0}%;background:var(--accent)"></span></div></div></td>
          <td class="num">${b.failed || '—'}</td><td class="muted">${esc(fmt(b.createdAt))}</td></tr>`,
        )
        .join('')}</tbody>
    </table></div>
  </section>`
      : ''
  }
  <section class="card">
    <div class="card-head">
      <h2>All audits <span class="subtle" style="font-weight:500">${jobs.length}</span></h2>
      ${jobs.length ? '<input id="filter" type="search" placeholder="Filter by client, site or type" style="max-width:260px;height:30px;font-size:12.5px">' : ''}
    </div>
    ${
      jobs.length
        ? `<div class="table-scroll"><table class="sortable">
            <thead><tr><th>Client</th><th class="hide-sm">Business type</th><th class="num">AI readiness</th><th class="num">SEO</th><th>Run</th><th></th></tr></thead>
            <tbody id="rows">${rows}</tbody></table></div>
            <div class="empty" id="nomatch" hidden>No audits match that filter.</div>`
        : '<div class="empty">No audits yet.</div>'
    }
  </section>
</main>
<script>
(function(){
  var h=new Date().toLocaleString('en-SG',{hour:'numeric',hour12:false,timeZone:'Asia/Singapore'})|0;
  var text=(h<12?'Good morning':h<18?'Good afternoon':'Good evening')+'.';
  var el=document.getElementById('greet'),i=0,reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce){el.textContent=text}else{(function type(){el.innerHTML=text.slice(0,i)+'<span class="caret"></span>';if(i++<text.length)setTimeout(type,45)})()}
})();
document.querySelectorAll('tr.link').forEach(function(tr){tr.addEventListener('click',function(e){if(e.target.closest('a,button'))return;location.href=tr.dataset.href})});
var f=document.getElementById('filter');
if(f)f.addEventListener('input',function(){var q=f.value.trim().toLowerCase(),n=0;document.querySelectorAll('#rows tr').forEach(function(tr){var m=!q||tr.dataset.search.indexOf(q)>-1;tr.hidden=!m;if(m)n++});document.getElementById('nomatch').hidden=n>0});
</script>`,
    { logo: opts.logo, nav: 'home', header: { title: 'Audits', subtitle: `${APP_NAME} · ${esc(BRAND.name)}`, actions: '<a class="btn" href="/bulk">Bulk audit</a><a class="btn primary" href="/new">New audit</a>' } },
  );
}

export function newAuditPage(opts: HomeOptions = {}) {
  const mods = opts.modules ?? ['ai', 'seo'];
  const limits = [50, 150, 300, 500];
  const lim = opts.crawlLimit ?? 150;
  return layout(
    'New audit',
    `<main class="page" style="max-width:980px">
  <section class="card card-pad">
    ${opts.error ? `<div class="alert err"><strong>Could not start the audit.</strong> ${esc(opts.error)}</div>` : ''}
    <form method="post" action="/audits" id="newform">
      <div class="form-grid">
        <div><label for="url">Website</label><input id="url" name="url" placeholder="example.com.sg" value="${esc(opts.url ?? '')}" required inputmode="url" autocomplete="off" autofocus></div>
        <div><label for="client">Client name (optional)</label><input id="client" name="client" placeholder="Taken from the site" value="${esc(opts.client ?? '')}" autocomplete="off"></div>
        <div><label for="business_type">Business type</label>${businessSelect('business_type', opts.businessType)}</div>
      </div>
      <fieldset class="audit-types">
        <legend>Audits to run</legend>
        <label class="type-card"><input type="checkbox" name="audits" value="ai"${mods.includes('ai') ? ' checked' : ''}><span><b>AI visibility</b><small>AI crawler access, content AI can read, structured data, answers to customer questions</small></span></label>
        <label class="type-card"><input type="checkbox" name="audits" value="seo"${mods.includes('seo') ? ' checked' : ''}><span><b>SEO</b><small>Site crawl, broken pages, indexing, titles and descriptions, speed on mobile, site structure</small></span></label>
      </fieldset>
      <div class="seo-opts" id="seoopts"${mods.includes('seo') ? '' : ' hidden'}>
        <div><label for="pages">Pages to crawl</label><select id="pages" name="pages">${limits.map((n) => `<option value="${n}"${n === lim ? ' selected' : ''}>Up to ${n}</option>`).join('')}</select></div>
        <div class="search-opt">
          <label class="check${opts.searchAvailable ? '' : ' disabled'}"><input type="checkbox" name="search" value="on"${opts.searchAvailable && opts.searchData !== false ? ' checked' : ''}${opts.searchAvailable ? '' : ' disabled'}> Include search data <span class="subtle">(Semrush via Apify, about US$0.20)</span></label>
          ${opts.searchAvailable ? '' : '<div class="field-hint">Not set up: add an APIFY_TOKEN to enable rankings, competitors and backlinks.</div>'}
        </div>
        <div><label for="db">Search data country</label><select id="db" name="db"${opts.searchAvailable ? '' : ' disabled'}>${SEARCH_DBS.map((d) => `<option value="${d.id}"${d.id === (opts.searchDb ?? 'sg') ? ' selected' : ''}>${esc(d.label)}</option>`).join('')}</select></div>
      </div>
      <details class="compete"${opts.competitors?.length ? ' open' : ''}>
        <summary>Compare with competitors <span class="subtle">(optional, up to 2)</span></summary>
        <p class="field-hint" style="margin:4px 0 10px">Competitors get the same audits and business type, scores only. Each adds 1 to 2 minutes.</p>
        <div class="comp-inputs">
          <div><label for="comp1">Competitor 1</label><input id="comp1" name="competitor" placeholder="competitor.com.sg" value="${esc(opts.competitors?.[0] ?? '')}" inputmode="url" autocomplete="off"></div>
          <div><label for="comp2">Competitor 2</label><input id="comp2" name="competitor" placeholder="another-competitor.sg" value="${esc(opts.competitors?.[1] ?? '')}" inputmode="url" autocomplete="off"></div>
        </div>
      </details>
      <div class="form-actions">
        <p class="field-hint" id="timehint" style="margin:0"></p>
        <button class="btn primary" type="submit">Run audit</button>
      </div>
    </form>
  </section>
</main>
<script>
(function(){
  var boxes=[].slice.call(document.querySelectorAll('input[name=audits]')),seo=document.querySelector('input[name=audits][value=seo]'),opts=document.getElementById('seoopts'),hint=document.getElementById('timehint'),pages=document.getElementById('pages');
  function upd(){
    opts.hidden=!seo.checked;
    var any=boxes.some(function(b){return b.checked});
    boxes.forEach(function(b){b.setCustomValidity(any?'':'Choose at least one audit')});
    var nComp=[].slice.call(document.querySelectorAll('input[name=competitor]')).filter(function(c){return c.value.trim()}).length;
    var mins=(boxes[0].checked?1:0)+(seo.checked?Math.ceil(Number(pages.value)/100)+1:0)+nComp*((boxes[0].checked?1:0)+(seo.checked?1:0));
    hint.textContent=any?'Takes about '+Math.max(1,mins)+' minute'+(mins>1?'s':'')+'. The business type decides which pages and details are expected.':'';
  }
  var comps=[].slice.call(document.querySelectorAll('input[name=competitor]'));
  comps.forEach(function(c){c.addEventListener('input',upd)});
  boxes.concat([pages]).forEach(function(b){b.addEventListener('change',upd)});upd();
})();
</script>`,
    { logo: opts.logo, nav: 'new', header: { title: 'New audit', subtitle: 'Run an SEO and AI visibility audit for any website' } },
  );
}

// ---------------------------------------------------------------- Bulk audits

export interface BulkOptions extends HomeOptions {
  text?: string;
  name?: string;
  /** Problems with specific lines, shown under the box */
  lineErrors?: string[];
}

export function bulkPage(opts: BulkOptions = {}) {
  const mods = opts.modules ?? ['ai', 'seo'];
  const limits = [50, 150, 300, 500];
  const lim = opts.crawlLimit ?? 150;
  return layout(
    'Bulk audit',
    `<main class="page" style="max-width:980px">
  <section class="card card-pad">
    ${opts.error ? `<div class="alert err"><strong>Could not start the batch.</strong> ${esc(opts.error)}${opts.lineErrors?.length ? `<ul style="margin:6px 0 0;padding-left:18px">${opts.lineErrors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}</div>` : ''}
    <form method="post" action="/batches" id="bulkform">
      <div><label for="sites">Websites (up to ${MAX_BATCH}, one per line)</label>
        <textarea id="sites" name="sites" rows="10" required placeholder="keesong.com.sg, Kee Song&#10;revltraining.sg, REVL Training&#10;example.com" style="width:100%;font:inherit;font-size:13px;padding:10px 12px;border-radius:var(--r-control);border:1px solid var(--border-strong);background:var(--surface);color:var(--text-primary);resize:vertical">${esc(opts.text ?? '')}</textarea>
        <div class="field-hint" id="sitecount">Add an optional client name after a comma. Duplicates are skipped.</div>
      </div>
      <div class="form-grid" style="margin-top:14px;grid-template-columns:1.4fr 1fr">
        <div><label for="bname">Batch name (optional)</label><input id="bname" name="name" placeholder="e.g. December prospects" value="${esc(opts.name ?? '')}" autocomplete="off"></div>
        <div><label for="business_type">Business type</label>${businessSelect('business_type', opts.businessType)}</div>
      </div>
      <fieldset class="audit-types">
        <legend>Audits to run for every site</legend>
        <label class="type-card"><input type="checkbox" name="audits" value="ai"${mods.includes('ai') ? ' checked' : ''}><span><b>AI visibility</b><small>AI crawler access, content AI can read, structured data, answers to customer questions</small></span></label>
        <label class="type-card"><input type="checkbox" name="audits" value="seo"${mods.includes('seo') ? ' checked' : ''}><span><b>SEO</b><small>Site crawl, broken pages, indexing, titles and descriptions, speed on mobile, site structure</small></span></label>
      </fieldset>
      <div class="seo-opts" id="seoopts"${mods.includes('seo') ? '' : ' hidden'}>
        <div><label for="pages">Pages to crawl</label><select id="pages" name="pages">${limits.map((n) => `<option value="${n}"${n === lim ? ' selected' : ''}>Up to ${n}</option>`).join('')}</select></div>
        <div class="search-opt">
          <label class="check${opts.searchAvailable ? '' : ' disabled'}"><input type="checkbox" name="search" value="on"${opts.searchAvailable && opts.searchData !== false ? ' checked' : ''}${opts.searchAvailable ? '' : ' disabled'}> Include search data <span class="subtle">(about US$0.20 per site)</span></label>
          ${opts.searchAvailable ? '' : '<div class="field-hint">Not set up: add an APIFY_TOKEN to enable search data.</div>'}
        </div>
        <div><label for="db">Search data country</label><select id="db" name="db"${opts.searchAvailable ? '' : ' disabled'}>${SEARCH_DBS.map((d) => `<option value="${d.id}"${d.id === (opts.searchDb ?? 'sg') ? ' selected' : ''}>${esc(d.label)}</option>`).join('')}</select></div>
      </div>
      <div class="form-actions">
        <p class="field-hint" id="timehint" style="margin:0"></p>
        <button class="btn primary" type="submit">Run batch</button>
      </div>
    </form>
  </section>
  <p class="subtle small" style="margin-top:12px">Sites run one after another (or a few at a time, depending on server settings). Leave "Detect automatically" on to detect each site's business type separately. Competitor comparison is only available on single audits.</p>
</main>
<script>
(function(){
  var ta=document.getElementById('sites'),cnt=document.getElementById('sitecount'),boxes=[].slice.call(document.querySelectorAll('input[name=audits]')),seo=document.querySelector('input[name=audits][value=seo]'),opts=document.getElementById('seoopts'),pages=document.getElementById('pages'),hint=document.getElementById('timehint'),btn=document.querySelector('#bulkform button[type=submit]');
  function sites(){var seen={};return ta.value.split(/\\n/).map(function(l){return l.trim()}).filter(function(l){if(!l||l[0]==='#')return false;var k=l.split(/[,\\t]/)[0].trim().toLowerCase().replace(/^https?:\\/\\//,'').replace(/^www\\./,'').replace(/\\/$/,'');if(seen[k])return false;seen[k]=1;return true})}
  function upd(){
    opts.hidden=!seo.checked;
    var any=boxes.some(function(b){return b.checked});boxes.forEach(function(b){b.setCustomValidity(any?'':'Choose at least one audit')});
    var n=sites().length,over=n>${MAX_BATCH};
    cnt.textContent=n?(n+' site'+(n>1?'s':'')+(over?' entered: the limit is ${MAX_BATCH} per batch.':'. Add an optional client name after a comma.')):'Add an optional client name after a comma. Duplicates are skipped.';
    cnt.style.color=over?'var(--bad)':'';
    ta.setCustomValidity(over?'Up to ${MAX_BATCH} sites per batch':'');
    var per=(boxes[0].checked?1:0)+(seo.checked?Math.ceil(Number(pages.value)/100)+1:0);
    hint.textContent=n&&any?'About '+Math.max(1,Math.round(n*per))+' minutes in total at one site at a time.':'';
    btn.textContent=n>1?'Run batch of '+Math.min(n,${MAX_BATCH}):'Run batch';
  }
  [ta].forEach(function(e){e.addEventListener('input',upd)});boxes.concat([pages]).forEach(function(b){b.addEventListener('change',upd)});upd();
})();
</script>`,
    { logo: opts.logo, nav: 'bulk', header: { title: 'Bulk audit', subtitle: `Audit up to ${MAX_BATCH} websites in one go` } },
  );
}

function batchStats(jobs: Job[]) {
  const done = jobs.filter((j) => j.status === 'done');
  const avg = (m: ModuleId) => {
    const v = done.map((j) => j.scores?.[m]).filter((x): x is number => typeof x === 'number');
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : undefined;
  };
  return {
    total: jobs.length,
    done: done.length,
    failed: jobs.filter((j) => j.status === 'failed').length,
    active: jobs.filter((j) => j.status === 'running' || j.status === 'queued').length,
    ai: avg('ai'),
    seo: avg('seo'),
    progress: jobs.length ? Math.round(jobs.reduce((s, j) => s + (j.status === 'done' || j.status === 'failed' ? 100 : progressOf(j)), 0) / jobs.length) : 0,
  };
}

/** Table rows for a batch; also served as JSON while the batch runs. */
export function batchRowsHtml(b: Batch, jobs: Job[]) {
  const mods = b.options.modules;
  return jobs
    .map((j, i) => {
      const name = j.clientName ?? j.client ?? hostOf(j.url);
      const status =
        j.status === 'done'
          ? '<span class="badge pass">Done</span>'
          : j.status === 'failed'
            ? `<span class="badge fail" title="${esc(j.error ?? '')}">Failed</span>`
            : j.status === 'running'
              ? `<div class="score-cell" title="Running"><span class="score-num" style="width:34px">${progressOf(j)}%</span><div class="meter"><span class="good" style="width:${progressOf(j)}%;background:var(--accent)"></span></div></div>`
              : '<span class="badge info">Queued</span>';
      const sc = (m: ModuleId) => (j.status === 'done' && j.scores?.[m] !== undefined ? scoreCell(j.scores[m]!) : '—');
      return `<tr>
        <td class="num" data-sort="${i + 1}">${i + 1}</td>
        <td><a class="row-title" href="/audits/${esc(j.id)}">${esc(name)}</a><div class="subtle small">${esc(hostOf(j.url))}${j.businessLabel ? ` · ${esc(j.businessLabel)}` : ''}</div></td>
        <td data-sort="${j.status}">${status}</td>
        ${mods.includes('ai') ? `<td class="num" data-sort="${j.scores?.ai ?? -1}">${sc('ai')}</td>` : ''}
        ${mods.includes('seo') ? `<td class="num" data-sort="${j.scores?.seo ?? -1}">${sc('seo')}</td>` : ''}
        <td class="num" data-sort="${j.fixCount ?? -1}">${j.status === 'done' ? (j.fixCount ?? '—') : '—'}</td>
        <td class="small" style="max-width:300px">${j.status === 'done' ? esc(j.topIssue ?? '—') : j.status === 'failed' ? `<span class="subtle">${esc((j.error ?? '').slice(0, 90))}</span>` : '<span class="subtle">—</span>'}</td>
        <td class="num" style="white-space:nowrap">${j.status === 'done' ? `<a class="btn sm" href="/audits/${esc(j.id)}">View</a> <a class="btn sm" href="/audits/${esc(j.id)}/report.pdf">PDF</a>` : `<a class="btn sm" href="/audits/${esc(j.id)}">Open</a>`}</td>
      </tr>`;
    })
    .join('');
}

export function batchSummaryHtml(b: Batch, jobs: Job[]) {
  const s = batchStats(jobs);
  const kpi = (label: string, value: string, note: string) => `<div class="kpi"><span class="k-label">${esc(label)}</span><b>${value}</b><small>${esc(note)}</small></div>`;
  return `${kpi('Completed', `${s.done} / ${s.total}`, s.active ? `${s.active} still running or queued` : 'all finished')}
    ${b.options.modules.includes('ai') ? kpi('Avg AI readiness', s.ai !== undefined ? String(s.ai) : '—', 'across completed sites') : ''}
    ${b.options.modules.includes('seo') ? kpi('Avg SEO score', s.seo !== undefined ? String(s.seo) : '—', 'across completed sites') : ''}
    ${kpi('Failed', String(s.failed), s.failed ? 'site down or blocking audits' : 'none')}`;
}

export function batchPage(b: Batch, jobs: Job[], logo?: string) {
  const s = batchStats(jobs);
  const finished = s.active === 0;
  const mods = b.options.modules;
  const title = b.name ?? `Batch of ${jobs.length} site${jobs.length === 1 ? '' : 's'}`;
  return layout(
    title,
    `<main class="page">
  <div class="headline" id="bprogress" style="border-left-color:${finished ? (s.failed ? 'var(--warn)' : 'var(--good)') : 'var(--accent)'}">
    <div style="flex:1;min-width:240px">
      <div class="h-label" style="color:${finished ? (s.failed ? 'var(--warn)' : 'var(--good)') : 'var(--accent)'}" id="blabel">${finished ? 'Batch complete' : 'In progress'}</div>
      <div class="h-fig" id="bfig">${s.done} of ${s.total} sites audited${s.failed ? `, ${s.failed} failed` : ''}</div>
      <div class="meter" style="height:8px;margin-top:10px;max-width:520px"><span id="bbar" style="width:${s.progress}%;background:var(--accent)"></span></div>
    </div>
    ${!finished ? '<p class="subtle small">This page updates by itself. You can leave it and come back.</p>' : ''}
  </div>
  <div class="kpis" id="bkpis">${batchSummaryHtml(b, jobs)}</div>
  <section class="card">
    <div class="card-head"><h2>Sites</h2><span class="subtle small">Click a column to sort</span></div>
    <div class="table-scroll"><table class="sortable">
      <thead><tr><th class="num">#</th><th>Site</th><th>Status</th>${mods.includes('ai') ? '<th class="num">AI readiness</th>' : ''}${mods.includes('seo') ? '<th class="num">SEO</th>' : ''}<th class="num">To fix</th><th>Biggest issue</th><th></th></tr></thead>
      <tbody id="brows">${batchRowsHtml(b, jobs)}</tbody>
    </table></div>
  </section>
</main>
${
  finished
    ? ''
    : `<script>
(function(){
  var id=${JSON.stringify(b.id)};
  function tick(){fetch('/api/batches/'+id,{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){
    if(d.finished){location.reload();return}
    document.getElementById('brows').innerHTML=d.rows;document.getElementById('bkpis').innerHTML=d.kpis;
    document.getElementById('bfig').textContent=d.done+' of '+d.total+' sites audited'+(d.failed?', '+d.failed+' failed':'');
    document.getElementById('bbar').style.width=d.progress+'%';setTimeout(tick,3000);
  }).catch(function(){setTimeout(tick,5000)})}
  setTimeout(tick,2500);
})();
</script>`
}`,
    {
      logo,
      nav: 'bulk',
      header: {
        title,
        subtitle: `${esc(fmt(b.createdAt))} · ${mods.map((m) => MODULE_NAMES[m]).join(' + ')}${mods.includes('seo') && b.options.crawlLimit ? ` · up to ${b.options.crawlLimit} pages` : ''}`,
        actions: `${s.failed && finished ? `<form method="post" action="/batches/${esc(b.id)}/retry" style="display:contents"><button class="btn" type="submit">Retry ${s.failed} failed</button></form>` : ''}
          <a class="btn${s.done ? '' : ' disabled'}" href="/batches/${esc(b.id)}/results.csv">Download CSV</a>
          ${s.done ? `<a class="btn primary" href="/batches/${esc(b.id)}/reports.zip">Download all PDFs</a>` : ''}`,
      },
    },
  );
}

// ---------------------------------------------------------------- Progress

const STAGES: { re: RegExp; label: string; module?: ModuleId }[] = [
  { re: /Fetching https?:/, label: 'Loading the website' },
  { re: /Checking robots/, label: 'Reading robots.txt' },
  { re: /Rendering homepage/, label: 'Rendering the homepage in a browser' },
  { re: /Business type/, label: 'Identifying the business type' },
  { re: /Analysing/, label: 'Reviewing key pages' },
  { re: /Testing access/, label: 'Visiting as each AI crawler', module: 'ai' },
  { re: /Looking for sitemap/, label: 'Checking sitemap and llms.txt' },
  { re: /Crawling the site|Crawled \d+/, label: 'Crawling the site', module: 'seo' },
  { re: /page speed|PageSpeed/i, label: 'Measuring speed on mobile', module: 'seo' },
  { re: /Fetching search data/, label: 'Fetching search data', module: 'seo' },
  { re: /^\s*\d+s\s+Scoring$/, label: 'Scoring' },
  { re: /Scoring competitor 1/, label: 'Scoring competitor 1' },
  { re: /Scoring competitor 2/, label: 'Scoring competitor 2' },
  { re: /Building report|Writing PDF/, label: 'Building the client report' },
];

function stagesFor(job: Job) {
  const mods = job.modules ?? ['ai'];
  const n = job.competitors?.length ?? 0;
  return STAGES.filter((s) => !s.module || mods.includes(s.module))
    .filter((s) => !/search data/.test(s.label) || job.searchData)
    .filter((s) => !/competitor (\d)/.test(s.label) || Number(s.label.slice(-1)) <= n);
}

function stageIndex(job: Job) {
  const stages = stagesFor(job);
  let idx = -1;
  for (const line of job.log) {
    const i = stages.findIndex((s) => s.re.test(line));
    if (i > idx) idx = i;
  }
  return idx;
}

export function progressOf(job: Job): number {
  if (job.status === 'done') return 100;
  const stages = stagesFor(job);
  const analysed = job.log.filter((l) => l.includes('Analysing')).length;
  const crawled = Number([...job.log].reverse().find((l) => /Crawled \d+/.test(l))?.match(/Crawled (\d+)/)?.[1] ?? 0);
  const crawlShare = job.crawlLimit ? Math.min(1, crawled / job.crawlLimit) * 3 : 0;
  return Math.min(98, Math.round(((stageIndex(job) + 1 + Math.min(analysed, 7) * 0.5 + crawlShare) / (stages.length + 3.5 + (job.modules?.includes('seo') ? 3 : 0))) * 100));
}

export function stepsHtml(job: Job) {
  const stages = stagesFor(job);
  const idx = stageIndex(job);
  const pages = job.log.filter((l) => l.includes('Analysing')).length;
  const crawled = [...job.log].reverse().find((l) => /Crawled \d+/.test(l))?.match(/Crawled (\d+)/)?.[1];
  return stages
    .map((s, i) => {
      const state = i < idx ? 'done' : i === idx ? (job.status === 'running' ? 'active' : 'done') : '';
      const extra = /Reviewing key pages/.test(s.label) && pages ? ` <span class="subtle">(${pages})</span>` : /Crawling/.test(s.label) && crawled ? ` <span class="subtle">(${crawled} pages)</span>` : '';
      return `<li class="${state}"><span class="ic">${state === 'done' ? '✓' : ''}</span>${esc(s.label)}${extra}</li>`;
    })
    .join('');
}

export function progressPage(job: Job, position: number, logo?: string) {
  const host = hostOf(job.url);
  return layout(
    `Auditing ${host}`,
    `<main class="page" style="max-width:760px">
  <section class="card card-pad">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <strong id="msg">${position > 0 ? `Waiting in queue (position ${position})` : 'Audit in progress'}</strong>
      <span class="subtle small">${(job.modules ?? ['ai']).includes('seo') ? 'Usually 2 to 5 minutes' : 'Usually about a minute'}</span>
    </div>
    <div class="meter" style="height:8px;margin-bottom:16px"><span id="bar" class="strong" style="width:${progressOf(job)}%;transition:width .6s"></span></div>
    <ul class="steps" id="steps">${stepsHtml(job)}</ul>
    <details style="margin-top:10px"><summary class="subtle small" style="cursor:pointer">Technical log</summary><pre class="log" id="log">${esc(job.log.join('\n'))}</pre></details>
  </section>
</main>
<script>
(function(){
  var id=${JSON.stringify(job.id)};
  function tick(){
    fetch('/api/audits/'+id,{cache:'no-store'}).then(function(r){return r.json()}).then(function(j){
      if(j.status==='done'||j.status==='failed'){location.reload();return}
      document.getElementById('bar').style.width=j.progress+'%';
      document.getElementById('steps').innerHTML=j.steps;
      document.getElementById('msg').textContent=j.position>0?'Waiting in queue (position '+j.position+')':'Audit in progress';
      var l=document.getElementById('log');l.textContent=j.log.join('\\n');
      setTimeout(tick,2000);
    }).catch(function(){setTimeout(tick,4000)});
  }
  setTimeout(tick,1500);
})();
</script>`,
    { logo, nav: 'audit', current: { id: job.id, name: job.client ?? host }, header: { title: job.client ?? host, subtitle: `${esc(job.url)} · audit in progress` } },
  );
}

export function failedPage(job: Job, logo?: string) {
  const host = hostOf(job.url);
  return layout(
    'Audit failed',
    `<main class="page" style="max-width:760px">
  <section class="card card-pad">
    <div class="alert err"><strong>The audit could not finish.</strong> ${esc(job.error ?? 'Something went wrong.')}</div>
    <p class="muted">Common causes: the site is down, blocks automated visitors entirely, or took too long to respond.</p>
    <form method="post" action="/audits" style="margin-top:14px;display:flex;gap:8px">
      <input type="hidden" name="url" value="${esc(job.url)}"><input type="hidden" name="client" value="${esc(job.client ?? '')}"><input type="hidden" name="business_type" value="${esc(job.businessType ?? 'auto')}">
      <button class="btn primary" type="submit">Try again</button><a class="btn" href="/">Back to audits</a>
    </form>
    ${job.log.length ? `<details style="margin-top:14px"><summary class="subtle small" style="cursor:pointer">Technical log</summary><pre class="log">${esc(job.log.join('\n'))}</pre></details>` : ''}
  </section>
</main>`,
    { logo, nav: 'audit', current: { id: job.id, name: job.client ?? host }, header: { title: job.client ?? host, subtitle: `${esc(job.url)} · audit failed` } },
  );
}

// ---------------------------------------------------------------- SEO panels

const fmtNum = (n?: number) => (n === undefined || n === null ? '—' : n.toLocaleString('en-SG'));
const secs = (ms?: number) => (ms ? `${(ms / 1000).toFixed(1)}s` : '—');
const vital = (v: number | undefined, good: number, poor: number, f: (x: number) => string) =>
  v === undefined ? '<span class="subtle">—</span>' : `<span class="vital ${v <= good ? 'good' : v <= poor ? 'ok' : 'poor'}">${f(v)}</span>`;
const pathOnly = (u: string) => {
  try {
    const x = new URL(u);
    return decodeURI(x.pathname + x.search);
  } catch {
    return u;
  }
};

function crawlPanel(r: AuditResult) {
  const c = r.siteCrawl!;
  const withIssues = c.pages.filter((p) => p.issues.length);
  const label = (k: string) => (k === '200' ? 'OK' : k === 'Redirected' ? 'Redirected' : k === 'Error' ? 'No response' : `Error ${k}`);
  const speed = (r.speed ?? []).filter((x) => !x.error);
  const psi = speed.some((x) => x.source === 'pagespeed');
  const field = speed.some((x) => x.field);
  const rows = [...c.pages]
    .sort((a, b) => b.issues.length - a.issues.length || (a.depth ?? 99) - (b.depth ?? 99))
    .map(
      (p) => `<tr data-issues="${p.issues.length}" data-search="${esc((p.url + ' ' + p.title + ' ' + p.issues.join(' ')).toLowerCase())}">
      <td class="url-cell"><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(pathOnly(p.url))}</a><div class="subtle small ellip">${esc(p.title || '(no title)')}</div></td>
      <td>${p.status === 200 && !p.redirects ? '<span class="badge pass">200</span>' : p.status === 200 ? '<span class="badge warn">Redirect</span>' : `<span class="badge fail">${p.status || 'Error'}</span>`}</td>
      <td>${p.issues.map((i) => `<span class="issue">${esc(i)}</span>`).join(' ') || '<span class="subtle">—</span>'}</td>
      <td class="num">${p.words || '—'}</td>
      <td class="num">${p.depth ?? '<span class="subtle">—</span>'}</td>
      <td class="num">${p.inlinks}</td>
    </tr>`,
    )
    .join('');
  return `
  <div class="kpis">
    <div class="card kpi"><b>${c.pagesCrawled}</b><span>Pages crawled</span><small>${c.limitReached ? `limit of ${c.limit} reached` : 'whole site'}</small></div>
    <div class="card kpi"><b>${c.sitemapUrls}</b><span>URLs in sitemap</span><small>${c.sitemapUrls ? 'from your XML sitemap' : 'no sitemap found'}</small></div>
    <div class="card kpi"><b>${withIssues.length}</b><span>Pages with issues</span><small>of ${c.pagesCrawled}</small></div>
    <div class="card kpi status-kpi">${Object.entries(c.statusCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `<div class="sb"><span>${label(k)}</span><span class="sb-bar"><i class="${k === '200' ? 'ok' : k === 'Redirected' ? 'mid' : 'bad'}" style="width:${Math.max(3, (n / c.pagesCrawled) * 100)}%"></i></span><b>${n}</b></div>`)
      .join('')}</div>
  </div>
  ${
    speed.length
      ? `<div class="card" style="margin-bottom:16px">
    <div class="card-head"><h2>Speed on mobile</h2><span class="subtle small">${psi ? 'Google PageSpeed Insights' : 'Measured in our browser on a phone-sized screen (fast connection)'}</span></div>
    <div class="table-scroll"><table>
      <thead><tr><th>Page</th>${psi ? '<th class="num">Score</th>' : ''}<th class="num">Main content (LCP)</th><th class="num">Layout shift (CLS)</th>${field ? '<th class="num">Real users LCP / INP</th>' : ''}<th class="num">Page weight</th></tr></thead>
      <tbody>${speed
        .map(
          (x) => `<tr><td><strong>${esc(x.label)}</strong><div class="subtle small">${esc(pathOnly(x.url))}</div></td>
        ${psi ? `<td class="num">${x.performance !== undefined ? vital(100 - x.performance, 10, 50, () => String(x.performance)) : '—'}</td>` : ''}
        <td class="num">${vital(x.lab.lcpMs, 2500, 4000, secs)}</td><td class="num">${vital(x.lab.cls, 0.1, 0.25, (v) => v.toFixed(2))}</td>
        ${field ? `<td class="num">${x.field ? `${vital(x.field.lcpMs, 2500, 4000, secs)} / ${vital(x.field.inpMs, 200, 500, (v) => `${Math.round(v)}ms`)}` : '<span class="subtle">not enough data</span>'}</td>` : ''}
        <td class="num">${x.lab.bytes ? `${(x.lab.bytes / 1e6).toFixed(1)} MB` : '—'}</td></tr>`,
        )
        .join('')}</tbody>
    </table></div>
  </div>`
      : ''
  }
  <div class="card">
    <div class="toolbar">
      <label class="check" style="margin:0"><input type="checkbox" id="onlyissues" checked> Only pages with issues</label>
      <input id="crawlq" type="search" placeholder="Filter by URL, title or issue" style="max-width:280px;height:32px">
      <span class="subtle small" id="crawlcount"></span>
    </div>
    <div class="table-scroll"><table class="crawl-table sortable">
      <thead><tr><th>Page</th><th>Status</th><th>Issues</th><th class="num">Words</th><th class="num">Clicks deep</th><th class="num">Links in</th></tr></thead>
      <tbody id="crawlrows">${rows}</tbody>
    </table></div>
  </div>`;
}

function searchPanel(r: AuditResult) {
  const d = r.search;
  if (!d) return `<div class="card card-pad"><p class="muted">${esc(r.searchNote ?? 'No search data.')}</p></div>`;
  const dbLabel = SEARCH_DBS.find((x) => x.id === d.db)?.label ?? d.db.toUpperCase();
  const hasTraffic = d.trafficTrend.some((t) => t.traffic > 0);
  const maxT = Math.max(1, ...d.trafficTrend.map((t) => t.traffic));
  const table = (head: string, body: string) => `<div class="table-scroll"><table class="compact sortable"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  return `
  <div class="kpis">
    <div class="card kpi"><b>${fmtNum(d.authorityScore)}</b><span>Authority score</span><small>Semrush, 0 to 100</small></div>
    <div class="card kpi"><b>${fmtNum(d.backlinks)}</b><span>Backlinks</span><small>links from other sites</small></div>
    <div class="card kpi"><b>${d.topKeywords.filter((k) => (k.position ?? 99) <= 10).length}</b><span>Top-10 rankings</span><small>among top keywords</small></div>
    <div class="card kpi"><b>${hasTraffic ? fmtNum(d.trafficTrend[d.trafficTrend.length - 1].traffic) : '—'}</b><span>Est. organic visits / month</span><small>${hasTraffic ? 'latest month' : 'no estimate for this market'}</small></div>
  </div>
  ${hasTraffic ? `<div class="card card-pad" style="margin-bottom:16px"><h2 style="margin-bottom:10px">Organic traffic trend</h2><div class="trend">${d.trafficTrend.map((t) => `<div class="tb" title="${t.month}: ${fmtNum(t.traffic)}"><i style="height:${Math.max(2, (t.traffic / maxT) * 100)}%"></i><span>${t.month.slice(5)}</span></div>`).join('')}</div></div>` : ''}
  <div class="grid2">
    <div class="card"><div class="card-head"><h2>Keywords ${esc(r.clientName)} ranks for</h2></div>
      ${d.topKeywords.length ? table('<th>Keyword</th><th class="num">Position</th><th class="num">Searches/mo</th>', d.topKeywords.map((k) => `<tr><td>${esc(k.phrase)}${k.url ? `<div class="subtle small">${esc(k.url.replace(/^https?:\/\//, ''))}</div>` : ''}</td><td class="num">${k.position ?? '—'}</td><td class="num">${fmtNum(k.volume)}</td></tr>`).join('')) : '<div class="empty">No ranking keywords in this database.</div>'}
    </div>
    <div class="card"><div class="card-head"><h2>Organic competitors</h2></div>
      ${d.competitors.length ? table('<th>Site</th><th class="num">Shared keywords</th>', d.competitors.map((c) => `<tr><td><a href="https://${esc(c.domain)}" target="_blank" rel="noopener">${esc(c.domain)}</a></td><td class="num">${fmtNum(c.commonKeywords)}</td></tr>`).join('')) : '<div class="empty">No competitors identified.</div>'}
    </div>
  </div>
  ${d.keywordIdeas.length ? `<div class="card" style="margin-top:16px"><div class="card-head"><h2>Keyword opportunities</h2><span class="subtle small">related to ${esc(d.seeds.map((x) => `"${x}"`).join(' and '))}</span></div>
    ${table('<th>Keyword</th><th class="num">Searches/mo</th><th class="num">Difficulty</th><th class="num">CPC (USD)</th>', d.keywordIdeas.map((k) => `<tr><td>${esc(k.phrase)}</td><td class="num">${fmtNum(k.volume)}</td><td class="num">${typeof k.difficulty === 'number' ? `<span class="vital ${k.difficulty < 30 ? 'good' : k.difficulty < 60 ? 'ok' : 'poor'}">${k.difficulty}</span>` : '—'}</td><td class="num">${typeof k.cpc === 'number' ? k.cpc.toFixed(2) : '—'}</td></tr>`).join(''))}</div>` : ''}
  ${d.topBacklinks.length ? `<div class="card" style="margin-top:16px"><div class="card-head"><h2>Strongest backlinks</h2></div>
    ${table('<th>Linking page</th><th>Anchor text</th><th class="num">Authority</th>', d.topBacklinks.map((b) => `<tr><td><a href="${esc(b.sourceUrl)}" target="_blank" rel="noopener">${esc(b.sourceTitle || b.sourceUrl)}</a><div class="subtle small">${esc(new URL(b.sourceUrl).host)}</div></td><td class="muted">${esc(b.anchor || '—')}</td><td class="num">${b.authority ?? '—'}</td></tr>`).join(''))}</div>` : ''}
  <p class="subtle small" style="margin-top:12px">Semrush estimates for the ${esc(dbLabel)} database, for ${esc(d.domain)}, via Apify${d.costUsd ? ` (cost US$${d.costUsd.toFixed(2)})` : ''}. Modelled estimates, not the client's real Google data, and not part of the score.${d.notes.length ? ' ' + esc(d.notes.join(' ')) : ''}</p>`;
}

// ---------------------------------------------------------------- Fix guides and content gaps

function guideHtml(g: Guide | undefined, compact = false) {
  if (!g) return '';
  return `<div class="guide${compact ? ' compact' : ''}">
    ${compact ? '' : `<div class="guide-what"><h4>What this is</h4><p>${esc(g.what)}</p></div>`}
    ${g.steps.length ? `<div><h4>How to fix it</h4><ol class="howsteps">${g.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>` : ''}
    ${
      g.snippet
        ? `<div class="snippet"><div class="snippet-h"><span>${esc(g.snippet.label)}</span><button type="button" class="btn sm copy">Copy</button></div><pre><code>${esc(g.snippet.code)}</code></pre>${g.snippet.note ? `<div class="snippet-n">${esc(g.snippet.note)}</div>` : ''}</div>`
        : ''
    }
  </div>`;
}

function gapsPanel(cg: ContentGaps, r: AuditResult) {
  const LABEL = { covered: ['Covered', 'pass'], hidden: ['Hidden from AI', 'warn'], missing: ['Missing', 'fail'] } as const;
  const order = { missing: 0, hidden: 1, covered: 2 } as const;
  const n = (st: keyof typeof LABEL) => cg.topics.filter((t) => t.status === st).length;
  return `<div class="kpis three">
    <div class="card kpi"><b>${n('missing')}</b><span>Topics missing</span><small>not found on any page</small></div>
    <div class="card kpi"><b>${n('hidden')}</b><span>Hidden from AI</span><small>only shown after JavaScript</small></div>
    <div class="card kpi"><b>${n('covered')}</b><span>Covered</span><small>readable by AI and search engines</small></div>
  </div>
  <div class="card">
    <div class="card-head"><h2>Topics customers ask about</h2><span class="subtle small">${esc(r.business.label)} · ${cg.pagesChecked} pages checked</span></div>
    <div class="table-scroll"><table>
      <thead><tr><th>Topic</th><th>Status</th><th>Found on / what to add</th></tr></thead>
      <tbody>${[...cg.topics]
        .sort((a, b) => order[a.status] - order[b.status])
        .map(
          (t) => `<tr><td><strong>${esc(t.label)}</strong><div class="subtle small">${esc(t.why)}</div></td><td>${badge([LABEL[t.status][0], LABEL[t.status][1]])}</td><td class="small">${
            t.status === 'covered' ? `<span class="muted">${esc(t.pages.join(', '))}</span>` : `${esc(t.suggestion)}${t.pages.length ? `<div class="subtle">Found on: ${esc(t.pages.join(', '))}</div>` : ''}`
          }</td></tr>`,
        )
        .join('')}</tbody>
    </table></div>
  </div>
  ${
    cg.keywordGaps.length
      ? `<div class="card" style="margin-top:16px"><div class="card-head"><h2>Searches with no matching page</h2><span class="badge warn">Review before sharing</span></div>
    <div class="table-scroll"><table class="compact"><thead><tr><th>Search</th><th class="num">Searches/mo</th><th class="num">Difficulty</th></tr></thead>
    <tbody>${cg.keywordGaps.map((k) => `<tr><td>${esc(k.phrase)}</td><td class="num">${k.volume ?? '—'}</td><td class="num">${k.difficulty ?? '—'}</td></tr>`).join('')}</tbody></table></div>
    <p class="subtle small" style="padding:10px 16px">No page title or heading targets these phrases. They come from keyword ideas related to "${esc((r.search?.seeds ?? []).join('" and "'))}", so some may not fit the business (for example cooked-food or competitor-brand searches). Pick the relevant ones; this list is not included in the client report.</p></div>`
      : ''
  }`;
}

// ---------------------------------------------------------------- Affected URLs

const SEV: Record<IssueGroup['severity'], string> = { fail: 'fail', warn: 'warn', info: 'info' };

function urlsPanel(groups: IssueGroup[], multi: boolean) {
  const sorted = [...groups].sort((a, b) => ['fail', 'warn', 'info'].indexOf(a.severity) - ['fail', 'warn', 'info'].indexOf(b.severity) || b.urls.length - a.urls.length);
  const nav = sorted
    .map(
      (g, i) => `<button type="button" class="issue-item${i === 0 ? ' on' : ''}" data-group="${esc(g.id)}">
      <span class="sev ${SEV[g.severity]}"></span><span class="il">${esc(g.label)}${multi ? `<small>${g.module === 'ai' ? 'AI visibility' : 'SEO'}</small>` : ''}</span><span class="ic">${g.urls.length}</span>
    </button>`,
    )
    .join('');
  const bodies = sorted
    .map(
      (g, i) => `<div class="issue-body" data-group="${esc(g.id)}"${i === 0 ? '' : ' hidden'}>
      <div class="issue-head">
        <div><h2>${esc(g.label)} <span class="subtle">${g.urls.length}</span></h2><p class="muted small">${esc(g.description)}</p></div>
        <div class="actions"><input type="search" class="issue-q" placeholder="Filter URLs" style="width:200px;height:32px"><button type="button" class="btn sm csv">Download CSV</button></div>
      </div>
      <div class="table-scroll"><table class="compact sortable">
        <thead><tr><th style="width:34px">#</th><th>URL</th>${g.urls.some((u) => u.detail) ? `<th>${esc(g.detailLabel ?? 'Detail')}</th>` : ''}</tr></thead>
        <tbody>${g.urls
          .map(
            (u, k) => `<tr data-url="${esc(u.url.toLowerCase())}"><td class="subtle">${k + 1}</td><td class="url-cell"><a href="${esc(u.url)}" target="_blank" rel="noopener">${esc(pathOnly(u.url))}</a> <span class="ext">↗</span></td>${g.urls.some((x) => x.detail) ? `<td class="muted small">${esc(u.detail ?? '')}</td>` : ''}</tr>`,
          )
          .join('')}</tbody>
      </table></div>
    </div>`,
    )
    .join('');
  return `<div class="urls-layout"><nav class="card issue-nav" aria-label="Issues">${nav}</nav><div class="card issue-main">${bodies}</div></div>`;
}

/** "View 12 URLs" link for a check, when the crawl has a URL list for it. */
function urlsLink(groups: IssueGroup[], checkId: string) {
  const gs = groups.filter((g) => g.checkId === checkId);
  const n = new Set(gs.flatMap((g) => g.urls.map((u) => u.url))).size;
  return n ? `<a href="#urls" class="urls-link" data-group="${esc(gs.sort((a, b) => b.urls.length - a.urls.length)[0].id)}">View ${n} affected URL${n === 1 ? '' : 's'} →</a>` : '';
}

// ---------------------------------------------------------------- Competitors

function compareCard(r: AuditResult) {
  const comps = r.competitors ?? [];
  if (!comps.length) return '';
  const mods = r.scorecards.map((s) => s.module);
  const cell = (score?: number, best?: boolean) =>
    score === undefined ? '<span class="subtle">—</span>' : `<div class="score-cell"><span class="score-num">${score}</span><div class="meter"><span class="${band(score)}" style="width:${score}%"></span></div>${best ? '<span class="lead-tag">Highest</span>' : ''}</div>`;
  const rows = [
    { name: r.clientName, host: hostOf(r.finalUrl), you: true, error: undefined as string | undefined, cards: r.scorecards.map((s) => ({ module: s.module, overall: s.overall, categories: s.categories.map((c) => ({ id: c.id, name: c.name, score: c.score })) })) },
    ...comps.map((c) => ({ name: c.name, host: c.host.replace(/^www\./, ''), you: false, error: c.error, cards: c.scorecards })),
  ];
  const best = (m: string) => Math.max(...rows.map((x) => x.cards.find((c) => c.module === m)?.overall ?? -1));
  const cats = r.scorecards.flatMap((s) => s.categories.map((c) => ({ module: s.module, id: c.id, name: c.name })));
  const catBest = (id: string) => Math.max(...rows.map((x) => x.cards.flatMap((c) => c.categories).find((k) => k.id === id)?.score ?? -1));
  return `<section class="card compare-card">
    <div class="card-head"><h2>How ${esc(r.clientName)} compares</h2><span class="subtle small">Same audits and business type${mods.includes('seo') ? '; competitor SEO is based on a crawl of up to 50 pages' : ''}</span></div>
    <div class="table-scroll"><table>
      <thead><tr><th>Site</th>${mods.map((m) => `<th>${m === 'ai' ? 'AI readiness' : 'SEO'}</th>`).join('')}</tr></thead>
      <tbody>${rows
        .map(
          (x) => `<tr class="${x.you ? 'you' : ''}"><td><strong>${esc(x.name)}</strong>${x.you ? ' <span class="badge mod">Client</span>' : ''}<div class="subtle small">${esc(x.host)}</div></td>${
            x.error
              ? `<td colspan="${mods.length}" class="muted small">Could not be scored: ${esc(x.error.slice(0, 120))}</td>`
              : mods.map((m) => { const v = x.cards.find((c) => c.module === m)?.overall; return `<td>${cell(v, v === best(m) && rows.length > 1)}</td>`; }).join('')
          }</tr>`,
        )
        .join('')}</tbody>
    </table></div>
    <details class="cat-compare"><summary>Compare by category</summary>
      <div class="table-scroll"><table class="compact">
        <thead><tr><th>Category</th>${rows.map((x) => `<th class="num">${esc(x.name)}</th>`).join('')}</tr></thead>
        <tbody>${cats
          .map(
            (c) => `<tr><td>${esc(c.name)}${mods.length > 1 ? ` <span class="subtle small">${c.module === 'ai' ? 'AI' : 'SEO'}</span>` : ''}</td>${rows
              .map((x) => {
                const v = x.cards.flatMap((k) => k.categories).find((k) => k.id === c.id)?.score;
                return `<td class="num">${v === undefined ? '<span class="subtle">—</span>' : `<span class="${v === catBest(c.id) ? 'lead' : ''}">${v}</span>`}</td>`;
              })
              .join('')}</tr>`,
          )
          .join('')}</tbody>
      </table></div>
    </details>
  </section>`;
}

// ---------------------------------------------------------------- Result

const STATUS: Record<Status, [string, string]> = { pass: ['Good', 'pass'], warn: ['Improve', 'warn'], fail: ['Fix', 'fail'], info: ['Note', 'info'] };
const ROBOTS: Record<BotResult['robots'], [string, string]> = { allowed: ['Allowed', 'pass'], partial: ['Partly blocked', 'warn'], blocked: ['Blocked', 'fail'], unknown: ['Unreadable', 'warn'] };
const LIVE: Record<BotResult['live'], [string, string]> = { ok: ['Got through', 'pass'], blocked: ['Blocked', 'fail'], challenged: ['Challenged', 'fail'], error: ['No response', 'warn'], 'not-tested': ['Rules only', 'info'] };
const PURPOSE: Record<BotResult['purpose'], string> = { search: 'Search index', user: 'Live browsing', training: 'Model training' };

const badge = ([label, cls]: [string, string]) => `<span class="badge ${cls}">${esc(label)}</span>`;

function impact(c: Check, r: AuditResult): [string, string] {
  const v = impactIn(c, r);
  return v >= 4 ? ['High impact', 'fail'] : v >= 1.5 ? ['Medium impact', 'warn'] : ['Low impact', 'info'];
}

/** Hidden fields so Re-run repeats the same audit options. */
function rerunFields(job: Job, opts: { businessType?: boolean } = {}) {
  const mods = job.modules ?? ['ai'];
  return [
    `<input type="hidden" name="url" value="${esc(job.url)}">`,
    `<input type="hidden" name="client" value="${esc(job.client ?? '')}">`,
    opts.businessType === false ? '' : `<input type="hidden" name="business_type" value="${esc(job.businessType ?? 'auto')}">`,
    ...mods.map((m) => `<input type="hidden" name="audits" value="${m}">`),
    job.crawlLimit ? `<input type="hidden" name="pages" value="${job.crawlLimit}">` : '',
    job.searchData ? '<input type="hidden" name="search" value="on">' : '',
    job.searchDb ? `<input type="hidden" name="db" value="${esc(job.searchDb)}">` : '',
    ...(job.competitors ?? []).map((c) => `<input type="hidden" name="competitor" value="${esc(c)}">`),
  ].join('');
}

export type View = ModuleId | 'all';

export function resultPage(job: Job, input: AuditResult, logo?: string, view: View = 'all') {
  const full = normalizeResult(input);
  const r = viewResult(full, view);
  const groups = r.issueGroups ?? [];
  const q = view === 'all' ? '' : `?view=${view}`;
  const hasAI = r.modules.includes('ai');
  const hasSEO = r.modules.includes('seo');
  const multi = r.scorecards.length > 1;
  const all = r.scorecards.flatMap((sc) => sc.categories.flatMap((c) => c.checks.map((k) => ({ ...k, module: sc.module, catName: c.name }))));
  const count = (s: Status) => all.filter((c) => c.status === s).length;
  const catName = (id: string) => r.scorecards.flatMap((sc) => sc.categories).find((c) => c.id === id)?.name ?? '';
  const answerBots = r.bots.filter((b) => b.purpose !== 'training');

  const sevOf = (c: Check) => impact(c, r)[1] as 'fail' | 'warn' | 'info';
  const priorities = r.priorities
    .map(
      (c, i) => `<button type="button" class="alert-row ${sevOf(c)}" data-prio="${i}" aria-haspopup="dialog">
      <span class="rank">${i + 1}</span>
      <div style="min-width:0">
        <div class="ar-top">${c.alsoAffects ? '<span class="badge both">SEO + AI visibility</span>' : multi ? `<span class="badge accent">${MODULE_NAMES[c.module ?? 'ai']}</span>` : ''}${c.effort ? `<span class="badge outline">${esc(c.effort)}</span>` : ''}<span class="subtle small">${esc(catName(c.category))}</span></div>
        <div class="ar-name" title="${esc(c.title)}">${esc(c.title)}</div>
        <div class="ar-detail">${esc(c.finding)}</div>
      </div>
      <span class="ar-tag ${sevOf(c)}">${esc(impact(c, r)[0])}</span>
    </button>
    <template id="prio-${i}">
      <div class="drawer-meta">${badge(impact(c, r))} ${c.effort ? `<span class="badge outline">${esc(c.effort)}</span>` : ''} ${c.alsoAffects ? '<span class="badge both">SEO + AI visibility</span>' : ''} <span class="subtle small">${esc(catName(c.category))}</span></div>
      ${r.guides?.[c.id] ? `<div><h4>What this is</h4><p class="muted">${esc(r.guides[c.id].what)}</p></div>` : ''}
      <div><h4>What we found</h4><p>${esc(c.finding)}</p>${urlsLink(groups, c.id)}</div>
      ${c.why ? `<div><h4>Why it matters</h4><p class="muted">${esc(c.why)}</p></div>` : ''}
      <div class="fixbox"><h4>What to do</h4><p>${esc(c.fix)}</p></div>
      ${r.guides?.[c.id] ? guideHtml(r.guides[c.id], true) : ''}
    </template>`,
    )
    .join('');

  const checks = all
    .map(
      (c) => `<div class="check" data-status="${c.status}" data-cat="${c.category}" data-module="${c.module}">
      <div>${badge(STATUS[c.status])}</div>
      <div>
        <h3>${esc(c.title)}<span class="cat-label">${multi ? `${MODULE_NAMES[c.module]} · ` : ''}${esc(c.catName)}</span></h3>
        <p>${esc(c.finding)}</p>
        ${c.fix && c.status !== 'pass' ? `<div class="fixline"><b>Fix:</b> ${esc(c.fix)}</div>` : ''}
        ${c.status === 'pass' ? '' : urlsLink(groups, c.id)}
        ${c.status !== 'pass' && r.guides?.[c.id] ? `<details class="howto"><summary>How to fix this</summary>${guideHtml(r.guides[c.id])}</details>` : ''}
        ${c.evidence?.length ? `<details><summary>Evidence (${c.evidence.length})</summary><ul>${c.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></details>` : ''}
      </div>
    </div>`,
    )
    .join('');

  const companies = [...new Set(r.bots.map((b) => b.company))];
  const botRows = companies
    .map((co) =>
      r.bots
        .filter((b) => b.company === co)
        .map(
          (b, i, arr) => `<tr>
          ${i === 0 ? `<td rowspan="${arr.length}" style="font-weight:600;vertical-align:top;border-right:1px solid var(--border)">${esc(co)}</td>` : ''}
          <td><code>${esc(b.token)}</code><div class="subtle small">${esc(b.product)}</div></td>
          <td class="muted">${PURPOSE[b.purpose]}</td>
          <td>${badge(ROBOTS[b.robots])}</td>
          <td>${badge(LIVE[b.live])}${b.liveDetail && b.live !== 'ok' ? `<div class="subtle small">${esc(b.liveDetail)}</div>` : ''}</td>
        </tr>`,
        )
        .join(''),
    )
    .join('');

  const ratioOf = (p: (typeof r.pages)[number]) => (p.renderedWords >= 0 ? Math.min(100, Math.round((p.rawWords / Math.max(1, p.renderedWords)) * 100)) : 101);
  const worst = [...r.pages].filter((p) => p.compare && (ratioOf(p) < 70 || p.compare.conflicts.length)).sort((x, y) => ratioOf(x) - ratioOf(y))[0];
  const pageRows = r.pages
    .map((p) => {
      const ok = p.renderedWords >= 0;
      const ratio = ratioOf(p);
      const cmp = p.compare;
      const notes = [
        cmp?.conflicts.length ? `${cmp.conflicts.map((c) => c.label).join(', ')} differ` : '',
        p.widgets.length ? `Uses ${p.widgets.join(', ')}` : '',
        p.hiddenFacts.length ? `Hidden from AI: ${p.hiddenFacts.join(', ')}` : '',
      ].filter(Boolean);
      const body = !cmp
        ? `<p class="muted small" style="padding:4px 0 16px">${ok ? 'This page was behind a bot challenge when we visited, so the two versions could not be compared.' : 'This page could not be loaded in a browser, so the two versions could not be compared.'}</p>`
        : `${cmp.incomplete ? `<div class="alert note">Some content did not load in our browser (${esc(cmp.incomplete.join(', '))}), so the visitor view below may be incomplete.</div>` : ''}${cmp.conflicts
            .map(
              (c) => `<div class="alert warn-alert"><strong>${esc(c.label)} differ.</strong> AI sees ${c.ai.map((v) => `<mark class="ai">${esc(v)}</mark>`).join(' ')}, but visitors see ${c.visitors.map((v) => `<mark class="vis">${esc(v)}</mark>`).join(' ')}.</div>`,
            )
            .join('')}
          <div class="compare">
            <div class="side">
              <div class="side-head"><h4>What AI crawlers see</h4><span class="subtle small">${cmp.aiWords} words</span></div>
              <p class="side-note">The text in the HTML your server sends. Most AI crawlers stop here.</p>
              <div class="excerpt">${esc(cmp.aiExcerpt)}${cmp.aiExcerpt.length >= 900 ? '…' : ''}</div>
            </div>
            <div class="side vis">
              <div class="side-head"><h4>Only visitors see</h4><span class="subtle small">${cmp.visitorOnlyWords} words in ${cmp.visitorOnlyCount} ${cmp.visitorOnlyCount === 1 ? 'block' : 'blocks'}</span></div>
              <p class="side-note">Added by JavaScript after the page loads. Invisible to most AI crawlers.</p>
              ${
                cmp.visitorOnly.length
                  ? `<ul class="blocks">${cmp.visitorOnly.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>${cmp.visitorOnlyCount > cmp.visitorOnly.length ? `<p class="subtle small" style="margin-top:6px">+ ${cmp.visitorOnlyCount - cmp.visitorOnly.length} more</p>` : ''}`
                  : '<p class="good-note">Nothing significant. AI crawlers receive the same content visitors see.</p>'
              }
            </div>
          </div>`;
      let shownPath = new URL(p.url).pathname;
      try { shownPath = decodeURI(shownPath); } catch {}
      return `<details class="pg"${p === worst ? ' open' : ''}>
        <summary>
          <div class="pg-name"><strong>${esc(p.label)}</strong><a class="subtle small" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(shownPath)}</a></div>
          <div class="pg-ratio">${ok ? scoreCell(ratio).replace('<span class="score-num">' + ratio + '</span>', `<span class="score-num" style="width:40px">${ratio}%</span>`) : '<span class="subtle">n/a</span>'}<span class="subtle small hide-sm">${p.rawWords} of ${ok ? p.renderedWords : '?'} words</span></div>
          <div class="pg-notes muted small">${notes.length ? esc(notes.join('. ')) : ''}</div>
          <span class="chev" aria-hidden="true">›</span>
        </summary>
        <div class="pg-body">${body}</div>
      </details>`;
    })
    .join('');

  const b = r.business ?? { id: 'auto', label: 'Not recorded', detected: true, confidence: 'low', reason: 'this audit was run before business types were added', query: '' };
  return layout(
    r.clientName,
    `<main class="page">
  ${
    r.priorities.length
      ? `<div class="headline">
    <div>
      <div class="h-label">Needs action</div>
      <div class="h-fig">${count('fail')} ${count('fail') === 1 ? 'issue' : 'issues'} to fix, ${count('warn')} to improve</div>
      <p>Biggest win: ${esc(r.priorities[0].title.charAt(0).toLowerCase() + r.priorities[0].title.slice(1))}. ${esc(r.priorities[0].fix ?? '')}</p>
    </div>
    <a href="#priorities" data-open-tab="priorities">→ review priorities</a>
  </div>`
      : ''
  }

  ${r.scorecards
    .map((sc) => {
      const cs = sc.categories.flatMap((c) => c.checks);
      const n = (st: Status) => cs.filter((c) => c.status === st).length;
      return `<section class="sc-group">
    ${multi ? `<h2>${esc(sc.name)}</h2>` : ''}
    <div class="cat-tiles">
      <div class="kpi edge ${band(sc.overall)}" title="${sc.module === 'seo' ? 'How well search engines can crawl, index and rank the site, out of 100.' : 'How easily AI assistants can find, read and understand the site, out of 100.'}">
        <span class="k-label">${sc.module === 'seo' ? 'SEO score' : 'AI readiness'}</span>
        <b style="font-size:24px">${sc.overall}<span class="subtle" style="font-size:13px;font-weight:500"> / 100</span></b>
        <small>${esc(sc.grade)} · ${n('fail')} to fix · ${n('warn')} to improve</small>
        <div class="meter"><span class="${band(sc.overall)}" style="width:${sc.overall}%"></span></div>
      </div>
      ${sc.categories
        .map(
          (c) => `<button class="kpi" type="button" data-goto-cat="${c.id}" title="${esc(c.blurb)} Click to see its checks.">
          <span class="k-label">${esc(c.name)}</span>
          <b>${c.score}</b>
          <small>${((k) => `${k} ${k === 1 ? 'issue' : 'issues'}`)(c.checks.filter((k) => k.status === 'fail' || k.status === 'warn').length)} · ${c.weight}% of score</small>
          <div class="meter"><span class="${band(c.score)}" style="width:${c.score}%"></span></div>
        </button>`,
        )
        .join('')}
    </div>
  </section>`;
    })
    .join('')}

  ${compareCard(r)}

  <section class="card biz">
    <div>
      <strong>Assessed as: ${esc(b.label)}</strong>
      <span class="muted small">${b.detected ? `Detected automatically (${esc(b.confidence)} confidence): ${esc(b.reason)}.` : 'Chosen when the audit was started.'}</span>
    </div>
    <form method="post" action="/audits">
      ${rerunFields(job, { businessType: false })}
      <label for="rt" class="small muted" style="margin:0;font-weight:500">Wrong type?</label>
      ${businessSelect('business_type', b.id).replace('id="business_type"', 'id="rt"')}
      <button class="btn sm" type="submit">Re-run as this type</button>
    </form>
  </section>

  <p class="muted" style="margin-bottom:16px;max-width:860px">${esc(r.summary)}</p>

  <div class="tabs" role="tablist">
    <button class="tab" role="tab" data-tab="priorities">Priorities<span class="count">${r.priorities.length}</span></button>
    <button class="tab" role="tab" data-tab="checks">All checks<span class="count">${all.length}</span></button>
    ${r.contentGaps ? `<button class="tab" role="tab" data-tab="gaps">Content gaps<span class="count">${r.contentGaps.topics.filter((t) => t.status !== 'covered').length}</span></button>` : ''}
    ${groups.length ? `<button class="tab" role="tab" data-tab="urls">Affected URLs<span class="count">${groups.length}</span></button>` : ''}
    ${hasSEO && r.siteCrawl ? `<button class="tab" role="tab" data-tab="crawl">Site crawl<span class="count">${r.siteCrawl.pagesCrawled}</span></button>` : ''}
    ${hasSEO && (r.search || r.searchNote) ? `<button class="tab" role="tab" data-tab="search">Search data</button>` : ''}
    ${hasAI ? `<button class="tab" role="tab" data-tab="crawlers">AI crawlers<span class="count">${answerBots.filter((x) => x.robots === 'allowed' && x.live !== 'blocked' && x.live !== 'challenged').length}/${answerBots.length}</span></button>
    <button class="tab" role="tab" data-tab="pages">AI vs visitors<span class="count">${r.pages.length}</span></button>` : ''}
  </div>

  <section class="panel" data-panel="priorities">
    ${priorities ? `<div class="alert-list">${priorities}</div>` : '<div class="card empty">Nothing significant to fix.</div>'}
  </section>

  <section class="panel card" data-panel="checks" hidden>
    <div class="toolbar">
      <div class="seg" role="group" aria-label="Filter by status">
        <button type="button" data-status="all" aria-pressed="true">All</button>
        <button type="button" data-status="fail" aria-pressed="false">Fix ${count('fail')}</button>
        <button type="button" data-status="warn" aria-pressed="false">Improve ${count('warn')}</button>
        <button type="button" data-status="pass" aria-pressed="false">Good ${count('pass')}</button>
      </div>
      <select id="catf" aria-label="Filter by category"><option value="all">All categories</option>${r.scorecards.map((sc) => `${multi ? `<optgroup label="${sc.name}">` : ''}${sc.categories.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}${multi ? '</optgroup>' : ''}`).join('')}</select>
    </div>
    <div id="checklist">${checks}</div>
    <div class="empty" id="nochecks" hidden>No checks match these filters.</div>
  </section>

  ${hasAI ? `<section class="panel card" data-panel="crawlers" hidden>
    <div class="card-head"><p class="muted small" style="max-width:760px">We checked whether <code>robots.txt</code> permits each crawler, then visited the homepage pretending to be it. Search and live-browsing crawlers decide whether AI can cite the site. "Rules only" crawlers never visit; they exist only as robots.txt settings.</p></div>
    <div class="table-scroll"><table>
      <thead><tr><th>Company</th><th>Crawler</th><th>Used for</th><th>robots.txt</th><th>Live test</th></tr></thead>
      <tbody>${botRows}</tbody>
    </table></div>
  </section>

  <section class="panel card" data-panel="pages" hidden>
    <div class="card-head"><p class="muted small">We read each page twice: as the raw HTML most AI crawlers receive, and in a full browser like a visitor. Open a page to compare the two.</p></div>
    <div class="pg-head hide-sm"><span>Page</span><span>AI can read</span><span>Notes</span><span></span></div>
    ${pageRows}
  </section>` : ''}
  ${r.contentGaps ? `<section class="panel" data-panel="gaps" hidden>${gapsPanel(r.contentGaps, r)}</section>` : ''}
  ${groups.length ? `<section class="panel" data-panel="urls" hidden>${urlsPanel(groups, multi)}</section>` : ''}
  ${hasSEO && r.siteCrawl ? `<section class="panel" data-panel="crawl" hidden>${crawlPanel(r)}</section>` : ''}
  ${hasSEO && (r.search || r.searchNote) ? `<section class="panel" data-panel="search" hidden>${searchPanel(r)}</section>` : ''}
</main>
<div class="drawer-scrim" id="dscrim" hidden></div>
<aside class="drawer" id="drawer" role="dialog" aria-modal="true" aria-labelledby="dtitle" hidden>
  <div class="drawer-head"><div><div class="subtle small" id="dnum"></div><h2 id="dtitle"></h2></div><button class="drawer-close" type="button" id="dclose" aria-label="Close">×</button></div>
  <div class="drawer-body" id="dbody"></div>
</aside>
<script>
(function(){
  var tabs=[].slice.call(document.querySelectorAll('.tab')),panels=[].slice.call(document.querySelectorAll('.panel'));
  function show(name){
    tabs.forEach(function(t){t.setAttribute('aria-selected',t.dataset.tab===name)});
    panels.forEach(function(p){p.hidden=p.dataset.panel!==name});
    history.replaceState(null,'','#'+name);
  }
  tabs.forEach(function(t){t.addEventListener('click',function(){show(t.dataset.tab)})});
  var start=(location.hash||'').slice(1);show(tabs.some(function(t){return t.dataset.tab===start})?start:'priorities');

  var st='all',cat=document.getElementById('catf');
  function filter(){
    var n=0;document.querySelectorAll('#checklist .check').forEach(function(c){var m=(st==='all'||c.dataset.status===st)&&(cat.value==='all'||c.dataset.cat===cat.value);c.hidden=!m;if(m)n++});
    document.getElementById('nochecks').hidden=n>0;
  }
  document.querySelectorAll('.seg button').forEach(function(b){b.addEventListener('click',function(){st=b.dataset.status;document.querySelectorAll('.seg button').forEach(function(x){x.setAttribute('aria-pressed',x===b)});filter()})});
  cat.addEventListener('change',filter);
  // Copy code snippets
  document.addEventListener('click',function(e){
    var b=e.target.closest('.snippet .copy');
    if(b){e.preventDefault();var code=b.closest('.snippet').querySelector('code').textContent;
      (navigator.clipboard?navigator.clipboard.writeText(code):Promise.reject()).then(function(){b.textContent='Copied'},function(){b.textContent='Select and copy'});setTimeout(function(){b.textContent='Copy'},1800);return}
    var u=e.target.closest('.urls-link');
    if(u){e.preventDefault();closeDrawer();pickGroup(u.dataset.group);show('urls');document.querySelector('.tabs').scrollIntoView({behavior:'smooth'});return}
    var t=e.target.closest('[data-open-tab]');
    if(t){e.preventDefault();show(t.dataset.openTab);document.querySelector('.tabs').scrollIntoView({behavior:'smooth'})}
  });
  // Priority drawer
  var drawer=document.getElementById('drawer'),dscrim=document.getElementById('dscrim'),lastFocus=null;
  function openDrawer(i){
    var row=document.querySelector('[data-prio="'+i+'"]'),tpl=document.getElementById('prio-'+i);
    document.getElementById('dnum').textContent='Priority '+(Number(i)+1);
    document.getElementById('dtitle').textContent=row.querySelector('.ar-name').textContent;
    document.getElementById('dbody').innerHTML=tpl.innerHTML;
    lastFocus=row;drawer.hidden=false;dscrim.hidden=false;requestAnimationFrame(function(){drawer.classList.add('open')});document.getElementById('dclose').focus();
  }
  function closeDrawer(){if(drawer.hidden)return;drawer.classList.remove('open');dscrim.hidden=true;setTimeout(function(){drawer.hidden=true},200);if(lastFocus)lastFocus.focus()}
  document.querySelectorAll('[data-prio]').forEach(function(b){b.addEventListener('click',function(){openDrawer(b.dataset.prio)})});
  document.getElementById('dclose').addEventListener('click',closeDrawer);dscrim.addEventListener('click',closeDrawer);
  document.addEventListener('keydown',function(e){if(e.key==='Escape')closeDrawer()});
  // Affected URLs: pick an issue, filter, export
  function pickGroup(id){
    document.querySelectorAll('.issue-item').forEach(function(b){b.classList.toggle('on',b.dataset.group===id)});
    document.querySelectorAll('.issue-body').forEach(function(d){d.hidden=d.dataset.group!==id});
  }
  document.querySelectorAll('.issue-item').forEach(function(b){b.addEventListener('click',function(){pickGroup(b.dataset.group);if(innerWidth<960)document.querySelector('.issue-main').scrollIntoView({behavior:'smooth'})})});
  document.querySelectorAll('.issue-q').forEach(function(inp){inp.addEventListener('input',function(){var v=inp.value.trim().toLowerCase();inp.closest('.issue-body').querySelectorAll('tbody tr').forEach(function(tr){tr.hidden=v&&tr.dataset.url.indexOf(v)<0})})});
  document.querySelectorAll('.issue-body .csv').forEach(function(btn){btn.addEventListener('click',function(){
    var body=btn.closest('.issue-body'),rows=[[ 'URL' ].concat([].slice.call(body.querySelectorAll('thead th')).slice(2).map(function(th){return th.textContent}))];
    body.querySelectorAll('tbody tr').forEach(function(tr){if(tr.hidden)return;var c=tr.querySelectorAll('td');rows.push([c[1].querySelector('a').href].concat([].slice.call(c).slice(2).map(function(td){return td.textContent})))});
    var csv=rows.map(function(r){return r.map(function(x){return '"'+String(x).replace(/"/g,'""')+'"'}).join(',')}).join('\\n');
    var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=body.dataset.group+'.csv';a.click();
  })});
  // keep the current tab when switching views
  document.querySelectorAll('.view-link').forEach(function(a){a.addEventListener('click',function(){a.href=a.href.split('#')[0]+location.hash})});

  var only=document.getElementById('onlyissues'),cq=document.getElementById('crawlq');
  function crawlFilter(){
    if(!only)return;var q=cq.value.trim().toLowerCase(),n=0,rows=document.querySelectorAll('#crawlrows tr');
    rows.forEach(function(tr){var m=(!only.checked||tr.dataset.issues!=='0')&&(!q||tr.dataset.search.indexOf(q)>-1);tr.hidden=!m;if(m)n++});
    document.getElementById('crawlcount').textContent=n+' of '+rows.length+' pages';
  }
  if(only){only.addEventListener('change',crawlFilter);cq.addEventListener('input',crawlFilter);crawlFilter();}
  document.querySelectorAll('[data-goto-cat]').forEach(function(b){b.addEventListener('click',function(){cat.value=b.dataset.gotoCat;st='all';document.querySelectorAll('.seg button').forEach(function(x){x.setAttribute('aria-pressed',x.dataset.status==='all')});filter();show('checks');document.querySelector('.tabs').scrollIntoView({behavior:'smooth'})})});
})();
</script>`,
    {
      logo,
      nav: 'audit',
      current: { id: job.id, name: r.clientName },
      header: {
        title: r.clientName,
        subtitle: `${job.batchId ? `<a href="/batches/${esc(job.batchId)}" style="color:var(--accent);text-decoration:none;font-weight:600">← Batch</a> · ` : ''}<a href="${esc(r.finalUrl)}" target="_blank" rel="noopener" style="text-decoration:none">${esc(hostOf(r.finalUrl))} ↗</a> · ${esc(b.label)} · ${esc(fmt(r.auditedAt))}`,
        actions: `${
          full.modules.length > 1
            ? `<div class="seg view-seg" role="group" aria-label="Which audit to show">${(['all', 'ai', 'seo'] as View[])
                .map((v) => `<a href="/audits/${esc(job.id)}${v === 'all' ? '' : `?view=${v}`}" class="view-link" aria-pressed="${v === view}">${v === 'all' ? 'Both' : v === 'ai' ? 'AI visibility' : 'SEO'}</a>`)
                .join('')}</div>`
            : ''
        }
        <form method="post" action="/audits" style="display:contents">${rerunFields(job)}<button class="btn icon" type="submit" title="Re-run this audit with the same options" aria-label="Re-run">${ICONS.refresh}</button></form>
        <a class="btn" href="/audits/${esc(job.id)}/report.html${q}" target="_blank" rel="noopener">Client report ↗</a>
        <a class="btn primary" href="/audits/${esc(job.id)}/report.pdf${q}">Download PDF</a>`,
      },
    },
  );
}
