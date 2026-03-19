// @vitest-environment jsdom

import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", async () => await import("react-native-web"));

import { fonts } from "@repo/design-tokens";

import { AppButton, AppText, AppTextInput } from "./index";

describe("ui-native", () => {
  it("renders button label", () => {
    const screen = render(<AppButton label="Open" onPress={() => undefined} />);
    expect(screen.getByText("Open")).toBeTruthy();
  });

  it("maps font weight to the shared font family without leaving fontWeight behind", () => {
    const element = AppText({
      children: "Hello",
      style: { fontWeight: "800" },
    });

    expect(element.props.style).toMatchObject({
      fontFamily: fonts.native.extraBold,
    });
    expect(element.props.style.fontWeight).toBeUndefined();
  });

  it("applies the shared regular font to text inputs by default", () => {
    const element = AppTextInput({
      value: "Hi",
      onChangeText: () => undefined,
    });

    expect(element.props.style).toMatchObject({
      fontFamily: fonts.native.regular,
    });
  });
});
