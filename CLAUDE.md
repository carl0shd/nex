# Nex

macOS desktop app for running Claude Code on many git worktrees at once, with terminals, notes, a diff viewer and a built-in browser per task.

## Tech Stack

- **Runtime:** Electron 44, macOS only (the builder config has no Windows or Linux targets)
- **Frontend:** React 19 + TypeScript 6
- **Styling:** Tailwind CSS 4 (via `@tailwindcss/vite`)
- **Build:** electron-vite 6 + Vite 8 (the Vite+ core)
- **Toolchain:** Vite+ (`vp`, pinned through the pnpm catalog) — Vitest, Oxlint and Oxfmt behind one CLI, configured in `vite.config.ts`; electron-vite still builds main, preload and renderer from `electron.vite.config.ts`
- **Package:** electron-builder 26
- **Routing:** react-router 8 data router via `createMemoryRouter` (no real URLs in Electron)
- **State:** Zustand (hook-based stores in `web/stores/`)
- **Design system:** beautiful-ui, copied in full and being restyled to the wireframes · `class-variance-authority` + `clsx` + `tailwind-merge`
- **Icons:** lucide-react (the wireframes draw every icon with Lucide); brand marks Lucide lacks (GitHub, Apple) are in `atoms/brand-icons.tsx`
- **Toasts:** Sonner, rendering our own `Toast` / `CompactToast` cards
- **Shortcuts:** TanStack Hotkeys (`@tanstack/react-hotkeys`, `HotkeysProvider` in `App.tsx`)
- **Database:** better-sqlite3 (SQLite in main process)
- **Package Manager:** pnpm 10 (`vite` is aliased to `@voidzero-dev/vite-plus-core` through the `pnpm-workspace.yaml` catalog — never add `vite` directly)

## Project Structure

```
src/
├── native/                    # Electron / Node.js (main process)
│   ├── main/
│   │   ├── index.ts           # App lifecycle, menu, IPC, DB init
│   │   ├── app-window.ts      # Window creation, hidden launch, open from tray or Dock
│   │   ├── background.ts      # Menu bar icon and Dock hiding, from preferences
│   │   ├── tray.ts            # The menu bar icon and its menu (state in tray-state.ts, bytes in tray-icons.ts)
│   │   ├── login-item.ts      # Open at login, and whether this launch came from it
│   │   ├── fix-env.ts         # Restores the login shell PATH in packaged builds
│   │   ├── services.ts        # Spawn sources and the init of MCP, memory, agents, background
│   │   └── menu.ts            # Native app menu
│   ├── chats/                 # Conversations: start, branch on demand, archive, folders, titles, handoff, session push
│   ├── saved-agents/          # Saved agents: run, scheduler, agent-to-agent tools, drafts, spawn note
│   ├── memory/                # Memory: install, the one kioku queue, memories, pointers, journal tail, spawn source
│   ├── nex-mcp/               # Nex MCP server: HTTP server, per-session tokens, tool registry, tools/
│   ├── preload/
│   │   ├── index.ts           # Context bridge (typed API surface)
│   │   └── index.d.ts         # Preload types (NexAPI interface)
│   ├── ipc/
│   │   ├── channels.ts        # IPC channel constants (typed)
│   │   └── handlers.ts        # IPC handlers (wired to repositories)
│   └── db/
│       ├── database.ts        # SQLite connection, init, close
│       ├── migrations.ts      # Schema versions (incremental migrations)
│       ├── types.ts           # Entity types (Workspace, Project, Worktree, Task, etc.)
│       └── repositories/
│           ├── workspace.repo.ts
│           ├── project.repo.ts
│           ├── worktree.repo.ts
│           ├── task.repo.ts
│           ├── saved-agent.repo.ts
│           ├── agent-schedule.repo.ts
│           └── settings.repo.ts  # Key-value settings (window state, preferences)
│
├── web/                       # React / UI (renderer process)
│   ├── index.html             # Entry HTML (shell skeleton for instant load)
│   ├── main.tsx               # React entry (react-scan in dev)
│   ├── App.tsx                # Root component (ErrorBoundary + Titlebar + Router)
│   ├── routes/
│   │   ├── home.tsx           # Overview and Tasks
│   │   └── settings.tsx       # Settings page
│   ├── components/
│   │   ├── layout/            # App structure (app-shell, titlebar)
│   │   ├── atoms/             # beautiful-ui building blocks
│   │   ├── primitives/        # beautiful-ui primitives
│   │   └── error-boundary.tsx # React error boundary
│   ├── hooks/
│   │   └── use-system-theme.ts
│   ├── stores/                # Zustand stores
│   │   └── settings.store.ts  # Theme preference
│   ├── lib/
│   │   ├── utils.ts           # `cn()` — clsx + tailwind-merge
│   │   └── theme.ts           # applyTheme / getTheme
│   ├── assets/                # Images, SVGs
│   │   └── brand/           # Nex logos: original SVGs and the nex-mark.webp the app renders
│   ├── styles/
│   │   └── globals.css        # Tailwind + theme variables + scrollbar styles
│   └── types/
│       └── env.d.ts           # Vite types
│
├── build/                     # Build & packaging config
│   ├── electron-builder.yml   # Electron builder config
│   ├── entitlements.mac.plist # macOS entitlements
│   ├── tray/                  # Menu bar template icons, source of main/tray-icons.ts (build/ isn't packaged)
│   └── icon.icns
│
├── scripts/
│   └── resign.js              # macOS ad-hoc re-signing (afterSign hook)
│
├── .changeset/                # Changesets config and the pending changesets (one Markdown file per change)
├── .github/workflows/         # checks.yml (every PR) and release.yml (push to main → checks → version PR / tag)
├── CHANGELOG.md               # Written by Changesets when a version is released; never edited by hand
│
└── .claude/skills/            # Agent skills (frontend-design, vercel patterns, etc.)
```

## Commands

```bash
pnpm dev              # Start dev server
pnpm dev:demo         # Dev with a mock API and sample tasks (src/web/demo/), for screenshots
pnpm build            # Typecheck + build
pnpm build:mac        # Build + package for macOS (includes re-sign)
pnpm check            # vp check: Oxfmt + Oxlint
pnpm lint             # Oxlint
pnpm fmt              # Oxfmt
pnpm test             # Vitest (pure lib/ and store logic)
pnpm typecheck        # TypeScript check (node + web)
pnpm changeset        # add a changeset (Claude writes them by hand, see Releases)
```

## Architecture

### Native ↔ Web separation

- `src/native/` runs in Node.js (Electron main process). Has access to filesystem, git, pty, etc.
- `src/web/` runs in the renderer (browser). Pure React UI.
- Communication via a **typed preload API**. The renderer accesses `window.api.*` — never `ipcRenderer` directly.
- Preload exposes explicit functions only (e.g. `window.api.getWorkspaces()`). Never expose a generic `invoke` or raw `ipcRenderer` to the renderer.
- Types for the preload API live in `native/preload/index.d.ts` (`NexAPI` interface).

### Data layer

- **SQLite** via `better-sqlite3` runs in the main process. DB file at `~/Library/Application Support/Nex/nex.db`.
- **Repositories** in `native/db/repositories/` provide typed CRUD functions per entity.
- **Settings** use a key-value table (`settings.repo.ts`) for app preferences, window state, etc.
- **Migrations** are incremental in `native/db/migrations.ts` using `PRAGMA user_version`. Each entry in the `migrations` array is a new version. Never modify existing migrations — always append a new one.
- **Zustand stores** in `web/stores/` cache DB data in the renderer. Hydrated on app mount via `useAppData` hook.
- **Sessions have a kind:** `worktree` (a conversation on its branch), `folder` (a task in a plain
  folder; only a handoff to a plain-folder project still makes one) or `chat` (a conversation that hasn't branched). A
  `chat` in a git project becomes `worktree` in place when it branches (see Chats); `wasConversation`
  tells those rows apart from tasks made by `startWork` by their notes path. A chat's `projectId` is the project it is about, or the workspace's hidden `general` project
  for "No project"; `workspace.store.ts` `load()` splits that one into `generalProjects`, so every list
  reads `projects` and never sees it. Session → workspace and project goes through `lib/session-place.ts`.
- **Main pushes sessions:** anything main creates or changes calls `publishSession` (`chats/session-events.ts`,
  `SESSION_CHANGED`), and the store upserts it by id.
- Data flow: `Component → window.api.* → IPC → Repository → SQLite → response → Zustand set()`

### Chats

Everything starts as a conversation: a session with `kind = "chat"` and no worktree (`native/chats/`),
which becomes a task when it branches (see Branch on demand). `startChat` makes its folder
`<nexDir>/chats/<project or workspace id>/<session id>/` and its notes `<nexDir>/notes/<session id>.md`,
then starts the agent there like a task, with no environment, setup or quick commands. A chat about a
project gets the project with `--add-dir` (and `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1`).
A personal chat belongs to no workspace: it lives in one hidden workspace (`workspaces.kind =
'personal'`, `ensurePersonal`, left out of `getAll()` and of every workspace list; `personalWorkspace`
in the store, which `sessionPlace` and the sidebar model read), is picked as "Personal" above "No
project" (`PERSONAL_PLACE`), gets only the Personal memory and is listed first.
Closing a chat archives it (`sessions.archived`): the folder and transcript stay, and `getAll()` leaves
it out. `workspace.store.ts` keeps them as `archivedChats` (`getArchivedSessions`, reread on every
removal); the sidebar folds them under "Archived · N" at the end of Conversations (`ArchivedChatRow`, the newest
ten, `archivedChats` in `lib/sidebar-model.ts`), ⌘K lists them as "Archived chats" while searching, and
a child's "from `<parent>` · closed" link reopens the parent; `reopenChat` restores and opens one, Open
in Finder shows its folder, and Delete chat (`DeleteChatDialog`, `deleteChat` in `chats/close.ts`) removes the
row, transcript, notes and its own folder under `chats/`. A branched conversation closes like a task
(worktree, branch and environment go) and also loses its chat folder, notes and transcript copies
(`removeConversationLeftovers`). ⌘T opens the new dialog on the most recent project
(`lib/recent-project.ts`), ⌘N on "No project". Saved agents (`saved_agents`,
`agent_schedules`) start chats through `saved-agents/run.ts` (see Saved agents) and branch the same way.

- **Branch on demand** (`chats/start-branch.ts`, `chats/branch-move.ts`): a conversation in a git project
  (`branchable`) can't edit the main checkout (see Agent › Main checkout fence) and calls the
  `start_branch` Nex tool (`branch`, `base?`, `reason?`) when the work needs code, a commit or a pull
  request. `startBranch` resolves the base (asked, else the project's, else `detectBaseBranch`), fetches,
  picks a free name (`branch-name.ts`: the project's prefix, numbered past taken branches, worktree
  folders, task names and environment slugs), then shows the card "Start `<branch>` from `<base>`" (with
  the reason and "Its environment starts too." as body lines) unless the mode is Auto or bypass; automatic
  runs always get it. A Stop before or during the card drops it ("The user stopped this. Nothing
  changed."), and so does a close. `prepareWorktree` (`git/start-work.ts`, shared with `startWork`) makes the worktree (folder and
  environment slug named after the branch), the move is saved as `branch-move:<id>` (`pending`), and the
  turn's end is held (`holdTurnEnd`). At its `result` `moveSession` runs `swapAgent`: it ends the old
  process's stdin and waits for it to exit, then `applyMove` copies the Claude transcript into the
  worktree's project folder (`copyClaudeSessions`), sets the terminals' cwd and `convertToWorktree` keeps
  the same row, id, card and sidebar entry, then runs setup and the environment (`initBranchSetup`).
  The next message carries "[Nex: moved to …]" (`moveAnnouncement`, stage `announce`), which starts the
  new process in the worktree; after a clean turn Nex sends it itself with "Continue with what you were
  about to do.", after a Stop or an error it waits for the user's next message. Messages sent during the
  swap are held and go out after it. The conversation shows "Moved to `<branch>` from `<base>`"
  (`parseMoveBlock`, a `moved` item, or `sessionMoves()` until the announcement is sent) and each step as
  a working line (`branch-progress.store.ts`, `branchStepLabel`); a failed move leaves a `move-failed`
  row and the conversation where it was. "Start a branch" (`StartBranchButton` in both headers and the
  same item in their ⋯ menus, `useStartBranch`, `forceBranch`) moves it while Claude is idle (and retries
  a failed move), named by Haiku from the conversation (`nameBranchFromConversation`), without a card
  and without spending a turn. Conversations with no project or a plain-folder project never branch;
  `reconcileMoves` finishes or drops a pending move at launch.

- **Names:** the title starts as the first sentence of the first message (`taskTitle` in
  `lib/task-branch.ts`; a dot inside a word like `tax.ts` or `39.2` doesn't end it). Branches are named
  by Claude through `start_branch`, or by Haiku when the user forces one; the old rule slug
  (`ruleSlug` in `native/chats/refine-title-parse.ts`: lowercased, accents and symbols stripped, English
  and Spanish stopwords dropped, a mentioned file read as its name, links skipped, the first four words)
  is only the fallback of a forced branch and, with the prefix (`taskBranchName`), the example in the
  project's branch settings. Right after the first message `refineSessionTitle`
  (`native/chats/refine-title.ts`) asks Haiku once: `claude -p --model haiku --output-format json
  --tools '' --no-session-persistence --setting-sources '' --strict-mcp-config
  --disable-slash-commands --system-prompt …` with the message on stdin, the session's account
  config dir, cwd `getNexDir()`, 30 s at most. It sets the title only while it is still the one set at
  start and never touches a branch: branches are named when they are made. Any failure leaves things
  as they are, and it always ends with `publishSession`.
- **Handoff** (`chats/handoff.ts` `chatToTask`, through the `handoff` Nex tool, only for conversations
  with no project): after the card, `startWork` makes a task in the project the chat names, named from the title
  (`handoffSlug`, numbered until free), with the chat's model settings, and resumes the chat's Claude
  conversation in the worktree as "Continue a Claude Code session" does; the task opens and the chat stays.

### Saved agents

An agent (`saved_agents`, UI word "agent") is a reusable Claude setup per workspace: name, icon and
color, instructions, model, effort, mode, connectors (`mcpServers`, `null` = every one), default
project and account. Empty model, effort or mode mean the user's default preference. Every use opens a
new chat with `savedAgentId` (`saved-agents/run.ts`); its instructions reach Claude through the
`agent` spawn source. When the agent limits its connectors, the run starts without its first message,
turns the other servers off with `mcp_toggle` (never `nex`), saves their names (`connectorsOff:<id>`)
and only then sends it; later starts of that chat get them as `permissions.deny` rules
(`mcp__<server>`, `connector-limit.ts`) from the `agent` spawn source. A message with attachments goes
in as `content` and the dialog's model, effort and mode as `agentSettings`, so the first turn already
uses both. Agents of a workspace are ordered with Move up / Move down (`reorderSavedAgents`).

- **Look:** `icon` is one of `AGENT_ICON_NAMES` (the workspace icon names) and `color` a CSS value
  `var(--<token>)` from `AGENT_COLORS` (`saved-agents/agent-looks.ts`), so it themes and works as an
  inline style. Every agent mark in the app is `agents/saved-agent-tile.tsx` (`SavedAgentTile`: the
  colored glyph on a neutral tile, sizes 16, 18, 22 and 30).
- **Dialog** (`agents/app-agents.tsx` → `AgentDialog`, driven by `useAgentDialogStore`): the name and
  look in the header, the workspace pill when creating, instructions, then `SetupSection` lines for
  model, project, connectors, account (with more than one) and triggers; ⌘↵ saves, Delete asks once.
  It opens empty (`show()`), from a draft (`show(draft)`, also what `SAVED_AGENT_DRAFT` does), on an
  agent (`edit(id)`) or from a chat (`fromChat(id)` → `draftAgentFromChat`: title, the chat's model
  settings, project, account and its first message as instructions). Form logic and its phrases are
  in `lib/agent-form.ts`.
- **Create with Claude** (`startAgentInterview`): a chat whose first message asks Claude to interview
  the user and then call `agent_draft`, which opens the dialog with the draft for review.
- **Agent chip** (`agents/agent-chip.tsx`, first in the session strip of an agent's chat): the tile
  and name, opening the instructions, model, connectors, project, schedules and "Edit agent".
- **Agent-to-agent** (`saved-agents/tools.ts`, the `agents` group of Nex tools): `agents`,
  `agent_run(agent, message, project?)` (a visible child chat with `parentId`; asks with a permission
  card first; at most 3 working children per chat and 3 levels deep, same workspace; a launch counts
  from before its card until it settles, and a child counts as working until its first turn ends),
  `agent_message(run, message)` (asks first), `agent_status(run)` and `agent_draft(fields)` (sanitized
  in `draft-input.ts`). When a child ends a turn (`onAgentTurnEnd`), `children.ts` sends the parent
  "`<Agent>` finished: …" with the answer. Nothing is ever written to a working agent's stdin (Claude
  Code would fold it into the running turn): `inbox.ts` holds messages and sends them, joined, 300 ms
  after that session goes idle. `onAgentStopped` has three reasons: `interrupt` ("Send now") touches
  nothing, `stop` (Stop, Esc) interrupts the working children, and `closed` also drops what was held
  for that chat and its per-session state; after a stop, answers already held are still delivered.
- **Schedules** (`agent_schedules`, `saved-agents/scheduler.ts`, rules pure in `schedule-rule.ts`):
  weekly (`weekdays` 0–6 from Sunday, local `HH:MM`) or every N minutes, each with the message it
  starts with. A 30 s tick plus `powerMonitor` `resume` run what is due through `planDueRuns`: one run
  per agent, the latest missed one, marked late (`runLate`) past 2 minutes; the rest only advance.
  `next_run_at` moves before the run starts and `last_run_at` only once it started; an agent whose
  automatic run is still working is skipped, and so is an interval agent whose last run still needs
  the user; agents of hidden workspaces don't run. Saving recomputes `next_run_at` only for schedules
  that are new, changed or never planned (`keepsNextRun`), so a rename keeps a pending late run.
- **Automatic runs** (`runTrigger` `schedule` / `interval`): the `notify` Nex tool marks one
  `attention`; when the first turn ends with an error it becomes `attention` too, otherwise `quiet`,
  and either way its process stops (a reply resumes it). `sessions.run_seen` ends that: an `attention`
  run is seen when the user opens it (`seeRun` from `openTask`, `openFocus`, `selectTask`), any
  automatic run when the user sends it a message (`AGENT_SEND`). A seen run leaves Needs you and the
  menu bar, a seen quiet run becomes a normal conversation in Conversations and the strip, and seen runs are never
  judged again (`quiet-runs.ts`). Every automatic run's first turn fires an "Automatic run" toast.

### Window

- Transparent window (`transparent: true`) to remove macOS native border
- `titleBarStyle: 'hiddenInset'` with custom `trafficLightPosition`
- Window state (position, size, maximized) persisted via `settings.repo.ts`
- Shell skeleton in `index.html` renders before React for instant visual load
- `user-select: none`, `cursor: default`, `-webkit-user-drag: none` on body for native feel
- **Menu bar** (`main/background.ts`, `tray.ts`): "Keep Nex running in the menu bar" shows a template
  icon (with a dot and a count while something needs you: a permission waiting or an unseen automatic
  run with `attention`, outside hidden workspaces; polled every 3 s). Its menu opens Nex, lists what needs
  you (opening one sends the `open-task` Nex command) and quits. With it on, closing the window also
  hides the Dock icon until the window shows again.
- **Open at login**: the Settings row sets the system login item (and the `openAtLogin` preference). A
  launch at login (`wasOpenedAtLogin`, or `--hidden`) starts hidden: the window loads but the
  renderer's first show is skipped, macOS's launch `activate` is ignored, the Dock icon hides and the
  menu bar icon shows for that launch. Unverified: whether macOS 13+ reports `wasOpenedAtLogin` for
  this ad-hoc signed app (nothing passes `--hidden` yet); if it doesn't, the fallback is a LaunchAgent
  that runs the app with `--hidden`.

### Design system (beautiful-ui)

The components are a verbatim copy of [beautiful-ui](https://github.com/slev12397/beautiful-ui)
(MIT), taken so every one of them can then be restyled to match the wireframes (see Design
Reference). Only three things changed on the way in: file names are kebab-case, imports point at
our paths, and comments that broke the [Comments](#comments) rules were removed.

- `components/atoms/` — the shared building blocks: `button`, `chip`, `entity-chip`,
  `progress-ring`, `segmented-control`, `shimmer`, `status-pill`, `stream-text`, `switch`,
  `text-row`, `value-pill`.
- `components/primitives/` — one self-contained file per primitive: `agent-screen`,
  `approval-card`, `chat-composer`, `code-block`, `context-cards`, `diff-table`, `filter-table`,
  `fine-tune-card`, `flowchart`, `glide-menu`, `insight-cards`, `loading-state`, `prompt-bar`,
  `recommendation-card`, `records-table`, `search-list`, `selection-actions`, `sidebar-nav`,
  `streaming-text`, `task-rows`, `thinking-state`, `tool-chips`.
- `sidebar-nav` used a paid icon set (`@central-icons-react`); it now uses `lucide-react`.
- `styles/globals.css` is beautiful-ui's foundation (tokens, `@theme`, shadow-plugin, per-component
  CSS and keyframes) plus a short Nex block at the end for the fonts and the native-feel rules.

**Restyled to the wireframes so far** (these are the ones to use):

- atoms: `button` (primary green · secondary outline · inverse · danger · quiet · destructive;
  sizes 24/28/34/36, optional `kbd` hint), `icon-button`, `kbd` (`Kbd`, `KeyCaps`), `status-dot`,
  `status-pill`, `value-pill` (badges), `chip` (quick commands, `CountChip`), `tabs` (task views),
  `segmented-control` (text or icons), `switch`, `select-button`, `text-field`, `selection-mark`
  (clickable when it gets `onClick`), `option-card`,
  `agent-tile` (`ClaudeTile`), `agent-logo` (Claude or shell), `entity-chip` (`Monogram`, and `WorkspaceMonogram`, the one workspace badge everywhere, fed by `lib/workspace-mark.ts` `workspaceMark`), `meter`, `orbit`,
  `shimmer`, `stream-text` (block caret), `spinner` (`Spinner`, `SpinnerArc` icon), `color-swatches`, `dither-progress`, `dither-field` (the effort slider's dot field), `dither-scene` (`DitherScene`: a dithered sea and sky at dawn, day, dusk or night — `scenePhase` from the hour — with drifting cumulus (clusters of puffs lit from above, clear of the sun or moon at the start), waves, the light's reflection, stars and meteors at night; opaque, drawn at half resolution with a 4×4 screen in three tones (`--scene-<phase>-0..2`), the only colored backdrop in the app; the light theme has its own palettes, paper as tone 0 and the phase's color as tone 2, so `HomeHero` follows the app theme; in Tasks it steps back by phase (`TASKS_SCENE_QUIET`: day dimmed with a filter, washed out in light, dawn and dusk under a 60% veil of tone 0, night as is); `focusRef` centers the quiet area behind that element; the Home background preference (`homeScene`: time of day, a fixed phase or off) goes through `homeScenePhase`; `paused` holds the last frame (see Attention); math in `lib/dither-scene.ts`), `slider` (`Slider`: a range input with a thin track and a round thumb), `checkbox` (square), `search-field` (search input with an optional key hint), `hover-swap` (`HoverSwap`: a row's detail cross-fades into its hover action), `expand` (`Expand`: a detail opens and closes by height and fade; its content mounts on first open), `side-scroll` (`SideScroll`: a row that scrolls sideways — wheel too — with a dark blurred fade on each edge that has more, centering the `data-scroll-focus` item when `focusKey` changes), `inline-code`, `inline-rename` (`InlineRename`) and `editable-text` (`EditableText`: text that turns into `InlineRename` on click, used for the task title), `service-chip` (`ServiceChip`: a status dot and a service name, pressed while its detail is open), `nex-logo` (`NexLogo`, the isotype on its own — never inside a tile — and `NexWordmark`), `logo-tile` (connector and MCP
  logos). `segmented-control` also has a `bar` variant (icon-only, full width) and `switch` /
  `selection-mark` take `size="sm"`.
- primitives: `menu` (`Menu`, `MenuItem`, `MenuLabel`, `MenuSeparator` over `GlideMenu`),
  `anchored-popover` (opens a menu above its trigger, closes on outside click or Esc),
  `modal-card` (`ModalCard`, `StatusIcon`), `overlay` (the scrim behind the new task dialog and ⌘K), `toast` (`Toast`: no icon — a status line with a flat dot or spinner, its word and the
  meta, then title, body, code, tips, progress or a countdown bar; one filled action at most; solid
  surface, close on hover; `CompactToast` is a dot and one line), `toaster` (Sonner's `Toaster`, mounted once in `app-shell.tsx`; toasts are fired with `notify` /
  `notifyCompact` from `lib/notify.tsx`, which render our cards through `toast.custom` and dismiss on
  any action; the stacked ghosts are styled in `globals.css`; `task/app-agent-toasts.tsx` fires needs you, done, stopped, pushed and pull request toasts for tasks you are not looking at, copy in `lib/agent-toasts.ts`; `hooks/use-limit-warnings.ts` warns at 80% and 95% of an account's limit, once per window), `setting-row`
  (`SettingsCard` with label and trailing actions, `SettingsGroupHeader`, `SettingRow`),
  `select-menu` (`SelectMenu`: a `SelectButton` that opens a checked `Menu`), `key-value-list`
  (`KeyValueList`: editable `NAME = value` rows, used for environment variables), `command-rows`
  (`CommandRows`: a target select and a command per row, used for prepare steps), `disclosure`
  (`Disclosure`: a chevron row with a label and a one-line summary that opens its content with `Expand`).
- app composites: `layout/` (`TitlebarView` with `SearchButton`, `UsagePill`, which opens the `usagePanel` slot, and a sun or moon button that switches between light and dark), `sidebar/`
  (`Sidebar`, `SidebarRail`, `SidebarSections`, `TaskRow`, `AgentRow`, `SectionLabel` and its round
  `SidebarAction`, `DeleteAgentDialog`, `ProjectsPopover`, `ProjectRow`, `WorkspaceHeader`,
  `SidebarLink`, `NewWorkspaceRow` — the inline name field with its color and badge popover — and
  `AddProjectRow`; the links are New ⌘T (a new conversation; ⌘N opens it on "No project"), Overview and Tasks; below them
  `sidebarSections` (`lib/sidebar-model.ts`, from `sidebarEntries`) builds "Needs you" (only while
  something waits: a waiting agent, a pending permission or an unseen automatic run marked `attention`;
  those rows leave their own section), then Agents and Conversations (chats and tasks in one list, so a
  row stays put when it branches; a branched row ends with a branch icon), each with a `+` and shown only when it has something (⌘K has New agent); an agent row
  (`SavedAgentTile`) starts a chat with it (⋯: New chat, Edit agent, Move up, Move down, Delete) and
  its automatic runs that found nothing fold under it into one "N checks · nothing new" row
  (`SidebarDisclosure`, shared with Archived), whose runs open in focus, from ⌘K too, since the strip
  leaves them out; a chat row ends with its agent's tile, or the workspace badge when
  there are several workspaces, plus a clock for automatic runs ("late" when it ran late); idle rows
  past eight in a section hide behind "Show N more"; a row's context menu opens it in focus, minimizes
  it and closes it; workspaces and projects and all their actions live in the footer's
  `ProjectsPopover`; task rows show a starting orbit, a green globe while the environment runs or a red one when it is down, workspace badges are an initial,
  an icon (`lib/workspace-icons.ts`) or an image, picked with `WorkspaceBadgePicker`; minimizing
  (`sessions.minimized`) takes a row off the Tasks strip and keeps it in the sidebar, opening it
  restores it; a hidden workspace (`workspaces.archived`) leaves the sidebar, Tasks, ⌘K and toasts
  with its tasks, its environments pause, and Settings shows it again — `shownSessions` /
  `stripSessions` in `lib/sidebar-model.ts`, and `stripSessions` also leaves quiet automatic runs out;
  `environments` is a footer slot, the lists scroll, and the rail shows the same sections as icons
  (a chat icon, a branch icon once it branched, or the agent's tile, with a green, orange or red badge) and keeps the footer's
  Environments, Projects and Add workspace as icon buttons; a popover opened inside another registers with it through
  `AnchoredPopover`, so using it doesn't close the outer one; `layout/sidebar-frame.tsx` animates the
  width, swaps rail and sidebar and toggles on ⌘S), `task/`
  (`TaskCard`, `TaskHeader`, `TaskTabBar`, `Conversation` blocks `UserBubble` · `AgentText` · `ToolRow`
  · `InlineDiff` · `ToolOutput` · `WorkingLine`, `PermissionCard`, `QuestionCard`, `EnvButton`, `TaskEmptyState`;
  `blocks` — every tool call is a `BlockRow` with an optional `BlockDetail` body (`DiffLines`,
  `OutputLines`, `FileList`, `GrepMatches`, `WebResults`, `ImagePreview`, `ConnectorList` — a bare
  `/mcp` run lists the servers live from `mcpStatus`, its text as fallback); `block-cards` (`TodoPlan`,
  `SubagentCard`, `ParallelAgents`, `PlanApproval`, `PullRequestCard`, `UsageLimitCard`,
  `TurnSummary`, `SystemDivider`, `SystemRow`); `agent-flow` (`ThinkingLine`, `ThoughtToggle`,
  `StreamingParagraph`, `QueuedMessage`, `ResponseActions`, `ContextMeter`); `markdown` (`Md*`,
  `CodeBlock`); `AppTaskCard` serves tasks and chats: a chat's header meta is "`<project or
  workspace>` · Chat · $cost" (plus a clock, and "late", for automatic runs), its tabs are Agent, Notes
  and Shell (a stored Changes view falls back to Agent), it has no environment button, quick commands,
  branch copy or "Open in IDE", and its ⋯ menu adds "Save as agent" (`useAgentDialogStore.fromChat`,
  branched conversations too); in a git project the header and ⋯ have a quiet "Start a branch",
  disabled while Claude works or a move runs; the card keys on `kind`, which flips live when it
  branches, and gains Changes, the environment button, branch meta and quick commands;
  closing a chat (`task/close-task-dialog.tsx`, `kind: "chat"`) says it is archived with its files
  kept and counts no uncommitted files, and closing a branched conversation adds a "Conversation ·
  Deleted" row; `AppTaskNotes` rereads the notes when a Nex tool writes them
  (`notes-changed`, `lib/session-notes.ts`), and the old view's pending autosave is dropped so it
  can't overwrite Claude's text),
  `composer/` (`Composer` holds its own menu state; `ComposerPill`, `ContextRing`, `PermissionChip` +
  `PermissionMenu`, `ModelChip` + `ModelMenu` with `EffortSlider` (X-high/Max dither green, Ultracode
  violet as the last step), `AddMenu` + `ConnectorsMenu`, `DictateButton` +
  `DictationMenu` + `VoiceOrb` + `LevelMeter`; `RichEditor` is the tiptap input — `@` and `/` open
  `FilePicker` / `CommandPicker` and insert `FilePill` / `CommandPill`, a pasted or typed link becomes a
  `LinkPill` (read from the URL only, `lib/link-preview.ts`; the node lives in `link-pill-node.ts` and the
  new task `DetailsEditor` uses it too), 20+ pasted lines become a card, and
  images or files land in the `AttachmentTray` (`DropOverlay` while dragging)), `changes/`
  (`ChangesView` in the task card and the side panel, which opens and scrolls to a `fileRequest`;
  `DiffList` is the `@pierre/diffs` `CodeView` with our `DiffFileHeader` as each file's header,
  the "nex" CSS-variable syntax theme and the `.nex-diff-list` overrides in `globals.css`;
  selecting line numbers opens `SelectionAsk`; labels in `lib/diff-range.ts`), `notes/` (`NotesView`
  autosaves with "Saved · 2m ago" and "Send to Claude"; `NotesEditor` is tiptap with markdown
  in and out (`@tiptap/markdown`) — only what markdown can store, so no text color or underline —
  to-do lists and a `FormatToolbar` bubble on selection), `terminal/`
  (`ShellView` = `TerminalTabs` + one `TerminalSurface` (xterm) per terminal, themed from the
  palette by `lib/terminal-theme.ts`; `PtyTerminal` attaches through `pty-link.ts`, see Attention), `browser/` (`AppTaskBrowser` = `BrowserPanel` (`AddressBar` with back, forward, reload or stop,
  the phone width toggle and a menu with "Open in your browser" and "Copy address") over
  `BrowserViewport` holding a real `<webview>` (`BrowserWebview`, partition `persist:nex-browser`,
  because the window's CSP header is set on the default session); `BrowserStart` when there is no
  page yet, with the task's addresses as shortcuts; `BrowserError` over a page that failed to load;
  typed input goes through `normalizeAddress` in `browser/address.ts` (http for `localhost`, `.nex`,
  `.localhost` and private IPs, https otherwise, a search for anything with spaces, other schemes
  refused); the last address and width are remembered per task for the session; `BrowserTabs`,
  `BrowserMenu`, the annotate overlays (`ElementHighlight`, `AnnotateToolbar`) and the composer's
  `ElementCard` attachment for a picked element aren't wired yet; while Claude drives the browser
  (see Nex tools) the panel shows `ClaudeBrowsingBanner` (a green `DitherField` over half its width, the status in
  `Shimmer`, Take over), the breathing `browser-aura` ring and `ClaudeCursor` for 8 s after each action (the banner opens and closes with `Expand`)
  (`agent-browser.store.ts`); the cursor stays mounted and slides 400 ms to each click (main waits for it
  before clicking while the panel is in view), its label flips at the viewport's edges and a click
  ripples once), `session/` (`SessionStrip`, `SessionChip`,
  `SessionPopover`; `AppSessionStrip` wires `TaskSessionStrip`: the saved agent's `AgentChip` first,
  then `EnvironmentChip` (dot, main address and state from `envChipLabel`, opening the real `EnvMenu`;
  "Open" puts the address in the side panel's browser) or `EnvironmentOffChip` for tasks only, the
  session chip (account and model, `SessionInfoPopover` with mode, effort, spend and Copy session
  ID), the context chip (the composer's `ContextCard` with Compact now) and the connectors chip
  (`ConnectorsPopover`: Sign in or Reconnect per server, Manage connectors); the right side is spend
  and age (`stripSummary`); labels are pure in `session/strip-labels.ts`), `task-view/`
  (`AppExpandedTask`, the focus view `routes/home.tsx` shows while `focusedTaskId` is set:
  `TaskViewHeader` (Back to tasks, title you can rename, status, "Start a branch" for a conversation
  that can branch, the meta line — `TaskMeta` "project / branch ← base" (with the agent's tile, the
  clock and the parent link a branched conversation keeps), or `ChatMeta` "workspace or project · Chat" with the saved agent's tile and name and
  a "from <parent>" link that opens the parent in focus, or reopens it when it was closed — the panel toggle and ⋯
  with Rename, Minimize, Open in Finder / <editor> / <terminal>, Copy branch name, Save as agent for
  conversations and Close; the session chips (`AppSessionStrip inline`) sit on the header's right, before the quick commands; below 1080px of
  width they drop to a second header row (container query), so there is no strip row), the environment banner for tasks, `TaskChat` (the same
  `AppTaskAgent` as the card, centered) and `TaskDock`; the dock's tabs come only from
  `dockTabsFor(kind)` (only a worktree task has Changes; chats and folder tasks get Browser, Shell and Notes) and `dockFor` / `dockTab` (`lib/dock.ts`) fall back to the first tab
  for a tab the kind lacks; open, tab and expanded live in `workspace.store` `dock[id]`; the panel's left edge resizes it (`ResizeHandle edge="left"`, 600px up to the view minus 360px
  of chat, double-click back to 600; one `dockWidth` preference for every task); Expand makes the panel fill the
  view and the chat comes back with Show chat; the browser stays mounted once opened and is hidden
  with `visibility`, never `display: none` (a hidden webview reloads), so switching tabs or closing
  the panel keeps its page; without an agent terminal the shell takes the chat column and the Shell
  tab is left out; the side panel's changes are the same `ChangesView` as the card (the `panel`
  variant when expanded) and follow `fileRequest`; the header carries the same quick
  commands, "Started by Claude" and open-with actions as the strip card (`AppQuickCommands`); ⌘↵ (`useFocusHotkey`, only while no dialog, menu, ⌘K, new
  task or agent dialog is open) toggles focus for the active task, Esc (a `useHotkey` targeted at the
  view's root `<section>`, which takes focus when the view opens) goes back when Claude is idle, you
  aren't typing, no dialog or menu is open and no other handler took the key (it checks
  `defaultPrevented` a tick later, which is how the image viewer keeps its Esc), and ⌥1–4 switch the
  dock tabs; quick commands stay
  on the strip card), `agents/` (the agent dialog, chip and tile; see Saved agents), `home/`
  (the sidebar's Overview and Tasks links switch `homeView` in `workspace.store.ts`; opening a task goes to Tasks; `AgentStrip`, the Tasks view — freely scrolling task cards with the previous one peeking, `StripSummary` in a glass pill and a
  scroll map; the pill's `TaskGroupingToggle` (the `taskGrouping` preference) turns it into tabs: `WorkspaceSwitcher` (the workspace's badge and counts next to the pill; with two or more workspaces a menu with "All workspaces" first, the default, then each one, `groupByWorkspace`; kept in the `tabScope` preference) and `TaskTabs`, browser-like tabs of every open task (each with its workspace badge) or of that workspace's tasks (status dot, × minimizes, dragged to reorder with `useStripDrag` and its `DragTargets`; ⌘1–9 and ⌘←/→ follow them), then `TabPicker` (a `+` menu with New conversation and the workspace's minimized tasks to reopen) over one card that fills the width (`AppTaskCard fill`); every card stays mounted, the others `invisible` and `inert`, and dragging a card by its header (`data-drag-handle`, `hooks/use-strip-drag.ts`) reorders tasks (`reorderTasks`), over the same full-window scene (`HomeBackdrop`) — `HomeHero`, the Overview in `routes/home.tsx`: the greeting, `HomePrompt`
  (the same message field and pills as the new dialog over `hooks/use-task-fields.tsx`; it opens on
  the most recent project (`lib/recent-project.ts`), placeholder "Ask anything", and always starts a
  conversation; `AppHomePrompt` wires it through `hooks/use-new-task-launcher.ts`, which `AppNewTask` uses
  too; Home's status items, stats and the workspace rows of Tasks come from `sidebarEntries`, so loose
  chats count and group with their workspace) and `HomeStats` (`HomeStat` tiles: conversations by state, which opens Tasks, those on a branch when there are any (`conversationCounts`), saved agents with their next run, spend today, the usage limit and environments; `lib/home-stats.ts`, counts in `lib/task-status.ts`) over `DitherScene`; the route renders one `HomeBackdrop` for Overview and Tasks (so switching never redraws it, `HomeHero backdrop={false}`), which `fullWindow` portals into the app shell's backdrop layer
  (`layout/app-backdrop.tsx`) with `ChromeGlass` (`layout/chrome-glass.tsx`), one blurred `bg-page-glass` layer clipped to the
  titlebar and sidebar so the blur runs on without a seam (titlebar and sidebar themselves have no background); `TasksEmpty` (Tasks with nothing running) and
  `AddAgentSlot`, the dashed card next to the only task), `new-task/`
  (`NewTaskDialog` over a `scrim`: one message field (`DetailsEditor` `variant="message"`: the
  title-sized placeholder "What should Claude do?" while empty, body size once you type; `@` opens the
  composer's `FilePicker` over the project's files and inserts a `FilePill`, sent as `@path`; pasted
  links become `LinkPill`s, pasted or dropped files go to the `AttachmentTray`), then the `FieldPill`s —
  project (`ProjectPicker`: "No project" first, one per workspace when there are several, then projects
  by workspace; the pill shows "No project · badge"), agent (`AgentPicker`: the workspace's saved agents
  above the Claude accounts; picking one fills model, effort, mode, account and default project from
  it), model, mode and, when the project has past Claude sessions, "New conversation" or the one to
  continue — and "Start ⌘↵" (`StartButton`). No kind control, worktree toggle or branch preview:
  Claude names the branch when it needs one (see Chats › Branch on demand), and creating a saved agent
  lives in the sidebar's `+` and ⌘K. ⌘T opens it on the most recent project, ⌘N (or
  `useNewTaskStore.show(undefined, { place: "none" })`) on "No project", and `{ savedAgentId }`
  preselects an agent. `hooks/use-task-fields.tsx` holds the fields (`NewTaskDraft` = message, project
  or null, workspace, agent, savedAgent, model, effort, mode, attachments, resume) and
  `hooks/use-new-task-launcher.ts` starts it: a conversation with `startChat` (title = the first
  sentence), a saved agent with `runSavedAgent` (then `configureAgent` when the model, effort or mode
  were changed in the dialog).
  After the start the renderer calls `refineSessionTitle`), `usage/` (`UsagePanel` opens from the titlebar's `UsagePill`:
  `AccountSwitch`, `SessionLimit` with the projected end of the window, `WeeklyLimits` (the week and each
  model's own week from the account's `limits`, `weeklyLimits`), `SpendTrend` sparkline, `SpendBreakdown` (today's
  spend as rereading context, caching context, replies and new input, `costPartsOf`) and the tasks and chats that
  spent it with their average context per request (`averageContext`, from the request count of `usage_events`), by title, a loose chat under its workspace's name; tones and the sparkline math live in `lib/usage.ts`; the summary is shared through `usage-summary.store.ts`, and each task header shows its spend with `useTaskCost`, past conversations of the task included), `command/` (`CommandPalette` — ⌘K over a
  scrim with tasks, files and actions; ranking in `lib/command-search.ts`; ↑↓ moves one sliding
  highlight, ↵ opens, ⌘↵ on a task opens it in focus; "Search memory" (or "Search memory for “…”"
  while typing) switches ⌘K to its Memory mode (`command-palette.store.ts` `mode`, a "Memory" pill in
  the field, Backspace on an empty field goes back): results come from main already ranked
  (`CommandGroup.ranked`), ↵ opens the memory sheet, ⌘↵ and "Search memory in a new chat" start a chat
  that asks Claude to look it up), `memory/` (`MemoryUsedRow` and `MemorySavedRow` are the
  conversation rows, "Used N memories" opening a `MemoryHitList` with a source pill per memory and
  "Saved to <name> memory · <title>" with Open on hover; `MemorySheet` is one memory over a scrim
  (`AppMemory`, opened from `memory.store.ts` `openSheet`): its source, title, "Saved by Claude in …",
  the body as markdown, Used in, Forget (asks twice) and "Change in a chat"; `MemorySettings` is
  Settings › Memory (`AppMemorySettings`); `useMemoryChat` starts a chat about a memory in the right
  workspace or project, prompts in `lib/memory-chat.ts`), `settings/` (`SettingsPage` — the `/settings` route (titlebar gear, ⌘,), controlled: `AppSettings` feeds it the
  real data and writes `preferences.store.ts` (`lib/preferences.ts` holds the defaults; main reads the
  same `preferences` setting for quit, shell and extra agent arguments); one page built from section
  data so search (`lib/settings-search.ts`) filters rows and drops empty sections; only options that
  do something are listed; `SettingsIndex`
  follows the scroll with a sliding marker and jumps on click; `AccountList` + `RemoveAccountDialog`,
  `WorkspaceCard`, `RuntimeCard` (Colima, `.nex` addresses, ports other apps hold, Restart and Repair) + `RemoveEnvironmentsDialog`, `ShortcutRow` records a new shortcut (`lib/shortcut.ts`);
  `LicensesView` + `LicenseSheet` read `assets/licenses.json`; defaults and options in
  `settings-values.ts`; its dialogs use `Overlay fullWindow`, which portals to the body so the scrim covers the whole window and the dialog sits in its center),
  `onboarding/` (`OnboardingFlow` runs Welcome and the six steps — `AgentStep` (ready, signed out,
  missing), `WorkspaceStep`, `ProjectStep`, `EnvironmentsStep` (offer, running,
  ready, unsupported, failed), `MemoryStep` (memory is off until turned on here or in Settings;
  the project's own memory is a switch, applied on Continue), `FirstTaskStep` — over `OnboardingChrome` and the `OnboardingStep`
  layout (⌘↵ runs the primary action); `AddAccountDialog` covers every sign-in stage; `CheckList`
  and `OnboardingPanel` are shared; environment progress and sign-in come in from props), `projects/`
  (`AddProjectDialog`: `RepoDropZone` (any folder: `repoAt` only refuses what isn't a directory) + `FoundRepos` (git repos from `native/git/discover.ts`) + `AppCloneRepo` / `CloneRepoPanel` (GitHub through `gh`, or a git URL), then `PickedRepo` and one `SetupSection` per
  line — `BranchEditor`, `WorktreeSetupEditor`, `EnvironmentEditor` (`projects/environment-editor.tsx`:
  one sentence and a test status line with "Test it", issues folded into one line, services as
  `ServiceChip`s grouped "You open" / "Runs in the background" / "Data" (`serviceRole`; the Data
  group ends with a "Seed and migrations" disclosure), a chip opens its
  `ServiceDetail` (`projects/service-detail.tsx`: command and memory, "Opens at" `<short>.{task}.nex`, the rest under Advanced) below
  its group; Add service and Detect again at the bottom; helpers in `lib/project-environment.ts`), `QuickCommandsEditor`, and
  last, only while memory is ready, "Tasks and chats here share <project> memory" (`ProjectConfig.memory`,
  `ProjectMemoryEditor`; a new project shows it with a New tag and turns it on after `createProject`); the dialog never grows past the window: header
  and actions stay put and the body scrolls (`quiet-scroll`), for adding, editing and onboarding; each
  line's sentence comes from `lib/project-summary.ts`; a folder that isn't a git repo (`ProjectConfig.git`,
  from `inspectRepo`) shows one static "Not a git repo" line instead of branch, worktree setup, environment and
  quick commands (conversations there never branch, so none of them would run), saves no branch settings and
  gets no detected environment (`PROJECT_CREATE` only detects one for git repos); onboarding's `ProjectStep` drops
  the branch prefix and quick commands the same way, and the remove dialog drops the branches row. `@` file
  pickers (`listWorktreeFiles`) walk a folder that isn't git instead (`git/folder-entries.ts`: no dotfiles or
  `node_modules`, 6 levels, 5000 files); the base branch, pull and worktree setup are saved on the
  project and `native/git/start-work.ts` applies them: start from `origin/<base>`, copy files, run install and
  script in a "Setup" shell), `environment/` (`EnvTaskButton` = the tab bar
  `EnvButton` (running, starting, paused, down, waiting) + `EnvMenu` (a service whose port another app
  holds shows it in orange); `EnvBanner` under the tab bar for starting, paused, a service down,
  waiting for memory or a published port in use (`EnvBannerSlot` opens and closes it by height); `EnvStartStatus` inside
  `TaskEmptyState` (`BootStatus`: the effort slider's `DitherField`, mirrored, behind the label and count); `EnvironmentsMeter` in the sidebar footer opens `MachinePopover` (memory used by Nex containers against the memory budget);
  `AddressStatus`; closing a task is `task/close-task-dialog.tsx`, which lists the
  environment's data and address; `environment/app-task-environment.tsx` (`AppEnvButton`, `AppEnvBanner`,
  `AppEnvStartStatus`) wires them to the task states in `environments.store.ts`, mapped by
  `lib/task-environment.ts`). The pieces take plain props; the `App*` components wire them to the stores.

The other beautiful-ui primitives are still in their original look and are not shown anywhere yet.

**Component gallery:** the `design-system` branch keeps the dev-only gallery of every restyled
component as it was; `main` no longer ships it.

### Theming

All colors use CSS variables defined in `globals.css`. Never hardcode colors in components; the
only exception is inline `style` for dynamic colors passed as props (e.g. workspace color).

- The palette lives in `:root` (light) and `.dark` (the wireframe palette — the default). **A theme
  only overrides these variables**, and `@theme inline` turns them into utilities:
  surfaces `page` · `canvas` · `surface` · `surface-raised` · `elevated` · `inset` · `bubble` (your messages); fills `field` ·
  `hover` · `hover-2` · `glass` · `page-glass` · `surface-glass` · `card-glass` (task cards over the scene); ink `ink` … `ink-6`, `inverse`; lines `line-soft` · `line` ·
  `line-chip` · `line-strong` · `line-focus` · `ring-idle`; brand `accent` (logo green #33843F) ·
  `accent-hover` · `accent-ink` · `accent-tint` · `on-accent`; semantic `green` · `orange` · `red`
  (`red-solid` for filled) · `blue` · `violet`, each with a `-tint`; identity `claude` · `claude-tile`; overlay `scrim`.
- Type scale: `text-3xs` 10 · `2xs` 11 · `xs` 12 · `sm` 13 (body) · `base` 14 · `md` 15 · `lg` 16 ·
  `xl` 20 · `2xl` 24 · `3xl` 30. Radii: `rounded-chip` 6 · `control` 8 · `field` 10 · `menu` 12 ·
  `panel` 14 · `sheet` 18 · `card` 22 · `full`. Shadows: `shadow-hairline` · `btn` · `solid` · `tab` ·
  `track` · `card` · `raised` · `overlay` · `modal` · `focus`.
- **Themes:** the active theme is the `dark` class on `<html>`, set by `applyTheme` in `lib/theme.ts`.
- **No gradients or colored backgrounds.** No aurora/blob washes, glows, or gradient-filled buttons and
  tiles — surfaces are flat tokens, depth comes from surface steps, rings and shadows only.
- **Monospace is for code only:** code blocks, inline code, the terminal, diffs, tool output, shell commands
  and CLI arguments. Paths, branches, file names, tab names, chips, versions, times and other metadata use
  the regular font (`tabular-nums` for numbers that change).
- **Never use uppercase text** anywhere in the app — no `uppercase`, no all-caps copy, no wide tracking
  on labels. Section labels are sentence case ("Workspaces", not "WORKSPACES").

Keep in sync when changing the palette:

- The pre-React skeleton in `index.html` repeats the `#shell` background inline (it paints before
  Tailwind loads).
- `lib/theme.ts` `getTheme()` feeds third-party renderers that cannot read CSS variables.

### Motion

Motion is CSS only, respects `prefers-reduced-motion` (handled in `globals.css`) and should feel like
beautiful-ui everywhere:

- **Every clickable gets `interactive press`.** `interactive` is the 150ms ease-out transition for
  color, fill, ring and scale. The press scale depends on size, so every element shrinks about the
  same few pixels: `press` (0.97) for small controls, `press-wide` (0.985) for rows, fields and wide
  pills, `press-large` (0.995) for cards. Never on disabled controls.
- **Lists and menus use `GlideMenu`**: one hover layer that slides between `data-menu-row` rows,
  instead of a hover fill per row (menus, sidebar links and task lists, the rail, popover actions).
- **Tabs and segmented controls slide their thumb** (`useSlidingThumb` + `glide-thumb`).
- **Overlays enter, never pop:** menus, popovers and dialogs use `enter-pop`, toasts `enter-toast`.
- **Nothing appears on hover without a transition:** an action that replaces a row's detail on hover
  goes through `HoverSwap` (cross-fade and a small scale, in step with the glide); anything else
  revealed on hover fades with `transition-opacity`.
- The focus view is a container transform (`lib/view-morph.ts`, from the card's rect saved on click):
  opening grows the surface with a `clip-path` (300ms, drawer curve) and fades the content in late;
  closing mounts the strip under the view (`useFocusMorphStore` `closing`), fades the content out and
  shrinks the surface onto the card's current rect while it fades and the card's content fades in. The
  strip keeps its scroll across focus (`scrollMemory` in `agent-strip.tsx`). The view fills the area beside the sidebar edge to edge, and while it is
  open `ChromeGlass` turns solid (`bg-surface`, 200ms) and drops its blur once opaque, so titlebar, sidebar and view are one surface. ⌘↵ and reduced motion stay instant.
- Rotations and toggles animate (chevrons, the switch knob); long-running agent states use `Shimmer`
  (the `shimmer-text` class) or `Orbit`.
- **Nothing animates unseen:** under `[data-attention="background"]` or `"hidden"` (set on a task's
  agent view, see Attention) every CSS animation is paused, and a sent bubble's sparkle runs once,
  looping only on hover.
- Focus is a 2px outline that follows the element's radius; fields use `shadow-focus`, and `GlideMenu`
  rows show focus with the sliding highlight instead of an outline.

### Titlebar

The app uses `titleBarStyle: 'hiddenInset'` for native macOS look. `layout/titlebar.tsx` is a 48px
drag region; its contents are being rebuilt from the wireframes (see Design Reference).

All interactive elements inside the titlebar must have `WebkitAppRegion: 'no-drag'`.

### Agent

Each task runs Claude Code headless, one process per task, in `native/agents/agent-runner.ts`:
`claude --print --input-format stream-json --output-format stream-json --include-partial-messages
--permission-prompt-tool stdio`, with `--session-id` for a new conversation and `--resume` after.

- **In:** user messages and control requests (`initialize`, `interrupt`) as JSON lines on stdin.
- **Out:** each line goes out as `AGENT_EVENT` through the session's stream gate (see Attention), live
  `user` lines with their tool result clipped by `slim`; `stream_event` deltas are the live text, and
  `result` ends the turn (`AGENT_STATE`). `can_use_tool` control requests become Nex permission
  cards (`agents/permissions.ts`); "Always allow" returns Claude's own `permission_suggestions`.
- **History** is the transcript Claude writes (`agents/transcript.ts`); live messages carry the same
  `uuid`, so `lib/agent-live.ts` merges both without duplicates.
- **Composer chips:** model and permission mode change live (`set_model`, `set_permission_mode`);
  effort only exists as a flag, so the process restarts between turns. Saved per task in
  `agents/agent-settings.ts`, which also maps the composer's ids to the CLI's. An empty effort
  ("Default", the default preference) sends no `--effort`, so Claude Code's own setting or its
  model default applies; the slider shows "Default" with no thumb until a level is picked. Tasks
  saved with the old `high` default were moved to Default by a migration.
- **Idle compaction** (`agents/idle-compact.ts`): Claude Code only compacts an idle session before the
  1 h prompt cache expires when it is interactive, never under `--print`, so Nex does it: 54 minutes
  after a turn ends, a live idle process with at least 200k tokens of context (from the last main
  assistant message's usage) gets `/compact`, unless the account's `settings.json` sets
  `idleCompaction` or `autoCompactEnabled` to false, a message is held, or the timer fired after the
  cache expired (the Mac slept). Any send, stop or exit cancels it; its `result` fires no turn-end
  listeners and is forwarded marked `nex_idle_compact`, so no toast says the task is done.
- **Questions and plans** arrive as `can_use_tool` for `AskUserQuestion` and `ExitPlanMode`; they render as
  `QuestionCard` / `PlanApproval` and answer with `updatedInput` (`answers`, or `response` when typed).
- **Messages sent while Claude works** go to stdin at once and Claude Code folds them into the running
  turn at its next step (verified on 2.1.322). Every message carries a `uuid` from the renderer, which
  `--replay-user-messages` echoes back; main keeps the ones written mid-turn (`steering`,
  `agents/steering.ts`), forwards only their replays (the bubble lands where Claude read it) and drops
  the rest. Messages that came after the last step get one more turn (several are joined): that first
  `result` is tagged `nex_turn_continues` and ends nothing, and 15 s without the replay ends the turn
  anyway. In the transcript they are `queued_command` attachments, read back as user lines with that
  uuid. Until then the renderer shows a `SteerMessage`; "Send now" interrupts and Claude Code runs it
  next, as it also does after a Stop.
- **Models** come from Claude Code itself: the `initialize` response lists them with their effort levels
  and Auto support (`agents/agent-models.ts`, cached in settings); `composer/models.ts` `MODELS` is only
  the fallback before any agent has started, and `resolveModel` maps older saved ids.
- **Versions:** `lib/claude-version.ts` holds the minimum Claude Code Nex supports and the one it was
  tested with; bump `TESTED_CLAUDE_VERSION` after checking a new release. A control request the CLI
  answers as unsupported is remembered and skipped; model or mode changes it refuses apply on restart.
- **Expired account tokens** are renewed by Nex with the refresh token Claude Code stored, through Claude
  Code's own OAuth client (`usage/credentials.ts` `refreshCredentials`), and written back to the same
  keychain item; "Sign in again" only logs in from scratch when that refresh fails. A turn Claude Code answers
  "Not logged in" (`authentication_failed`) becomes a `signedOut` `SystemRow` whose Sign in re-authenticates the
  task's account, restarts its agent and asks Claude to continue.
- **Background commands** Claude starts are tracked in main from its task events
  (`agents/background-commands.ts`) and listed read-only under "Started by Claude" in the quick commands menu.
- **Sent messages** are parsed back into pills and pasted-text cards by `lib/user-message.ts`; attached
  images carry their file name as an `[Image N: name]` line that the chat strips from the bubble.
- **MCP servers** are added with `claude mcp add` through `mcpAdd` (`agents/mcp-servers.ts` builds the args).
  An added account runs with its own `CLAUDE_CONFIG_DIR`, which doesn't read the user servers in
  `~/.claude.json`, so `agents/shared-mcp.ts` passes the missing ones with `--mcp-config` (each account signs in to them once).
- **Subagents and workflows** (verified on 2.1.322): `task_started` / `task_progress` / `task_updated` /
  `task_notification` for `local_agent` and `local_workflow` are kept per task by `agents/agent-tasks.ts`
  (pure) and `agent-task-tracker.ts` (`AGENT_TASKS`); a workflow's `workflow_progress` lists its phases and
  agents. `SubagentCard`, `ParallelAgents` and `WorkflowCard` show them live with Stop (`stop_task`); the
  `SubagentSheet` reads a subagent's own transcript, `<session>/subagents/agent-<id>.jsonl`, found by the
  `toolUseId` in its `.meta.json`. Background agents and workflows also list under "Started by Claude".
- **Ultracode** is Claude Code's session mode, not an effort: the composer's Ultracode step runs `--effort max`
  with `--settings {"ultracode":true}`, and switching it on or off mid-task sends `apply_flag_settings`.
- **Continuing a Claude Code session:** `agents/claude-sessions.ts` lists the CLI conversations of a project's
  folder (not ones a task already owns); picking one in the "New conversation" pill copies its transcript
  into the session's folder and the agent starts with `--resume`.
- **No AI credit in git or GitHub:** every agent starts with `agentFlagSettings` (`agents/attribution.ts`) in
  `--settings` (empty `attribution`, `includeCoAuthoredBy: false` and a `PreToolUse` hook that blocks a Bash
  command crediting Claude) and `NO_ATTRIBUTION_RULE` first in `--append-system-prompt`; `apply_flag_settings`
  resends the same settings, built from the running plan, when ultracode toggles.
- **Spawn plan** (`agents/spawn-plan.ts`): every start collects the registered sources in `NOTE_ORDER`
  (`nex`, `chat`, `nex-tools`, `environment`, `memory`, `agent`) into one note, env (null deletes), PATH
  dirs, MCP servers (`<nexDir>/run/mcp-<session>.json`, mode 600, removed when the process stops or
  the chat closes; the `run` folder is emptied at startup), allow rules, settings, `--add-dir` and
  `--plugin-dir`. Its `signature` restarts the agent between turns when it changes, so sources must be
  deterministic and notes hold only facts fixed at creation (`agents/nex-note.ts`); a source registered
  later calls `refreshAllAgentSpawns()`. `mcp__<server>__*` allow rules are also answered in `handleControl`, and so are `Bash(<program> *)` rules for one plain command of that program (quoted text and a quoted heredoc allowed; no chaining, redirects or substitution), so a hook's ask for `kioku` (such as `namespace add`) never reaches the user.
- **Main checkout fence** (`agents/checkout-guard.ts`): a branchable conversation runs in its chat folder
  with the project as `--add-dir` and, from the `chat` spawn source, `permissions.deny` for `Edit`,
  `Write` and `NotebookEdit` under the project (`mainCheckoutFence`; a path rules can't spell gets a
  `PreToolUse` hook instead), the project's `.mcp.json` servers the user approved and its local servers
  (`projectServersFor`) and a note to call `start_branch`; Bash can't be fenced, so the note covers it.
  Before the branch the project's `.claude/settings.json` permissions and hooks, agents and commands
  don't load (they only load from the cwd). After it, the worktree session gets no fence and keeps its
  old chat folder as `--add-dir`. A conversation in a plain-folder project gets the same `--add-dir` and
  project servers but no fence: there is no branch to move to, so its note tells Claude to work in the
  folder directly.
- **Turn and stop events:** `onAgentTurnEnd` fires on each `result` line with its answer, except a clean
  `result` held by `holdTurnEnd` for a branch move, which isn't forwarded, leaves the state alone and
  fires nothing (`heldTurnIsClean` in `agents/turn-hold.ts`); `onAgentStopped`
  on an interrupt (`interrupt` for "Send now", `stop` for Stop and Esc, passed by `agentInterrupt`) or
  a close (`closeAgent`, `closed`), never on a restart.
- **Nex tools** (`native/nex-mcp/`): a hand-written MCP server over HTTP on `127.0.0.1` (random port,
  JSON replies only, no SDK: `protocol.ts` is the pure JSON-RPC part, `server.ts` the `http` server;
  `GET` is 405, notifications 202, unknown methods such as `server/discover` -32601, requests with an
  `Origin` 403; a failed listen retries twice, 5 s apart, and the renderer warns once with a compact
  toast when `getNexMcpStatus` still says it isn't running 20 s after launch). Every session gets one bearer token for the app's lifetime (`tokens.ts`, dropped on
  close or archive), and the tools act only on that session. The `nex-tools` spawn source adds the
  server to `--mcp-config`, `mcp__nex__*` to the allow rules and a short note. Tools register by group
  with `registerNexTools` (`registry.ts`), one file per group in `tools/` plus the `agents` group in
  `saved-agents/tools.ts`: `show`, `open_file`, `task_info`, `set_title`, `notes_read` /
  `notes_write` / `notes_append` / `notes_edit`, `notify`, the shell tools (see below), `start_branch`
  (`tools/branch.ts`, conversations that can branch), `handoff` (conversations with no project), `env_status` / `env_control` / `env_logs`, `commands` / `run_command` /
  `stop_command` and `changes` / `changes_diff` (tasks only), and the agent tools (see Saved agents). Tool lists are fixed when Claude connects (each tool's `available`), and a branch move restarts the process. A tool that
  touches another session, creates one or changes the user's project asks first with
  `requestPermission` (a Nex permission card worded by `nexPermissionPrompt`: `subject` for code,
  `body` lines for prose), since the allow rule
  skips Claude's own prompt. Tools reach the renderer as `NEX_COMMAND`s (`nex-mcp/broadcast.ts`);
  `components/nex/app-nex-commands.tsx` shows the panel or file when you look at that conversation
  and otherwise only prepares it there (`nex-reaction.ts`), opens a handed off task, turns `notify`
  into a toast and reloads the notes after `notes-changed`. In the conversation each call is a
  `BlockRow` with the Nex logo and a past-tense sentence from `lib/nex-tool-display.ts` ("Showed
  src/tax.ts in the panel").
- **Browser tools** (`tools/browser.ts`, the `browser` group; pages and pure rules in
  `native/browser/`): `browser_open`, `browser_read` (text, headings and every link, button and field
  numbered `[n]`, kept in `window.__nexRefs`; it walks through zero-size portal wrappers, dialogs and
  open shadow roots), `browser_html` (the live DOM, or a selector's part, without scripts and styles),
  `browser_eval` (runs JavaScript in the page and returns the result as JSON), `browser_click` (a real
  mouse click at the element's center, by `[n]` or CSS selector), `browser_type`, `browser_key`, `browser_scroll`, `browser_screenshot` (JPEG up to 1280 px, sent as
  MCP image content) and `browser_console` (the last 200 lines, failed loads and crashes). They drive
  the Browser panel's webview when it is mounted (`BrowserWebview` registers its webContents with
  `browserAttach` on `dom-ready`; main checks it is a webview on `persist:nex-browser`), otherwise a
  hidden offscreen window of 1280×800 on the same partition (`agent-browser.ts`), so QA works with the
  task off screen; when the panel mounts it takes over the hidden page's address and the window goes.
  `browser_open` asks the renderer to open the panel when the user is viewing that conversation
  (`browser-open` command) and waits 1.5 s for it. The task's own `.nex` and `.localhost` addresses
  (`isTaskHost`) open freely; any other host asks once per conversation with a permission card.
- **`open_file`**: paths are relative to the session's folder; only a worktree task shows a file, and
  only one with changes (its diff, in Changes); the line is shown but not scrolled to. Nex has no
  viewer for other files, so in a chat or folder task it answers with an error naming the file's
  absolute path and asks Claude to show what matters in its reply. `show` has no files view.
  **`run_command`** spawns the quick command's terminal in main so it runs even off screen, and
  returns its first output.
- **Shell tools** (`tools/shells.ts`, tasks and chats, shell terminals only, never the agent's):
  `shells`, `shell_open(name?, command?)`, `shell_send(name, text?, submit?, key?, wait?)` (returns
  the new output once it goes quiet), `shell_read(name, tail?)` and `shell_close(name)`. Running a
  command, typing text, `enter` / `up` / `down` / `tab`, and any key or close in a shell the user
  opened ask first with a permission card (`sendNeedsConsent`, `shellAccess` in `tool-text.ts`)
  ("Always allow shells here" lasts for the conversation, in memory); bypass mode skips the card,
  plan and don't-ask modes refuse, and text that credits Claude (`CREDIT_PATTERN`) is refused as the
  Bash hook does. Which shells Claude opened is kept in memory, so after a restart they count as the user's.
- **Changes tools** (`tools/changes.ts`, pure parts in `changes-text.ts`): `changes` lists files with
  added and removed lines and `changes_diff(path?)` returns the patch (60k characters at most), both
  from `getWorktreeDiff` like the Changes panel.
- **Memory** (`native/memory/`, built on Kioku, verified with 0.7.5; never say Kioku, brain, page or tier
  in the UI: "memory", "memories", "Personal", the workspace or project name). Three layers: Personal
  (`<owner>/memory`, owner = the `gh` login, else the Mac user name), one per workspace (`team` tier,
  `workspaces.brain`, on by default; turning one off is remembered in the `memory-workspaces-off`
  setting) and one per code project (`project` tier, `projects.brain`, on by default and created when memory is ready or a task needs it; turning one off is remembered in the `memory-projects-off` setting); names come from
  `brain-names.ts` with a short id so two projects never share one. Everything lives in Nex's folder:
  `KIOKU_HOME=<nexDir>/memory`, the install in `<nexDir>/kioku` (`layout.ts`). The `memory` setting holds
  `enabled`, `personal`, `version` and `ownMemory`.
  - **Install** (`install.ts`): no Homebrew and no system Node. Main downloads the pinned release
    (`KIOKU_VERSION`, sha256 of both assets pinned in `layout.ts`), checks it, writes
    `versions/<v>/kioku.mjs`, runs `update --prepare --archive` to unpack the plugin, points `current` at it
    and writes the launcher `<nexDir>/kioku/bin/kioku` (`ELECTRON_RUN_AS_NODE=1 exec <process.execPath>
    current/kioku.mjs "$@"`), rewritten on every start because `process.execPath` moves with the app.
    Nobody may turn Electron's `runAsNode` fuse off. Progress goes out as `MEMORY_SETUP_PROGRESS`.
  - **One queue** (`kioku.ts`): every call Nex makes runs Electron's Node on `current/kioku.mjs` with
    `--json`, reads in parallel (up to 3), writes alone. `--brain` only resolves inside the chain of the
    working folder, so Nex runs each call inside that memory's own folder, where the chain is that one
    memory; ⌘K searches each memory and merges the results (`page-map.ts`), and a newer search drops the
    older calls still waiting. Errors are mapped to Nex's own copy (`errorCopy`), never shown raw.
  - **Pointers** (`pointers.ts`, plan in `pointer-plan.ts`): Kioku reads the nearest `kioku.yaml` up from
    the working folder, without merging parents. Nex writes `<project>/.worktrees/kioku.yaml` for repos,
    `<nexDir>/chats/<projectId|workspaceId>/kioku.yaml` for chats (`brain:` and `team:` under a Nex header
    line) and, only while a plain folder project's memory is on, the one line `brain: <name>` in the user's
    folder. A file Nex didn't write is never changed or removed. Nex Dev only writes the pointers under its own folder (`ownsProjectFiles`): your project folders are shared with the installed app, whose memories have other names, so Dev's repo and folder tasks get only the Personal memory. A repo that tracks its own `kioku.yaml`
    shadows the worktrees' pointer; Nex leaves it be. Turning memory off removes Nex's pointers.
  - **Spawn source** `memory` (registered once memory is ready, then `refreshAllAgentSpawns()`):
    `--plugin-dir <install>/current/plugin`, `KIOKU_HOME`, `KIOKU_BIN` (the launcher, which never re-execs
    itself, so no loop), `KIOKU_BIN_DIR`, the launcher dir first on `PATH`, the allow rule `Bash(kioku *)`
    (Claude calls kioku in compound commands before its skill loads), `autoMemoryEnabled: false` only when
    Claude's own memory is off, and a note naming the memories this conversation loads. Deterministic:
    the note changes, and the agent restarts between turns, only when a layer is turned on or off.
  - **Journal** (`journal.ts`, parsing in `journal-parse.ts`, shared with the renderer through
    `lib/memory-journal.ts`): the hooks append `<KIOKU_HOME>/.kioku/sessions/<claude session id>.jsonl`
    (the same file across `--resume`). Main watches that folder, reads each file from its last complete
    line (from the start again when its inode changes or it shrinks), maps the id to the task through its agent
    terminal and `pastClaudeSessions`, and sends `MEMORY_EVENT`s: `recalled`, `searched` hits and `opened`
    are reads, `saved`, `updated`, `replaced`, `merged` and `promoted` are writes. Lines repeated by a second
    copy of the hooks are dropped. Prompt recall only fires once the memories hold 30 pages; below that
    Claude searches, which counts too. `use-conversation-inserts.ts` turns them into one "Used N memories"
    row per turn (`place: "start"`) and a "Saved to …" row per write (`place: "end"`), placed after the
    turn's last step that started before it (`insertsAfterItems`), so it stays where it happened.
  - **In the conversation** Claude's own `kioku` commands and its skill are memory rows
    (`lib/memory-tool-display.ts`: "Searched memory", "Saved to memory · <title>"; any other `kioku`
    call, such as `handoff`, `sync` or `doctor`, is a muted "Checked memory"), and the `/` picker
    leaves the plugin's skill out (`toAgentCommands`).
  - **Status** (`memoryStatus`): `off`, `installing`, `ready`, `failed` or `missing` (on but the install
    or the Personal memory is gone), with counts from `page list --count` (cached until a write).
- Never drive the agent through a pty or by simulating keys.

### Attention

Nex spends on what the user looks at. Background tasks keep running (agents, environments,
permissions, toasts, Needs you, the tray) but cost close to nothing until they are seen.

- **Tiers** (`lib/attention.ts` `attentionFor`): `focused` (the focus view), `visible` (a strip card
  on screen), `background` (off screen) and `hidden` (`document.hidden`: the window is hidden or
  minimized; a visible window without focus, on a second screen, stays live). `isLive` is focused or
  visible. `attention.store.ts` holds `visibleIds` (`AgentStrip`'s `usePublishOnScreen`, an
  `IntersectionObserver` over the cards) and `windowVisible` (`watchWindowVisibility`, mounted in
  `App.tsx`); the focused id is `workspace.store`'s `focusedTaskId`. Components read
  `useTaskAttention(id)`, other code `attentionOf(id)`. The store sends main a report through
  `setAttention` (`AGENT_ATTENTION`, at most every 50 ms and only when it changes); main
  (`agents/attention.ts`) counts sessions as live only while the window is shown and not minimized, and
  forgets them on a reload or a renderer crash.
- **Stream gate** (`agents/stream-gate.ts`, one `StreamGate` per session in `agent-runner.ts`, pure
  and tested): only `content_block_*` stream events are ever held. For a live session the text,
  thinking and tool input deltas of one block merge and go out every 33 ms (`STREAM_FLUSH_MS`),
  flushed before any other line and on every state change. For a background session they are
  withheld while the gate tracks the open message (its start, each block's start, merged deltas and
  stop, thinking tokens, usage); when the session turns live it replays that as `message_start`, each
  block's start, one merged delta per block and its stop. `assistant`, `user`, `result`, `system` and
  `message_*` lines, `AGENT_STATE`, permissions and everything main tracks always pass, so toasts,
  Needs you, the tray and push never wait. Subagent stream events are dropped.
- **Renderer fold** (`hooks/use-agent-live.ts`): events fold into each session's `LiveState` as they
  arrive, with listeners per session; a live session publishes once per animation frame (100 ms
  fallback), a non-live one at most once a second, and one that turns live publishes at once.
- **Frozen cards:** an off-screen card stays mounted (`AppTaskAgent` keeps the queued messages and
  `flushQueue`, so "Send now" works off screen; never unmount it to save work), but its conversation
  freezes: `useTranscript(id, paused)` and `useAgentLiveSelect(id, select, paused)` hold their last
  value, `AgentConversation` skips renders while `frozen` (`ConversationFrozen` context), streaming
  text stops revealing and its root carries `data-attention`, which pauses its CSS animations. The
  conversation and the +/- totals may be stale off screen; back on screen they catch up at once.
- **One clock:** `hooks/use-clock.ts` (`useClock(interval)`, `usePassed(deadline)`) shares one timer
  per interval, stops while the window is hidden and ticks once when it shows. Only the leaves that
  print a time read it (`useConversationClock` stops for a frozen conversation); the conversation
  itself ticks once a minute and the card has no timer of its own.
- **Streaming text:** `useRevealedLength(text, live)` reveals by animation frame and shows everything
  at once when not live; `MarkdownText` lexes the settled part once and only re-lexes past
  `settledLength` (`lib/markdown-stream.ts`), the last open block.
- **Chat history virtualization** (`HistoryList` in `agent-conversation.tsx`, math in
  `lib/conversation-window.ts`): past 40 items (`WINDOW_AFTER_ITEMS`) and not while searching, rows go
  through `@tanstack/react-virtual` with estimated heights (`estimateRowHeight`) and gaps for the
  rest; the last 12 rows and a window's height of rows are always rendered (`alwaysShownFrom`), so
  opening lands on the latest message, and `LiveTail` (the streaming blocks, which read the live
  state themselves) sits after the list and is never virtualized. Every row a text selection spans
  stays mounted (`useSelectedRows`), so copy gets all of it. Shorter histories use
  `content-visibility: auto`. Chromium's scroll anchoring holds the view; the virtualizer never adjusts it.
- **Folded turns** (`lib/turn-fold.ts`): the list's rows come from `historyRows`, not straight from
  items. Every finished turn folds its steps (tool rows, reads, agents, thoughts, a finished plan and
  every text but the last) into one `FoldBlock` row, "Worked for 40s · 5 steps · 1 failed" (`foldLabel`),
  placed where the first folded step was and keyed `fold:<turn>` (a slash command starts its own
  fold); it opens with `Expand` (state in `useRowState`, and opening it releases the bottom pin). Nex tools, questions and plans, pull requests, agents still running, an unfinished
  plan, system rows, slash commands and the answer stay out. The live turn (working, interrupting or a
  card waiting) never folds, a turn that ends while you read further up stays open, inserts anchored on
  a folded step go after the summary, and ⌘F opens a fold whose steps match (`foldMatches`). The
  subagent sheet passes `foldTurns={false}`; the gallery has a "Fold finished turns" switch.
- **Scene:** `DitherScene` `paused` keeps its last frame and stops drawing while the focus view's
  chrome is solid or the window is hidden (`HomeBackdrop`).
- **Terminals** (`pty/manager.ts`, `pty/scrollback.ts`, `terminal/pty-link.ts`): main sends `PTY_DATA`
  only to attached terminals, each chunk with its `{ epoch, end }` mark. A mounted `PtyTerminal`
  attaches (`ptyAttach`) with the last mark it saw and gets only what came after, or the whole
  scrollback with `reset` when the epoch changed or that part was trimmed (`replaySince`; 1 MB kept,
  trimmed past 1.5 MB). It detaches (`ptyDetach`) when the window hides or it unmounts, keeping its
  screen and mark in `lib/terminal-snapshots.ts`; off-screen shells unmount through `useNearViewport`.
  Shell scrollback reaches disk every 3 s, written async and renamed into place.
- **Usage** (`usage/ingest.ts`, plan in `scan-plan.ts`): session transcripts, their subagents' and
  workflow agents' (`<session>/subagents/agent-*.jsonl` and `subagents/workflows/<run>/agent-*.jsonl`,
  under the parent's session id) and advisor calls (each `advisor_message` in `usage.iterations` is
  its own record under its model) all count. Spend is in Nex when its Claude session id is in
  `nex_agent_sessions`, which `setAgentSessionId` fills and never empties, so closing a task keeps it.
  The titlebar pill, Home's spend tile and the daily alert show only what was spent in Nex
  (`today.inNex`, `trend[].inNexCostUsd`); the panel keeps the in Nex · outside split. A transcript change rescans only the files
  that changed; a full scan runs hourly, when a new account folder is watched or when the watcher
  can't name the file, and stale scan state is pruned in chunks of 500. Scans are a `refresh` job
  (the launch scan too), so they wait while the window is hidden; Refresh in the panel runs at once.
- **Background jobs** (`native/jobs/`, scheduling pure in `job-plan.ts`): main's polling and git work
  goes through `runJob({ key, kind, tier, run })`. The tier follows attention (`jobs/tiers.ts`:
  `worktreeTier` from the live sessions on that worktree, `windowTier` for app-wide work) and is
  re-read while a job waits: `focused` runs at once (2 at a time), `visible` shares 2 live slots,
  `background` and `hidden` share 1 slot. One run per key: requests during a run fold into one
  follow-up and every caller settles with it. `awaited` jobs (diff, totals and file lists from IPC,
  Claude's tools) never wait for an interval or the window; the renderer's diff and totals count as at
  least `visible` (`viewedWorktreeTier`: a card asks before its attention report lands), so low
  priority covers the environments and usage work, not git a card waits on; `upkeep` (the
  environments tick) and `refresh` (usage scans) repeat at most every 15 s off screen (30 s hidden),
  and `refresh` pauses while the window is hidden. A run over 5 s or a failure backs its key off
  (2 s doubling to 60 s); a `tooLarge` result trips the breaker, which answers with that result
  (requests made during that run too) for 20 s doubling to 3 min; when anyone got that held answer,
  the hold's end calls the job's `askAgain` (totals nudge the worktree's watcher, so the card asks
  again). The done toast waits at most 1.5 s for totals, then goes out with the reply instead.
- **Low priority:** a job at `background` or `hidden` runs inside an `AsyncLocalStorage` scope
  (`jobs/qos.ts`), and `runGit` and the environments' `run` start their commands through
  `/usr/sbin/taskpolicy -b` there (efficiency cores, throttled I/O; it execs in place, so kill and
  exit codes still work). Long-lived work started from a job (environment starts and idle pauses, the
  proxy's listeners) runs `outsideJobs`. Diff, totals and listings stay in main: with no spawn per
  untracked file a pass is a handful of git calls, so a `utilityProcess` isn't needed.
- Git, environments and the memory journal have their own rules in Diff viewer, Environments and Memory.

### Environments

Tasks run their services with Docker Compose on a Colima machine of their own (`native/environments/`).
Nex never uses the Docker you already have: every command goes to the `nex` Colima profile's socket
(`docker.ts` sets `DOCKER_HOST` and drops `DOCKER_CONTEXT`), and that profile is started with
`--activate=false`, so OrbStack or Docker Desktop stay the default. Each task is one compose project,
`nex-<task>` (`nexdev-<task>` for Nex Dev), so its network, volumes and service names (`db`, `redis`)
are its own and nothing is translated: `additional_contexts`, `ssh`, profiles, healthchecks, volumes
filled from the image and traefik all behave as in compose.

- **Setup** (`service.ts`, steps in `setup-steps.ts`): install Colima, Docker and the compose plugin
  with Homebrew when missing (`brew install colima docker docker-compose`; without Homebrew it says
  so), start the profile (`colima start nex --activate=false --vm-type vz --mount-type virtiofs
  --mount-inotify --mount $HOME:w`, CPUs = cores − 2 up to 8, memory = `envMemory`), register `.nex`
  addresses, then run a test container that resolves a name and check that a `.nex` name is loopback.
  The machine size only changes on Restart. Setup also removes, once, what Nex left in Apple container
  (`apple-leftovers.ts`). `ensureEngine` starts Colima when a task needs it (after a reboot).
- **Projects outside the home folder** can't run: Colima only mounts `$HOME`.
- **Nex Dev** (`instance.ts`, selected in `main/index.ts` when unpackaged) shares the `nex` Colima profile
  with the installed app, so it keeps to its own projects (`nexdev-…`, label `nex=dev`) and runs no Nex
  DNS, `/etc/resolver/nex` or port 80: its tasks answer on `.localhost:1375`. It does take the compose
  host ports (`localhost:8000`) when they are free, so a frontend calling its API works; when the
  installed app holds one, Dev shows it as used by another app.
- **No shared data:** every task is a new compose project with empty volumes; its databases are
  migrated and filled by its own code, never copied from the main checkout or another task.
- **Per task** (`compose-engine.ts`, pure parts in `compose-plan.ts`): `docker compose -p nex-<task>
  --project-directory <worktree> -f <compose> -f <override> --profile '*'`. The compose file is the
  project's (`composeFiles`: `compose.files`, else the compose file in `detectedFrom`); projects
  detected from their stack get one generated from the definition (`compose-generate.ts`). The
  override comes from `docker compose config --format json`: `container_name` and the image name of
  built services reset (two tasks never share a container or a tag), every port published as
  `127.0.0.1::<port>` (Docker picks a free port; nothing clashes with the Mac or other tasks),
  `restart: "no"` (Nex decides what runs), the worktree read-only at `/nex-project` (SQL seeds), Nex's
  labels, a traefik that uses the docker provider gets a constraint on its own compose project, and,
  only when the environment was edited in Nex, the env vars and command that differ.
  A compose service removed from an edited environment (`skippedServices`; proxies never count)
  isn't run: `up` names the services to start, the override resets its `env_file`, and `config` is
  read with `--no-env-resolution` so a skipped service's missing env file can't block the start.
- **Start** (`task-env.ts`): `up --detach --remove-orphans`, with `--build` on a fresh start, under the
  shared lock; build lines (`#N [service stage x/y] …`) feed each service's detail, and a failed build
  names its service (`failedBuild`). Then `compose-ready.ts` polls `compose ps` until every service is
  ready: healthy when it has a healthcheck, else its `ready` command via `docker exec`, else (not strict)
  its published web port answering, which after a minute only notes "not answering yet". A service that
  exits 0 is "Finished"; any other exit fails the start with its last log line. `taskPrepare` runs once
  its service is ready and `prepare` after all are, through `docker exec` with the image's entrypoint.
  Seeding works as before: `seeded: false` until it finishes, and a start that finds it unfinished runs
  `down --volumes` and seeds again.
- **Pause, resume, restart, delete:** `compose stop --timeout 30`; resume is `up` again without
  `--build`; one service restarts with `compose restart`; closing a task runs `down --volumes
  --remove-orphans --rmi local`, which also removes the images built for it (BuildKit's cache stays).
- **Published ports move** on every stop and start, so the proxy never caches them: `resolve(container,
  port)` asks `docker port` (2 s cache, dropped on start, pause and restart, retried once when refused).
- **The task's address:** when the compose has a proxy (traefik, caddy, nginx-proxy, haproxy) that
  publishes a web port (`composeEntry`), `http://<task>.nex` goes to it and it routes by path as it
  does in compose; the entry is kept in the stored record and shown as the main service. Otherwise the
  main service as below.
- **Status:** a 15 s poll reads `docker ps` filtered by Nex's label (project, service, state, exit code)
  and `docker stats`; a service that stops is "down" with its exit code and last log line. When Nex
  starts it reconciles the stored records with what runs (all stopped → paused). The poll records an
  `engine-snapshot.ts` that the environment status reuses for 20 s instead of asking Docker again;
  the macOS version is read once, and the installed tools, once none is missing, are kept until setup,
  repair, restart, uninstall or starting the engine forget them (`forgetChecks`). The renderer's 20 s status refresh skips while the window is hidden
  and catches up when it shows. The poll is the `environments:tick` upkeep job (never overlaps, keeps
  running while hidden every 30 s) and skips `docker stats` while the window is hidden, since only
  the screen and the queue use memory and admitting a queued environment measures again; a status
  read with no fresh snapshot is the `environments:probe` job.
- **Hot reload** (verified on Colima 0.10): edits on the Mac don't fire inotify inside the containers
  through virtiofs, even with `--mount-inotify` (only new files show up, as an attribute change). Nex
  watches each running task's worktree, maps the paths through the compose's writable bind mounts
  (`bindTargets`), and runs one batched `docker exec <container> sh -c 'for f; do touch -c -r "$f"
  "$f"; done'` per container; events whose mtime matches what was touched are dropped as echoes.
- **Logs in Shell** run `DOCKER_HOST=… docker compose -p nex-<task> logs --follow`. The failed and down banners' View log opens `EnvLogPanel` under the banner instead: the same per-service output Fix with Claude sends (`taskEnvironmentFailureLog`, up to 300 lines), falling back to the saved `compose up` output (`upLogPath`, removed once `up` succeeds and on `down`); a down service can also follow its logs in Shell.
- **Claude's docker** points at Colima: the agent starts with `DOCKER_HOST` set (and `DOCKER_CONTEXT` dropped) while its task has an environment, so the note's commands are plain `docker compose -p …`.
- **Claude knows its environment:** `agentEnvironmentNote` lists each service with its task address and
  container and how to `exec` and read logs with the compose command; the `environment` spawn source puts it
  in `--append-system-prompt` on the next agent start. Unbranched conversations never start an environment.
- **Uninstall** runs `down` on every Nex project, deletes the `nex` Colima profile (Colima and Docker stay
  installed) and removes `/etc/resolver/nex` plus what Apple container's setup left (`containerization.*`
  resolvers, the `pf` anchor and its LaunchDaemon) in one admin prompt. Repair writes the resolver and
  removes the same leftovers; while any is there, addresses count as off.
- **Nex DNS** (`nex-dns.ts`, packets pure in `dns-packet.ts`, resolver file in `resolver-file.ts`): a
  UDP server in main on `127.0.0.1:53535` (or the next free one up to 53544, kept in the `nexDnsPort`
  setting). `/etc/resolver/nex` (`nameserver 127.0.0.1`, `port`, `search_order 1`) sends the Mac's
  `.nex` lookups to it. Every `.nex` name answers `127.0.0.1` / `::1` (TTL 5 s); names outside `.nex`
  are NXDOMAIN.
- **Detection** (`detect.ts`, never runs project code): the first of `compose.yaml`,
  `docker-compose.yml` and their `.local` / `.dev` variants (`detect-compose.ts`, faithful to compose:
  `.env` interpolation, YAML anchors and merge keys, `build` → a `build` service (with
  `additional_contexts` inside the project → `contexts`, `ssh` → `ssh`), `env_file`,
  `environment`, `command` / `entrypoint` (string or list), `working_dir`, `healthcheck` → `ready`,
  `ports` → container ports plus host ports (`"5173:80"`, `"8000"`, `ip:host:container`, `[::1]:…`,
  `/udp`, equal-length ranges, long syntax; anything else becomes a warning),
  bind mounts inside the project → `mounts` (`:ro` kept, `:z` dropped), anonymous and named volumes →
  `volumes`, the named volume of a known data store → `data`; `stdin_open`, `tty`, `container_name`,
  `networks` and `restart` are ignored and proxies like traefik left out of the list (they still run); `depends_on` only orders,
  since the check waits for each service to be ready). The compose file is kept in `compose.files`; the
  service list only feeds the UI, since tasks run the compose itself;
  otherwise the stack (`detect-stack.ts`: `package.json` dev script, lockfile, `.nvmrc`/`engines`,
  framework ports, `--host 0.0.0.0` for vite-like servers, database URLs in `.env.example`, Procfile,
  seeds). Anything Nex can't use becomes a warning in the editor; the editor drops a
  warning about a service that already has a validation error, so a problem never shows twice.
- **When:** when a conversation branches (or a handoff makes a task) if `envStartOnCreate`, otherwise when
  Claude starts working in it or you press Start (the globe or the empty state, also for a task whose
  environment never ran); opening a task never starts it; never blocking either. A task with `sessions.env_off`
  (older tasks made with the dialog's former Environment switch; a chat starts with it and a branch
  move clears it) has nothing
  start it by itself and Claude gets no note; the tab bar globe (`EnvButton` `off`) or the empty state's "Start it" starts it, clears the flag and restarts
  the agent between turns so it gets the note. The renderer reports the viewed task (`viewTaskEnvironment`).
- **Queue and budget:** at most `envRunAtMost` environments starting or running, and new ones must fit
  `envMemory` counting `docker stats` of running Nex containers plus the limits of environments still
  starting; the first one always starts. Otherwise `queued` with the oldest unused task as "Pause X now";
  pausing, deleting or finishing a start advances the queue (and every 15 s poll).
- **Idle pause:** after `envPauseAfter` minutes (`never` turns it off) with no agent activity and not
  being viewed; opening the task leaves it paused under its banner's Resume (`startsOnView`), and a
  message to Claude resumes it. Idle for 5 min marks it idle in the
  machine popover.
- **Addresses and the proxy** (`proxy.ts`, routing and rewrites pure in `proxy-routing.ts`): Node
  `http` plus raw sockets in main. "You open" services (`serviceRole`) get `http://<short>.<task>.nex`;
  the main one (`mainService`: a `web`/`front`/`ui`/`app`… name, else the first one you open) gets
  `http://<task>.nex`. `<short>` drops a dash prefix several services share (`triton-django` →
  `django`; `shortNames`, only when it stays unique and a valid label); container names and aliases
  keep the full name. `*.localhost` routes identically and is the fallback: the main address when
  `.nex` isn't registered, and the menu's ".localhost" action per address (Chrome's secure DNS skips
  `/etc/resolver`). `TaskEnvService` carries `url` plus `localhostUrl`.
- **Open with:** a service you open that publishes a host port gets `localPort` (data services too). Its
  menu row opens the task address; a chevron (`OpenWithMenu`) lists that address, then
  `http://localhost:<host port>`, which follows the task you view so sign-in and cookies work as with
  compose (`.localhost` instead when the port is blocked), and Copy link. Opening from a task marks it
  viewed first (`useOpenInTask`).
- **Port 80, loopback only:** an unprivileged process can't bind `127.0.0.1:80` on macOS 26, only the
  wildcard, so the entry listens on `0.0.0.0:80` and `[::]:80` and destroys every connection whose
  remote address isn't loopback (`isLoopback`) before reading a byte. If 80 is taken or refused it
  falls back to `ENTRY_PORT` 1355 (next free up to 1364) on `127.0.0.1`/`::1`, and only then do
  addresses show the port. A packaged build may make the macOS firewall ask once to allow incoming
  connections; denying it doesn't matter, since only loopback is served.
- **Database ports** (`speaksRaw`, `rawPort`): a host port published by a data service (postgres,
  mysql, redis, mongo…) or on a non-web port (SMTP `1025`) is piped raw at once, without waiting for a
  first packet, to the task you're viewing, else the newest running one, so TablePlus or `psql` on
  `localhost:5432` reach the viewed task and server-first protocols (SMTP, MySQL) work. Only ports the
  compose publishes; conflicts and release work like every host port. The menu shows
  `localhost:<port> · while you view this task` (`localPort`).
- **Looking like compose:** the forwarded `Host` is `localhost:<host port>`; `Origin` and `Referer` from
  a task address become the compose origin of that service (`http://taska.nex` →
  `http://localhost:5173`). Responses get `Access-Control-Allow-Origin` back to the real page when it
  echoes the rewritten origin, and a `Location` at `localhost:<host port>` turns into that service's
  task address in the domain the request came in on, `.nex` or `.localhost` (only for requests that
  came in through a task address). Bodies are never touched.
  Cookies without `Domain` stay host-only: `localhost` cookies are shared across tasks, as with compose,
  and a page on `*.nex` or `*.localhost` calling `localhost:8000` is cross-site, so `SameSite` cookies and
  `document.cookie` from the API don't reach it (use `localhost:<port>` for the viewed task for those).
- **Port conflicts:** Node sets `SO_REUSEADDR`, so binding `127.0.0.1:8000` succeeds even when Docker
  holds `*:8000` and silently shadows it. Nex first connects to the port on both loopbacks; if anything
  answers the port is blocked ("Port 8000 is used by another app" in the task's banner and menu and in
  Settings, `EnvironmentStatus.blockedPorts`), the other ports keep working. Every 15 s poll `lsof`
  finds apps that bound one of Nex's ports later (Nex lets it go) and blocked ports are tried again.
  A port nobody running needs is closed; the entry port stays open while any task has an environment
  (a paused task answers "paused"). Misses and services not answering get a small page in the browser
  (`proxy-page.ts`; plain text when the request doesn't accept HTML), which reloads itself while paused or starting.
- **Env files:** a worktree lacks gitignored files like `oberon/.env`. At task creation
  `native/git/env-files.ts` copies from the main checkout every file the environment names in
  `envFiles` plus the `.env*` files `git ls-files --others --ignored --exclude-standard` lists in each
  service's code root (app root, build context, mount sources; run inside nested repos and submodules),
  only when missing in the worktree, never overwriting, at most 50. The worktree setup line says so.
  Compose projects also get the root `.env*` files, which compose reads to fill `${VAR}`.
- **Fix with Claude:** the failed and down banners send the task's agent the problem
  (`taskEnvironmentProblem`, pure parts in `env-problem.ts`): services grouped by the same detail, each
  with its build output from `setup.log` (from the last `compose up --build` before its `Failed:` line)
  or the last 60 lines of `docker logs`, and a request to fix it in the worktree.
- **Readiness probes are HTTP:** Colima's port forwarding accepts a TCP connection before anything
  listens inside, so a web port counts as answering only when a `HEAD /` gets a reply. Ports traefik
  routes to (`loadbalancer.server.port` labels) are published too, so they can be probed.

### Diff viewer

The diff is rendered by `@pierre/diffs` (`CodeView`) in `components/changes/diff-list.tsx`, styled to
the wireframes. Pierre mixes each `--diffs-bg-*-override` in at about 20% over the background, so the
overrides are mix targets, not the final colors. Never set `scrollbar-width`/`scrollbar-color` on or
inside `.nex-diff-list`: Chromium then drops the `::-webkit-scrollbar` rules Pierre measures. Use
`CodeView`, not the standalone `FileDiff` (it renders an empty `<pre>` here). Virtualization is turned off on
purpose (`DiffList` sets an overscan taller than any diff): measuring files as they scroll in made
the list jump; the estimates in `ITEM_METRICS` still have to match the header and line heights. The
patch is parsed into files by `lib/worktree-changes.ts`:

- **What it shows:** what isn't pushed yet — from `merge-base(origin/<branch>, HEAD)` (or the
  upstream) when the branch is on origin, else from `merge-base(baseBranch, HEAD)`, through the
  working tree, so unpushed commits count, plus staged, unstaged and untracked files. Built in `native/git/git.ts` (`getWorktreeDiff`). An initialized
  submodule with changes is diffed in its own repo under its path (`diffRepos`, from where it left
  origin, `submoduleBase`) instead of as one gitlink line, and reading or discarding a file goes to the
  repo that owns it (`owningRepo`; pure parts in `git/submodule-paths.ts`). A path staged as deleted and then
  recreated would otherwise appear twice, so untracked files already present in the tracked diff
  are filtered out — the renderer keys files by path and needs them unique.
- **Big diffs:** the patch the renderer gets (`GIT_WORKTREE_DIFF`) leaves out the hunks of any file past
  3000 changed lines or 300 KB, and of every file after 100k lines or 10 MB in all (`git/patch-trim.ts`,
  `omitted` with its counts and reason); those show as a header with "Too large to show" or "Too many
  changes to show" and never expand. Claude's `changes_diff` still gets the whole patch.
  `ChangesView` renders 100 files at a time, with "Show 100 more files" at the end of the list.
- **Refresh:** `native/git/watcher.ts` watches the worktree (recursive, skipping `node_modules` and
  build dirs) plus its git dir for commits and the shared `refs/remotes` for pushes, debounced 250 ms
  and at most 1 s after the first event, and pushes `GIT_WORKTREE_CHANGED`; `worktreeVersion` lets
  `listWorktreeFiles` keep its listing until a file event. There is no polling.
- **Totals vs patch** (`hooks/use-worktree-changes.ts`): a strip card's +/- and file list come from
  `getWorktreeTotals` (`git diff --raw --numstat -z`, `native/git/diff-totals.ts`, plus line counts
  of untracked files); the full patch (`getWorktreeDiff`) loads only for the Changes view and the focus
  view. One cache per worktree and base (24 idle entries kept) shares a single watcher, watches only
  while the card is live and the window visible, and runs one load at a time with one queued after it;
  main runs each diff, totals and file listing as a job (see Attention) keyed per worktree.
- **Untracked files** (`git/untracked-patch.ts`, tested against real git): one `ls-files --others`,
  then Node `lstat`s and reads each file and writes the "new file" patch git would (mode 100755 or
  120000 for links, `index 0000000..<blob id>`, `Binary files … differ` for a NUL in the first 8000
  bytes, the no-newline marker, a tab after a name with a space); only names git would C-quote
  spawn `git diff --no-index`. At most 200 files, 2 MB each (bigger ones skipped) and 16 MB in all:
  past the count or the budget the result is `tooLarge`, shown as "too large to count" where the +/-
  goes (`DiffStat`) and in the done toast, and the totals job's breaker holds it (see Attention).
- **Self-triggers:** `git diff <base>` refreshes `.git/index` even with `GIT_OPTIONAL_LOCKS=0`, so the
  git dir watcher ignores `index` and `index.lock`; `.pnpm-store` is skipped like `node_modules`.

These rules come from the previous version and apply once the viewer's own stores are back:

- **Re-render contract:** `CodeView` only re-reads an item when its `version` changes, and Pierre
  only re-highlights when the `cacheKey` changes. `diff.store.ts` therefore hashes each file's
  content into a version and derives the cache key from it; `diff-viewer.tsx` folds the collapsed
  flag into that same number. Passing a fresh `FileDiffMetadata` with an unchanged version renders
  **stale content** — the version is what makes an edit visible.
- **Expanding context:** a patch only carries the lines around each hunk, so `loadDiffFiles` reads
  both full versions of the file back through IPC. Unchanged files keep their previous metadata
  object so already-hydrated context survives a reload.
- **View state:** `diff-view.store.ts` holds the persisted prefs (split/unified, word diff,
  whitespace, file tree) and the per-session set of collapsed files. Collapsing is per file,
  driven by clicking its header.

### Stores

Always use individual selectors (`useSettingsStore(s => s.theme)`) — never subscribe to a whole store.

### Shortcuts

Never add a raw `keydown` listener for a shortcut.

- **App-wide shortcuts** live in `lib/app-shortcuts.ts` (`DEFAULT_SHORTCUTS`, TanStack notation such as
  `Mod+Shift+N`) and are registered with `useAppHotkey(id, callback)`. Settings lists and records them
  from the same list (`ShortcutRow` uses `useHotkeyRecorder`).
- **Shortcuts that belong to one dialog or view** (Esc, ⌘↵ in the new task dialog) use `useHotkey` with
  `target` set to that element's ref, so two instances never collide.
- Shown keys come from the list too: `shortcutLabel(id)` for inline hints, `hotkeyCaps(hotkey)` for
  `KeyCaps`. Never hardcode "⌘T" in a component.

### Routing

`App.tsx` builds a `createMemoryRouter` (react-router 8 data router, in memory because Electron has no URL bar). `layout/app-shell.tsx` is the root route element and renders the page through `<Outlet />`. Routes are in `web/routes/`.

### Releases

Versioning uses Changesets 3 (`.changeset/config.json`, `baseBranch: main`, private package with
version and tag on). Pushing to `main` never ships anything by itself.

- **Every push to `main`** runs `release.yml`: first `checks.yml` (frozen install, `pnpm check`,
  typecheck, `vp test --run`, `electron-vite build`), then `changesets/action` opens or updates a PR
  titled **chore: version packages** with the next version in `package.json` and the new
  `CHANGELOG.md` section.
- **Merging that PR is the release:** the workflow tags `vX.Y.Z` and creates the GitHub Release with
  the changelog. Nex has no auto-updates for now, so nothing builds or publishes the macOS app.
- **Never edit `CHANGELOG.md` or the version in `package.json` by hand:** the version PR owns both.

#### Changesets: Claude writes them

Every change that a Nex user would notice ships with a changeset written by Claude without being
asked, next to the code it describes: `.changeset/<kebab-case-slug>.md` with

```md
---
"nex": patch
---

We improved how fast the task view opens.
```

- `patch` for fixes and small improvements, `minor` for a new feature or screen, `major` only when a
  user has to do something (reinstall, sign in again, recreate a workspace) or Nex drops support for
  something.
- One sentence **in English, for users**, written like the release notes of a consumer app: general
  and about the benefit, in the first person plural ("We improved…", "New option to…", "We fixed an
  issue where…"). Name the area (home, tasks, changes, browser, environments, settings, onboarding)
  but never the mechanism: no files, functions, stores, IPC channels or libraries.
- Several user-visible changes are several changesets, one per change.
- Internal work (refactors, CI, dependencies, docs, tests, tooling) gets no changeset, unless a user
  would feel it (it is faster, a crash is gone).

## Conventions

- **File names:** `kebab-case` for all files (`terminal-box.tsx`, `use-app-data.ts`)
- **Components:** `PascalCase` exports (`TerminalBox`)
- **Hooks:** `camelCase` with `use` prefix (`useAppData`)
- **Types/Interfaces:** `PascalCase` (`TaskItemProps`)
- **Constants:** `UPPER_SNAKE_CASE` (`IPC`)
- **Formatting:** Oxfmt with its defaults (`pnpm fmt`). Do not add a Prettier config.
- **Linting:** Oxlint through `vp lint`, rules in the `lint` block of `vite.config.ts`. The project's own rules live in `lint-rules/` as an Oxlint JS plugin (`nex/*`).
- **Tests:** Vitest through `vp test`, importing from `vite-plus/test`. Test files sit next to the code as `*.test.ts`.
- **Interactive elements:** Must have `cursor-pointer`, `select-none` and `interactive` plus the
  press tier that fits their size (`press`, `press-wide`, `press-large`)
- **Path aliases:** `@/` → `src/web/`, `@native/` → `src/native/`. Always use aliases instead of relative imports when crossing boundaries (e.g. `@native/db/types` not `../../native/db/types`)
- **Comments:** See the [Comments](#comments) section. The default is none, and the hard limit is 2 lines.
- **Transitions:** Short and strong (150–250ms, ease-out). No slow fades, no `ease-in` on UI.
- **No hardcoded colors:** NEVER use hardcoded hex colors in components. All colors must use theme tokens from `globals.css`. If a color doesn't exist as a token, create it first. Only exception: inline `style` for dynamic colors passed as props (e.g. workspace color).
- **Long names:** names that come from the user (workspace, project, task, branch, account) never
  wrap and never push a row wider: the text sits in its own `truncate` span with the full name in
  `title`, icons and trailing bits are `shrink-0`. A dialog whose row of pills runs long grows
  first (the new task dialog grows from 820px up to 1040px); only past that does the branch
  pill shrink (`FieldPill shrink`, capped at 260px); project, agent, model and mode keep their full
  label up to 180px (the agent pill shows only the account name when there are several, its logo
  names the agent), and the main action stays `shrink-0`.
- **Native feel:** Global `user-select: none`, `cursor: default`, `-webkit-user-drag: none`. The app should never feel like a website.
- **Reuse the design system:** build UI from `atoms/` and `primitives/` before writing anything new.
- **No inline markup:** Never leave repeated inline JSX when a component can be extracted. If a pattern appears more than once, create a component. Use existing components (`Button`, `Chip`, `StatusPill`, `SegmentedControl`, `GlideMenu`, etc.) instead of raw `<button>` or `<span>` with manual styling. Any new UI pattern (dropdowns, selectors, toggles, etc.) MUST be built as a reusable component in `atoms/` or `primitives/` first, then consumed in pages. Never write raw dropdown/select/picker markup inline — always wrap it in a component.
- **Class merging:** Components that accept a `className` must merge it with `cn()` so callers can override, never with template-string concatenation.
- **No shared folders:** Never create `shared/`, `common/`, or similar catch-all directories for types or utilities. Types live where they are defined and get imported where needed (e.g. DB entity types live in `native/db/types.ts`, preload types in `native/preload/index.d.ts`).
- **No generic IPC:** Never expose raw `ipcRenderer.invoke` or a generic `invoke(channel, ...args)` to the renderer. All IPC must go through explicit functions in the preload bridge (`window.api.*`).
- **Migrations are append-only:** Never modify an existing migration in `migrations.ts`. Always add a new entry to the array. Existing DBs may already have run previous migrations.

## Comments

**The default is no comment.** This is not a style preference to be traded off against
"thoroughness" — a comment is a last resort, used only when the code genuinely cannot carry the
information itself. Assume the reader can read TypeScript.

**Hard limit: 2 lines.** Enforced by `nex/max-comment-lines` in `lint-rules/`, which fails the
build. Consecutive `//` lines count as one comment. If an explanation does not fit in 2 lines, the
comment is not the fix — rename things, extract a function, or let it go.

**Before writing one, try these first, in order:**

1. Rename the variable, function, or component so the name says it.
2. Extract the confusing expression into a named constant or helper.
3. Accept that the reader will read the code.

**Only these earn a comment:**

- A workaround for a third-party bug or constraint, naming the thing worked around.
- A non-obvious ordering or timing requirement that looks safe to change but is not.
- A business rule with no other home in the repo.

**Never comment a prop.** No exceptions. Not the props of a component, not the fields of an
interface or type. If a prop needs prose to be understood, the prop is wrong — rename it, narrow its
type, or split it in two. A union beats a comment (`variant?: 'card' | 'plain'` needs no note),
a named type beats a comment (`anchor?: PopoverAnchor` beats explaining a string format), and two
booleans beat one that means different things in different states. This is enforced by
`nex/no-prop-comments`.

```ts
// wrong — every one of these restates the name or the type
interface Props {
  /** Trailing slot, typically a count badge. */
  trailing?: React.ReactNode;
  /** `card` stands on its own; `plain` is meant for a divided list. */
  variant?: "card" | "plain";
  /** Control aligned to the right of the label. */
  control?: React.ReactNode;
}

// right
interface Props {
  trailing?: React.ReactNode;
  variant?: "card" | "plain";
  control?: React.ReactNode;
}
```

**Never write:**

- What the code does — `// Divider`, `// Footer`, `// Fetch the user`, `// Loop over items`.
- What a component is — `/** Title row for a panel sub-view. */` above `BackHeader`.
- Section banners, decorative dividers, or `// ---- helpers ----`.
- Commented-out code. Delete it; git remembers.
- Restating a type in prose, or JSDoc `@param`/`@returns` that add nothing to the signature.
- Narration of a change — `// now uses X instead of Y`. That belongs in the commit message.

**Editing existing code:** when a comment near your change is wrong, stale, or explains what the
code does, delete it. Leaving it because "it was already there" is how they accumulate.

## Components

Components are organized by function, not dumped into one folder:

- **`atoms/`** — shared building blocks (from beautiful-ui)
- **`primitives/`** — self-contained interface primitives (from beautiful-ui)
- **`layout/`** — app structure (app shell, titlebar)
- **`sidebar/`**, **`home/`**, **`new-task/`**, **`usage/`**, **`command/`**, **`settings/`**, **`onboarding/`**, **`projects/`**, **`environment/`**, **`task/`**, **`task-view/`**, **`composer/`**, **`changes/`**, **`notes/`**, **`terminal/`**, **`browser/`**, **`session/`**, **`agents/`**, **`memory/`**, **`nex/`** — one folder per area of the app

New feature folders (`sidebar/`, `task/`, `modals/`, …) are created when the first component that
belongs there is written. A generic, reusable piece goes in `atoms/` or `primitives/`; something used
by one area lives in that area's folder.

## Design Reference

The UI design lives in the "Nex 2 — Wireframes" canvas: https://claude.ai/artifact/GbdEmDmeVR2CGVQmXxiqMi
(home strip, task view with session strip + side panel, changes, built-in browser, first run,
settings, usage, task environments, composer states).
