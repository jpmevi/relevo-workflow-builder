import type { LookupAddress } from "node:dns";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildUrl, isPublicAddress, safeFetch, type Destination } from "@/server/safe-fetch";

const api: Destination = { origin: "https://api.example.com", prefix: "/v1" };
const resolver = (...addresses: string[]) => (_: string, done: (e: Error | null, a: LookupAddress[]) => void) =>
  done(null, addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })));

describe("addresses", () => {
  it.each([
    "127.0.0.1", "127.9.9.9", "10.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0",
    "100.64.0.1", "198.18.0.1", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fc00::1", "fd12::1",
    "::ffff:127.0.0.1", "::ffff:169.254.169.254", "::ffff:7f00:1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:db8::1", "ff02::1", "nonsense", "",
  ])("rejects %s", (ip) => expect(isPublicAddress(ip)).toBe(false));
  it.each(["1.1.1.1", "172.32.0.1", "8.8.8.8", "2606:4700:4700::1111"])("accepts %s", (ip) => expect(isPublicAddress(ip)).toBe(true));
});

describe("paths cannot leave the destination", () => {
  it.each([
    "//evil.example/x", "/\\evil.example", "@evil.example/", "https://evil.example/", "/../admin", "/a/../../admin", "/%2e%2e/admin",
    "/%2e%2e%2fadmin", "/a%5c..%5cadmin", "/x\r\nHost: evil", "/ñ", "/a b", "", "latest", ":8080/", ".evil.example/", "/%zz",
  ])("rejects %j", (path) => expect(() => buildUrl(api, path)).toThrow("blocked"));
  it("accepts normal paths", () => expect(buildUrl(api, "/latest?base=USD#x").href).toBe("https://api.example.com/v1/latest?base=USD"));
  it("requires https", () => expect(() => buildUrl({ origin: "http://api.example.com", prefix: "/v1" }, "/x")).toThrow("blocked"));
});

describe("names that point inside", () => {
  const call = (...ips: string[]) => safeFetch({ destination: api, path: "/x", method: "GET", resolver: resolver(...ips), timeoutMs: 1000 });
  it.each([["127.0.0.1"], ["169.254.169.254"], ["::1"], ["::ffff:10.0.0.1"], ["1.1.1.1", "10.0.0.1"]])("does not connect to %j", async (...ips) => {
    await expect(call(...ips)).rejects.toMatchObject({ code: "blocked", detail: "address" });
  });
  it("does not accept a bare address as destination", async () => {
    await expect(safeFetch({ destination: { origin: "https://169.254.169.254", prefix: "/latest" }, path: "/meta-data", method: "GET" })).rejects.toMatchObject({ code: "blocked" });
    await expect(safeFetch({ destination: { origin: "https://[::1]", prefix: "/v1" }, path: "/x", method: "GET" })).rejects.toMatchObject({ code: "blocked" });
  });
});

describe("answers", () => {
  let server: http.Server;
  let hits: string[] = [];
  let local: Destination;
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      hits.push(req.url!);
      if (req.url === "/t/redirect") return res.writeHead(302, { Location: "/t/secret" }).end();
      if (req.url === "/t/huge") { res.writeHead(200); const send = () => { while (!res.destroyed && res.write("x".repeat(16_384))); if (!res.destroyed) res.once("drain", send); }; return send(); }
      if (req.url === "/t/slow") return;
      if (req.url === "/t/drip") { res.writeHead(200); const t = setInterval(() => res.write("."), 50); res.on("close", () => clearInterval(t)); return; }
      res.end('{"ok":true}');
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    local = { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, prefix: "/t", local: true };
  });
  afterAll(() => { server.closeAllConnections(); server.close(); });
  const get = (path: string) => safeFetch({ destination: local, path, method: "GET", timeoutMs: 400 });

  it("returns a normal answer", async () => expect(await get("/fine")).toEqual({ status: 200, text: '{"ok":true}' }));
  it("does not follow redirects", async () => {
    hits = [];
    await expect(get("/redirect")).rejects.toMatchObject({ code: "redirect" });
    expect(hits).toEqual(["/t/redirect"]);
  });
  it("cuts huge answers", async () => await expect(get("/huge")).rejects.toMatchObject({ code: "too_large" }));
  it("cuts long waits", async () => {
    await expect(get("/slow")).rejects.toMatchObject({ code: "timeout" });
    await expect(get("/drip")).rejects.toMatchObject({ code: "timeout" });
  });
});
