// src/renderer/src/components/ui/DesignTheme.tsx
// Fixed, local design tokens; existing theme selection and CSP stay unchanged.

const designCss = `
:root {
  --mb-bg: #f4f6f9;
  --mb-surface: #fff;
  --mb-surface-secondary: #f0f4f5;
  --mb-surface-hover: #e7eef0;

  --mb-text: #142332;
  --mb-text-secondary: #435569;
  --mb-text-muted: #52677a;

  --mb-border: #dce4e9;
  --mb-border-strong: #a0b1be;

  --mb-primary: #0369a1;
  --mb-primary-hover: #075985;
  --mb-primary-text: #fff;
  --mb-primary-soft: #e0f2fe;

  --mb-success: #075985;
  --mb-warning: #8e5708;
  --mb-danger: #b42332;
  --mb-info: #176594;

  --mb-input-bg: #fff;
  --mb-focus: #0369a1;

  --mb-radius-sm: 6px;
  --mb-radius-md: 9px;
  --mb-radius-lg: 12px;
  --mb-radius-xl: 14px;

  --mb-shadow-sm: 0 1px 2px rgb(20 35 50 / 5%);
  --mb-shadow-md: 0 8px 28px rgb(20 35 50 / 10%);
}

:root[data-theme="dark"] {
  --mb-bg: #11181e;
  --mb-surface: #19242c;
  --mb-surface-secondary: #202d36;
  --mb-surface-hover: #293b43;

  --mb-text: #edf4f5;
  --mb-text-secondary: #b9c8ce;
  --mb-text-muted: #a0b2bd;

  --mb-border: #33434d;
  --mb-border-strong: #627784;

  --mb-primary: #38bdf8;
  --mb-primary-hover: #7dd3fc;
  --mb-primary-text: #082f49;
  --mb-primary-soft: #1e3a50;

  --mb-success: #7dd3fc;
  --mb-warning: #f6c56d;
  --mb-danger: #ff8797;
  --mb-info: #87cff1;

  --mb-input-bg: #18242b;
  --mb-focus: #38bdf8;

  --mb-shadow-sm: 0 1px 2px rgb(0 0 0 / 18%);
  --mb-shadow-md: 0 8px 28px rgb(0 0 0 / 32%);
}

body {
  font-size: 14px;
}

.mb-panel {
  min-width: 0;
  border: 1px solid var(--mb-border);
  border-radius: var(--mb-radius-lg);
  background: var(--mb-surface);
  box-shadow: var(--mb-shadow-sm);
}

.mb-panel > :first-child {
  min-width: 0;
}

.mb-table-scroll {
  max-width: 100%;
  overflow: auto;
  border: 1px solid var(--mb-border);
  border-radius: var(--mb-radius-md);
  background: var(--mb-surface);
}

.mb-table {
  inline-size: 100%;
  border-collapse: separate;
  border-spacing: 0;
  text-align: start;
  font-size: 13px;
}

.mb-table :is(th, td) {
  padding: 8px 10px;
  border-block-end: 1px solid var(--mb-border);
  text-align: start;
  vertical-align: middle;
}

.mb-table th {
  background: var(--mb-surface-secondary);
  color: var(--mb-text-secondary);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.mb-table tbody tr:last-child td {
  border-block-end: 0;
}

.mb-table tbody tr:hover {
  background: var(--mb-surface-hover);
}

.mb-table[data-density="compact"] :is(th, td) {
  padding-block: 6px;
}

.mb-table [data-align="end"] {
  text-align: end;
  font-variant-numeric: tabular-nums;
}

.mb-app-shell {
  min-width: 0;
}

.mb-connect-panel {
  padding: 12px;
}

.mb-connect-panel :is(button, input, select):not([type="checkbox"]):not([type="radio"]) {
  min-height: 36px;
}

.mb-sidebar {
  background: var(--mb-surface);
  box-shadow: var(--mb-shadow-sm);
}

.mb-sidebar .mb-nav-item {
  min-height: 36px;
}

.mb-dashboard .mb-chart {
  max-height: 210px;
}

.mb-auth-shell {
  background: var(--mb-bg);
}

.mb-auth-shell :is(input, select, textarea):not([type="checkbox"]):not([type="radio"]) {
  border-radius: var(--mb-radius-md);
}

.mb-auth-shell h1 {
  letter-spacing: -.025em;
}

.mb-ui-tooltip {
  position: relative;
  display: inline-flex;
  max-width: 100%;
}

.mb-ui-tooltip-content {
  display: none;
  position: absolute;
  z-index: 50;
  inset-block-end: calc(100% + 5px);
  inset-inline-start: 0;
  width: max-content;
  max-width: min(18rem, 80vw);

  background: var(--mb-text);
  color: var(--mb-surface);

  padding: 5px 8px;
  font-size: 12px;
  border-radius: 6px;
  box-shadow: var(--mb-shadow-sm);

  white-space: normal;
  pointer-events: none;
}

.mb-ui-tooltip:hover .mb-ui-tooltip-content,
.mb-ui-tooltip:focus-within .mb-ui-tooltip-content {
  display: block;
}

/* MC13: explicit opt-in, never targets document preview or studio. */
.mb-pro-surface { min-width: 0; }
.mb-pro-surface .mb-pro-line { min-width:0; background:var(--mb-surface-secondary); border-radius:var(--mb-radius-md); }
.mb-pro-surface .mb-pro-table-scroll, .mb-pro-table-scroll {
  max-inline-size:100%; min-inline-size:0; overflow:auto;
  border:1px solid var(--mb-border); border-radius:var(--mb-radius-md);
  background:var(--mb-surface);
}
.mb-pro-table-scroll[data-scroll="limited"] { max-block-size:24rem; }
.mb-pro-table { width:100%; border-collapse:separate; border-spacing:0; font-size:13px; line-height:1.4; text-align:start; }
.mb-pro-table :is(th,td) { padding:6px 10px; vertical-align:middle; text-align:start; border-block-end:1px solid var(--mb-border); }
.mb-pro-table thead th { position:sticky; inset-block-start:0; z-index:1; background:var(--mb-surface-secondary); color:var(--mb-text-secondary); font-weight:600; font-size:12px; white-space:nowrap; }
.mb-pro-table tbody tr:last-child td { border-block-end:none; }
.mb-pro-table tbody tr:hover, .mb-pro-table tbody tr[data-selected="true"] { background:var(--mb-surface-hover); }
.mb-pro-table [data-align="center"] { text-align:center; }
.mb-pro-table [data-align="end"] { text-align:end; }
.mb-pro-table [data-numeric], .mb-pro-number { font-variant-numeric:tabular-nums; white-space:nowrap; unicode-bidi:isolate; }
.mb-pro-table td[data-numeric] { text-align:end; }
.mb-pro-table .mb-pro-text { display:block; max-inline-size:18rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mb-pro-table .mb-pro-text:focus-visible { outline:2px solid var(--mb-focus); outline-offset:2px; white-space:normal; overflow-wrap:anywhere; }
.mb-pro-table .mb-pro-row-button { display:inline-flex; align-items:center; gap:6px; min-block-size:28px; font-weight:600; text-align:start; color:var(--mb-primary); white-space:nowrap; }
.mb-pro-table .mb-pro-row-button:focus-visible { outline:2px solid var(--mb-focus); outline-offset:2px; }
.mb-pro-surface .mb-pro-total { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; background:var(--mb-surface-secondary); border-radius:var(--mb-radius-md); }
.mb-pro-surface .mb-pro-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
@media (prefers-reduced-motion: reduce) {
  .mb-app-shell *,
  .mb-auth-shell * {
    scroll-behavior: auto !important;
  }
}
`

export default function DesignTheme(): React.JSX.Element {
  return <style id="metabase-r18-design">{designCss}</style>
}