export type EffortLevel = "low" | "medium" | "high" | "xhigh" | "max" | "ultracode";
export type Effort = EffortLevel | "";

export const EFFORTS: readonly EffortLevel[] = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultracode",
];

export const EFFORT_LABEL: Record<Effort, string> = {
  "": "Default",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "X-high",
  max: "Max",
  ultracode: "Ultracode",
};

export const EFFORT_TONE: Record<Effort, string> = {
  "": "text-ink",
  low: "text-ink",
  medium: "text-ink",
  high: "text-ink",
  xhigh: "text-accent-ink",
  max: "text-accent-ink",
  ultracode: "text-violet-ink",
};
