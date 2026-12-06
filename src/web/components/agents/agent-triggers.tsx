import { Play } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { Switch } from "@/components/atoms/switch";
import { AddButton, AgentField, RemoveButton } from "@/components/agents/agent-fields";
import {
  WEEK_ORDER,
  WEEKDAY_SHORT,
  newTrigger,
  nextRunText,
  triggerValid,
  type TriggerForm,
  type TriggerKind,
} from "@/lib/agent-form";
import { cn } from "@/lib/utils";

const MAX_MINUTES = 7 * 24 * 60;

function WeekdayPicker({
  value,
  onChange,
}: {
  value: readonly number[];
  onChange: (weekdays: number[]) => void;
}) {
  return (
    <div role="group" aria-label="Days" className="flex gap-1">
      {WEEK_ORDER.map((day) => {
        const on = value.includes(day);
        const label = WEEKDAY_SHORT[day] ?? "";
        return (
          <button
            key={day}
            type="button"
            aria-pressed={on}
            aria-label={label}
            onClick={() => onChange(on ? value.filter((item) => item !== day) : [...value, day])}
            className={cn(
              "interactive press flex h-[26px] w-9 cursor-pointer items-center justify-center rounded-chip text-2xs font-medium select-none",
              on
                ? "bg-accent-tint text-accent-ink"
                : "text-ink-3 shadow-[inset_0_0_0_1px_var(--line-chip)] hover:bg-hover hover:text-ink-2",
            )}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function TriggerWhen({
  trigger,
  onChange,
}: {
  trigger: TriggerForm;
  onChange: (trigger: TriggerForm) => void;
}) {
  if (trigger.kind === "interval") {
    return (
      <div className="flex items-center gap-2 text-sm text-ink-2">
        Every
        <AgentField
          type="number"
          aria-label="Minutes"
          min={1}
          max={MAX_MINUTES}
          value={Number.isFinite(trigger.minutes) && trigger.minutes > 0 ? trigger.minutes : ""}
          onChange={(event) =>
            onChange({ ...trigger, minutes: Math.round(Number(event.target.value)) })
          }
          className="w-[72px] tabular-nums"
        />
        minutes
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
      <WeekdayPicker
        value={trigger.weekdays}
        onChange={(weekdays) => onChange({ ...trigger, weekdays })}
      />
      at
      <AgentField
        type="time"
        aria-label="Time"
        value={trigger.time}
        onChange={(event) => onChange({ ...trigger, time: event.target.value })}
        className="w-[92px] tabular-nums"
      />
    </div>
  );
}

function TriggerRow({
  trigger,
  onChange,
  onRemove,
  onRunNow,
  now,
}: {
  trigger: TriggerForm;
  onChange: (trigger: TriggerForm) => void;
  onRemove: () => void;
  onRunNow?: () => void;
  now: Date;
}) {
  const next = trigger.enabled ? nextRunText(trigger.nextRunAt, now) : null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <TriggerWhen trigger={trigger} onChange={onChange} />
        </div>
        <span className="flex h-[30px] shrink-0 items-center gap-1.5">
          <Switch
            size="sm"
            label={trigger.enabled ? "Pause" : "Turn on"}
            checked={trigger.enabled}
            onChange={(enabled) => onChange({ ...trigger, enabled })}
          />
          <RemoveButton label="Remove" onClick={onRemove} />
        </span>
      </div>
      <AgentField
        aria-label="Message it starts with"
        placeholder="Message it starts with, like “Check for new tickets”"
        value={trigger.prompt}
        onChange={(event) => onChange({ ...trigger, prompt: event.target.value })}
      />
      {(next || onRunNow || !triggerValid(trigger)) && (
        <span className="flex min-h-6 items-center gap-2 text-2xs text-ink-4">
          {!triggerValid(trigger) ? (
            <span className="text-orange">
              {trigger.kind === "interval"
                ? "Set how many minutes apart"
                : "Pick at least one day and a time"}
            </span>
          ) : (
            next && <span className="tabular-nums">{next}</span>
          )}
          {onRunNow && (
            <Button variant="quiet" size="xs" onClick={onRunNow} className="ml-auto">
              <Play width={10} height={10} strokeWidth={2.5} />
              Run now
            </Button>
          )}
        </span>
      )}
    </div>
  );
}

export function TriggersEditor({
  value,
  onChange,
  onRunNow,
  now,
}: {
  value: readonly TriggerForm[];
  onChange: (triggers: TriggerForm[]) => void;
  onRunNow?: (scheduleId: string) => void;
  now: Date;
}) {
  const update = (key: string, next: TriggerForm) =>
    onChange(value.map((item) => (item.key === key ? next : item)));
  const add = (kind: TriggerKind) => onChange([...value, newTrigger(kind)]);
  return (
    <>
      {value.map((trigger) => (
        <div key={trigger.key} className="flex flex-col gap-3">
          <TriggerRow
            trigger={trigger}
            now={now}
            onChange={(next) => update(trigger.key, next)}
            onRemove={() => onChange(value.filter((item) => item.key !== trigger.key))}
            onRunNow={trigger.id && onRunNow ? () => trigger.id && onRunNow(trigger.id) : undefined}
          />
          <span className="h-px bg-line" />
        </div>
      ))}
      <div className="flex flex-wrap gap-1">
        <AddButton label="Add a schedule" onClick={() => add("schedule")} />
        <AddButton label="Add an interval" onClick={() => add("interval")} />
      </div>
    </>
  );
}
