import { headers } from "next/headers";
import { App } from "@/components/app";

export default async function Page() {
  return <App lang={(await headers()).get("x-lang") === "es" ? "es" : "en"} />;
}
