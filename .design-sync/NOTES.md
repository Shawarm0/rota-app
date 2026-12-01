# Design sync notes (Rota)

The "design system" is the app's own shared UI kit in `frontend/src/components/ui/`. There is no separate package, no
Storybook and no built `dist/` library, so this sync is set up as follows.

- **Entry:** `frontend/src/components/ui/index.ts` re-exports every file in the folder (added for this sync with the
  owner's OK). A new component file there must be added to this barrel and to `componentSrcMap` in config.json.
- **Build (`buildCmd`):** runs the app build (`npm run build` in `frontend/`), then `.design-sync/design-system-css.mjs`
  turns the compiled Tailwind stylesheet `dist/assets/index-*.css` into `dist/design-system.css` (`cssEntry`), and emits type declarations for the
  UI folder only into `frontend/dist/types/` with a standalone `tsc` call (the app's tsconfig can't emit declarations:
  `noEmit` and an unnameable return type in `useNotifications`). The converter finds the declarations because it globs
  `frontend/**/*.d.ts`.
- **Styling is Tailwind v4 compiled from the whole app**, so only utility classes the app (or the components) already use
  exist in `bundle.css`. The conventions header tells the design agent this. Since the "Modern pro" redesign (PR #1,
  2026-12-01) the app's own tokens are semantic (`ink`, `canvas`, `fg`, `iris`, `ok`, `warn`, `bad`, `line`; radii
  `control`, `card`, `sheet`) in `frontend/src/styles/globals.css`; gray/indigo/status scales are remapped onto them.
- **Font:** the app bundles Geist from `@fontsource-variable/geist` ("Geist Variable", woff2 files). For the design system,
  `design-system-css.mjs` drops those `@font-face` rules, renames the family to "Geist" and adds a Google Fonts
  `@import` for it, so no font binaries are published ([FONT_REMOTE] "Geist" is expected). Checked that Geist loads in a
  preview (`document.fonts.check('500 14px "Geist"')` true).
- **Exports:** the barrel also re-exports `styles.ts` (`buttonClass`, `fieldClass`, `compactFieldClass`), which the
  conventions header points the design agent at. `ShiftRow` (`components/shifts/`) is app-specific and not in the kit.
- **Props:** `Badge` and `ShiftBadge` have hand-written props in `dtsPropsFor` because both files' interfaces share the
  name `BadgeProps` and the extractor picked the wrong one. Keep them in step with `Badge.tsx`. `Segmented` has one too:
  it is generic (`SegmentedProps<T extends string>`) and the extractor emitted `ComponentType<SegmentedProps>` without
  the type argument, which isn't valid TypeScript, so the hand-written body uses `string` for `T`.
- Previews that need state call `React.useState` on the global, not `import { useState } from "react"`: the README
  examples are copied from the previews and must run with only `window.Rota` and `window.React`.
  Native element props (value, onChange, type, placeholder, disabled...) are filtered out of `Input`, `Select`, `Button`
  and `Card` by design; the conventions header says they pass through.
- **Icons are left out of the bundle** (owner's choice, 2026-12-01): adding `lucide-react` via `extraEntries` made
  `bundle.js` about 1.3 MB and doubled the cost of publishing. Previews draw the icons they need as inline SVGs copied from Lucide's
  shapes (the README examples are made from the previews, so they must run with only `window.Rota`); the conventions
  header tells the design agent to do the same. Preview examples must not use helpers defined outside the export.
- **Groups** come from category-only stubs in `.design-sync/docs/` wired through `docsMap`.
- **Card sizes:** Modal, ToastContainer and FullPageSpinner are single cards with a fixed viewport; Card, CardHeader and
  ShiftBadge are column cards (their stories are wider than a grid cell). The 640px Modal viewport is at Tailwind's `sm`
  breakpoint, so the `Panel` export shows the desktop side panel rather than the phone bottom sheet.
- **Shell on this machine:** the owner's zsh aliases `test` and `g`, so use `[ ]` and other function names in commands.
- The ToastContainer preview sets the toast store directly (`useToastStore.setState`) so the toasts don't time out, and wraps
  the fixed container in a `transform` so it stays inside the card.
- Render check uses playwright 1.65.0 with the cached chromium-1254 (`~/Library/Caches/ms-playwright`).

## Known render warns

- `[RENDER_THIN] FullPageSpinner`: it only draws a spinner; the screenshot is correct.

## Re-sync risks

- `dtsPropsFor` for Badge, ShiftBadge and Segmented is a copy of the source props and goes stale if `Badge.tsx` or
  `Segmented.tsx` changes.
- `cssEntry` depends on the app build leaving exactly one `dist/assets/index-*.css`; a code-split CSS chunk would break it
  (`design-system-css.mjs` exits with an error then).
- `design-system-css.mjs` expects "Geist Variable" `@font-face` rules and exits with an error if none are found; a font
  change in `globals.css` means updating it (and the conventions header's font line).
- Carried-forward grades don't notice a restyle: after a visual redesign, spot-check every component
  (`package-capture.mjs --components <all> --spot-check-components <all>`), as was done for the Modern pro redesign.
- The declaration step uses TypeScript CLI flags (`--ignoreConfig` is TypeScript 6); a TypeScript upgrade could change them.
- React: the app is on React 19 and the artifact's page only supplies React 18, so the sync publishes React 19.2.8
  itself as `components/lib/react.js` (1.1 MB). The owner chose to keep React 19 rather than build against React 18
  (2026-12-01). The file only re-sends when the app's React version changes, but then it has to be read again before
  publishing (about 550K tokens). Building against React 18 would drop the file; the components only use `forwardRef`
  and `createPortal`, which work on both.
