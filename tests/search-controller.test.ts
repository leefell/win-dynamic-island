import { expect, it, vi } from "vitest";
import { SearchController } from "../src/main/search";
import { canonicalShortcut } from "../src/shared/search";
function setup() {
  const registry = { register: vi.fn(() => true), unregister: vi.fn() };
  const activate = vi.fn(),
    send = vi.fn();
  return {
    registry,
    activate,
    send,
    controller: new SearchController(registry, activate, send),
  };
}
it("canonicalizes and rejects unsafe or reserved shortcuts", () => {
  expect(canonicalShortcut("shift+ctrl+k")).toBe("Ctrl+Shift+K");
  for (const key of [
    "Ctrl+K",
    "Win+K",
    "K",
    "Ctrl+Shift+Space",
    "Ctrl+Ctrl+K",
    "Ctrl+W",
  ])
    expect(() => canonicalShortcut(key)).toThrow();
});
it("keeps only one pending request while renderer loads", () => {
  const { controller, send, activate } = setup();
  controller.start(true, "Ctrl+Shift+K");
  for (let n = 0; n < 10; n++) controller.open();
  expect(activate).toHaveBeenCalledTimes(10);
  expect(send).not.toHaveBeenCalled();
  controller.rendererReady();
  controller.rendererReady();
  expect(send).toHaveBeenCalledTimes(1);
  controller.rendererGone();
  controller.rendererReady();
  expect(send).toHaveBeenCalledTimes(1);
});
it("reports an occupied initial accelerator without registering alternatives", () => {
  const { controller, registry } = setup();
  registry.register.mockReturnValue(false);
  controller.start(true, "Ctrl+Shift+K");
  expect(controller.status().state).toBe("unavailable");
  expect(registry.register).toHaveBeenCalledTimes(1);
});
it("preserves previous registration and preference when new shortcut is busy", async () => {
  const { controller, registry } = setup();
  controller.start(true, "Ctrl+Shift+K");
  registry.register.mockReturnValue(false);
  const commit = vi.fn();
  await expect(controller.configure(true, "Alt+S", commit)).rejects.toThrow(
    /indisponível/,
  );
  expect(commit).not.toHaveBeenCalled();
  expect(registry.unregister).not.toHaveBeenCalled();
  expect(controller.status().accelerator).toBe("Ctrl+Shift+K");
});
it("rolls back new registration if persistence fails", async () => {
  const { controller, registry } = setup();
  controller.start(true, "Ctrl+Shift+K");
  await expect(
    controller.configure(true, "Alt+S", async () => {
      throw new Error("disk");
    }),
  ).rejects.toThrow("disk");
  expect(registry.unregister.mock.calls).toEqual([["Alt+S"]]);
  expect(controller.status().accelerator).toBe("Ctrl+Shift+K");
});
it("commits before releasing old registration and can disable or quit", async () => {
  const { controller, registry } = setup();
  controller.start(true, "Ctrl+Shift+K");
  await controller.configure(true, "Alt+S", async () => {
    expect(registry.unregister).not.toHaveBeenCalled();
  });
  expect(registry.unregister).toHaveBeenCalledWith("Ctrl+Shift+K");
  await controller.configure(false, "Alt+S", async () => {});
  expect(controller.status().state).toBe("disabled");
  controller.close();
  expect(registry.unregister).toHaveBeenCalledWith("Alt+S");
});
