import { describe, expect, it } from "vitest";

import { hashPin, parseJsonSafely } from "./index";

describe("tooling", () => {
  it("hashes pins deterministically", () => {
    expect(hashPin("1234")).toHaveLength(64);
    expect(hashPin("1234")).toBe(hashPin("1234"));
  });

  it("parses JSON with fallback", () => {
    expect(parseJsonSafely("{\"ok\":true}", { ok: false })).toEqual({ ok: true });
    expect(parseJsonSafely("oops", { ok: false })).toEqual({ ok: false });
  });
});
