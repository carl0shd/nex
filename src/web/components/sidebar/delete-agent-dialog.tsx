import { CalendarClock, MessagesSquare, Trash2 } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { ModalCard, ModalConsequence, StatusIcon } from "@/components/primitives/modal-card";

export interface DeleteAgentSummary {
  name: string;
  chats: number;
  schedules: number;
}

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

export function DeleteAgentDialog({
  agent,
  deleting = false,
  onCancel,
  onDelete,
}: {
  agent: DeleteAgentSummary;
  deleting?: boolean;
  onCancel?: () => void;
  onDelete?: () => void;
}) {
  return (
    <ModalCard
      title={`Delete ${agent.name}?`}
      description="Its instructions and triggers are deleted. Chats it already had stay open."
      icon={<StatusIcon tone="red" icon={Trash2} />}
      onClose={onCancel}
      footer={
        <>
          <span className="ml-auto" />
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="danger" disabled={deleting} onClick={onDelete}>
            {deleting ? "Deleting…" : "Delete agent"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col">
        <ModalConsequence
          icon={MessagesSquare}
          title="Chats"
          detail={agent.chats > 0 ? count(agent.chats, "open chat", "open chats") : "No open chats"}
          outcome={agent.chats > 0 ? "Kept" : "Nothing to keep"}
        />
        <ModalConsequence
          icon={CalendarClock}
          title="Triggers"
          detail={
            agent.schedules > 0
              ? count(agent.schedules, "automatic run", "automatic runs")
              : "Runs only when you start it"
          }
          outcome={agent.schedules > 0 ? "Stopped" : "Nothing to stop"}
          warn={agent.schedules > 0}
        />
      </div>
    </ModalCard>
  );
}
