import * as p from "@clack/prompts";
import { describe, expect, it, vi } from "vitest";
import { selectUiStyleInTerminal } from "../../src/ui/terminalSelector";
import { UI_STYLE_IDS } from "../../src/ui/catalog";

vi.mock("@clack/prompts", () => ({
  text: vi.fn(),
  select: vi.fn(),
  isCancel: vi.fn(() => false),
  cancel: vi.fn(),
  log: { warn: vi.fn() },
}));

describe("selectUiStyleInTerminal", () => {
  it("shows every style when the filter is left empty", async () => {
    // @clack/prompts resolves an empty text answer as undefined.
    vi.mocked(p.text).mockResolvedValue(undefined as never);
    vi.mocked(p.select).mockResolvedValue("omni" as never);
    await expect(selectUiStyleInTerminal()).resolves.toBe("omni");
    expect(vi.mocked(p.select).mock.calls[0][0].options).toHaveLength(UI_STYLE_IDS.length);
  });
});
