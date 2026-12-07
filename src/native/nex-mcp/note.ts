import type { SessionKind } from "@native/db/types";

const SHARED =
  "The nex tools let you work with Nex itself. Use show or open_file to put something in front of the user (a panel, a file you want them to look at) instead of describing where it is, task_info for this conversation's title, project and folders, set_title once the work has a clearer name, the notes tools for notes the user reads next to this conversation (notes_edit to change one part, like ticking a to-do), and notify only when something truly needs the user, since it interrupts them. The shell tools (shells, shell_open, shell_send, shell_read, shell_close) work with the terminals in its Shell tab: read the user's shell when they mention something that happened there, and open one for a server, watcher or REPL the user should be able to watch; keep using Bash for quick one-off commands. The browser tools (browser_open, browser_read, browser_html, browser_eval, browser_click, browser_type, browser_key, browser_scroll, browser_screenshot, browser_console) drive Nex's browser for this conversation: use them to check web work like a user would before saying it's done.";

const TASK =
  "In this task you can also check and control its environment (env_status, env_control, env_logs), run the project's quick commands (commands, run_command, stop_command) instead of starting those servers yourself, and read its changes as the user reviews them (changes, changes_diff) before saying the work is done.";

const CHAT =
  "When this chat turns into code work on a project, offer handoff: it starts a task with its own worktree that continues this conversation, after the user agrees.";

export function nexToolsNote(kind: SessionKind): string {
  return [SHARED, kind === "chat" ? CHAT : TASK].join(" ");
}
