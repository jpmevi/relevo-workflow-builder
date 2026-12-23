import { headers } from "next/headers";
import { App } from "@/components/app";

export default async function Page() {
  const h = await headers();
  const phone = h.get("sec-ch-ua-mobile") === "?1" || /\bMobi/i.test(h.get("user-agent") ?? "");
  return <App lang={h.get("x-lang") === "es" ? "es" : "en"} phone={phone} />;
}
