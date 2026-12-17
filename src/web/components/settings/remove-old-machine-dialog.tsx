import { Container, FolderGit2, Package, Trash2 } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { ModalCard, ModalConsequence, StatusIcon } from "@/components/primitives/modal-card";

export function RemoveOldMachineDialog({
  engine,
  removing = false,
  onCancel,
  onRemove,
}: {
  engine: string;
  removing?: boolean;
  onCancel?: () => void;
  onRemove?: () => void;
}) {
  return (
    <ModalCard
      title="Remove Nex’s old machine?"
      description={`Environments now run on ${engine}. Claude starts each task’s environment there again, with a fresh database.`}
      icon={<StatusIcon tone="red" icon={Trash2} />}
      onClose={onCancel}
      footer={
        <>
          <span className="ml-auto" />
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="danger" disabled={removing} onClick={onRemove}>
            {removing ? "Removing…" : "Remove machine"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col">
        <ModalConsequence
          icon={Package}
          title="Old environments"
          detail="Their containers and data"
          outcome="Deleted"
          warn
        />
        <ModalConsequence
          icon={Container}
          title="Colima"
          detail="Its Nex machine goes; Colima stays installed"
          outcome="Machine deleted"
        />
        <ModalConsequence
          icon={FolderGit2}
          title="Projects"
          detail="Folders, worktrees and branches"
          outcome="Untouched"
        />
      </div>
    </ModalCard>
  );
}
