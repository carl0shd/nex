<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="src/web/assets/brand/nex-wordmark-white.svg">
    <source media="(prefers-color-scheme: light)" srcset="src/web/assets/brand/nex-wordmark.svg">
    <img src="src/web/assets/brand/nex-wordmark.svg" alt="Nex" width="200">
  </picture>
</p>

<p align="center">
  Next-generation IDE for agents: run coding agents on many tasks at once, each with its own worktree,
  environment, browser and memory.
  <br><br>
  <a href="https://github.com/carl0shd/nex/releases/latest">Download</a>
  ·
  <a href="#building">Building</a>
  ·
  <a href="CONTRIBUTING.md">Contributing</a>
  ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <img src="docs/screenshot-overview.png" alt="The Nex Overview: a sidebar with what needs you, agents, chats and tasks, and a greeting over a dithered night sky with the prompt and stats for tasks, chats, agents, spend, the session limit and environments">
</p>

## About

Nex is a macOS app for working with coding agents in parallel. Describe a task and Nex gives it a
branch, a worktree and an isolated environment with its own databases, then runs the agent headless
inside it. You follow every task side by side, answer what the agent asks, review the diff and move on
to the next.

Nex drives the agent's real CLI, so your models, permissions, subagents and sessions work as they do in
the terminal. Claude Code is the agent Nex supports today.

## What's inside

- **Tasks:** each one gets its own branch and worktree, with the conversation, the changes, notes and
  a shell side by side, in a strip of cards or a focus view.
- **Chats:** talk to the agent about a project, or about nothing in particular, without a worktree.
  When a chat turns into code work, it hands off to a task that picks up the same conversation.
- **Environments:** every task runs your Docker Compose services on its own, with empty databases,
  addresses like `http://<task>.nex` and ports that never clash with other tasks.
- **Browser:** open a task's pages next to the conversation. The agent can use it too to check its
  work: read the page, click, type, take screenshots and read the console, even with the task off
  screen.
- **Memory:** the agent remembers what it learns, in a personal memory and one for each workspace and
  project, and every conversation shows which memories it used and what it saved.
- **Agents:** save a reusable setup with its own instructions, model and connectors, run it on a
  schedule, and let agents hand work to each other.
- **Nex tools:** the agent can show you a file or a panel, keep the task's notes, send you a
  notification, check its environment and run your quick commands.
- **Menu bar:** keep Nex running after you close the window, with what needs you one click away.

## Download

Get the latest `.dmg` from [Releases](https://github.com/carl0shd/nex/releases/latest). Nex needs a Mac
with Apple silicon and Claude Code 2.1 or later. Task environments run on a Colima machine that Nex sets
up with Homebrew.

Nex is not notarized yet. After moving it to Applications, allow the first launch with
`xattr -dr com.apple.quarantine /Applications/Nex.app`.

## Building

```bash
pnpm install
pnpm dev
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the toolchain, checks and how releases work, and
[CLAUDE.md](CLAUDE.md) for the architecture.

## License

[MIT](LICENSE)
