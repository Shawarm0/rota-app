import { useState } from "react";
import { Link } from "react-router-dom";
import { TopBar } from "../../components/layout/TopBar";
import { Card } from "../../components/ui/Card";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Menu } from "../../components/ui/Menu";
import { ListSkeleton } from "../../components/ui/Skeleton";
import { compactFieldClass } from "../../components/ui/styles";
import { usePersonActions } from "../../components/admin/usePersonActions";
import { useBulkActions } from "../../components/admin/useBulkActions";
import { Button } from "../../components/ui/Button";
import { useAdminLastUsed } from "../../hooks/useAdmin";
import { downloadCsv } from "../../lib/csv";
import { dayWords, isQuiet, roleBadge, roleText } from "../../lib/adminFormat";
import { useUsers } from "../../hooks/useUsers";
import { useBusinesses } from "../../hooks/useBusinesses";
import { Download, Search } from "lucide-react";
import { term } from "../../lib/terms";
import { useIsDesktop } from "../../hooks/useMediaQuery";
import { PhoneAdminPeople } from "../../phone/Admin";

// Phones get their own list, whose rows open each person's page
export function AdminPeoplePage() {
  return useIsDesktop() ? <AdminPeoplePageDesktop /> : <PhoneAdminPeople />;
}

// Everyone in every business, with every action an admin can take on them
function AdminPeoplePageDesktop() {
  const { data: users, isLoading } = useUsers();
  const { data: businesses } = useBusinesses();
  const { data: lastUsed } = useAdminLastUsed();
  const actions = usePersonActions();
  const [business, setBusiness] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState<"" | "active" | "quiet" | "deactivated">("");
  const [search, setSearch] = useState("");

  const businessName = (id: string | null) => businesses?.find((b) => b.id === id)?.name ?? "—";
  const everyone = (users ?? []).filter((u) => u.role !== "SYSTEM_ADMIN");
  const bulk = useBulkActions(everyone);
  const people = everyone
    // A filter left on a business that has since been deleted shows everyone
    .filter((u) => !business || !businesses?.some((b) => b.id === business) || u.businessId === business)
    .filter((u) => !role || (role === "ASSISTANT" ? u.role === "EMPLOYEE" && u.isAssistantManager : u.role === role))
    .filter((u) => !status || (status === "quiet" ? isQuiet(u, lastUsed) : status === "active" ? u.active : !u.active))
    .filter((u) => `${u.firstName} ${u.lastName} ${u.email} ${u.phone ?? ""}`.toLowerCase().includes(search.toLowerCase()));

  const allTicked = people.length > 0 && people.every((u) => bulk.has(u.id));
  const download = () =>
    downloadCsv("rota-people", [
      ["First name", "Last name", "Email", "Phone", "Business", "Store", "Role", "Status", "Last used"],
      ...people.map((u) => [u.firstName, u.lastName, u.email, u.phone, businessName(u.businessId), u.location?.name, roleText(u), u.active ? "Active" : "Deactivated", lastUsed?.[u.id]]),
    ]);

  return (
    <>
      <TopBar
        title="People"
        subtitle={users ? `${people.length} of ${everyone.length}` : undefined}
        actions={
          <Button variant="secondary" disabled={!people.length} onClick={download}>
            <Download className="h-4 w-4" /> Download
          </Button>
        }
      />
      <div className="flex max-w-[1000px] flex-col gap-4 px-4 pb-10 pt-3 md:px-8 md:pt-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-[280px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-3" />
            <input
              type="search"
              aria-label="Search people"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name, email or phone"
              className={`${compactFieldClass} w-full pl-8`}
            />
          </div>
          {businesses && businesses.length > 1 && (
            <select aria-label="Business" value={business} onChange={(e) => setBusiness(e.target.value)} className={`${compactFieldClass} cursor-pointer`}>
              <option value="">All businesses</option>
              {businesses.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          )}
          <select aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)} className={`${compactFieldClass} cursor-pointer`}>
            <option value="">Every role</option>
            <option value="OWNER">Owners</option>
            <option value="MANAGER">{term.Store} managers</option>
            <option value="ASSISTANT">Assistant managers</option>
            <option value="EMPLOYEE">Employees</option>
          </select>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={`${compactFieldClass} cursor-pointer`}>
            <option value="">Everyone</option>
            <option value="active">Active</option>
            <option value="quiet">Not used in 2 weeks</option>
            <option value="deactivated">Deactivated</option>
          </select>
        </div>

        {/* Clipped rather than hidden, so the bar of actions can stay in sight down a long list */}
        <Card padding={false} className="overflow-clip">
          {isLoading ? (
            <ListSkeleton rows={5} />
          ) : !people.length ? (
            <p className="px-5 py-5 text-sm text-fg-3">No people found.</p>
          ) : (
            <>
              <div className="sticky top-0 z-10 flex min-h-[49px] flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-soft bg-canvas px-4 py-2 text-[13px] sm:px-5">
                <label className="flex cursor-pointer items-center gap-3 text-fg-2">
                  <input type="checkbox" className="h-4 w-4 accent-iris" checked={allTicked} onChange={() => bulk.toggleAll(people)} />
                  {bulk.picked.length ? <span className="font-medium text-fg">{bulk.picked.length} ticked</span> : "Tick people to message or change several at once"}
                </label>
                {bulk.picked.length > 0 && (
                  <div className="ml-auto flex flex-wrap gap-1.5">
                    {bulk.items.filter((i) => !i.hidden).map((i) => {
                      const Icon = i.icon;
                      return (
                        <Button key={i.label} size="sm" variant={i.danger ? "danger-ghost" : "secondary"} disabled={bulk.busy} onClick={i.onSelect}>
                          {Icon && <Icon className="h-4 w-4" />} {i.label === "Sign out of every device" ? "Sign out" : i.label === "Send a message" ? "Message" : i.label}
                        </Button>
                      );
                    })}
                    <Button size="sm" variant="ghost" onClick={bulk.clear}>Clear</Button>
                  </div>
                )}
              </div>
              <ul className="divide-y divide-line-soft">
                {people.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <input type="checkbox" className="h-4 w-4 flex-shrink-0 cursor-pointer accent-iris" aria-label={`Tick ${u.firstName} ${u.lastName}`} checked={bulk.has(u.id)} onChange={() => bulk.toggle(u.id)} />
                      <Avatar userId={u.id} firstName={u.firstName} lastName={u.lastName} className={!u.active ? "opacity-50" : undefined} />
                      <div className="min-w-0">
                        <Link to={`/admin/people/${u.id}`} className="text-sm font-medium hover:underline">
                          {u.firstName} {u.lastName}
                        </Link>
                        <p className="truncate text-[13px] text-fg-3">
                          {u.email} · {businessName(u.businessId)}
                          {u.location ? ` · ${u.location.name}` : ""}
                          {lastUsed && ` · ${lastUsed[u.id] ? `used ${dayWords(lastUsed[u.id])}` : "not used yet"}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge variant={roleBadge(u)}>{roleText(u)}</Badge>
                      {!u.active && <Badge variant="red">Deactivated</Badge>}
                      <Menu label={`Options for ${u.firstName} ${u.lastName}`} items={actions.items(u)} />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>
      {actions.dialogs}
      {bulk.dialogs}
    </>
  );
}
