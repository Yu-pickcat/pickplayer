import { chromium } from "playwright-core";
const url = process.argv[2]; const out = process.argv[3];
const browser = await chromium.launch({ executablePath: "C:/Users/Administrator/AppData/Local/Google/Chrome/Application/chrome.exe", headless: true, ignoreDefaultArgs: ["--no-sandbox","--disable-blink-features=AutomationControlled"] });
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
await page.goto(url, { waitUntil: "load", timeout: 60000 });
for (const t of [3000, 3000, 3000]) {
  await page.waitForTimeout(t);
  const s = await page.evaluate(() => ({ status: document.querySelector("#stage")?.parentElement?.parentElement?.textContent?.slice(0, 40) ?? "", fps: document.body.innerText.match(/FPS\s*([\d.]+)/)?.[1] ?? "" }));
  console.log(JSON.stringify(s));
}
await page.screenshot({ path: out });
console.log("shot", out);
await browser.close();
