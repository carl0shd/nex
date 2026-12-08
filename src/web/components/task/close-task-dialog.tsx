import {
  Archive,
  Database,
  FolderOpen,
  GitBranch,
  Globe,
  MessageSquare,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/atoms/button";
import { ModalCard, ModalConsequence, StatusIcon } from "@/components/primitives/modal-card";

export type CloseTaskSummary =
  | {
      kind: "task";
      title: string;
      branch: string;
      uncommitted: number;
      environment?: { size?: string; address?: string };
      conversation?: boolean;
    }
  | { kind: "chat"; title: string };

function CloseChatDialog({
  title,
  onCancel,
  onClose,
}: {
  title: string;
  onCancel?: () => void;
  onClose?: () => void;
}) {
  return (
    <ModalCard
      title={`Close ${title}?`}
      description="The chat is archived with its files and conversation. Reopen it from Archived in the sidebar."
      icon={<StatusIcon tone="orange" icon={Archive} />}
      onClose={onCancel}
      footer={
        <>
          <span className="ml-auto" />
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" onClick={onClose}>
            Close chat
          </Button>
        </>
      }
    >
      <ModalConsequence
        icon={FolderOpen}
        title="Files"
        detail="What Claude made in this chat"
        outcome="Kept"
      />
    </ModalCard>
  );
}

export function CloseTaskDialog({
  task,
  onCommitFirst,
  onCancel,
  onClose,
}: {
  task: CloseTaskSummary;
  onCommitFirst?: () => void;
  onCancel?: () => void;
  onClose?: () => void;
}) {
  if (task.kind === "chat") {
    return <CloseChatDialog title={task.title} onCancel={onCancel} onClose={onClose} />;
  }
  return (
    <ModalCard
      title={`Close ${task.title}?`}
      description={`The branch ${task.branch} stays in git.`}
      icon={<StatusIcon tone="red" icon={Trash2} />}
      onClose={onCancel}
      footer={
        <>
          {task.uncommitted > 0 && (
            <Button variant="quiet" size="sm" onClick={onCommitFirst}>
              Commit first
            </Button>
          )}
          <span className="ml-auto" />
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="danger" onClick={onClose}>
            {task.conversation ? "Close conversation" : "Close task"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col">
        <ModalConsequence
          icon={GitBranch}
          title="Worktree"
          detail={
            task.uncommitted > 0
              ? `${task.uncommitted} files not committed yet`
              : "Everything is committed"
          }
          outcome={task.uncommitted > 0 ? "Will be lost" : "Removed"}
          warn={task.uncommitted > 0}
        />
        {task.conversation && (
          <ModalConsequence
            icon={MessageSquare}
            title="Conversation"
            detail="Its messages, notes and the files Claude made"
            outcome="Deleted"
          />
        )}
        {task.environment && (
          <>
            <ModalConsequence
              icon={Database}
              title="Environment data"
              detail={
                task.environment.size
                  ? `Its database copy and uploads · ${task.environment.size}`
                  : "Its database copy and uploads"
              }
              outcome="Deleted"
            />
            {task.environment.address && (
              <ModalConsequence
                icon={Globe}
                title={task.environment.address}
                detail="Stops answering"
                outcome="Released"
              />
            )}
          </>
        )}
      </div>
    </ModalCard>
  );
}
