import { chromium } from "playwright-core";
import { createServer } from "vite";
import assert from "node:assert/strict";
const s = await createServer({ server: { host: "127.0.0.1", port: 5236 } });
await s.listen();
let url = s.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  for (let width of [390, 1280]) {
    let page = await browser.newPage({
      viewport: { width, height: 820 },
      permissions: ["geolocation"],
      geolocation: { latitude: 9, longitude: 77, accuracy: 10 },
    });
    page.setDefaultTimeout(12000);
    let errors = [],
      calls = 0;
    page.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e);
    });
    await page.route("https://tile.openstreetmap.org/**", (r) => r.abort());
    await page.route("**/api/shops", (r) =>
      r.fulfill({
        json: {
          elements: [
            {
              type: "node",
              id: 1,
              tags: { name: "Fixture garage", shop: "motorcycle_repair" },
              lat: 9.002,
              lon: 77,
            },
          ],
        },
      }),
    );
    await page.route("**/api/table", (r) =>
      r.fulfill({ json: { distances: [[340]], durations: [[120]] } }),
    );
    await page.route("**/api/route", (r) => {
      calls++;
      return r.fulfill({
        json: {
          routes: [
            {
              distance: 340,
              duration: 120,
              geometry: {
                type: "LineString",
                coordinates: [
                  [77, 9],
                  [77, 9.002],
                ],
              },
              legs: [
                {
                  steps: [
                    {
                      name: "Fixture road",
                      maneuver: { type: "depart" },
                      distance: 340,
                    },
                  ],
                },
              ],
            },
          ],
        },
      });
    });
    await page.goto(url);
    await page.getByText("Fixture garage").waitFor();
    await page.locator(".finder input").fill("My bike broke down");
    await page.locator(".finder input").press("Enter");
    await page.getByText(/CLOSEST BY ROAD/).click();
    assert.equal(calls, 0);
    await page.getByText("Start Navigation").click();
    await page.getByText(/Fixture road/).waitFor();
    assert.equal(calls, 1);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    await page.getByText("End route").click();
    await page.context().clearPermissions();
    await page.reload();
    await page.getByText(/Location blocked/).waitFor();
    await page.locator(".canvas").click({ position: { x: 150, y: 240 } });
    await page.getByText("Using selected location").waitFor();
    for (let path of ["admin", "owner"]) {
      await page.goto(url + path);
      await page.locator("h1").waitFor();
    }
    assert.equal(errors.length, 0);
    console.log(width, "passed");
    await page.close();
  }
} finally {
  await browser.close();
  await s.close();
}
