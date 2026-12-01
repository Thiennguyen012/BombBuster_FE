import { test, expect } from "@playwright/test";
import path from "node:path";

test.describe("single-screen table", () => {
  test("fills a wide screen and keeps the right player name inside it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    await page.goto("/dev/table");
    const stage = page.getByTestId("game-stage");
    const chip = page.locator(".seat-right .seat-chip");
    await chip
      .locator(".seat-identity > span")
      .nth(1)
      .evaluate((element) => {
        element.textContent = "Thuhincute tên rất dài";
      });
    const bounds = await stage.boundingBox();
    const chipBounds = await chip.boundingBox();
    expect(bounds).not.toBeNull();
    expect(chipBounds).not.toBeNull();
    expect(bounds!.width).toBeCloseTo(1920, 0);
    expect(chipBounds!.x).toBeGreaterThanOrEqual(0);
    expect(chipBounds!.x + chipBounds!.width).toBeLessThanOrEqual(1920);
  });

  test("keeps stands separated on a wide screen for two to five players", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    await page.goto("/dev/table");
    for (const count of [2, 3, 4, 5]) {
      await page.getByTestId(`preview-${count}`).click();
      const rails = await page.locator(".seat-stands").evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            left: rect.left,
            right: rect.right,
            top: rect.top,
            bottom: rect.bottom,
          };
        }),
      );
      expect(rails).toHaveLength(count);
      for (let i = 0; i < rails.length; i++) {
        for (let j = i + 1; j < rails.length; j++) {
          const a = rails[i],
            b = rails[j];
          expect(
            a.left < b.right &&
              a.right > b.left &&
              a.top < b.bottom &&
              a.bottom > b.top,
          ).toBe(false);
        }
      }
    }
  });
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    test(`fits without scrolling at ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto("/dev/table");
      await expect(page.getByTestId("board")).toBeVisible();
      const dimensions = await page.evaluate(() => ({
        scrollHeight: document.scrollingElement?.scrollHeight ?? 0,
        scrollWidth: document.scrollingElement?.scrollWidth ?? 0,
        innerHeight: window.innerHeight,
        innerWidth: window.innerWidth,
      }));
      expect(dimensions.scrollHeight).toBeLessThanOrEqual(
        dimensions.innerHeight,
      );
      expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.innerWidth);
    });
  }

  for (const count of [2, 3, 4, 5]) {
    test(`renders ${count} players without rail overlap`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/dev/table");
      await page.getByTestId(`preview-${count}`).click();
      await expect(page.locator("[data-testid^='seat-']")).toHaveCount(count);
      const rails = await page.locator(".seat-stands").evaluateAll((elements) =>
        elements.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
        }),
      );
      for (let i = 0; i < rails.length; i++)
        for (let j = i + 1; j < rails.length; j++) {
          const a = rails[i],
            b = rails[j];
          expect(
            a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y,
          ).toBe(false);
        }
      const alignment = await page
        .locator(".cut-position")
        .evaluateAll((tiles) =>
          tiles.map((tile) => {
            const cell = tile.parentElement!.getBoundingClientRect();
            const cut = tile.getBoundingClientRect();
            const seat = tile.closest(".seat")!;
            const vertical =
              seat.classList.contains("seat-left") ||
              seat.classList.contains("seat-right");
            return vertical
              ? Math.abs(
                  (cell.top + cell.bottom) / 2 - (cut.top + cut.bottom) / 2,
                )
              : Math.abs(
                  (cell.left + cell.right) / 2 - (cut.left + cut.right) / 2,
                );
          }),
        );
      expect(alignment.length).toBeGreaterThan(0);
      for (const difference of alignment) expect(difference).toBeLessThan(1);
      const cuts = await page.locator(".cut-position").evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
          };
        }),
      );
      for (let i = 0; i < cuts.length; i++) {
        for (let j = i + 1; j < cuts.length; j++) {
          const a = cuts[i],
            b = cuts[j];
          expect(
            a.left < b.right &&
              a.right > b.left &&
              a.top < b.bottom &&
              a.bottom > b.top,
          ).toBe(false);
        }
      }
      if (count === 4) {
        await page.getByTestId("wire-3-0-0").click();
        await page.getByTestId("claim-7").click();
      }
      await page.addStyleTag({
        content:
          ".preview-controls, nextjs-portal { visibility: hidden !important; }",
      });
      await page.screenshot({
        path: path.resolve(
          process.cwd(),
          `../docs/screenshots/table-${count}.png`,
        ),
        animations: "disabled",
      });
    });
  }

  for (const [count, ownCaptain] of [
    [2, false],
    [3, false],
    [3, true],
    [4, false],
    [5, false],
  ] as const) {
    test(`cut wires avoid other players' stands: ${count} players, viewer captain ${ownCaptain}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/dev/table");
      await page.getByTestId(`preview-${count}`).click();
      if (ownCaptain) await page.getByTestId("preview-captain").click();
      if (ownCaptain) {
        await expect(page.getByTestId("cut-wire-1-0-0")).toBeVisible();
        await expect(page.getByTestId("cut-wire-1-1-12")).toBeVisible();
      }
      const overlaps = await page.locator(".cut-position").evaluateAll((cuts) =>
        cuts.flatMap((cut) => {
          const a = cut.getBoundingClientRect();
          const owner = cut.closest(".seat");
          return Array.from(document.querySelectorAll(".stand-rail"))
            .filter((rail) => rail.closest(".seat") !== owner)
            .filter((rail) => {
              const b = rail.getBoundingClientRect();
              return (
                a.left < b.right &&
                a.right > b.left &&
                a.top < b.bottom &&
                a.bottom > b.top
              );
            })
            .map((rail) => ({
              cut: cut.getAttribute("data-testid"),
              seat: rail.closest(".seat")?.getAttribute("data-testid"),
            }));
        }),
      );
      expect(overlaps).toEqual([]);
    });
  }

  test("side cut wires are horizontal with upright numbers and remain aligned", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dev/table");
    await page.getByTestId("preview-3").click();
    await expect(page.getByTestId("cut-wire-2-0-1")).toContainText("4.1");
    await expect(page.getByTestId("cut-wire-2-1-1")).toContainText("5.5");
    const tiles = page.locator(
      ".seat-left .cut-position, .seat-right .cut-position",
    );
    expect(await tiles.count()).toBeGreaterThan(0);
    const boxes = await tiles.evaluateAll((elements) =>
      elements.map((element) => {
        const r = element.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      }),
    );
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j];
        expect(
          a.left < b.right &&
            a.right > b.left &&
            a.top < b.bottom &&
            a.bottom > b.top,
        ).toBe(false);
      }
    const details = await tiles.evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        const cell = element.parentElement!.getBoundingClientRect();
        const number = element.querySelector(".cut-mini-bottom");
        return {
          width: rect.width,
          height: rect.height,
          offset: Math.abs(
            (rect.top + rect.bottom) / 2 - (cell.top + cell.bottom) / 2,
          ),
          rotation: number ? getComputedStyle(number).transform : "none",
        };
      }),
    );
    for (const tile of details) {
      expect(tile.width).toBeGreaterThan(tile.height);
      expect(tile.offset).toBeLessThan(1);
      expect(tile.rotation).toBe("none");
    }
  });

  test("hidden wires have no private values in the DOM", async ({ page }) => {
    await page.goto("/dev/table");
    const hidden = page.getByTestId("wire-2-0-0");
    await expect(hidden).toHaveAttribute("aria-label", "Dây đồng đội, ô 1");
    const html = await hidden.evaluate((el) => el.outerHTML);
    expect(html).not.toMatch(/color|value|sortKey|red|yellow/i);
  });

  test("end screen explains the result and offers a way back", async ({
    page,
  }) => {
    await page.goto("/dev/table");
    await page.getByTestId("preview-result").click();
    await expect(
      page.getByRole("dialog", { name: "Bom đã phát nổ!" }),
    ).toContainText("Nhiệm vụ thất bại.");
    await expect(
      page.getByTestId("board").locator("xpath=ancestor::*[@inert]"),
    ).toHaveCount(1);
    await page.getByTestId("preview-result").click();
    await expect(
      page.getByRole("dialog", { name: "Gỡ bom thành công!" }),
    ).toContainText("Đội của bạn đã hoàn thành nhiệm vụ.");
    await page.getByRole("button", { name: "Về phòng chờ" }).click();
    await expect(page.getByTestId("result-overlay")).toHaveCount(0);
  });

  test("double detector is activated from the character card", async ({
    page,
  }) => {
    await page.goto("/dev/table");
    await expect(page.getByTestId("action-detector")).toHaveCount(0);
    await page.getByTestId("own-character-card").click();
    await page.getByTestId("character-use").click();
    await expect(page.getByTestId("own-character-card")).toHaveClass(
      /character-card-active/,
    );
    await page.getByTestId("wire-2-0-0").click();
    await page.getByTestId("wire-2-0-2").click();
    await expect(page.getByTestId("claim-popover")).toBeVisible();
  });

  test("markers sit between their numbers, including both colors in one gap", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dev/table");
    await expect(page.locator(".number-cell")).toHaveCount(12);
    await expect(
      page.getByTestId("marker-gap-1").locator(".board-marker"),
    ).toHaveCount(2);
    await expect(page.getByTestId("marker-yellow-8")).toHaveText("?");
    const markers = await page
      .locator(".board-marker")
      .evaluateAll((elements) =>
        elements.map((element) => {
          const gap = element.parentElement!;
          const left = gap.previousElementSibling!.getBoundingClientRect();
          const right = gap.nextElementSibling!.getBoundingClientRect();
          const box = element.getBoundingClientRect();
          return {
            x: (box.left + box.right) / 2,
            left: left.right,
            right: right.left,
          };
        }),
      );
    for (const marker of markers) {
      expect(marker.x).toBeGreaterThanOrEqual(marker.left);
      expect(marker.x).toBeLessThanOrEqual(marker.right);
    }
    const yellow = await page.getByTestId("marker-yellow-1").boundingBox();
    const red = await page.getByTestId("marker-red-1").boundingBox();
    expect(yellow!.y + yellow!.height).toBeLessThanOrEqual(red!.y);
  });

  for (const count of [2, 4, 5]) {
    test(`top information tokens stay visible below the stand with ${count} players`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto("/dev/table");
      await page.getByTestId(`preview-${count}`).click();
      await page.addStyleTag({
        content: ".flag-token { animation: none !important; }",
      });
      const tokens = page.locator(
        ".seat-top .flag-token, .seat-top-left .flag-token, .seat-top-right .flag-token",
      );
      expect(await tokens.count()).toBeGreaterThan(0);
      await expect(tokens.filter({ hasText: "8" }).first()).toBeVisible();
      const positions = await tokens.evaluateAll((elements) =>
        elements.map((token) => {
          const box = token.getBoundingClientRect();
          const wire = token.closest(".wire-tile")!.getBoundingClientRect();
          const chip = token
            .closest(".seat")!
            .querySelector(".seat-chip")!
            .getBoundingClientRect();
          const hit = document.elementFromPoint(
            (box.left + box.right) / 2,
            (box.top + box.bottom) / 2,
          );
          return {
            belowWire: box.top >= wire.bottom,
            centered: Math.abs(
              (box.left + box.right) / 2 - (wire.left + wire.right) / 2,
            ),
            coveredByName:
              box.left < chip.right &&
              box.right > chip.left &&
              box.top < chip.bottom &&
              box.bottom > chip.top,
            visibleAtCenter: !!hit && (hit === token || token.contains(hit)),
          };
        }),
      );
      for (const item of positions) {
        expect(item.belowWire).toBe(true);
        expect(item.centered).toBeLessThan(1);
        expect(item.coveredByName).toBe(false);
        expect(item.visibleAtCenter).toBe(true);
      }
    });
  }

  test("character card and public avatar expose the detector status", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dev/table");
    await page.getByTestId("character-avatar-2").hover();
    await expect(page.getByTestId("character-info-2")).toBeVisible();
    await expect(page.getByTestId("character-info-2")).toContainText(
      "Sẵn sàng",
    );
    await page.screenshot({
      path: path.resolve(
        process.cwd(),
        "../docs/screenshots/character-other.png",
      ),
      animations: "disabled",
    });
    await page.getByTestId("own-character-card").hover();
    await expect(page.getByTestId("character-use")).toBeVisible();
    await page.screenshot({
      path: path.resolve(
        process.cwd(),
        "../docs/screenshots/character-own.png",
      ),
      animations: "disabled",
    });
    await page.getByTestId("character-use").click();
    await expect(page.getByTestId("action-detector")).toHaveCount(0);
    await expect(page.getByTestId("own-character-card")).toHaveClass(
      /character-card-active/,
    );
    await page.getByTestId("preview-used").click();
    await expect(page.getByTestId("own-character-card")).toHaveClass(
      /character-art-used/,
    );
    await expect(page.getByTestId("character-use")).toBeDisabled();
    await page.getByTestId("character-avatar-4").hover();
    await expect(page.getByTestId("character-info-4")).toContainText("Đã dùng");
  });

  test("character details stay above overlapping wire stands", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/dev/table");
    for (const [count, player] of [
      [2, 2],
      [5, 3],
      [5, 4],
    ]) {
      await page.getByTestId(`preview-${count}`).click();
      await page.getByTestId(`character-avatar-${player}`).hover();
      const panel = page.getByTestId(`character-info-${player}`);
      await expect(panel).toBeVisible();
      const result = await panel.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const overlaps = Array.from(document.querySelectorAll(".stand-rail"))
          .map((rail) => rail.getBoundingClientRect())
          .map((rail) => ({
            left: Math.max(box.left, rail.left),
            right: Math.min(box.right, rail.right),
            top: Math.max(box.top, rail.top),
            bottom: Math.min(box.bottom, rail.bottom),
          }))
          .filter((rect) => rect.left < rect.right && rect.top < rect.bottom);
        return {
          count: overlaps.length,
          unobscured: overlaps.every((rect) =>
            element.contains(
              document.elementFromPoint(
                (rect.left + rect.right) / 2,
                (rect.top + rect.bottom) / 2,
              ),
            ),
          ),
        };
      });
      expect(result.count).toBeGreaterThan(0);
      expect(result.unobscured).toBe(true);
    }
  });

  test("confirm label has sufficient contrast", async ({ page }) => {
    await page.goto("/dev/table");
    await page.getByTestId("wire-3-0-0").click();
    await page.getByTestId("claim-7").click();
    const ratio = await page
      .getByTestId("confirm-action")
      .evaluate((element) => {
        const css = getComputedStyle(element);
        const luminance = (color: string) => {
          const channels = color
            .match(/\d+/g)!
            .slice(0, 3)
            .map(Number)
            .map((value) => {
              const v = value / 255;
              return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            });
          return (
            channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
          );
        };
        const a = luminance(css.color),
          b = luminance(css.backgroundColor);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  test("portrait phone can access the table and scroll to both sides", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dev/table");
    await expect(page.getByTestId("game-stage")).toBeVisible();
    await expect(page.getByTestId("board")).toBeVisible();
    const viewport = page.getByTestId("stage-viewport");
    expect(
      await viewport.evaluate((element) => element.scrollWidth),
    ).toBeGreaterThan(390);
    await viewport.evaluate((element) => {
      element.scrollLeft = 0;
    });
    expect(await viewport.evaluate((element) => element.scrollLeft)).toBe(0);
    await viewport.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    expect(
      await viewport.evaluate((element) => element.scrollLeft),
    ).toBeGreaterThan(0);
    await page.getByTestId("wire-2-0-0").click();
    await expect(page.getByTestId("claim-popover")).toBeVisible();
    await page.getByTestId("claim-1").click();
    await expect(page.getByTestId("confirm-action")).toBeEnabled();
  });

  test("clicking outside dismisses the number chooser and selecting a wire reopens it", async ({
    page,
  }) => {
    await page.goto("/dev/table");
    await page.getByTestId("wire-2-0-0").click();
    await expect(page.getByTestId("claim-popover")).toBeVisible();
    await page.getByTestId("claim-1").click();
    await expect(page.getByTestId("claim-popover")).toBeVisible();
    await page.getByTestId("board").click({ position: { x: 10, y: 170 } });
    await expect(page.getByTestId("claim-popover")).toHaveCount(0);
    await page.getByTestId("wire-2-0-0").click();
    await expect(page.getByTestId("claim-popover")).toBeVisible();
  });

  test("character deal precedes setup and the countdown blocks the board", async ({
    page,
  }) => {
    await page.goto("/dev/table");
    await page.getByTestId("preview-2").click();
    await page.getByTestId("preview-intro").click();
    await expect(page.getByTestId("character-deal")).toBeVisible();
    await expect(page.getByTestId("deal-reel-card")).toHaveCount(5);
    await expect(page.getByTestId("character-deal")).toBeHidden({
      timeout: 8000,
    });
    await expect(page.getByTestId("character-result")).toContainText(
      "Nhân vật của bạn là",
    );
    await page.getByRole("button", { name: "Xác nhận" }).click();
    await page.getByTestId("wire-1-0-0").click();
    await page.getByTestId("confirm-action").click();
    await expect(page.getByTestId("start-countdown")).toBeVisible();
    await expect(
      page.getByTestId("board").locator("xpath=ancestor::*[@inert]"),
    ).toHaveCount(1);
    await expect(page.getByTestId("start-countdown")).toBeHidden({
      timeout: 5000,
    });
  });

  test("initial info step highlights legal wires and confirms with a token icon", async ({
    page,
  }) => {
    await page.goto("/dev/table");
    await page.getByTestId("preview-setup").click();
    await expect(page.getByTestId("wire-1-0-0")).toHaveClass(
      /wire-setup-option/,
    );
    await expect(page.getByTestId("wire-1-0-1")).not.toHaveClass(
      /wire-setup-option/,
    );
    await expect(page.getByTestId("setup-action")).toBeDisabled();
    await page.getByTestId("wire-1-0-0").click();
    await expect(
      page.getByTestId("cell-1-0-0").getByTestId("confirm-action"),
    ).toBeVisible();
    await expect(page.getByTestId("claim-popover")).toHaveCount(0);
    const wireBox = await page.getByTestId("wire-1-0-0").boundingBox();
    const controlBox = await page.getByTestId("confirm-action").boundingBox();
    expect(controlBox!.y + controlBox!.height).toBeLessThanOrEqual(wireBox!.y);
    expect(
      Math.abs(
        controlBox!.x +
          controlBox!.width / 2 -
          (wireBox!.x + wireBox!.width / 2),
      ),
    ).toBeLessThan(2);
    await expect(page.getByTestId("confirm-action")).toHaveAccessibleName(
      "Xác nhận đặt Info token",
    );
    await page.getByTestId("confirm-action").click();
    await expect(page.getByTestId("action-dual")).toBeVisible();
  });
});
