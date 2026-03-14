export type CharacterPoint = {
  x: number;
  y: number;
};

export type CharacterJumpMotionConfig = {
  followDelayMs?: number;
  betweenJumpDelayMs?: number;
  settleDistancePx?: number;
  maxJumpDistancePx?: number;
  minJumpDurationMs?: number;
  maxJumpDurationMs?: number;
  jumpDurationPerPx?: number;
  minJumpHeightPx?: number;
  maxJumpHeightPx?: number;
  jumpHeightPerPx?: number;
  anticipationFraction?: number;
  landingFraction?: number;
  anticipationPullbackPx?: number;
  arcCurve?: number;
  contactSquash?: number;
  contactStretch?: number;
  airborneStretch?: number;
  leanDegrees?: number;
  shadowScaleDrop?: number;
  shadowOpacityDrop?: number;
  collisionBufferPx?: number;
  routeDetourPaddingPx?: number;
};

export type ResolvedCharacterJumpMotionConfig = Required<CharacterJumpMotionConfig>;

export type CharacterJumpSpec = {
  start: CharacterPoint;
  end: CharacterPoint;
  heading: CharacterPoint;
  distancePx: number;
  durationMs: number;
  jumpHeightPx: number;
};

export type CharacterPose = {
  position: CharacterPoint;
  liftPx: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  shadowScale: number;
  shadowOpacity: number;
};

export type CharacterRouteObstacle = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type CharacterRouteWorldBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

const defaultCharacterJumpMotionConfig: ResolvedCharacterJumpMotionConfig = {
  followDelayMs: 70,
  betweenJumpDelayMs: 36,
  settleDistancePx: 2,
  maxJumpDistancePx: 138,
  minJumpDurationMs: 280,
  maxJumpDurationMs: 460,
  jumpDurationPerPx: 2.2,
  minJumpHeightPx: 18,
  maxJumpHeightPx: 54,
  jumpHeightPerPx: 0.2,
  anticipationFraction: 0.14,
  landingFraction: 0.18,
  anticipationPullbackPx: 7,
  arcCurve: 0.92,
  contactSquash: 0.2,
  contactStretch: 0.16,
  airborneStretch: 0.14,
  leanDegrees: 7,
  shadowScaleDrop: 0.3,
  shadowOpacityDrop: 0.11,
  collisionBufferPx: 34,
  routeDetourPaddingPx: 18,
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: number) {
  return clamp(value, 0, 1);
}

function lerp(start: number, end: number, progress: number) {
  return start + (end - start) * progress;
}

function smootherstep(progress: number) {
  const t = clamp01(progress);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function phasePulse(progress: number) {
  return Math.sin(clamp01(progress) * Math.PI);
}

function pointInsideRect(point: CharacterPoint, rect: CharacterRouteObstacle) {
  return (
    point.x >= rect.left &&
    point.x <= rect.right &&
    point.y >= rect.top &&
    point.y <= rect.bottom
  );
}

function clampPointToWorld(
  point: CharacterPoint,
  worldBounds: CharacterRouteWorldBounds,
) {
  return {
    x: clamp(point.x, worldBounds.minX, worldBounds.maxX),
    y: clamp(point.y, worldBounds.minY, worldBounds.maxY),
  };
}

function expandObstacle(
  obstacle: CharacterRouteObstacle,
  padding: number,
): CharacterRouteObstacle {
  return {
    left: obstacle.left - padding,
    top: obstacle.top - padding,
    right: obstacle.right + padding,
    bottom: obstacle.bottom + padding,
  };
}

function getSegmentRectIntersectionProgress(
  start: CharacterPoint,
  end: CharacterPoint,
  rect: CharacterRouteObstacle,
) {
  if (pointInsideRect(start, rect) || pointInsideRect(end, rect)) {
    return 0;
  }

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  let t0 = 0;
  let t1 = 1;

  const clips: Array<[number, number]> = [
    [-dx, start.x - rect.left],
    [dx, rect.right - start.x],
    [-dy, start.y - rect.top],
    [dy, rect.bottom - start.y],
  ];

  for (const [p, q] of clips) {
    if (p === 0) {
      if (q < 0) {
        return null;
      }
      continue;
    }

    const ratio = q / p;
    if (p < 0) {
      t0 = Math.max(t0, ratio);
    } else {
      t1 = Math.min(t1, ratio);
    }

    if (t0 > t1) {
      return null;
    }
  }

  return t0 <= 1 && t1 >= 0 ? clamp01(t0) : null;
}

function countIntersectingObstacles(
  start: CharacterPoint,
  end: CharacterPoint,
  obstacles: readonly CharacterRouteObstacle[],
) {
  return obstacles.filter(
    (obstacle) =>
      getSegmentRectIntersectionProgress(start, end, obstacle) !== null,
  ).length;
}

function findContainingObstacle(
  point: CharacterPoint,
  obstacles: readonly CharacterRouteObstacle[],
) {
  return obstacles.find((obstacle) => pointInsideRect(point, obstacle)) ?? null;
}

function resolvePointOutsideObstacle(
  point: CharacterPoint,
  obstacle: CharacterRouteObstacle,
  worldBounds: CharacterRouteWorldBounds,
  config: ResolvedCharacterJumpMotionConfig,
) {
  const padding = config.routeDetourPaddingPx;
  const candidates = [
    { x: obstacle.left - padding, y: point.y },
    { x: obstacle.right + padding, y: point.y },
    { x: point.x, y: obstacle.top - padding },
    { x: point.x, y: obstacle.bottom + padding },
  ].map((candidate) => clampPointToWorld(candidate, worldBounds));

  return candidates
    .filter((candidate) => !pointInsideRect(candidate, obstacle))
    .sort((left, right) => {
      const leftDistance = Math.hypot(left.x - point.x, left.y - point.y);
      const rightDistance = Math.hypot(right.x - point.x, right.y - point.y);
      return leftDistance - rightDistance;
    })[0] ?? clampPointToWorld(point, worldBounds);
}

function resolveCollisionFreeTarget(
  target: CharacterPoint,
  obstacles: readonly CharacterRouteObstacle[],
  worldBounds: CharacterRouteWorldBounds,
  config: ResolvedCharacterJumpMotionConfig,
) {
  let resolved = clampPointToWorld(target, worldBounds);

  for (let index = 0; index < obstacles.length + 2; index += 1) {
    const containingObstacle = findContainingObstacle(resolved, obstacles);
    if (!containingObstacle) {
      return resolved;
    }

    resolved = resolvePointOutsideObstacle(
      resolved,
      containingObstacle,
      worldBounds,
      config,
    );
  }

  return resolved;
}

function createObstacleCornerCandidates(
  obstacle: CharacterRouteObstacle,
  worldBounds: CharacterRouteWorldBounds,
  config: ResolvedCharacterJumpMotionConfig,
) {
  const padding = config.routeDetourPaddingPx;
  return [
    { x: obstacle.left - padding, y: obstacle.top - padding },
    { x: obstacle.right + padding, y: obstacle.top - padding },
    { x: obstacle.left - padding, y: obstacle.bottom + padding },
    { x: obstacle.right + padding, y: obstacle.bottom + padding },
    { x: obstacle.left - padding, y: (obstacle.top + obstacle.bottom) / 2 },
    { x: obstacle.right + padding, y: (obstacle.top + obstacle.bottom) / 2 },
    { x: (obstacle.left + obstacle.right) / 2, y: obstacle.top - padding },
    { x: (obstacle.left + obstacle.right) / 2, y: obstacle.bottom + padding },
  ].map((candidate) => clampPointToWorld(candidate, worldBounds));
}

function getNormalizedContactFractions(
  config: ResolvedCharacterJumpMotionConfig,
) {
  let anticipation = clamp01(config.anticipationFraction);
  let landing = clamp01(config.landingFraction);
  const contactTotal = anticipation + landing;

  if (contactTotal > 0.72) {
    const scale = 0.72 / contactTotal;
    anticipation *= scale;
    landing *= scale;
  }

  return {
    anticipationEnd: anticipation,
    landingStart: 1 - landing,
  };
}

export function resolveCharacterJumpMotionConfig(
  overrides: CharacterJumpMotionConfig = {},
): ResolvedCharacterJumpMotionConfig {
  return {
    ...defaultCharacterJumpMotionConfig,
    ...overrides,
  };
}

export function createGroundedCharacterPose(
  position: CharacterPoint,
): CharacterPose {
  return {
    position,
    liftPx: 0,
    scaleX: 1,
    scaleY: 1,
    rotationDeg: 0,
    shadowScale: 1,
    shadowOpacity: 0.18,
  };
}

export function resolveCharacterRouteTarget(
  start: CharacterPoint,
  desiredTarget: CharacterPoint,
  worldBounds: CharacterRouteWorldBounds,
  obstacles: readonly CharacterRouteObstacle[],
  config: ResolvedCharacterJumpMotionConfig,
) {
  const routedObstacles = obstacles.map((obstacle) =>
    expandObstacle(obstacle, config.collisionBufferPx),
  );
  const target = resolveCollisionFreeTarget(
    desiredTarget,
    routedObstacles,
    worldBounds,
    config,
  );

  if (countIntersectingObstacles(start, target, routedObstacles) === 0) {
    return target;
  }

  const blockingObstacle = routedObstacles
    .map((obstacle) => ({
      obstacle,
      progress: getSegmentRectIntersectionProgress(start, target, obstacle),
    }))
    .filter(
      (
        candidate,
      ): candidate is {
        obstacle: CharacterRouteObstacle;
        progress: number;
      } => candidate.progress !== null,
    )
    .sort((left, right) => left.progress - right.progress)[0]?.obstacle;

  if (!blockingObstacle) {
    return target;
  }

  const candidates = createObstacleCornerCandidates(
    blockingObstacle,
    worldBounds,
    config,
  );

  const bestCandidate = candidates
    .filter(
      (candidate) =>
        !findContainingObstacle(candidate, routedObstacles) &&
        countIntersectingObstacles(start, candidate, routedObstacles) === 0,
    )
    .map((candidate) => ({
      candidate,
      nextLegCollisions: countIntersectingObstacles(
        candidate,
        target,
        routedObstacles,
      ),
      score:
        Math.hypot(candidate.x - start.x, candidate.y - start.y) +
        Math.hypot(target.x - candidate.x, target.y - candidate.y),
    }))
    .sort((left, right) => {
      if (left.nextLegCollisions !== right.nextLegCollisions) {
        return left.nextLegCollisions - right.nextLegCollisions;
      }
      return left.score - right.score;
    })[0]?.candidate;

  return bestCandidate ?? target;
}

export function resolveCharacterSettledTarget(
  desiredTarget: CharacterPoint,
  worldBounds: CharacterRouteWorldBounds,
  obstacles: readonly CharacterRouteObstacle[],
  config: ResolvedCharacterJumpMotionConfig,
) {
  const routedObstacles = obstacles.map((obstacle) =>
    expandObstacle(obstacle, config.collisionBufferPx),
  );

  return resolveCollisionFreeTarget(
    desiredTarget,
    routedObstacles,
    worldBounds,
    config,
  );
}

export function planCharacterJump(
  start: CharacterPoint,
  target: CharacterPoint,
  config: ResolvedCharacterJumpMotionConfig,
  options?: {
    worldBounds?: CharacterRouteWorldBounds;
    obstacles?: readonly CharacterRouteObstacle[];
  },
): CharacterJumpSpec | null {
  const routedTarget =
    options?.worldBounds && options?.obstacles
      ? resolveCharacterRouteTarget(
          start,
          target,
          options.worldBounds,
          options.obstacles,
          config,
        )
      : target;
  const dx = routedTarget.x - start.x;
  const dy = routedTarget.y - start.y;
  const distancePx = Math.hypot(dx, dy);

  if (distancePx <= config.settleDistancePx) {
    return null;
  }

  const travelDistancePx = Math.min(distancePx, config.maxJumpDistancePx);
  const travelProgress = travelDistancePx / distancePx;
  const heading =
    distancePx === 0 ? { x: 0, y: 0 } : { x: dx / distancePx, y: dy / distancePx };
  const durationMs = clamp(
    travelDistancePx * config.jumpDurationPerPx,
    config.minJumpDurationMs,
    config.maxJumpDurationMs,
  );
  const jumpHeightPx = clamp(
    config.minJumpHeightPx + travelDistancePx * config.jumpHeightPerPx,
    config.minJumpHeightPx,
    config.maxJumpHeightPx,
  );

  return {
    start,
    end: {
      x: start.x + dx * travelProgress,
      y: start.y + dy * travelProgress,
    },
    heading,
    distancePx: travelDistancePx,
    durationMs,
    jumpHeightPx,
  };
}

export function getCharacterJumpPose(
  jump: CharacterJumpSpec,
  elapsedMs: number,
  config: ResolvedCharacterJumpMotionConfig,
): CharacterPose {
  const rawProgress =
    jump.durationMs <= 0 ? 1 : clamp01(elapsedMs / jump.durationMs);
  const { anticipationEnd, landingStart } =
    getNormalizedContactFractions(config);

  if (rawProgress < anticipationEnd) {
    const phaseProgress =
      anticipationEnd <= 0 ? 1 : rawProgress / anticipationEnd;
    const pullback = smootherstep(phaseProgress) * config.anticipationPullbackPx;
    const contact = phasePulse(phaseProgress);
    return {
      position: {
        x: jump.start.x - jump.heading.x * pullback,
        y: jump.start.y - jump.heading.y * pullback,
      },
      liftPx: 0,
      scaleX: 1 + contact * config.contactSquash,
      scaleY: 1 - contact * config.contactStretch,
      rotationDeg: -jump.heading.x * config.leanDegrees * contact * 0.5,
      shadowScale: 1,
      shadowOpacity: 0.18,
    };
  }

  if (rawProgress >= landingStart) {
    const phaseProgress =
      landingStart >= 1 ? 1 : (rawProgress - landingStart) / (1 - landingStart);
    const contact = phasePulse(phaseProgress);
    return {
      position: jump.end,
      liftPx: 0,
      scaleX: 1 + contact * config.contactSquash,
      scaleY: 1 - contact * config.contactStretch,
      rotationDeg: jump.heading.x * config.leanDegrees * contact * 0.35,
      shadowScale: 1,
      shadowOpacity: 0.18,
    };
  }

  const flightProgress = (rawProgress - anticipationEnd) /
    Math.max(0.0001, landingStart - anticipationEnd);
  const travelProgress = smootherstep(flightProgress);
  const arcProgress = Math.sin(flightProgress * Math.PI);
  const arc = Math.pow(arcProgress, config.arcCurve);
  const stretch = arcProgress;
  const position = {
    x: lerp(jump.start.x, jump.end.x, travelProgress),
    y: lerp(jump.start.y, jump.end.y, travelProgress),
  };

  return {
    position,
    liftPx: jump.jumpHeightPx * arc,
    scaleX: 1 - stretch * config.airborneStretch * 0.6,
    scaleY: 1 + stretch * config.airborneStretch,
    rotationDeg:
      jump.heading.x *
      config.leanDegrees *
      Math.sin((flightProgress - 0.15) * Math.PI) *
      stretch,
    shadowScale: 1 - stretch * config.shadowScaleDrop,
    shadowOpacity: clamp(
      0.18 - stretch * config.shadowOpacityDrop,
      0.05,
      0.18,
    ),
  };
}
