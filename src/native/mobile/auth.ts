import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { envInstance } from "@native/environments/instance";

// Cookies ignore ports, so Nex and Nex Dev on the same host need names of their own.
export const deviceCookieName = () => `${envInstance().prefix}-device`;
export const previewCookieName = () => `${envInstance().prefix}-preview`;
const COOKIE_MAX_AGE_S = 400 * 24 * 60 * 60;
const MAX_SAME_NAME = 8;

export const newToken = () => randomBytes(32).toString("base64url");

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function readCookies(header: string | undefined, name: string): string[] {
  const values: string[] = [];
  for (const part of (header ?? "").split(";")) {
    const equals = part.indexOf("=");
    if (equals < 0 || part.slice(0, equals).trim() !== name) continue;
    const value = part.slice(equals + 1).trim();
    const unquoted =
      value.length >= 2 && value.startsWith('"') && value.endsWith('"')
        ? value.slice(1, -1)
        : value;
    if (unquoted) values.push(unquoted);
  }
  return values;
}

export const readCookie = (header: string | undefined, name: string): string | null =>
  readCookies(header, name)[0] ?? null;

// A page on the same host can plant a same-named cookie on a narrower path, which the browser sends first.
export function firstKnown<T>(
  header: string | undefined,
  name: string,
  lookup: (value: string) => T | null,
): { value: string; found: T } | null {
  for (const value of readCookies(header, name).slice(0, MAX_SAME_NAME)) {
    const found = lookup(value);
    if (found) return { value, found };
  }
  return null;
}

function cookie(
  value: string,
  maxAge: number,
  secure: boolean,
  name = deviceCookieName(),
  sameSite = "Strict",
): string {
  return [
    `${name}=${value}`,
    "HttpOnly",
    `SameSite=${sameSite}`,
    "Path=/",
    `Max-Age=${maxAge}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

export const deviceCookie = (token: string, { secure }: { secure: boolean }) =>
  cookie(token, COOKIE_MAX_AGE_S, secure);

export const clearDeviceCookie = ({ secure }: { secure: boolean }) => cookie("", 0, secure);

export const previewCookie = (token: string, maxAgeS: number, { secure }: { secure: boolean }) =>
  cookie(token, maxAgeS, secure, previewCookieName(), "Lax");
