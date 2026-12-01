## Building with Rota

Rota is a staff scheduling app (rotas, shifts, holidays, cover) for small multi-store businesses. Its look is calm and
professional: a cool grey page (`bg-canvas`), white cards with a hairline border and soft corners, near-black text, one
iris-violet accent for the main action on a screen, Geist type at 13–15px, and tabular figures for times and hours.

**Setup.** No provider or wrapper is needed. Every component is on `window.Rota`
(`const { Button, Card, Modal } = window.Rota;`). Geist loads from Google Fonts through `components/bundle.css`.
Icons are not in the bundle: draw small inline SVG line icons (24×24 viewBox, `stroke="currentColor"`,
`strokeWidth={2}`, no fill) at `h-4 w-4`. For toasts, render `<ToastContainer />` once and call
`Rota.toast("Rota published", "success")` (`"success" | "error" | "info"`). To style a link as a button, use
`className={Rota.buttonClass("secondary", "sm")}`; for a hand-built field, `Rota.fieldClass` plus `border-line-strong`.

**Styling idiom: Tailwind utility classes, from a precompiled stylesheet.** `components/bundle.css` holds only the
classes the Rota app itself uses, so a class that isn't in it does nothing. Check `components/bundle.css` before using an
uncommon class; for anything missing, use an inline `style` with the tokens below. Use the semantic names:

| Use | Classes |
|---|---|
| Surfaces | `bg-canvas` (page), `bg-white`, `border border-line`, `border-line-strong` (fields), `rounded-card` (cards), `rounded-control` (fields, buttons), `shadow-card`, `shadow-pop` (floating) |
| Text | `text-fg` (headings and body), `text-fg-2` (labels), `text-fg-3` (secondary), `text-[13px]`, `text-sm`, `text-[15px]`, `text-2xl`, `font-medium`, `font-semibold`, `tnum` (times, hours, counts) |
| Accent and status | `bg-iris text-white`, `bg-iris-soft text-iris-ink`; success `bg-ok-soft text-ok-ink`, `text-ok`; warning `bg-warn-soft text-warn-ink`; danger `bg-bad-soft text-bad`; dark `bg-ink text-white` |
| Shifts | open shifts `hatch-open` (a grey hatch), shifts awaiting approval `border-dashed border-warn-line` |
| Layout | `flex`, `items-center`, `justify-between`, `justify-end`, `gap-2`, `gap-2.5`, `gap-3`, `p-4`, `px-4`, `px-5`, `py-3`, `w-full`, `min-w-0`, `flex-1`, `truncate` |

The colour tokens are in `tokens.css` as custom properties (`var(--color-iris)`, `var(--color-fg-3)`,
`var(--color-line)`, `var(--color-canvas)`) with radii `var(--radius-card)` and `var(--radius-control)`, and in
`tokens.json` under the same names without the leading dashes.

**Components.** Read `components/<Name>/README.md` and `components/index.d.ts` before using one.
- `Button`: `variant` `primary | dark | secondary | ghost | danger | danger-ghost` (one `primary` per screen; `dark` for a
  confident second action such as Approve; `danger-ghost` for Delete in a form footer), `size` `sm | md | lg`, `loading`.
  Put an icon before the label; the button spaces it.
- `Card` (`padding={false}` when it holds a `CardHeader` or list rows) and `CardHeader` (`title`, `subtitle`, `actions`,
  `divided` for cards whose body is a list).
- `Modal`: `open`, `onClose`, `title`, `description`, `variant` `dialog | panel` (`panel` docks to the right for editing
  beside a grid; both open as a bottom sheet on phones). Put footer buttons in a `flex justify-end gap-2.5` row.
- `Input`, `Select`: `label`, `error`; `Select` takes `options={[{ value, label }]}`.
- `Segmented`: `label`, `value`, `onChange`, `options`, `size` `sm | md`, for two to four exclusive choices.
- `Avatar`: `firstName`, `lastName`, `size` `xs | sm | md | lg`, `self` for the signed-in person.
- `Badge` (`variant` `blue | green | red | yellow | gray | purple`) for roles and statuses; `ShiftBadge`
  (`status` `ASSIGNED | ADDITIONAL | AVAILABLE`) for shifts.
- `EmptyState`: `icon` (a component that takes `className` and renders an SVG), `title`, `description`, `action`.
  `Spinner`: `size` `sm | md | lg`.
`Button`, `Card`, `Input` and `Select` also take every native attribute of their element (`type`, `value`, `onChange`,
`placeholder`, `disabled`, `style`), even though `index.d.ts` doesn't list them.

```jsx
const { Card, CardHeader, Button, Avatar, ShiftBadge } = window.Rota;

<div className="bg-canvas p-4">
  <Card padding={false}>
    <CardHeader
      title="Today at Kingsway"
      subtitle="Tuesday 3 December"
      divided
      actions={<Button size="sm">Add shift</Button>}
    />
    <div className="flex items-center gap-3 px-5 py-3">
      <Avatar firstName="Alice" lastName="Smith" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-fg">Alice Smith</p>
        <p className="text-[13px] text-fg-3 tnum">07:00–15:00, Skelmersdale</p>
      </div>
      <ShiftBadge status="ASSIGNED" />
    </div>
  </Card>
</div>
```
