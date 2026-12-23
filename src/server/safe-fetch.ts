import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP } from "node:net";

export type FetchFailure = "blocked" | "redirect" | "too_large" | "timeout" | "unreachable";
export class FetchError extends Error {
  constructor(public code: FetchFailure, public detail = "") { super(code); }
}

export const MAX_RESPONSE = 32 * 1024;
export const TIMEOUT_MS = 5_000;

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, bits, "ipv4");
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new BlockList();
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const)
  blockedV6.addSubnet(net, bits, "ipv6");

/** IPv6 is allowed only inside the public range, which also rejects mapped IPv4 addresses. */
export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return !blocked.check(ip, "ipv4");
  if (family === 6) return publicV6.check(ip, "ipv6") && !blockedV6.check(ip, "ipv6");
  return false;
}

export type Destination = { origin: string; prefix: string; /** Only our own test API while developing. */ local?: boolean };

/** Builds the address from a fixed origin and checks that the path could not change it. */
export function buildUrl(destination: Destination, path: string): URL {
  if (path.length > 500 || !/^\/(?!\/)[\x21-\x7e]*$/.test(path) || path.includes("\\")) throw new FetchError("blocked", "path");
  let url: URL;
  try { url = new URL(destination.origin + destination.prefix + path); } catch { throw new FetchError("blocked", "path"); }
  const decoded = (() => { try { return decodeURIComponent(url.pathname); } catch { return ".."; } })();
  if (
    url.origin !== destination.origin || url.username || url.password ||
    !url.pathname.startsWith(`${destination.prefix}/`) || decoded.split(/[/\\]/).includes("..")
  ) throw new FetchError("blocked", "path");
  if (url.protocol !== "https:" && !destination.local) throw new FetchError("blocked", "protocol");
  url.hash = "";
  return url;
}

export type Resolver = (host: string, done: (error: Error | null, addresses: LookupAddress[]) => void) => void;
const systemResolver: Resolver = (host, done) => dnsLookup(host, { all: true }, done);

export type SafeRequest = {
  destination: Destination; path: string; method: "GET" | "POST"; body?: string; headers?: Record<string, string>;
  timeoutMs?: number; maxBytes?: number; resolver?: Resolver;
};

/**
 * One request, no redirects. The address is checked at the moment the socket
 * connects, so a name that changes its answer in between is caught too.
 */
export function safeFetch(req: SafeRequest): Promise<{ status: number; text: string }> {
  const url = buildUrl(req.destination, req.path);
  const { timeoutMs = TIMEOUT_MS, maxBytes = MAX_RESPONSE, resolver = systemResolver } = req;
  const local = req.destination.local === true;
  if (!local && isIP(url.hostname.replace(/^\[|\]$/g, ""))) return Promise.reject(new FetchError("blocked", "address"));

  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const signal = AbortSignal.timeout(timeoutMs);
    const fail = (e: unknown) => {
      if (signal.aborted) return reject(new FetchError("timeout"));
      reject(e instanceof FetchError ? e : new FetchError("unreachable", (e as NodeJS.ErrnoException)?.code ?? ""));
    };
    const request = client.request(url, {
      method: req.method,
      signal,
      agent: false,
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "identity",
        "User-Agent": "Relevo-Demo/1.0",
        ...(req.body === undefined ? {} : { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(req.body) }),
        ...req.headers,
      },
      lookup: (host, options, done) => {
        resolver(host, (error, addresses) => {
          if (error) return done(error, "", 0);
          if (!addresses.length || (!local && !addresses.every((a) => isPublicAddress(a.address))))
            return done(new FetchError("blocked", "address"), "", 0);
          if (options.all) return (done as unknown as (e: null, a: LookupAddress[]) => void)(null, addresses);
          done(null, addresses[0]!.address, addresses[0]!.family);
        });
      },
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) { res.destroy(); return fail(new FetchError("redirect")); }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) { res.destroy(); fail(new FetchError("too_large")); return; }
        chunks.push(chunk);
      });
      res.on("end", () => resolve({ status, text: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", fail);
    });
    request.on("error", fail);
    request.end(req.body);
  });
}
