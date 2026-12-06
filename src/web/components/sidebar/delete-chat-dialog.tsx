import { FolderOpen, MessagesSquare, Trash2 } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { ModalCard, ModalConsequence, StatusIcon } from "@/components/primitives/modal-card";

export function DeleteChatDialog({
  title,
  deleting = false,
  onCancel,
  onDelete,
}: {
  title: string;
  deleting?: boolean;
  onCancel?: () => void;
  onDelete?: () => void;
}) {
  return (
    <ModalCard
      title={`Delete ${title}?`}
      description="This can’t be undone."
      icon={<StatusIcon tone="red" icon={Trash2} />}
      onClose={onCancel}
      footer={
        <>
          <span className="ml-auto" />
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="danger" disabled={deleting} onClick={onDelete}>
            {deleting ? "Deleting…" : "Delete chat"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col">
        <ModalConsequence
          icon={MessagesSquare}
          title="Conversation"
          detail="Messages and notes"
          outcome="Deleted"
          warn
        />
        <ModalConsequence
          icon={FolderOpen}
          title="Folder"
          detail="Files Claude made in this chat"
          outcome="Deleted"
          warn
        />
      </div>
    </ModalCard>
  );
}
