import { describe, expect, it } from "vite-plus/test";
import {
  NEX_POINTER_HEADER,
  nexPointerText,
  pointerAction,
  sessionPointer,
  userPointerText,
} from "@native/memory/pointer-plan";

const names = { project: "me/shop-123456", workspace: "me/ws-acme-abcdef" };
const base = {
  workspaceId: "w1",
  codeProject: { id: "p1", path: "/code/shop" },
  chatsDir: "/n/chats",
  names,
  projectBrain: "me/shop-123456",
};

describe("nexPointerText", () => {
  it("names the project and the workspace memories", () => {
    expect(nexPointerText(names)).toBe(
      `${NEX_POINTER_HEADER}\nbrain: me/shop-123456\nteam: me/ws-acme-abcdef\n`,
    );
  });

  it("is empty when no memory applies", () => {
    expect(nexPointerText({ project: null, workspace: null })).toBeNull();
  });
});

describe("sessionPointer", () => {
  it("puts a task's pointer next to its worktrees", () => {
    const file = sessionPointer({ ...base, kind: "worktree" });
    expect(file?.path).toBe("/code/shop/.worktrees/kioku.yaml");
    expect(file?.owner).toBe("nex");
    expect(file?.content).toContain("brain: me/shop-123456");
  });

  it("puts a project chat's pointer in its scope folder", () => {
    const file = sessionPointer({ ...base, kind: "chat" });
    expect(file?.path).toBe("/n/chats/p1/kioku.yaml");
    expect(file?.content).toContain("team: me/ws-acme-abcdef");
  });

  it("gives a loose chat the workspace memory only", () => {
    const file = sessionPointer({ ...base, kind: "chat", codeProject: null });
    expect(file?.path).toBe("/n/chats/w1/kioku.yaml");
    expect(file?.content).not.toContain("brain:");
    expect(file?.content).toContain("team: me/ws-acme-abcdef");
  });

  it("writes one line in a plain folder, only while its memory is on", () => {
    const on = sessionPointer({ ...base, kind: "folder" });
    expect(on?.path).toBe("/code/shop/kioku.yaml");
    expect(on?.owner).toBe("user");
    expect(on?.content).toBe("brain: me/shop-123456\n");
    const off = sessionPointer({ ...base, kind: "folder", names: { ...names, project: null } });
    expect(off?.content).toBeNull();
    expect(off?.expected).toBe(userPointerText("me/shop-123456"));
  });
});

describe("pointerAction", () => {
  const nexFile = sessionPointer({ ...base, kind: "worktree" })!;
  const userFile = sessionPointer({ ...base, kind: "folder" })!;
  const userOff = sessionPointer({ ...base, kind: "folder", names: { ...names, project: null } })!;

  it("writes a missing file and keeps a current one", () => {
    expect(pointerAction(nexFile, null)).toBe("write");
    expect(pointerAction(nexFile, nexFile.content)).toBe("keep");
  });

  it("rewrites its own file when the memories change", () => {
    expect(pointerAction(nexFile, `${NEX_POINTER_HEADER}\nteam: old\n`)).toBe("write");
  });

  it("never touches a file the user wrote", () => {
    expect(pointerAction(nexFile, "brain: mine/own\n")).toBe("keep");
    expect(pointerAction(userFile, "brain: mine/own\n")).toBe("keep");
    expect(pointerAction(userOff, "brain: mine/own\n")).toBe("keep");
  });

  it("removes the one line it wrote when the memory turns off", () => {
    expect(pointerAction(userOff, "brain: me/shop-123456\n")).toBe("remove");
    expect(pointerAction(userOff, null)).toBe("keep");
  });
});
