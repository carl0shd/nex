import { useEffect, useState } from "react";
import { accountLabel } from "@/lib/accounts";

export interface TaskAccount {
  id: string;
  label: string;
}

export function useTaskAccount(accountId: string | null, enabled: boolean): TaskAccount | null {
  const [account, setAccount] = useState<TaskAccount | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void window.api
      .getAgentAccounts()
      .then((accounts) => {
        const found =
          accounts.find((item) => item.id === accountId) ??
          (accountId ? undefined : accounts.find((item) => item.isDefault));
        if (!cancelled) setAccount(found ? { id: found.id, label: accountLabel(found) } : null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [accountId, enabled]);
  return enabled ? account : null;
}
