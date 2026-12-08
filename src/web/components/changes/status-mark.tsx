import { FileMinus2, FilePen, FilePlus2 } from "lucide-react";
import { cn } from "@/lib/utils";

const TONE = { M: "text-orange", A: "text-green", D: "text-red" } as const;
const ICON = { M: FilePen, A: FilePlus2, D: FileMinus2 } as const;
const LABEL = { M: "Modified", A: "Added", D: "Deleted" } as const;

export function StatusMark({ status }: { status: "M" | "A" | "D" }) {
  const Icon = ICON[status];
  return (
    <Icon
      aria-label={LABEL[status]}
      width={13}
      height={13}
      strokeWidth={2}
      className={cn("shrink-0", TONE[status])}
    />
  );
}
