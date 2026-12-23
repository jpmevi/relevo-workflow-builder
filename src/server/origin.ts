/** Public address of the site. On Vercel it is the production domain. */
export function ownOrigin(): string {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}` : (process.env.APP_ORIGIN ?? "http://localhost:3000");
}
