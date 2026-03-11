// @vitest-environment jsdom

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Card } from "./index";

describe("ui-web", () => {
  it("renders card content", () => {
    const screen = render(<Card title="Hello">World</Card>);
    expect(screen.getByText("Hello")).toBeTruthy();
    expect(screen.getByText("World")).toBeTruthy();
  });
});
