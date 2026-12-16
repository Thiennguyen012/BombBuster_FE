import { test, expect } from "@playwright/test";

test("room chat reaches another player through Reverb", async ({
  browser,
  request,
}) => {
  test.skip(
    process.env.RUN_REAL_CHAT_E2E !== "1",
    "Requires isolated MySQL, Laravel and Reverb test servers",
  );
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  let code = "";
  let token = "";
  let chatFrame = false;
  let subscribed = 0;
  guest.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload === "string" && payload.includes("chat.message"))
        chatFrame = true;
      if (
        typeof payload === "string" &&
        payload.includes("pusher_internal:subscription_succeeded")
      )
        subscribed++;
    }),
  );
  try {
    await host.goto("/");
    await host.getByLabel("Tên của bạn").fill("Host test");
    await host.getByRole("button", { name: "Tạo phòng mới" }).click();
    await host.getByTestId("create-password-skip").click();
    await expect(host.getByTestId("room-code")).toBeVisible();
    code = (await host.getByTestId("room-code").innerText()).replace(/\s/g, "");
    token = await host.evaluate(
      () =>
        JSON.parse(localStorage.getItem("bombbusters:sessions:v1") || "[]")[0]
          ?.token ?? "",
    );
    await guest.goto("/");
    await guest.getByLabel("Tên của bạn").fill("Guest test");
    await guest.getByLabel("Mã phòng (6 ký tự)").fill(code);
    await guest.getByRole("button", { name: "Tham gia phòng" }).click();
    await expect(guest.getByTestId("room-code")).toBeVisible();
    await host.getByRole("button", { name: "Mở chat" }).click();
    await guest.getByRole("button", { name: "Mở chat" }).click();
    await expect
      .poll(() => subscribed, { timeout: 12000 })
      .toBeGreaterThanOrEqual(2);
    await expect(host.getByTestId("player-count")).toHaveText("2/5");
    await host.getByLabel("Nhập tin nhắn").fill("Kiểm tra realtime");
    await host.getByRole("button", { name: "Gửi tin nhắn" }).click();
    await expect(guest.getByText("Kiểm tra realtime")).toBeVisible({
      timeout: 10000,
    });
    await expect.poll(() => chatFrame, { timeout: 5000 }).toBe(true);
  } finally {
    if (code && token)
      await request.delete(`http://127.0.0.1:8100/api/rooms/${code}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
      });
    await hostContext.close();
    await guestContext.close();
  }
});
