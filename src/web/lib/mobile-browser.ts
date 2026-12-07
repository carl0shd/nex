import type { TaskEnvState } from "@native/environments/types";
import { PREVIEWABLE_STATES, previewServices } from "@native/mobile/preview-paths";

export interface PhoneService {
  key: string | null;
  name: string;
  address: string;
}

const withoutScheme = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

export function phoneServices(env: TaskEnvState | undefined): PhoneService[] {
  if (!env || !PREVIEWABLE_STATES.has(env.status)) return [];
  return previewServices(env.slug, env.services)
    .toSorted((a, b) => Number(b.main) - Number(a.main))
    .map((service) => {
      const own = env.services.find((item) => item.name === service.name);
      return {
        key: service.key,
        name: service.name,
        address: withoutScheme(own?.url ?? `http://${service.host}`),
      };
    });
}

export function splitAddress(address: string): { host: string; rest: string } {
  const slash = address.indexOf("/");
  return slash < 0
    ? { host: address, rest: "" }
    : { host: address.slice(0, slash), rest: address.slice(slash) };
}
