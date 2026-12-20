import clsx from "clsx";
import { COMMANDS, type Access, type CommandDef } from "../../lib/search/commands";
import { term } from "../../lib/terms";

// The cheat sheet search shows for "?": what you can type, and how
export function SearchHelp({ access, onTry, mod, example }: { access: Access; onTry: (text: string) => void; mod: string; example: (text: string) => string }) {
  const groups: CommandDef["group"][] = ["Shifts", "Requests", "You", "Rotas", "Answers", "People", "Stores", "App"];
  const usable = COMMANDS.filter((c) => c.can(access));
  const chip = (text: string) => (
    <button key={text} type="button" onClick={() => onTry(example(text))} className="rounded-md bg-canvas px-1.5 py-0.5 font-mono text-[12px] text-fg-2 hover:bg-iris-soft hover:text-iris-ink">
      {example(text)}
    </button>
  );
  return (
    <div className="space-y-5 px-3 py-3 text-[13px]">
      <section>
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-3">How it works</h3>
        <ul className="space-y-1.5 text-fg-2">
          <li>
            <span className="font-medium text-fg">Find:</span> type a name, day, rota, {term.store}, template or screen and press <Key>↵</Key>.
          </li>
          <li>
            <span className="font-medium text-fg">Ask:</span> {chip("on fri")} {chip("off today")} {chip("hours nov")} {chip("next")} answer right here.
          </li>
          <li>
            <span className="font-medium text-fg">Do:</span> start with a command word. A card shows what it read; press <Key>↵</Key> to do it, or <Key>{mod}</Key>
            <Key>↵</Key> to open the full form instead.
          </li>
        </ul>
      </section>
      <section>
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-3">Shortcuts</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-fg-2">
          <dt><Key>@</Key></dt>
          <dd>People only, e.g. {chip("@meg")}</dd>
          {access.canManageStaff && access.multiStore && (
            <>
              <dt><Key>#</Key></dt>
              <dd>{term.Stores} only, e.g. {chip("#orm")}</dd>
            </>
          )}
          <dt><Key>/</Key></dt>
          <dd>Every command you can use</dd>
          <dt><Key>Tab</Key></dt>
          <dd>Accept the grey text</dd>
          <dt><Key>⇧↵</Key></dt>
          <dd>Change a shift and stay on it: after {chip("edit tom fri to 10-6")} the box is ready for the next change, like <code className="rounded bg-canvas px-1.5 py-px font-mono text-[12px] text-fg-2">ormskirk</code> or <code className="rounded bg-canvas px-1.5 py-px font-mono text-[12px] text-fg-2">additional</code></dd>
          <dt><Key>↑</Key></dt>
          <dd>In an empty box: what you typed before</dd>
          <dt><span className="rounded border border-line px-1 font-mono text-[11px] text-fg-2">as</span></dt>
          <dd>Quick keys: the two letters next to a command do the same thing</dd>
        </dl>
      </section>
      <section>
        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-3">Writing days and times</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-fg-2">
          <dt className="text-fg">Days</dt>
          <dd className="flex flex-wrap gap-1">{["today", "tomorrow", "fri", "next mon", "14 dec", "14/12"].map((x) => <Code key={x}>{x}</Code>)}</dd>
          <dt className="text-fg">Several days</dt>
          <dd className="flex flex-wrap gap-1">{["22-24 dec", "fri-sun", "22 dec - 3 jan", "29 dec for 3 days", "next week"].map((x) => <Code key={x}>{x}</Code>)}</dd>
          <dt className="text-fg">Times</dt>
          <dd className="flex flex-wrap items-center gap-1">
            {["9-5", "7:30-3", "12-8", "16:00-22:00", "1-5pm"].map((x) => <Code key={x}>{x}</Code>)}
            <span className="text-fg-3">or a template name like</span> <Code>early</Code>
          </dd>
          <dt className="text-fg">Periods</dt>
          <dd className="flex flex-wrap gap-1">{["this week", "last week", "nov", "last month"].map((x) => <Code key={x}>{x}</Code>)}</dd>
        </dl>
        <p className="mt-1.5 text-[12px] text-fg-3">Times without am or pm are read the way shifts usually run: 9-5 is 09:00–17:00, 4-10 is 16:00–22:00.</p>
      </section>
      {groups.map((g) => {
        const list = usable.filter((c) => c.group === g);
        if (!list.length) return null;
        return (
          <section key={g}>
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-3">{g === "Stores" ? term.Stores : g}</h3>
            <div className="divide-y divide-line-soft">
              {list.map((c) => (
                <div key={c.id} className="flex items-start gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-fg">{c.label}</span>
                      {c.key && <QuickKey k={c.key} />}
                    </div>
                    <div className="mt-0.5 font-mono text-[12px] text-fg-3">{c.syntax}</div>
                    <div className="mt-1 flex flex-wrap gap-1">{c.examples.map(chip)}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function Key({ children, className }: { children: React.ReactNode; className?: string }) {
  return <kbd className={clsx("inline-flex min-w-[20px] items-center justify-center rounded-md border border-line bg-white px-1 py-px font-sans text-[11px] font-medium text-fg-2", className)}>{children}</kbd>;
}

export function QuickKey({ k, className }: { k: string; className?: string }) {
  return (
    <span title={`Quick key: type ${k}`} className={clsx("rounded border border-line px-1 font-mono text-[11px] uppercase leading-[18px] text-fg-3", className)}>
      {k}
    </span>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-canvas px-1.5 py-px font-mono text-[12px] text-fg-2">{children}</code>;
}
