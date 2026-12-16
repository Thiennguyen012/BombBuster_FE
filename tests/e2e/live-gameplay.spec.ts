import { test, expect, type Page } from "@playwright/test";
import type { GameProjection, ProjectedSlot } from "../../types/game";

const api = process.env.E2E_LIVE_API;
test.skip(!api, "Set E2E_LIVE_API to an isolated Laravel test server");

test("two players complete setup and a real dual cut", async ({
  browser,
  request,
}) => {
  test.setTimeout(60000);
  const context = await browser.newContext();
  const hostPage = await context.newPage();
  const guestPage = await context.newPage();
  for (const page of [hostPage, guestPage]) {
    await page.route("**/api/**", async (route) => {
      const original = new URL(route.request().url());
      const response = await route.fetch({
        url: `${api}${original.pathname}${original.search}`,
      });
      await route.fulfill({ response });
    });
  }
  const responseFor = (page: Page, path: RegExp) =>
    page.waitForResponse(
      (response) =>
        path.test(response.url()) && response.request().method() === "POST",
    );
  await hostPage.goto("/");
  await hostPage.getByPlaceholder(/Chuyên viên/).fill("An");
  const create = responseFor(hostPage, /\/api\/rooms$/);
  await hostPage.getByRole("button", { name: /Tạo phòng mới/ }).click();
  await hostPage.getByTestId("create-password-skip").click();
  const host = await (await create).json();
  await expect(hostPage.getByText(host.code)).toBeVisible();
  await guestPage.goto("/");
  await guestPage.getByPlaceholder(/Chuyên viên/).fill("Bình");
  await guestPage.getByLabel("M? ph?ng (6 k? t?)").fill(host.code);
  const join = responseFor(guestPage, /\/join$/);
  await guestPage.getByRole("button", { name: /Tham gia phòng/ }).click();
  const guest = await (await join).json();
  await expect(
    hostPage.getByRole("button", { name: /BẮT ĐẦU GỠ BOM/ }),
  ).toBeEnabled({ timeout: 10000 });
  const start = responseFor(hostPage, /\/start$/);
  await hostPage.getByRole("button", { name: /BẮT ĐẦU GỠ BOM/ }).click();
  const started = await (await start).json();
  expect(started.gameId).toBeTruthy();
  const players = [
    { ...host, page: hostPage },
    { ...guest, page: guestPage },
  ];
  const stateFor = async (token: string): Promise<GameProjection> => {
    const response = await request.get(
      `${api}/api/games/${started.gameId}/state`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      },
    );
    expect(response.ok()).toBeTruthy();
    return (await response.json()).state;
  };
  let hostState = await stateFor(host.token);
  const guestState = await stateFor(guest.token);
  const ownBlue = (state: GameProjection, id: string) =>
    state.players
      .find((p) => p.id === id)!
      .stands.flatMap((stand, standIndex) =>
        stand.map((slot: ProjectedSlot) => ({ ...slot, standIndex })),
      )
      .filter(
        (slot) => slot.color === "blue" && typeof slot.value === "number",
      );
  const hostBlue = ownBlue(hostState, host.playerId);
  const guestBlue = ownBlue(guestState, guest.playerId);
  const shared = hostBlue.find((slot) =>
    guestBlue.some((other) => other.value === slot.value),
  );
  expect(shared).toBeTruthy();
  const captain = players.find(
    (player) => player.playerId === hostState.activePlayerId,
  )!;
  const teammate = players.find(
    (player) => player.playerId !== captain.playerId,
  )!;
  const captainWire = (
    captain.playerId === host.playerId ? hostBlue : guestBlue
  ).find((slot) => slot.value === shared!.value)!;
  const teammateWire = (
    teammate.playerId === host.playerId ? hostBlue : guestBlue
  ).find((slot) => slot.value === shared!.value)!;
  await expect(captain.page.getByTestId("game-stage")).toBeVisible({
    timeout: 10000,
  });
  await Promise.all(
    players.map((player) =>
      player.page
        .getByTestId("character-result")
        .getByRole("button", { name: "Xác nhận" })
        .click({ timeout: 20000 }),
    ),
  );
  await teammate.page
    .getByTestId(
      `wire-${teammate.playerId}-${teammateWire.standIndex}-${teammateWire.slotIndex}`,
    )
    .click();
  const teammateSetup = responseFor(teammate.page, /\/actions$/);
  await teammate.page.getByTestId("confirm-action").click();
  expect((await teammateSetup).ok()).toBeTruthy();
  await expect(captain.page.getByTestId("info-token").first()).toBeVisible({
    timeout: 10000,
  });
  await captain.page
    .getByTestId(
      `wire-${captain.playerId}-${captainWire.standIndex}-${captainWire.slotIndex}`,
    )
    .click();
  const captainSetup = responseFor(captain.page, /\/actions$/);
  await captain.page.getByTestId("confirm-action").click();
  expect((await captainSetup).ok()).toBeTruthy();
  await expect
    .poll(async () => (await stateFor(captain.token)).status)
    .toBe("playing");
  await expect(
    captain.page
      .getByTestId(
        `wire-${teammate.playerId}-${teammateWire.standIndex}-${teammateWire.slotIndex}`,
      )
      .locator("[data-testid=info-token]"),
  ).toBeVisible({ timeout: 10000 });
  await captain.page
    .getByTestId(
      `wire-${teammate.playerId}-${teammateWire.standIndex}-${teammateWire.slotIndex}`,
    )
    .click();
  await captain.page.getByTestId(`claim-${shared!.value}`).click();
  await captain.page
    .getByTestId(
      `wire-${captain.playerId}-${captainWire.standIndex}-${captainWire.slotIndex}`,
    )
    .click();
  const cut = responseFor(captain.page, /\/actions$/);
  await captain.page.getByTestId("confirm-action").click();
  expect((await cut).ok()).toBeTruthy();
  await expect(
    captain.page.getByTestId(
      `slot-${teammate.playerId}-${teammateWire.standIndex}-${teammateWire.slotIndex}`,
    ),
  ).toBeVisible();
  hostState = await stateFor(host.token);
  expect(hostState.status).toBe("playing");
  await Promise.all(
    players.map(({ page }) => page.unrouteAll({ behavior: "ignoreErrors" })),
  );
  await context.close();
});
