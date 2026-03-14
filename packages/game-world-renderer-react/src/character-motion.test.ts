import { describe, expect, it } from "vitest";

import {
  createGroundedCharacterPose,
  getCharacterJumpPose,
  planCharacterJump,
  resolveCharacterRouteTarget,
  resolveCharacterJumpMotionConfig,
  resolveCharacterSettledTarget,
} from "./character-motion";

describe("character motion", () => {
  it("caps each jump to the configured travel distance", () => {
    const config = resolveCharacterJumpMotionConfig({
      maxJumpDistancePx: 120,
    });
    const jump = planCharacterJump(
      { x: 0, y: 0 },
      { x: 300, y: 0 },
      config,
    );

    expect(jump).not.toBeNull();
    expect(jump?.distancePx).toBe(120);
    expect(jump?.end).toEqual({ x: 120, y: 0 });
  });

  it("adds airborne lift and stretch in the middle of a jump", () => {
    const config = resolveCharacterJumpMotionConfig();
    const jump = planCharacterJump(
      { x: 0, y: 0 },
      { x: 120, y: 0 },
      config,
    );

    if (!jump) {
      throw new Error("Expected a jump plan");
    }

    const midpointPose = getCharacterJumpPose(
      jump,
      jump.durationMs / 2,
      config,
    );

    expect(midpointPose.liftPx).toBeGreaterThan(0);
    expect(midpointPose.scaleY).toBeGreaterThan(1);
    expect(midpointPose.scaleX).toBeLessThan(1);
    expect(midpointPose.shadowScale).toBeLessThan(1);
  });

  it("stays grounded and squashes during anticipation", () => {
    const config = resolveCharacterJumpMotionConfig();
    const jump = planCharacterJump(
      { x: 50, y: 50 },
      { x: 170, y: 50 },
      config,
    );

    if (!jump) {
      throw new Error("Expected a jump plan");
    }

    const anticipationPose = getCharacterJumpPose(
      jump,
      jump.durationMs * 0.08,
      config,
    );

    expect(anticipationPose.liftPx).toBe(0);
    expect(anticipationPose.position.x).toBeLessThan(50);
    expect(anticipationPose.scaleX).toBeGreaterThan(1);
    expect(anticipationPose.scaleY).toBeLessThan(1);
  });

  it("returns a neutral grounded pose when idle", () => {
    expect(createGroundedCharacterPose({ x: 10, y: 20 })).toEqual({
      position: { x: 10, y: 20 },
      liftPx: 0,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      shadowScale: 1,
      shadowOpacity: 0.18,
    });
  });

  it("routes around blocking obstacles before planning the next hop", () => {
    const config = resolveCharacterJumpMotionConfig({
      collisionBufferPx: 0,
      routeDetourPaddingPx: 12,
      maxJumpDistancePx: 500,
    });
    const routeTarget = resolveCharacterRouteTarget(
      { x: 40, y: 100 },
      { x: 260, y: 100 },
      { minX: 20, maxX: 300, minY: 20, maxY: 220 },
      [
        {
          left: 110,
          top: 60,
          right: 190,
          bottom: 140,
        },
      ],
      config,
    );

    expect(routeTarget.x < 110 || routeTarget.x > 190 || routeTarget.y < 60 || routeTarget.y > 140).toBe(true);
    expect(routeTarget.x).toBeLessThanOrEqual(320);
    expect(routeTarget.y).toBeGreaterThanOrEqual(0);

    const jump = planCharacterJump(
      { x: 40, y: 100 },
      { x: 260, y: 100 },
      config,
      {
        worldBounds: { minX: 20, maxX: 300, minY: 20, maxY: 220 },
        obstacles: [
          {
            left: 110,
            top: 60,
            right: 190,
            bottom: 140,
          },
        ],
      },
    );

    expect(
      jump?.end.x !== 260 || jump?.end.y !== 100,
    ).toBe(true);
  });

  it("settles at the nearest free point when the desired target is inside collision", () => {
    const config = resolveCharacterJumpMotionConfig({
      collisionBufferPx: 0,
      routeDetourPaddingPx: 10,
      maxJumpDistancePx: 500,
    });

    const routeTarget = resolveCharacterRouteTarget(
      { x: 40, y: 120 },
      { x: 150, y: 120 },
      { minX: 20, maxX: 300, minY: 20, maxY: 220 },
      [
        {
          left: 120,
          top: 90,
          right: 200,
          bottom: 180,
        },
      ],
      config,
    );

    expect(routeTarget).toEqual({ x: 110, y: 120 });
  });

  it("keeps the final resting target outside collision when camera center is blocked", () => {
    const config = resolveCharacterJumpMotionConfig({
      collisionBufferPx: 0,
      routeDetourPaddingPx: 10,
      maxJumpDistancePx: 500,
    });

    const settledTarget = resolveCharacterSettledTarget(
      { x: 150, y: 120 },
      { minX: 20, maxX: 300, minY: 20, maxY: 220 },
      [
        {
          left: 120,
          top: 90,
          right: 200,
          bottom: 180,
        },
      ],
      config,
    );

    expect(settledTarget).toEqual({ x: 110, y: 120 });
    expect(
      planCharacterJump(
        settledTarget,
        settledTarget,
        config,
        {
          worldBounds: { minX: 20, maxX: 300, minY: 20, maxY: 220 },
          obstacles: [
            {
              left: 120,
              top: 90,
              right: 200,
              bottom: 180,
            },
          ],
        },
      ),
    ).toBeNull();
  });

  it("keeps detour points inside the character-safe route bounds", () => {
    const config = resolveCharacterJumpMotionConfig({
      collisionBufferPx: 0,
      routeDetourPaddingPx: 24,
    });

    const routeTarget = resolveCharacterRouteTarget(
      { x: 40, y: 80 },
      { x: 200, y: 80 },
      { minX: 39, maxX: 261, minY: 39, maxY: 181 },
      [
        {
          left: 63,
          top: 39,
          right: 120,
          bottom: 140,
        },
      ],
      config,
    );

    expect(routeTarget.x).toBeGreaterThanOrEqual(39);
    expect(routeTarget.y).toBeGreaterThanOrEqual(39);
  });
});
