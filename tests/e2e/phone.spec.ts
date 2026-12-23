import { expect, test, type Page } from "@playwright/test";

const stop = (page: Page, name: string) => page.locator(".stop").filter({ has: page.locator(".station-name", { hasText: name }) });
const wideAs = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test("the full trip on a phone", async ({ page }) => {
  await page.goto("/es");
  await expect(page.locator(".live")).toHaveText("En vivo");
  await expect(page.locator(".stop")).toHaveCount(5);
  expect(await wideAs(page)).toBe(true);

  await page.getByRole("button", { name: "Agregar un bloque después de Avisar al equipo" }).tap();
  await page.locator(".add-menu").getByRole("button", { name: "Guardar fila" }).tap();
  const sheet = page.locator("dialog.sheet");
  await sheet.getByLabel("Nombre del bloque").fill("Copia para ventas");
  await sheet.getByRole("group", { name: "Valor", exact: true }).getByRole("button", { name: "Insertar dato" }).tap();
  await sheet.locator(".data-list").getByRole("button", { name: /Cliente/ }).tap();
  await sheet.getByRole("button", { name: "Listo" }).tap();
  await expect(page.locator(".stop")).toHaveCount(6);
  await expect(page.locator(".issues")).toHaveCount(0);

  await page.locator(".bottombar").getByRole("button", { name: "Enviar pedido" }).tap();
  await sheet.getByRole("button", { name: "Enviar pedido" }).tap();
  await expect(sheet).toBeHidden();
  await expect(stop(page, "Crear factura")).toHaveAttribute("data-status", "retrying");
  await expect(stop(page, "Copia para ventas")).toHaveAttribute("data-status", "succeeded");

  const download = page.waitForEvent("download");
  await stop(page, "Crear factura").getByRole("link", { name: "Descargar R-0001.pdf" }).tap();
  expect((await download).suggestedFilename()).toBe("R-0001.pdf");
  await page.getByRole("button", { name: "Ejecuciones" }).tap();
  await expect(sheet.locator(".run-list li")).toHaveCount(1);
  expect(await wideAs(page)).toBe(true);
});

test("an old form address explains itself", async ({ page }) => {
  await page.goto(`/f/${"x".repeat(32)}`);
  await expect(page.getByRole("heading")).toHaveText("This form has closed");
});
