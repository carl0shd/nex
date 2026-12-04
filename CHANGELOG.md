# nex

## 2.2.3

### Patch Changes

- 926b763: We fixed an issue where Claude accounts, including the one you use in your terminal, were signed out about once a day and had to log in again.
- 89486a4: Replies in tasks have more room between paragraphs, tables and list items, so long answers are easier to read.
- 89486a4: The message box in tasks is now a little taller, with room for two lines before it grows.

## 2.2.2

### Patch Changes

- 86889c9: The Changes tab now shows only what you haven't pushed yet, instead of everything the branch differs from the default branch.
- 367b2d4: New tasks now start in Auto mode by default.
- ec9fa3d: When Claude is signed out, tasks now show a Sign in button right in the conversation and pick up where they stopped once you're back in.

## 2.2.1

### Patch Changes

- 60436e8: Hidden workspaces no longer take a row in the sidebar; show them again from Settings.

## 2.2.0

### Minor Changes

- 67aa349: You can now reorder your tasks in Tasks by dragging a card by its header.

### Patch Changes

- 67aa349: We removed the failed connectors warning from the composer, and connectors that only need you to sign in no longer show as failed.
- 67aa349: The composer's Connectors menu is now called MCP servers, with your claude.ai connectors as one of its groups, matching what /mcp shows.
- 67aa349: The composer's model chip now shows the full model name, like Opus 5.5.
- 67aa349: We fixed the model menu jumping back to the top while you scroll through it.
- 9f32d6f: Opening a task no longer resumes its paused environment by itself: it stays paused until you press Resume or send Claude a message.
- 9ba93b0: In Tasks, the home background now steps back behind your task cards, darker by day and softer at dawn and dusk.
- 67aa349: We fixed an issue where tasks running on an added Claude account didn't see the MCP servers you set up in Claude Code.
- 67aa349: We now list your MCP servers and their status in the chat when you run /mcp in a task.
- 67aa349: Claude no longer adds itself as a co-author or mentions AI in the commits and pull requests it makes from your tasks.
- 67aa349: Pull request cards in tasks now show the real title when Claude sets it from a variable, and the whole card opens the pull request.
- 67aa349: Tasks now remember the tab you left open when you come back from Settings or Overview, instead of jumping to Changes or Agent.
- 67aa349: You can now rename a task by clicking its title in the task header.
- 67aa349: Toasts now go away by themselves: a few seconds for most of them, a little longer when a task needs you or stopped.

## 2.1.0

### Minor Changes

- d1f5c85: New option in Tasks to group your tasks by workspace, one row per workspace that you scroll through vertically.

### Patch Changes

- d1f5c85: When a task's address can't show its app yet, the browser now gets a clean page that says why, and it reloads by itself once a paused or starting environment is back.

## 2.0.0

### Major Changes

- 4227f37: Environments now run your project's Docker Compose setup as it is, on a Colima machine that Nex sets up for you instead of Apple container: set environments up again from Settings, and start each task's environment again.

### Minor Changes

- 4227f37: New "Fix with Claude" button when a task's environment doesn't start or a service goes down: it sends the error and its log to the task's agent so it can fix it.

### Patch Changes

- 4227f37: We now light up the word ultracode in violet with a shimmer and pixel stars when you type it in a task, so you know it's on.
- 4227f37: We fixed an issue where environments couldn't build or reach their services while Cloudflare WARP was on.
- 4227f37: When an environment doesn't start or a service stops, View log now shows what went wrong right under the warning, ready to copy.
- 4227f37: Environments now support builds that copy files from other folders of the project and builds that use your SSH agent, as Docker Compose does.
- 4227f37: Services you remove from a project's environment no longer start, build or need their env files in its tasks.
- 4227f37: Environments now build each task from its own branch, so a change to a Dockerfile shows up in that task right away, and we remove the builds no task uses anymore.
- 4227f37: We fixed long commands, paths and logs spilling out of permission requests and messages in tasks.

## 1.1.0

### Minor Changes

- 7639afb: New option to hide a workspace and its tasks, and to show it again from the sidebar or settings.
- 7639afb: New option to minimize a task: it leaves the Tasks view and stays in the sidebar until you open it again.

### Patch Changes

- afb25e0: We fixed an issue where the new task dialog grew wider right after opening.
- 7639afb: Tasks now offer to open in an editor or terminal you have installed, instead of one you don't.

## 1.0.2

### Patch Changes

- 4ac584f: The home prompt keeps its send button beside the fields instead of on a line of its own.
- 3dafb43: We fixed the new task dialog cutting the branch name when it still had room to grow.
- 292b5cc: We fixed the environments step of the first run breaking its layout with many services or a small window.

## 1.0.1

### Patch Changes

- 7f3de8b: Task cards in the Tasks view now let the home background show through, like the sidebar.
- 73b80f4: We fixed long-running steps in a task showing their time only in seconds.
- cfc18a3: Each task now shows what it has cost so far, next to its project and branch.

## 1.0.0

### Major Changes

- 6bc6d92: Nex 1.0 is here: run Claude Code on many tasks at once, each in its own worktree with its own environment.

### Minor Changes

- 8a5d12b: Claude now knows where your task's environment runs, so it tests against the right services instead of starting its own.
- 927d776: Claude's questions and plans now show up as cards you can answer and approve right in the task.
- 927d776: New toasts tell you when a task you are not looking at needs you, finishes or stops, with buttons to answer, review the changes or restart it.
- 6135890: Adding a project now lists the git repos found on your Mac, and lets you clone one from GitHub or from a git URL without leaving Nex.
- 927d776: New: press Cmd+K to jump to any task, mention a file from the task you are in, or run common actions.
- 6135890: You can now add a server to a project from the connectors menu in the composer.
- 8a5d12b: New option to continue a conversation you started in Claude Code as a Nex task, from the new task box.
- 927d776: New: dictate messages to Claude with the microphone button or Option+Space, in the language and microphone you pick.
- 8a5d12b: Database and mail ports of the task you're viewing now answer on your Mac, so TablePlus or `psql` on `localhost:5432` reach that task's database.
- 8a5d12b: Every address in a task's environment menu now opens at localhost in one click, where signing in works like it always did.
- 8a5d12b: Task environments now open at short `.nex` addresses without a port, like `django.fix-login.nex`, with a `.localhost` link next to each one for browsers that skip them.
- a925d6b: New environments step in onboarding: we install Apple container and set up .nex addresses on your Mac in about half a minute, so each task can soon run its services in its own containers.
- 927d776: New: press Cmd+F in a task to search the conversation and jump between matches.
- 8a5d12b: The home screen now greets you with an animated sea that follows the time of day, and you can describe a task right there to start it.
- 927d776: The model picker now lists the models your Claude Code offers, and only shows effort and Auto mode for models that support them.
- 927d776: New shortcuts to jump to the next or previous task and to open the usage panel.
- 64cfa7f: Nex has a new look, starting with a fresh home screen and titlebar.
- 927d776: Notifications can now play a sound, show a macOS banner when Nex is in the background and put a badge on the Dock icon.
- 927d776: Tasks can now be opened in your editor or terminal app from their menu.
- 8a5d12b: The home overview now shows the day at a glance (tasks by state, spend, your usage limit and environments), and the full task cards moved to their own Tasks view in the sidebar.
- 6135890: The command palette now finds your projects, so you can start a new task in one without leaving the keyboard.
- a925d6b: New "Build and test" button in a project’s environment that builds what’s missing, starts every service once to make sure it runs, then cleans up.
- a925d6b: Nex now detects the services each project needs, builds the ones that come from the project's own Dockerfiles, and lets you edit them when you add or edit a project.
- a925d6b: New prepare steps in a project's environment, with migrations and seeds found for you, that every task runs to migrate and fill its own databases.
- 6135890: Project settings now apply to new tasks: they start from the base branch you chose, pull it first if you asked to, copy your files into the worktree and run the install and setup script in a Setup terminal.
- 927d776: You now get a toast when a task you are not looking at pushes its branch or opens a pull request, with a link to the pull request.
- 6135890: Quick commands on a task now show running ones first, with the local port they serve and how long they have been up, and list the commands Claude started in the background.
- 8a5d12b: Ultracode in tasks now fans the work out to parallel agents and cross-checks them, instead of only raising the effort.
- 927d776: Tasks on the home strip can now be made wider by dragging their right edge; double-click the edge to reset.
- 6135890: You can now add a workspace from settings, and rename it, change its color and badge or remove it from its card.
- a925d6b: New Environments section in settings to see Apple container and .nex addresses at a glance, repair or restart them, choose how much memory environments may use, or remove them, with that memory shown in the sidebar.
- 6135890: New option in settings to import projects from GitHub straight into a workspace.
- 927d776: New Settings page, opened from the gear in the titlebar or with ⌘, — theme, interface size, notifications, shortcuts, accounts, defaults for new tasks, terminal, diff, dictation and usage alerts.
- 8a5d12b: Tasks now show the agents and workflows Claude starts, with their progress live, a full view of what each agent did, and a way to stop any of them.
- 8a5d12b: Each task's apps now open on their own address in any browser, and its frontend reaches its own backend like it does on localhost.
- 8a5d12b: Each task now starts its own environment, with fresh databases that it migrates and fills from its own code.
- 8a5d12b: New option to create a task without starting its environment, and start it later from the task when you need it.
- 6135890: When a task hits its usage limit, you can continue it on another account that still has room, or ask Nex to tell you when the limit resets.
- 927d776: Nex now warns you when an account is close to its usage limit, with how long you have left and an option to use another account for new tasks.
- 6135890: Workspaces can now use an icon as their badge, alongside the initial or an image.

### Patch Changes

- a925d6b: We fixed an issue where adding or editing a project could grow taller than the window and hide its buttons.
- 927d776: Tasks now show more of what Claude does: search matches, files found, web results, images, commits, pull requests, subagents and how long each command took.
- 927d776: We fixed command output in tasks so long lines scroll, extra lines expand and it opens in a terminal.
- 927d776: Messages you send while Claude is working now wait in line, and you can send, edit or cancel them.
- 927d776: Tasks now warn you when the context is almost full, when Claude retries the API, when it hits a usage limit or stops unexpectedly.
- 6135890: We improved the task chat: your sent messages keep their file, link and pasted text cards, code blocks show their file name, notes stand out, attached images keep their names, and recently used files are suggested first.
- 6135890: In tasks, Esc now denies a pending permission, ⇧⇥ cycles the permission mode, running tools show how long they have been running, and a new task invites you to describe it.
- 927d776: Nex now warns you when your Claude Code is too old and can update it for you, from the warning or from settings.
- 927d776: Nex now asks before quitting while agents are still working.
- 927d776: New options in the connectors menu to sign in to a connector that asks for it and to remove one that keeps failing.
- 6135890: New shortcut from the connectors menu to manage your Claude connectors.
- 927d776: Every task now shows its context use right away, and usage explains when an account's sign-in has expired.
- 927d776: The context indicator in tasks now matches what Claude reports, and hovering it shows what is using the context.
- f342401: We fixed a flicker at the top of the conversation when switching back to the Agent tab.
- 927d776: When a task cannot be created, the toast now shows the exact error with buttons to try again or copy it.
- 6135890: You can now pick the account, model and permission mode of your first task during setup, and ⌘0 and Enter in the workspace peek now work.
- 927d776: Dictation now shows a loader while the microphone is starting, so you know when to begin speaking.
- a925d6b: We redesigned the project environment editor so services are easier to scan and edit.
- 8a5d12b: We made apps in task environments reload as soon as you or Claude change a file.
- 8a5d12b: We now pause environments nobody has used for a while to free memory, and resume them when you open the task.
- 8a5d12b: We fixed an issue where a task's environment address could get an extra number, like `-2`, that it didn't need.
- 8a5d12b: We made creating a task much faster in projects with submodules.
- 927d776: We made terminals faster to draw and to switch between, even with many shells open across tasks.
- 8a5d12b: New Home background option in Settings › Appearance to keep the overview at dawn, day, dusk or night, follow the time of day, or turn the scene off.
- 927d776: Images you attach now show above your message and open in a viewer with arrows to move between them.
- 927d776: We fixed an issue where switching tabs in a task cleared the message you were writing.
- 6135890: Paths, branches, tabs and other details now use the regular font, keeping the code font for code and commands.
- 6135890: We fixed menus that opened far from their button inside dialogs.
- 8a5d12b: We fixed the model menu running past the edge of the window when there are many models.
- 8a5d12b: We fixed the model menu showing descriptions instead of model names with newer versions of Claude Code.
- 8a5d12b: We fixed an issue where moving through a menu opened from another menu also highlighted the menu behind it.
- 8a5d12b: We refreshed the dark theme with deeper, neutral blacks instead of warm grays.
- 5606f92: Nex has a new app icon.
- 927d776: We fixed an issue where notes typed right before switching tabs were lost.
- 927d776: We fixed Send to Claude in task notes, which now sends your notes to the agent.
- a925d6b: The environments step in onboarding now shows the services found in your project, and Edit opens them.
- 6135890: New option to skip setup during onboarding and go straight to the app.
- 6135890: New command palette action to open the current task in the editor you chose in settings.
- 7101695: We fixed missing fonts and syntax colors in the installed app.
- 927d776: In tasks, press the up arrow in an empty reply box to bring back your earlier messages.
- 927d776: Tasks now tell you when you are offline or when a conversation is old, with quick ways to resume or start fresh.
- 6135890: You can now choose which Claude Code installation Nex uses from settings, and we check that it runs before switching.
- 927d776: Shell-only tasks now open on their terminal instead of an empty agent view.
- 8a5d12b: The sidebar and title bar are now translucent on the home screen, so the scene shows softly through them.
- 8a5d12b: We separated the overview from your task list in the sidebar.
- 927d776: Claude accounts whose sign-in had expired now renew on their own, and signing in again in settings renews the account instead of saying it already exists.
- 7101695: The Mac app is now less than half the download size, and its permission prompts explain why Nex needs the microphone and your folders.
- 927d776: You can now drop files anywhere on a task to attach them.
- 8a5d12b: New tasks now bring along the private env files of your project, so their environments start with the same settings as your main checkout.
- 8a5d12b: We fixed an issue where a new task could briefly show another conversation from the same folder.
- 927d776: New shortcuts: Cmd+1–9 jumps to a task and Control+1–4 switches its tabs.
- 927d776: Terminal tabs that do not fit now collapse into a "+N" menu.
- 927d776: In tasks, you can now start typing anywhere and the reply box picks it up.
- 927d776: The usage panel now shows the spend, daily trend and tasks of the account you pick.
- 927d776: Usage now shows your weekly limit when your plan has no session limit, instead of an empty session.
