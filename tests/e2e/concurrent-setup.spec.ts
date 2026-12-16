import { expect, test, type Page } from "@playwright/test";
import type { GameProjection } from "../../types/game";

const api = process.env.E2E_LIVE_API;
test.skip(!api, "Set E2E_LIVE_API to an isolated Laravel test server");

test("four players place initial tokens concurrently", async ({
  browser,
  request,
}) => {
  test.setTimeout(90000);
  const context = await browser.newContext();
  const pages: Page[] = [];
  const receivedEvents = [0, 0, 0, 0];
  try {
    for (let i = 0; i < 4; i++) {
      const page = await context.newPage();
      pages.push(page);
      page.on("websocket", (socket) =>
        socket.on("framereceived", (frame) => {
          if (
            typeof frame.payload === "string" &&
            frame.payload.includes('"game.updated"')
          )
            receivedEvents[i]++;
        }),
      );
      await page.route("**/api/**", async (route) => {
        const original = new URL(route.request().url());
        const response = await route.fetch({
          url: `${api}${original.pathname}${original.search}`,
        });
        await route.fulfill({ response });
      });
    }
    const created = pages[0].waitForResponse(
      (r) => /\/api\/rooms$/.test(r.url()) && r.request().method() === "POST",
    );
    await pages[0].goto("/");
    await pages[0].getByPlaceholder(/Chuyên viên/).fill("Host");
    await pages[0].getByRole("button", { name: /Tạo phòng mới/ }).click();
    await pages[0].getByTestId("create-password-skip").click();
    const members = [{ ...(await (await created).json()), page: pages[0] }];
    for (let i = 1; i < 4; i++) {
      const page = pages[i];
      await page.goto("/");
      await page.getByRole("button", { name: "Vào phòng khác" }).click();
      await page.getByPlaceholder(/Chuyên viên/).fill(`Guest ${i}`);
      await page.getByLabel("M? ph?ng (6 k? t?)").fill(members[0].code);
      const joined = page.waitForResponse(
        (r) => /\/join$/.test(r.url()) && r.request().method() === "POST",
      );
      await page.getByRole("button", { name: /Tham gia phòng/ }).click();
      members.push({ ...(await (await joined).json()), page });
    }
    await expect(
      pages[0].getByRole("button", { name: /BẮT ĐẦU GỠ BOM/ }),
    ).toBeEnabled({ timeout: 15000 });
    const started = pages[0].waitForResponse(
      (r) => /\/start$/.test(r.url()) && r.request().method() === "POST",
    );
    await pages[0].getByRole("button", { name: /BẮT ĐẦU GỠ BOM/ }).click();
    const gameId = (await (await started).json()).gameId;
    const states = await Promise.all(
      members.map(async (member) => {
        const response = await request.get(`${api}/api/games/${gameId}/state`, {
          headers: {
            Authorization: `Bearer ${member.token}`,
            Accept: "application/json",
          },
        });
        expect(response.ok()).toBeTruthy();
        return (await response.json()).state as GameProjection;
      }),
    );
    await Promise.all(
      members.map(async (member, index) => {
        const choice = states[index].legalActions.placeInitialInfo![0];
        const wire = member.page.getByTestId(
          `wire-${member.playerId}-${choice.standIndex}-${choice.slotIndex}`,
        );
        await wire.click({ timeout: 20000 });
        await expect(member.page.getByTestId("confirm-action")).toBeVisible();
      }),
    );
    const startedAt = Date.now();
    const results = await Promise.all(
      members.map(async (member) => {
        const response = member.page.waitForResponse(
          (r: import("@playwright/test").Response) =>
            /\/actions$/.test(r.url()) && r.request().method() === "POST",
        );
        await member.page.getByTestId("confirm-action").click();
        return response;
      }),
    );
    for (const response of results)
      expect(
        response.ok(),
        `action returned ${response.status()}`,
      ).toBeTruthy();
    console.info(
      `Four setup actions completed in ${Date.now() - startedAt} ms`,
    );
    await expect
      .poll(async () => {
        const response = await request.get(`${api}/api/games/${gameId}/state`, {
          headers: {
            Authorization: `Bearer ${members[0].token}`,
            Accept: "application/json",
          },
        });
        return (await response.json()).state.status;
      })
      .toBe("playing");
    await expect
      .poll(() => receivedEvents.every((count) => count > 0), {
        timeout: 10000,
      })
      .toBe(true);
    await Promise.all(members.map(({ page }) => page.reload()));
    await Promise.all(
      members.map(async ({ page, playerId }) => {
        await expect(page.getByTestId("game-stage")).toBeVisible({
          timeout: 15000,
        });
        await expect(page.getByTestId(`seat-${playerId}`)).toHaveClass(
          /seat-bottom/,
        );
        await expect(page.getByTestId("character-deal")).toHaveCount(0);
      }),
    );
    const restoredContext = await browser.newContext({
      storageState: await context.storageState(),
    });
    try {
      const restoredPage = await restoredContext.newPage();
      await restoredPage.route("**/api/**", async (route) => {
        const original = new URL(route.request().url());
        const response = await route.fetch({
          url: `${api}${original.pathname}${original.search}`,
        });
        await route.fulfill({ response });
      });
      await restoredPage.goto("/");
      await restoredPage
        .getByRole("button", { name: new RegExp(`Host.*${members[0].code}`) })
        .click();
      await expect(
        restoredPage.getByTestId(`seat-${members[0].playerId}`),
      ).toHaveClass(/seat-bottom/, { timeout: 15000 });
      await restoredPage.unrouteAll({ behavior: "ignoreErrors" });
    } finally {
      await restoredContext.close();
    }
  } finally {
    await Promise.all(
      pages.map((page) => page.unrouteAll({ behavior: "ignoreErrors" })),
    );
    await context.close();
  }
});
