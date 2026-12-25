# Rota System

A full-stack Progressive Web App for managing employee work rotas (schedules). Built for small businesses to handle shift scheduling, holiday requests, shift swaps, and team management across Manager and Employee roles.

## Features

### Manager
- **Rota Builder**: Create and publish weekly rotas with a drag-and-drop grid, undo, copy the last rota, staffing targets per day, and warnings for holidays, overlapping shifts and long weeks before publishing. Drafts save themselves a moment after each change (Ctrl/⌘+S saves now); switching rota or leaving the page saves first, and a save the server refuses says why and keeps the changes until it's fixed
- **Forms and decisions**: Closing a form you've filled in (Esc, clicking outside, ×) asks before throwing it away; Esc only closes the top dialog. A declined holiday can be put back to pending from the toast's Undo
- **Can't make it**: Staff can ask for a shift's day off from Home or My shifts; once a manager approves it the shift opens for others to pick up
- **Employee Management**: Add, edit, activate/deactivate employees, generate passwords, and rename stores
- **Roles**: Optional roles (Kitchen, Till) shared by every store that colour the rota, with an optional number needed each day; the rota builder shows what is still missing
- **Dashboard**: View labour hours, staffing overview, and pending requests at a glance
- **Shifts to Cover**: See who's free for each open shift and assign them in one tap
- **Requests**: Approve holidays and cross-store requests one at a time or together, seeing which shifts each one opens up
- **Reports**: Hours per employee for quick or custom periods, compared with the period before, with a chart and CSV/PDF export
- **Store switcher**: Managers who see more than one store pick a store in the sidebar and every screen starts on it (their home store at first). Each screen's own store button changes just that screen. Any store can be opened in its own tab to work on stores side by side: that tab shows and changes only that store (its screens' store buttons are fixed), and no other tab can change it until that tab is closed. In the other tabs it's left out of "All stores" (screens, counts, reports and search), can't be picked, and its rotas, staff, templates, holidays and settings are read-only
- **Person panel and search**: Open anyone's week, holidays and contact details from anywhere. ⌘K/Ctrl+K reaches the whole app in three ways:
  - **Find**: screens, people, days ("14 dec", "next mon"), someone's shifts on a day ("tom friday"), rotas, shift templates, stores, settings and actions, with recent picks
  - **Ask**: answers in the box: `on fri`, `off today`, `hours tom nov`, `next`, or a time like `9:30-17:15`
  - **Do**: short commands with a preview card before anything happens: `add tom fri 9-5`, `open sat early at ormskirk`, `edit tom fri to 10-6`, `edit tom fri to megan`, `edit tom fri to open`, `edit open sat 12-8 to tom additional`, `edit megan sat to sun 12-8 at ormskirk` (any mix of new time, day, person, open, store, type and "note" after “to”; ⇧↵ applies it and stays on the shift for the next change), `remove tom fri`, `assign sat to megan`, `approve all`, `holiday 22-24 dec`, `cover fri` (asks for that shift's day off; once approved the shift opens for others), `cover open sat 12-8` (managers: ask the team to pick up an open shift), `claim sat`, `new rota`, `publish`, `copy to 4 jan`, `store euxton`, `tab skelm`, `export nov csv`, `theme dark`, `disable`/`enable`/`reset`/`edit` a person, `new template`, `new person`. Each has a two-letter quick key (`as`, `ap`, `nr`…), grey text completes names and shows what to type next (Tab accepts), `@` and `#` search people or stores only, `/` lists every command, `?` opens a cheat sheet and ↑ in an empty box brings back earlier searches. Removing and deactivating take a second ↵; ⌘/Ctrl+↵ opens the full form instead. Commands follow the same permissions and per-tab store rules as the screens

### Employee
- **Dashboard**: See upcoming shifts and quick links to key actions
- **Calendar**: Monthly view of all assigned shifts, colour-coded by status
- **My Shifts**: List of upcoming and past shifts with details
- **Shift Pot**: Claim available shifts or pick up swapped shifts, with a warning if one overlaps your own
- **Holidays**: Pick a date range on a calendar, see which shifts it covers, and track approval status
- **Notifications**: Grouped by day, with links to what they're about and per-type phone alert switches
- **Calendar feed**: Subscribe to your shifts in Google, Apple or Outlook calendar
- **Forgot password**: Asks your manager to set a new one

### General
- **PWA**: Installable on mobile devices with home screen icon support
- **On phones** (iPhone and Android, in the browser or on the home screen): pages slide, sheets and weeks follow your finger, holding a shift or person shows quick actions, and the last rota seen opens with no signal. Android's Back closes what's open first
- **Responsive Design**: Sliding sidebar on mobile, fixed sidebar on desktop
- **Real-time Polling**: Automatic notification updates every 30 seconds
- **Dark mode**: Light, dark or match the device, in Settings

## Tech Stack

- **Frontend**: React, TypeScript, Vite
- **Styling**: TailwindCSS v4
- **State Management**: Zustand (auth/UI) + TanStack Query (server state)
- **Routing**: React Router v6
- **Backend**: Node.js, Express, TypeScript
- **Database**: PostgreSQL via Prisma ORM
- **Authentication**: JWT access/refresh tokens
- **Deployment**: Vercel (frontend), Railway (backend)
