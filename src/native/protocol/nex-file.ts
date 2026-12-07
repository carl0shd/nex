import { protocol, net } from "electron";
import { pathToFileURL } from "url";
import { resolveInside } from "@native/mobile/files";
import { getNexDir } from "@native/paths";

const SCHEME = "nex-file";

export function registerScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { bypassCSP: true, supportFetchAPI: true } },
  ]);
}

export function registerHandler(): void {
  protocol.handle(SCHEME, async (request) => {
    const filePath = decodeURIComponent(request.url.replace(`${SCHEME}://`, ""));
    const inside = await resolveInside(getNexDir(), filePath);
    if (!inside) return new Response("Forbidden", { status: 403 });
    return net.fetch(pathToFileURL(inside).toString());
  });
}
