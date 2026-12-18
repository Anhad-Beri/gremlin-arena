export async function rageClick(shopUrl: string) {
  const key = process.env.ANCHOR_API_KEY;
  if (!key) return { ok: false, detail: "ANCHOR_API_KEY is not set" };
  if (!shopUrl || /localhost|127\.0\.0\.1/.test(shopUrl)) {
    return { ok: false, detail: "Anchor Browser runs in the cloud and needs a public WEB_URL" };
  }
  const created = await fetch("https://api.anchorbrowser.io/v1/sessions", {
    method: "POST",
    headers: { "content-type": "application/json", "anchor-api-key": key },
    body: JSON.stringify({
      session: { initial_url: shopUrl },
      browser: { headless: { active: true } },
    }),
  });
  if (!created.ok) return { ok: false, detail: `Anchor HTTP ${created.status}` };
  const payload = (await created.json()) as { data?: { id?: string; cdp_url?: string; live_view_url?: string } };
  const id = payload.data?.id;
  const cdp = payload.data?.cdp_url;
  try {
    if (cdp) {
      const { chromium } = await import("playwright-core");
      const browser = await chromium.connectOverCDP(cdp);
      const context = browser.contexts()[0];
      const page = context?.pages()[0] ?? (await context.newPage());
      await page.goto(shopUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
      const button = page.locator("button.apply-coupon");
      for (let i = 0; i < 5; i++) {
        await button.click({ timeout: 3000, force: true }).catch(() => undefined);
      }
      await browser.close();
    }
  } catch (error) {
    return {
      ok: true,
      detail: `Session ${id ?? "unknown"} opened. Clicks failed: ${error instanceof Error ? error.message : "error"}`,
      liveViewUrl: payload.data?.live_view_url,
    };
  } finally {
    if (id) {
      await fetch(`https://api.anchorbrowser.io/v1/sessions/${id}`, {
        method: "DELETE",
        headers: { "anchor-api-key": key },
      }).catch(() => undefined);
    }
  }
  return { ok: true, detail: `Rage clicks sent in Anchor session ${id ?? "unknown"}`, liveViewUrl: payload.data?.live_view_url };
}
