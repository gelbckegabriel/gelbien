import { describe, expect, it } from "vitest";
import { translate } from "../i18n";
import type { TFn } from "../i18n";
import { AiError, aiErrorReason } from "./errors";

const inFrench: TFn = (key, vars) => translate("fr", key, vars);
const failed = (status: number, message = "") => Object.assign(new Error(message), { status });

describe("why the AI didn't answer", () => {
  it.each([
    [new AiError("refused"), "err.ai.refused"],
    [new AiError("refusedFile"), "err.ai.refusedFile"],
    [new AiError("unfinished"), "err.ai.unfinished"],
    [failed(401, "invalid x-api-key"), "err.ai.key"],
    [failed(400, '{"error":{"message":"API key not valid. Please pass a valid API key."}}'), "err.ai.key"],
    [failed(400, "Your credit balance is too low"), "err.ai.credit"],
    [failed(404, "model: claude-x"), "err.ai.model"],
    [failed(429), "err.ai.limit"],
    [failed(529, "Overloaded"), "err.ai.busy"],
    [failed(500), "err.ai.busy"],
    [new TypeError("Failed to fetch"), "err.ai.network"],
    [new Error("Connection error."), "err.ai.network"],
  ] as const)("%s is said in the app's language", (err, key) => {
    expect(aiErrorReason(err, inFrench)).toBe(translate("fr", key));
    expect(translate("fr", key)).not.toBe(translate("en", key));
  });

  it("says what the provider said when it's something else, cut short", () => {
    expect(aiErrorReason(failed(400, "max_tokens: too large"), inFrench)).toBe("max_tokens: too large");
    expect(aiErrorReason(new Error("x".repeat(500)), inFrench)).toHaveLength(161);
    expect(aiErrorReason("odd", inFrench)).toBe("odd");
  });
});
