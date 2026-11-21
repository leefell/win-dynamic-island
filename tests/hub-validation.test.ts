import { expect, it } from "vitest";
import { validateNativeResult } from "../src/shared/hub-validation";

it("rejects malformed native notification content and media permissions", () => {
  expect(
    validateNativeResult("notifications", {
      status: "ready",
      items: [{ title: 12 }],
    }),
  ).toEqual({ status: "unavailable", items: [] });
  expect(
    validateNativeResult("spotify", { status: "ready", canToggle: "yes" }),
  ).toEqual({ status: "unavailable" });
  expect(
    validateNativeResult("spotify", { status: "unavailable", items: [] }),
  ).toEqual({ status: "unavailable" });
  expect(
    validateNativeResult("spotify", {
      status: "ready",
      title: "Song",
      canToggle: false,
    }),
  ).toEqual({ status: "ready", title: "Song", canToggle: false });
});
