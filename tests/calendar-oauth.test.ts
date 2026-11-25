import { expect, it, vi } from "vitest";
const tokenExchange = vi.hoisted(() =>
  vi.fn(async () => ({ tokens: { refresh_token: "fixture-refresh" } })),
);
vi.mock("google-auth-library", () => ({
  CodeChallengeMethod: { S256: "S256" },
  OAuth2Client: class {
    generateCodeVerifierAsync = async () => ({
      codeVerifier: "fixture-verifier",
      codeChallenge: "fixture-challenge",
    });
    generateAuthUrl(options: Record<string, string>) {
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      for (const [key, value] of Object.entries(options))
        url.searchParams.set(key, String(value));
      return url.href;
    }
    getToken = tokenExchange;
  },
}));
import { GoogleProvider, GOOGLE_SCOPE } from "../src/main/calendar/google";

it("binds an ephemeral loopback listener before opening the system browser, validates state/path and uses PKCE", async () => {
  tokenExchange.mockClear();
  let redirect = "";
  const provider = new GoogleProvider(
    "fixture-public-client",
    async (target) => {
      const auth = new URL(target);
      expect(auth.origin).toBe("https://accounts.google.com");
      expect(auth.searchParams.get("scope")).toBe(GOOGLE_SCOPE);
      expect(auth.searchParams.get("code_challenge_method")).toBe("S256");
      redirect = auth.searchParams.get("redirect_uri")!;
      expect(new URL(redirect).hostname).toBe("127.0.0.1");
      const bad = new URL(redirect);
      bad.searchParams.set("state", "wrong");
      bad.searchParams.set("code", "fixture-code");
      expect((await fetch(bad)).status).toBe(400);
      const good = new URL(redirect);
      good.searchParams.set("state", auth.searchParams.get("state")!);
      good.searchParams.set("code", "fixture-code");
      expect((await fetch(good)).status).toBe(200);
    },
  );
  expect(await provider.authorize(new AbortController().signal)).toEqual({
    refreshToken: "fixture-refresh",
  });
  expect(tokenExchange).toHaveBeenCalledWith({
    code: "fixture-code",
    codeVerifier: "fixture-verifier",
    redirect_uri: redirect,
  });
  await expect(fetch(redirect)).rejects.toThrow();
});
it("closes the listener after refusal, browser failure and cancellation without exchanging a code", async () => {
  tokenExchange.mockClear();
  const refusal = new GoogleProvider("fixture", async (target) => {
    const auth = new URL(target),
      callback = new URL(auth.searchParams.get("redirect_uri")!);
    callback.searchParams.set("state", auth.searchParams.get("state")!);
    callback.searchParams.set("error", "access_denied");
    await fetch(callback);
  });
  await expect(
    refusal.authorize(new AbortController().signal),
  ).rejects.toThrow();
  const failure = new GoogleProvider("fixture", async () => {
    throw new Error("browser unavailable");
  });
  await expect(
    failure.authorize(new AbortController().signal),
  ).rejects.toThrow();
  const controller = new AbortController();
  const cancel = new GoogleProvider("fixture", async () => {
    controller.abort();
  });
  await expect(cancel.authorize(controller.signal)).rejects.toThrow();
  expect(tokenExchange).not.toHaveBeenCalled();
});
