"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  const es = typeof document !== "undefined" && document.documentElement.lang === "es";
  return <main className="lone"><h1>{es ? "Algo se detuvo" : "Something stopped"}</h1><button type="button" className="button button-go" onClick={reset}>{es ? "Intentar de nuevo" : "Try again"}</button></main>;
}
