import { test, expect } from "@playwright/test";

test.describe("Bomb Busters Game Flow", () => {
  test("creates room, 2 players join, starts sandbox mission, performs 1 dual cut", async ({
    context,
  }) => {
    let gameStarted = false;
    let dualCutDone = false;

    const initialGameState = {
      status: "playing",
      activePlayerId: "1",
      players: [
        {
          id: "1",
          isCaptain: true,
          personalEquipmentUsed: false,
          stands: [
            [
              { slotIndex: 0, state: "hidden", color: "blue", value: 3 },
              {
                slotIndex: 1,
                state: "hidden",
                color: "yellow",
                value: "yellow",
              },
            ],
          ],
        },
        {
          id: "2",
          isCaptain: false,
          personalEquipmentUsed: false,
          stands: [
            [
              { slotIndex: 0, state: "hidden" },
              { slotIndex: 1, state: "hidden" },
            ],
          ],
        },
      ],
      board: {
        markers: [],
        validation: [],
        equipment: [],
        dial: { index: 0, skullIndex: 5 },
      },
      legalActions: {
        dualClaims: [3],
        doubleDetector: true,
        soloClaims: [],
        revealRed: false,
      },
    };

    const afterCutGameState = {
      ...initialGameState,
      board: {
        ...initialGameState.board,
        validation: [3],
      },
      players: [
        {
          id: "1",
          isCaptain: true,
          personalEquipmentUsed: false,
          stands: [
            [
              { slotIndex: 0, state: "cut", color: "blue", value: 3 },
              {
                slotIndex: 1,
                state: "hidden",
                color: "yellow",
                value: "yellow",
              },
            ],
          ],
        },
        {
          id: "2",
          isCaptain: false,
          personalEquipmentUsed: false,
          stands: [
            [
              { slotIndex: 0, state: "cut", color: "blue", value: 3 },
              { slotIndex: 1, state: "hidden" },
            ],
          ],
        },
      ],
    };

    // Page 1: Host Alice
    const pageAlice = await context.newPage();
    // Page 2: Bob
    const pageBob = await context.newPage();

    // Route setup for Alice
    await pageAlice.route("**/api/**", async (route) => {
      const url = route.request().url();
      const method = route.request().method();

      if (url.includes("/api/rooms/TEST99/start") && method === "POST") {
        gameStarted = true;
        await route.fulfill({
          json: { gameId: 202, version: 1 },
        });
        return;
      }

      if (url.includes("/api/rooms/TEST99") && method === "GET") {
        await route.fulfill({
          json: {
            roomId: 101,
            code: "TEST99",
            hostId: "1",
            players: [
              { id: "1", nickname: "Alice" },
              { id: "2", nickname: "Bob" },
            ],
            gameId: gameStarted ? 202 : null,
          },
        });
        return;
      }

      if (url.includes("/api/rooms") && method === "POST") {
        await route.fulfill({
          json: {
            roomId: 101,
            code: "TEST99",
            playerId: "1",
            token: "token-alice",
          },
        });
        return;
      }

      if (url.includes("/api/games/202/state")) {
        await route.fulfill({
          json: {
            gameId: 202,
            version: dualCutDone ? 2 : 1,
            state: dualCutDone ? afterCutGameState : initialGameState,
          },
        });
        return;
      }

      if (url.includes("/api/games/202/actions") && method === "POST") {
        dualCutDone = true;
        await route.fulfill({
          json: {
            gameId: 202,
            version: 2,
            state: afterCutGameState,
            replayed: false,
            resultVersion: 2,
          },
        });
        return;
      }

      await route.continue();
    });

    // Route setup for Bob
    await pageBob.route("**/api/**", async (route) => {
      const url = route.request().url();
      const method = route.request().method();

      if (url.includes("/api/rooms/TEST99/join") && method === "POST") {
        await route.fulfill({
          json: {
            roomId: 101,
            code: "TEST99",
            playerId: "2",
            token: "token-bob",
          },
        });
        return;
      }

      if (url.includes("/api/rooms/TEST99") && method === "GET") {
        await route.fulfill({
          json: {
            roomId: 101,
            code: "TEST99",
            hostId: "1",
            players: [
              { id: "1", nickname: "Alice" },
              { id: "2", nickname: "Bob" },
            ],
            gameId: gameStarted ? 202 : null,
          },
        });
        return;
      }

      await route.continue();
    });

    // Step 1: Alice creates room
    await pageAlice.goto("/");
    await pageAlice.fill('input[placeholder*="Chuyên viên"]', "Alice");
    await pageAlice.click('button:has-text("Tạo phòng mới")');
    await pageAlice.getByTestId("create-password-skip").click();

    // Alice is now in waiting room
    await expect(pageAlice.locator("text=TEST99")).toBeVisible();
    await expect(pageAlice.locator("text=Alice")).toBeVisible();

    // Step 2: Bob joins room
    await pageBob.goto("/");
    await pageBob.fill('input[placeholder*="Chuyên viên"]', "Bob");
    await pageBob.getByLabel("M? ph?ng (6 k? t?)").fill("TEST99");
    await pageBob.click('button:has-text("Tham gia phòng")');

    // Bob is now in waiting room
    await expect(pageBob.locator("text=TEST99")).toBeVisible();
    await expect(pageBob.locator("text=Bob")).toBeVisible();

    // Step 3: Alice starts sandbox mission
    const startBtn = pageAlice.locator('button:has-text("BẮT ĐẦU GỠ BOM")');
    await expect(startBtn).toBeEnabled();
    await startBtn.click();

    // Step 4: Gameboard is shown on Alice's screen
    await expect(pageAlice.getByTestId("board")).toBeVisible();

    // Step 5: Perform 1 Dual Cut action
    // 5a. Select teammate wire (first wire in Bob's stand)
    await pageAlice.getByTestId("wire-2-0-0").click();

    // 5b. Select claim #3
    const claimBtn = pageAlice.getByTestId("claim-3");
    await claimBtn.click();

    // 5c. Confirm dual cut
    const confirmCutBtn = pageAlice.getByTestId("confirm-action");
    await expect(confirmCutBtn).toBeEnabled();
    await confirmCutBtn.click();

    // 5d. Verify cut outcome feedback
    await expect(pageAlice.getByTestId("slot-2-0-0")).toBeVisible();
  });
});
