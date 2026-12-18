import "server-only";
import { headers } from "next/headers";

/** Throws unless the request carries the admin Basic-auth password. */
export async function assertAdmin() {
  const password = process.env.ADMIN_PASSWORD;
  const header = (await headers()).get("authorization") ?? "";
  if (!password || !header.startsWith("Basic ")) throw new Error("Unauthorized");
  const decoded = atob(header.slice(6));
  if (decoded.slice(decoded.indexOf(":") + 1) !== password) throw new Error("Unauthorized");
}

/** The public origin, for links that go on printed posters. */
export async function publicOrigin() {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
