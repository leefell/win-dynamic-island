import { describe, expect, it } from "vitest";
import {
  defaultData,
  remaining,
  TimerCommandSchema,
} from "../src/shared/productivity";
import { commandTimer, finishTimer } from "../src/main/timer";
describe("Timer único e Pomodoro", () => {
  const settings = defaultData().settings;
  it("usa prazo absoluto, inclusive após suspensão", () => {
    const timer = commandTimer(
      defaultData().timer,
      { action: "start", mode: "timer", seconds: 60 },
      settings,
      1000,
    );
    expect(remaining(timer, 31000)).toBe(30000);
    expect(finishTimer(timer, 3600000).status).toBe("completed");
  });
  it("pausa e retoma sem contar o tempo pausado", () => {
    let timer = commandTimer(
      defaultData().timer,
      { action: "start", mode: "timer", seconds: 60 },
      settings,
      0,
    );
    timer = commandTimer(timer, { action: "pause" }, settings, 10000);
    expect(remaining(timer, 100000)).toBe(50000);
    timer = commandTimer(timer, { action: "resume" }, settings, 100000);
    expect(timer.endsAt).toBe(150000);
    expect(
      commandTimer(timer, { action: "reset" }, settings, 110000),
    ).toMatchObject({ status: "idle", endsAt: null, remainingMs: 60000 });
  });
  it("conta uma conclusão apenas uma vez", () => {
    const timer = commandTimer(
      defaultData().timer,
      { action: "start", mode: "pomodoro", seconds: 1 },
      settings,
      0,
    );
    const completed = finishTimer(timer, 2000000);
    expect(completed.sessions).toBe(1);
    expect(finishTimer(completed, 3000000)).toEqual(completed);
  });
  it("usa intervalo longo após quatro focos e retorna ao foco", () => {
    let now = 0;
    let timer = commandTimer(
      defaultData().timer,
      { action: "start", mode: "pomodoro", seconds: 1 },
      settings,
      now,
    );
    for (let session = 1; session <= 4; session++) {
      now = timer.endsAt!;
      timer = finishTimer(timer, now);
      expect(timer.sessions).toBe(session);
      timer = commandTimer(timer, { action: "next" }, settings, now);
      expect(timer.phase).toBe(session === 4 ? "long" : "short");
      expect(timer.durationMs).toBe((session === 4 ? 15 : 5) * 60000);
      now = timer.endsAt!;
      timer = commandTimer(
        finishTimer(timer, now),
        { action: "next" },
        settings,
        now,
      );
      expect(timer.phase).toBe("focus");
    }
  });
  it("aplica preferências apenas à etapa seguinte", () => {
    const timer = commandTimer(
      defaultData().timer,
      { action: "start", mode: "pomodoro", seconds: 1 },
      settings,
      0,
    );
    expect(
      commandTimer(
        finishTimer(timer, 1500000),
        { action: "next" },
        { ...settings, shortMinutes: 7 },
        1500000,
      ).durationMs,
    ).toBe(420000);
  });
  it("rejeita comandos e duração inválidos", () => {
    expect(
      TimerCommandSchema.safeParse({
        action: "start",
        mode: "timer",
        seconds: -1,
      }).success,
    ).toBe(false);
    expect(
      TimerCommandSchema.safeParse({ action: "exec", command: "cmd.exe" })
        .success,
    ).toBe(false);
  });
});
