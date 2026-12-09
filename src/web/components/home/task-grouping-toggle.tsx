import { GalleryHorizontalEnd, Rows3 } from "lucide-react";
import type { TaskGrouping } from "@native/db/types";
import { SegmentedControl } from "@/components/atoms/segmented-control";

const GROUPINGS: readonly TaskGrouping[] = ["none", "workspace"];

export function TaskGroupingToggle({
  value,
  onChange,
}: {
  value: TaskGrouping;
  onChange: (grouping: TaskGrouping) => void;
}) {
  return (
    <SegmentedControl
      variant="icons"
      options={GROUPINGS}
      value={value}
      onChange={onChange}
      icons={{ none: GalleryHorizontalEnd, workspace: Rows3 }}
      labels={{ none: "All tasks in one row", workspace: "One task at a time, as tabs" }}
      className="-mr-2.5"
    />
  );
}
