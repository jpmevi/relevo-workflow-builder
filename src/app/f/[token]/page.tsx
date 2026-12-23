import Link from "next/link";
import type { Metadata } from "next";
import { PublicForm } from "@/components/public-form";
import { dict } from "@/lib/i18n";
import { headers } from "next/headers";
import { activeGraph, flowByToken, triggerOf } from "@/server/flows";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer", alternates: {} };

export default async function FormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await flowByToken("form", token);
  const graph = found && (await activeGraph(found.flow));
  const trigger = graph && triggerOf(graph);
  if (!found || trigger?.type !== "form") {
    const t = dict[(await headers()).get("x-lang") === "es" ? "es" : "en"];
    return <main className="lone"><h1>{t.form.expired}</h1><p>{t.form.expiredHint}</p><Link className="button button-go" href="/" prefetch={false}>{t.form.open}</Link></main>;
  }
  return <PublicForm lang={found.lang} token={token} title={trigger.config.title} fields={trigger.config.fields} order={found.flow.template === "order"} />;
}
