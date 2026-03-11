// @vitest-environment jsdom

import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => await import("react-native-web"));

import { AppButton } from "./index";

describe("ui-native", () => {
  it("renders button label", () => {
    const screen = render(<AppButton label="Open" onPress={() => undefined} />);
    expect(screen.getByText("Open")).toBeTruthy();
  });
});
