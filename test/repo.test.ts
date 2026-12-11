import { describe, expect, it } from "vitest";
import { parseRepo } from "../src/analyze.js";

describe("parseRepo", () => {
  it.each([
    ["facebook/react", "facebook/react"],
    ["https://github.com/facebook/react", "facebook/react"],
    ["https://github.com/facebook/react/pulls?q=x", "facebook/react"],
    ["git@github.com:facebook/react.git", "facebook/react"],
    ["github.com/vercel/next.js/", "vercel/next.js"],
  ])("%s", (input, out) => expect(parseRepo(input)).toBe(out));
  it("rejects junk", () => expect(() => parseRepo("react")).toThrow());
});
