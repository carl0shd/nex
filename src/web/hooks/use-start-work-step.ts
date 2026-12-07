import { useEffect, useState } from "react";
import type { StartWorkStep } from "@native/db/types";

export function useStartWorkStep(active: boolean): StartWorkStep | null {
  const [step, setStep] = useState<StartWorkStep | null>(null);
  useEffect(() => {
    if (!active) return;
    return window.api.onStartWorkStep(setStep);
  }, [active]);
  return active ? step : null;
}
