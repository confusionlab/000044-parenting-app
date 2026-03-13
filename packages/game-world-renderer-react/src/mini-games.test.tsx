// @vitest-environment jsdom

import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ActiveMiniGame } from "@repo/game-world-runtime";

vi.mock("react-native", async () => await import("react-native-web"));

import { MiniGameHost } from "./mini-games";

const noop = () => undefined;

function renderMiniGame(descriptor: ActiveMiniGame, onComplete = vi.fn()) {
  return {
    onComplete,
    ...render(
      <MiniGameHost
        descriptor={descriptor}
        accentColor="#ffcc66"
        onClose={noop}
        onComplete={onComplete}
      />,
    ),
  };
}

describe("mini-game host", () => {
  it("keeps unknown mini-games closable but not completable", () => {
    const descriptor: ActiveMiniGame = {
      miniGameId: "unknown_game",
      label: "Mystery Game",
      payload: {},
      token: 1,
    };

    const screen = renderMiniGame(descriptor);

    expect(screen.getByText("Mystery Game")).toBeTruthy();
    expect(screen.queryByText("Complete")).toBeNull();
    expect(screen.getByText("Close")).toBeTruthy();
  });

  it("still completes supported mini-games", () => {
    const onComplete = vi.fn();
    const descriptor: ActiveMiniGame = {
      miniGameId: "tap_stars",
      label: "Tap Stars",
      payload: { starCount: 1 },
      token: 1,
    };

    const screen = renderMiniGame(descriptor, onComplete);

    fireEvent.click(screen.getByText("Star"));
    fireEvent.click(screen.getByText("Back to world"));

    expect(onComplete).toHaveBeenCalledWith({ miniGameId: "tap_stars" });
  });
});
