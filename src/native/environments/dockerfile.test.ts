import { describe, expect, it } from "vite-plus/test";
import {
  hasStage,
  namedContextsUsed,
  parseDockerfile,
  replaceReferences,
} from "@native/environments/dockerfile";

const HOCUSPOCUS = `# Define an alias for the specific node version used in this file.
FROM node:20-alpine AS node

FROM node AS node-build-stage
ARG APP_HOME=/app
WORKDIR \${APP_HOME}
COPY ./hocuspocus/package*.json ./hocuspocus/tsconfig.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY ./hocuspocus/ ./
RUN npm run build

FROM node AS node-run-stage
COPY --from=node-build-stage /app/dist ./dist
COPY --chown=node:node ["start.sh", "/start"]
ADD https://example.com/tool.tar.gz /opt/
RUN --mount=type=bind,source=uv.lock,target=uv.lock \\
    --mount=type=cache,target=/root/.cache/uv \\
    uv sync --frozen
CMD ["npm", "run", "start"]`;

describe("named build contexts", () => {
  const TEXT = [
    "FROM python:3.14 AS python",
    "FROM compose AS scripts",
    "FROM python",
    "RUN --mount=type=bind,from=compose,source=local,target=/x \\",
    "    ls /x",
    "COPY --chown=app --from=compose ./local/backend/start /start",
    "COPY --from=python /usr /usr",
    "COPY --from=composer /a /a",
  ].join("\n");

  it("lists what a build copies from other stages, images and contexts", () => {
    const parsed = parseDockerfile(TEXT);
    expect(parsed.references).toEqual(["python:3.14", "compose", "python", "composer"]);
    expect(parsed.contextCopies).toEqual([
      { from: "compose", sources: ["local"] },
      { from: "compose", sources: ["./local/backend/start"] },
      { from: "python", sources: ["/usr"] },
      { from: "composer", sources: ["/a"] },
    ]);
    expect(parsed.sources).toEqual([]);
    expect(namedContextsUsed(parsed, { compose: "compose", python: "py" })).toEqual(["compose"]);
  });

  it("points every use of a context at its image and leaves the rest alone", () => {
    expect(replaceReferences(TEXT, { compose: "nex-pos-compose-context:abc" })).toBe(
      [
        "FROM python:3.14 AS python",
        "FROM nex-pos-compose-context:abc AS scripts",
        "FROM python",
        "RUN --mount=type=bind,from=nex-pos-compose-context:abc,source=local,target=/x \\",
        "    ls /x",
        "COPY --chown=app --from=nex-pos-compose-context:abc ./local/backend/start /start",
        "COPY --from=python /usr /usr",
        "COPY --from=composer /a /a",
      ].join("\n"),
    );
  });
});

describe("parseDockerfile", () => {
  it("reads stages, aliases included", () => {
    const parsed = parseDockerfile(HOCUSPOCUS);
    expect(parsed.stages).toEqual([
      { from: "node:20-alpine", name: "node" },
      { from: "node", name: "node-build-stage" },
      { from: "node", name: "node-run-stage" },
    ]);
    expect(hasStage(parsed, "NODE-RUN-STAGE")).toBe(true);
    expect(hasStage(parsed, "production")).toBe(false);
  });

  it("lists the files a build copies in from the context", () => {
    expect(parseDockerfile(HOCUSPOCUS).sources).toEqual([
      "./hocuspocus/package*.json",
      "./hocuspocus/tsconfig.json",
      "./hocuspocus/",
      "start.sh",
      "uv.lock",
    ]);
  });

  it("maps where each copy lands and keeps the last command", () => {
    const parsed = parseDockerfile(HOCUSPOCUS);
    expect(parsed.copies.find((copy) => copy.dest === "/start")?.sources).toEqual(["start.sh"]);
    expect(parsed.copies.some((copy) => copy.dest === "./dist")).toBe(false);
    expect(parsed.cmd).toBe("npm run start");
  });
});
