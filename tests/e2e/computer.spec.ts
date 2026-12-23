import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const station = (page: Page, name: string) => page.locator(".react-flow__node").filter({ has: page.locator(".station-name", { hasText: new RegExp(`^${name}$`) }) });
const body = (page: Page, name: string) => station(page, name).locator(".station-body");
async function open(page: Page, path = "/en") {
  await page.goto(path);
  await expect(page.locator(".live")).toHaveAttribute("data-state", "on");
  await expect(page.locator(".stage")).toHaveAttribute("data-ready", "true");
}

test("the example is in the first response, without scripts", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/en");
  await expect(page.locator(".static-map .station-name")).toHaveText(["Order arrives", "Over $100?", "Create invoice", "Save the order", "Tell the team"]);
  await expect(page.locator(".static-map .station-name").first()).toBeVisible();
  await expect(page.locator(".panel .button-go")).toBeVisible();
  await context.close();
});

test("the editor takes the place of the first paint without moving it", async ({ page }) => {
  await page.route("**/api/session", async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  await page.goto("/en", { waitUntil: "commit" });
  const box = async (root: string) => (await page.locator(`${root} .station-marker`).first().boundingBox())!;
  const first = await box(".static-map");
  await expect(page.locator(".stage")).toHaveAttribute("data-ready", "true");
  const then = await box(".react-flow");
  for (const k of ["x", "y", "width"] as const) expect(Math.abs(first[k] - then[k])).toBeLessThan(1);
});

test("add a block, send the form, watch it fail and recover, download the PDF", async ({ page }) => {
  await open(page);
  await page.locator(".palette").getByRole("button", { name: "Tell the team" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(6);
  await expect(page.locator(".issues")).toContainText("1 thing to fix");
  await expect(page.getByRole("button", { name: "Activate draft" })).toBeDisabled();
  await page.getByLabel("Block name").fill("Warn accounting");
  const message = page.getByRole("group", { name: "Message", exact: true });
  await message.getByRole("button", { name: "Insert data" }).click();
  await message.getByRole("button", { name: /Customer/ }).click();
  await expect(message).toContainText("Example: Lucía Méndez");
  await expect(page.locator(".issues")).toHaveCount(0);
  await page.getByRole("button", { name: "Done" }).click();

  await page.getByRole("button", { name: "Send order" }).click();
  await expect(body(page, "Create invoice")).toHaveAttribute("data-status", "retrying");
  await expect(station(page, "Create invoice")).toContainText("Failure caused on purpose");
  await expect(body(page, "Create invoice")).toHaveAttribute("data-status", "succeeded");
  await expect(body(page, "Warn accounting")).toHaveAttribute("data-status", "succeeded");
  await expect(station(page, "Save the order")).toContainText("Orders #1");

  const download = page.waitForEvent("download");
  await station(page, "Create invoice").getByRole("link", { name: "Download R-0001.pdf" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("R-0001.pdf");
  expect((await readFile(await file.path())).subarray(0, 5).toString()).toBe("%PDF-");

  await page.getByRole("tab", { name: "Results" }).click();
  await expect(page.locator(".inbox li")).toHaveCount(2);
  await page.getByRole("tab", { name: "Runs" }).click();
  await page.locator(".run-list button").first().click();
  await page.locator(".step-list summary", { hasText: "Create invoice" }).click();
  await expect(page.locator(".attempts li")).toHaveCount(3);
});

test("the phone form lights up the big screen", async ({ page, browser }) => {
  await open(page);
  const address = await page.getByRole("link", { name: "Open the form in a new tab" }).getAttribute("href");
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto(address!);
  await phone.getByLabel("Customer").fill("Ana from her phone");
  await phone.getByLabel("Total (USD)").fill("nothing");
  await phone.getByRole("button", { name: "Send order" }).tap();
  await expect(phone.getByText("Write a number")).toBeVisible();
  await phone.getByLabel("Total (USD)").fill("250");
  await phone.getByRole("button", { name: "Send order" }).tap();
  await expect(phone.getByRole("heading", { name: "Sent" })).toBeVisible();
  await expect(station(page, "Tell the team")).toContainText("New order from Ana from her phone");
  await phone.context().close();
});

test("a block that keeps failing can be run again from there", async ({ page }) => {
  await open(page);
  await page.getByLabel("Block that fails").selectOption({ label: "Tell the team" });
  await page.getByLabel("How many times").selectOption({ label: "Every try" });
  await page.getByRole("button", { name: "Send order" }).click();
  await expect(body(page, "Tell the team")).toHaveAttribute("data-status", "failed", { timeout: 30_000 });
  await page.getByRole("tab", { name: "Runs" }).click();
  await page.locator(".run-list button").first().click();
  await page.getByRole("button", { name: /Run again from .Tell the team/ }).click();
  await expect(body(page, "Tell the team")).toHaveAttribute("data-status", "succeeded");
  await page.getByRole("tab", { name: "Results" }).click();
  await expect(page.locator(".docs li")).toHaveCount(1);
});

test("connect by dragging, and see why a loop is not allowed", async ({ page }) => {
  await open(page);
  const edges = page.locator(".react-flow__edge");
  await expect(edges).toHaveCount(5);
  const drag = async (from: string, port: string, to: string, near = 0) => {
    await station(page, from).hover();
    const a = (await station(page, from).locator(port).boundingBox())!;
    const b = (await station(page, to).locator(".station-marker").boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x - near - 10, b.y + b.height / 2, { steps: 12 });
    await page.mouse.move(b.x - near, b.y + b.height / 2, { steps: 3 });
    await page.mouse.up();
  };
  await drag("Create invoice", ".port-out", "Tell the team", 24); // released before touching: the magnet does the rest
  await expect(edges).toHaveCount(6);
  await drag("Tell the team", ".port-out", "Over \\$100\\?");
  await expect(page.locator(".toast")).toContainText("That would make a loop");
  await expect(edges).toHaveCount(6);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(edges).toHaveCount(5);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(edges).toHaveCount(6);
});

test("everything can be done with the keyboard", async ({ page }) => {
  await open(page);
  const last = station(page, "Tell the team");
  await last.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Block name")).toHaveValue("Tell the team");
  await last.focus();
  await page.keyboard.press("Control+d");
  await expect(page.locator(".react-flow__node")).toHaveCount(6);
  await page.keyboard.press("Control+z");
  await expect(page.locator(".react-flow__node")).toHaveCount(5);
  await page.keyboard.press("Control+Shift+z");
  await expect(page.locator(".react-flow__node")).toHaveCount(6);
  await page.keyboard.press("Control+z");
  await last.focus();
  await page.keyboard.press("Enter");
  const x = (await last.boundingBox())!.x;
  await last.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await last.boundingBox())!.x).toBeGreaterThan(x);
  await page.keyboard.press("Delete");
  await expect(page.locator(".react-flow__node")).toHaveCount(4);
  await station(page, "Save the order").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".panel .connections")).toContainText("Ends here");
});

test("publish a version and go back", async ({ page }) => {
  await open(page);
  await station(page, "Tell the team").focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Delete block" }).click();
  await page.getByRole("button", { name: "Activate draft" }).click();
  await expect(page.locator(".version-button")).toContainText("Version 2 is active");
  await page.locator(".version-button").click();
  await page.getByRole("button", { name: "Go back to this one" }).click();
  await expect(page.locator(".version-button")).toContainText("Version 1 is active");
  await expect(page.locator(".react-flow__node")).toHaveCount(5);
  await page.reload();
  await expect(page.locator(".live")).toHaveText("Live");
  await expect(page.locator(".version-button")).toContainText("Version 1 is active");
});

test("a hidden tab keeps no connection open", async ({ page }) => {
  await open(page);
  const hide = (hidden: boolean) => page.evaluate((h) => { Object.defineProperty(document, "hidden", { value: h, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); }, hidden);
  let asked = 0;
  page.on("request", (r) => { if (r.url().includes("/api/")) asked++; });
  await hide(true);
  await expect(page.locator(".live")).toContainText("Paused");
  await page.waitForTimeout(3000);
  expect(asked).toBe(0);
  await hide(false);
  await expect(page.locator(".live")).toHaveText("Live");
});

test("changes made without a connection are saved later", async ({ page, context }) => {
  await open(page);
  await context.setOffline(true);
  await expect(page.locator(".live")).toHaveText("Offline");
  await page.locator(".palette").getByRole("button", { name: "Save row" }).click();
  await expect(page.locator(".save-state")).toHaveText("Draft not saved");
  await context.setOffline(false);
  await expect(page.locator(".save-state")).toHaveText("Draft saved");
  await page.reload();
  await expect(page.locator(".react-flow__node")).toHaveCount(6);
});

test("a schedule the server cannot keep says so", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Daily report" }).click();
  await station(page, "Daily start").focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("How often").selectOption("hourly");
  await expect(page.locator(".note-warn")).toContainText("will not run by itself");
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Run now" }).click();
  await expect(body(page, "Send to managers")).toHaveAttribute("data-status", "succeeded");
});

test("less motion: no trains, same information", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/es");
  await page.getByRole("button", { name: "Enviar pedido" }).click();
  await expect(body(page, "Avisar al equipo")).toHaveAttribute("data-status", "succeeded");
  await expect(page.locator('.train[data-on="true"]')).toHaveCount(0);
});
