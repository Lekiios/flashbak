import { Alepha } from "alepha";
import { describe, expect, it } from "vitest";

describe("alepha app", () => {
  it("can be created", () => {
    const alepha = Alepha.create();

    expect(alepha).toBeDefined();
    expect(alepha.inject).toBeTypeOf("function");
  });
});
