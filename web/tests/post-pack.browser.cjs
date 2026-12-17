// Disposable local provider/database fixture only. Verify downloadable social post pack without social login.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");

(async () => {
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ["--no-sandbox"],
  });
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("http://127.0.0.1:3000/login?method=password");
    await page.getByLabel("Email address").fill("demo@example.com");
    await page.getByLabel("Password", { exact: true }).fill("test-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.waitForURL("**/workspace");

    await page.getByText("Create a business", { exact: true }).click();
    await page.getByLabel("Company name").fill("Post Pack Browser Startup");
    await page.getByLabel("Industry", { exact: true }).fill("SaaS");
    await page.getByRole("button", { name: "Create workspace" }).click();
    await page.waitForURL(/workspace\/[\w-]+$/);
    const businessUrl = new URL(page.url());
    const businessId = businessUrl.pathname.split("/").pop();

    await page.goto(`http://127.0.0.1:3000/workspace/${businessId}/agents/marketing#recommendations`);
    await page.getByRole("heading", { name: /Marketing recommendations/i }).waitFor();

    await page.getByLabel("Hook / headline").fill("Launch smarter without ad guesswork");
    await page.getByLabel("Caption A").fill("Simulated post pack ready for your team.");
    await page.getByLabel(/Hashtags/i).fill("#SaaSLaunch #BuildInPublic");
    await page.getByLabel("Visual / image brief").fill("Minimal desk shot with purple accent card.");
    await page.getByRole("button", { name: "Save Marketing recommendation" }).click();

    await page.getByText("Launch smarter without ad guesswork", { exact: false }).first().waitFor();
    await page.getByText("Post ideas (3 ready-to-publish concepts)", { exact: false }).waitFor();

    const [mdDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download Post Pack (.md)" }).first().click(),
    ]);
    assert.ok(mdDownload.suggestedFilename().endsWith(".md"));
    const mdPath = await mdDownload.path();
    const mdText = fs.readFileSync(mdPath, "utf8");
    assert.ok(mdText.includes("Launch smarter without ad guesswork"));
    assert.ok(mdText.includes("#SaaSLaunch"));
    assert.ok(mdText.includes("Simulated post pack ready for your team."));

    const [jsonDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download Post Pack (.json)" }).first().click(),
    ]);
    assert.ok(jsonDownload.suggestedFilename().endsWith(".json"));
    const jsonPath = await jsonDownload.path();
    const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    assert.equal(parsed.simulation_only, true);
    assert.equal(parsed.hook, "Launch smarter without ad guesswork");
    assert.equal(parsed.post_ideas.length, 3);

    assert.deepEqual(errors, []);
    console.log("PASS downloadable social post pack (.md & .json) without social login");
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
