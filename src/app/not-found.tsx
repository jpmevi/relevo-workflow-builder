import Link from "next/link";
import { headers } from "next/headers";
import { dict } from "@/lib/i18n";

export default async function NotFound() {
  const t = dict[(await headers()).get("x-lang") === "es" ? "es" : "en"];
  return <main className="lone"><h1>{t.notFound}</h1><Link className="button button-go" href="/" prefetch={false}>{t.home}</Link></main>;
}
