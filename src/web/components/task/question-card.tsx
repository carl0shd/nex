import { useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";
import { CircleQuestionMark } from "lucide-react";
import { Checkbox } from "@/components/atoms/checkbox";
import { SelectionMark } from "@/components/atoms/selection-mark";
import GlideMenu from "@/components/primitives/glide-menu";
import { CardButton } from "@/components/task/block-cards";
import type { CardSize } from "@/components/task/permission-card";
import { cn } from "@/lib/utils";

export type QuestionOption = { value: string; label: string; hint?: string };

export interface Question {
  question: string;
  options: QuestionOption[];
  multiple?: boolean;
}

export function QuestionCard({
  questions,
  answers,
  onChange,
  onAnswer,
  onOther,
  answering = false,
  size = "default",
}: {
  size?: CardSize;
  questions: Question[];
  answers: string[][];
  onChange: (index: number, values: string[]) => void;
  onAnswer?: () => void;
  onOther?: () => void;
  answering?: boolean;
}) {
  const pick = (index: number, value: string) => {
    const current = answers[index] ?? [];
    if (!questions[index].multiple) onChange(index, [value]);
    else if (current.includes(value))
      onChange(
        index,
        current.filter((item) => item !== value),
      );
    else onChange(index, [...current, value]);
  };
  const active = Math.max(
    0,
    questions.findIndex((_, index) => !answers[index]?.length),
  );
  const complete = questions.every((_, index) => answers[index]?.length);
  const longest = Math.max(...questions.map((question) => question.options.length));
  const touch = size === "touch";
  useHotkeys(
    questions[active].options.map((option, index) => ({
      hotkey: String(index + 1) as Hotkey,
      callback: () => pick(active, option.value),
    })),
    { enabled: !touch },
  );

  return (
    <div className="flex flex-col gap-3.5 rounded-menu bg-surface-raised px-3.5 py-3 shadow-[0_0_0_1px_var(--ring-waiting)]">
      {questions.map((question, index) => (
        <div key={question.question} className="flex flex-col gap-2.5">
          <div className="flex items-center gap-[9px]">
            <span className="flex w-3.5 shrink-0 justify-center text-orange">
              <CircleQuestionMark width={13} height={13} strokeWidth={2} />
            </span>
            <span className={cn("font-medium text-ink", touch ? "text-base" : "text-sm")}>
              {question.question}
            </span>
          </div>
          <GlideMenu
            role={question.multiple ? "group" : "radiogroup"}
            className="flex flex-col gap-0.5"
          >
            {question.options.map((option) => {
              const selected = answers[index]?.includes(option.value) ?? false;
              return (
                <button
                  key={option.value}
                  type="button"
                  role={question.multiple ? "checkbox" : "radio"}
                  aria-checked={selected}
                  data-menu-row
                  onClick={() => pick(index, option.value)}
                  className={cn(
                    "interactive press-large relative flex cursor-pointer items-center gap-2.5 rounded-control px-2.5 py-1.5 text-left select-none",
                    touch ? "min-h-11" : "min-h-[38px]",
                    selected && "bg-field",
                  )}
                >
                  {question.multiple ? (
                    <Checkbox checked={selected} display />
                  ) : (
                    <SelectionMark selected={selected} />
                  )}
                  <span className="flex flex-col">
                    <span className={cn("text-ink", touch ? "text-md" : "text-xs")}>
                      {option.label}
                    </span>
                    {option.hint && (
                      <span className={cn("text-ink-4", touch ? "text-xs" : "text-2xs")}>
                        {option.hint}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </GlideMenu>
        </div>
      ))}
      <div className={cn("flex items-center", touch ? "gap-2 *:flex-1" : "gap-1.5")}>
        <CardButton
          kind="primary"
          size={touch ? "touch" : "md"}
          disabled={!complete || answering}
          onClick={onAnswer}
        >
          Answer
        </CardButton>
        <CardButton
          kind="quiet"
          size={touch ? "touch" : "md"}
          disabled={answering}
          onClick={onOther}
        >
          Other…
        </CardButton>
        {!touch && <span className="ml-auto text-2xs text-ink-4">1–{longest} to pick</span>}
      </div>
    </div>
  );
}
