// Rota's look for the Tickets panel behind "Report a problem". The panel is drawn by the Tickets site in its
// own shadow root, with neutral colours and the system font, so Rota adds these rules after the panel's own.
// Rota's colours reach it as variables, so dark mode follows along (--panel-* are set in globals.css).
const THEME = `
* { font-family: var(--font-sans); }
.panel {
  background: var(--panel-surface); color: var(--color-fg); border-color: var(--color-line);
  border-radius: var(--radius-card); box-shadow: var(--shadow-pop);
}
.launcher:focus-visible, button:focus-visible { outline-color: var(--color-iris); }
.head { padding: 16px 14px 12px 18px; }
.head h2 { font-size: 17px; line-height: 24px; font-weight: 600; }
.icon { color: var(--color-fg-3); border-radius: 8px; }
.icon:hover { background: var(--color-line-soft); color: var(--color-fg); }
.tabs { gap: 0; margin: 0 18px 14px; padding: 3px; border: 0; border-radius: 10px; background: var(--panel-track); }
.tabs button { flex: 1; height: 30px; padding: 0 8px; border-radius: 8px; font-weight: 500; color: var(--color-fg-2); }
.tabs button:hover { color: var(--color-fg); }
.tabs button[aria-selected="true"] { background: var(--panel-selected); color: var(--color-fg); font-weight: 600; box-shadow: 0 1px 2px rgb(15 17 21 / .1); }
.body { padding: 2px 18px 18px; gap: 10px; }
.center { padding: 24px 20px 28px; }
label { font-weight: 500; color: var(--color-fg-2); }
textarea, input {
  padding: 9px 12px; border-color: var(--color-line-strong); border-radius: var(--radius-control);
  background: var(--panel-surface); color: var(--color-fg);
}
textarea::placeholder, input::placeholder { color: var(--color-fg-3); }
textarea:focus, textarea:focus-visible, input:focus, input:focus-visible {
  outline: none; border-color: var(--color-iris); box-shadow: 0 0 0 3px var(--color-iris-tint);
}
button.primary { background: var(--color-iris); border-radius: var(--radius-control); font-weight: 500; box-shadow: var(--shadow-button); }
button.primary:hover { background: var(--color-iris-hover); }
button.primary:disabled { opacity: .5; }
button.ghost { padding: 0 12px; border-color: var(--color-line-strong); border-radius: 8px; background: var(--panel-surface); color: var(--color-fg); font-size: 13px; font-weight: 500; }
button.ghost:hover { background: var(--color-canvas); }
.chip { background: var(--color-line-soft); border-radius: 8px; }
.chip button, .muted { color: var(--color-fg-3); }
.error { color: var(--color-bad); }
.stub, .list .num { font-family: var(--font-sans); font-variant-numeric: tabular-nums; }
.list { padding: 0 0 6px; border-top: 1px solid var(--color-line); }
.list button { padding: 12px 18px; border-color: var(--color-line-soft); background: none; color: var(--color-fg); }
.list button:hover { background: var(--color-canvas); }
.list .num { color: var(--color-fg-3); }
.list .title { font-weight: 500; }
.badge { background: var(--color-iris); font-weight: 600; }
.title-lg { font-weight: 600; }
.stamp { padding: 2px 8px; border: 0; border-radius: 6px; font-weight: 500; }
.s-new, .s-in_progress { background: var(--color-iris-soft); color: var(--color-iris-ink); }
.s-waiting { background: var(--color-warn-soft); color: var(--color-warn-ink); }
.s-resolved { background: var(--color-ok-soft); color: var(--color-ok-ink); }
.s-closed { background: var(--color-line-soft); color: var(--color-fg-2); }
.thread li { background: var(--color-canvas); border-radius: 10px; }
.thread li.support { background: var(--color-iris-soft); border-color: transparent; }
.thread a { color: var(--color-iris-ink); }
.who { font-weight: 600; }
.shot { border-color: var(--color-line); }
@media (max-width: 480px) {
  .panel { border-width: 0; border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; padding-bottom: env(safe-area-inset-bottom); }
  /* Under 16px, iPhones zoom in when a field is tapped */
  textarea, input { font-size: 16px; }
  button.primary { height: 44px; border-radius: 11px; font-size: 15px; }
  button.ghost { height: 38px; }
}
`;

export function themeSupportPanel() {
  const root = document.getElementById("tickets-widget")?.shadowRoot;
  if (!root || root.getElementById("rota-theme")) return;
  const style = document.createElement("style");
  style.id = "rota-theme";
  style.textContent = THEME;
  root.append(style);
}
