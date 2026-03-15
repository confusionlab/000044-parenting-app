import { colors } from "@repo/design-tokens";
import {
  buildAssetDeliveryUrl,
  getWorldObjectLabel,
  materializeCompiledWorldObject,
  type AssetManifestEntry,
  type CompiledWorldManifest,
  type MaterializedWorldObject,
} from "@repo/game-world-schema";

type ManifestObject =
  | CompiledWorldManifest["objects"][number]
  | MaterializedWorldObject;
type ResolvedManifestObject = ReturnType<typeof materializeCompiledWorldObject>;

function getSpriteComponent(manifestObject: ManifestObject) {
  const resolvedObject = materializeCompiledWorldObject(manifestObject);
  return resolvedObject.components.find(
    (
      component,
    ): component is Extract<
      ResolvedManifestObject["components"][number],
      { type: "sprite" }
    > => component.type === "sprite",
  );
}

export function objectUsesImageSprite(manifestObject: ManifestObject): boolean {
  return getSpriteComponent(manifestObject)?.asset.kind === "image";
}

export function getObjectImageUrl(
  manifestObject: ManifestObject,
  assetLookup: Map<string, AssetManifestEntry>,
  assetBaseUrl: string | null,
): string | null {
  const sprite = getSpriteComponent(manifestObject);
  if (
    sprite?.asset.kind === "image" &&
    typeof sprite.asset.assetKey === "string"
  ) {
    const storageKey =
      assetLookup.get(sprite.asset.assetKey)?.storageKey ?? null;
    if (storageKey && assetBaseUrl) {
      return buildAssetDeliveryUrl(assetBaseUrl, storageKey);
    }
    if (/^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(sprite.asset.assetKey.trim())) {
      return sprite.asset.assetKey.trim();
    }
  }

  return null;
}

export function getObjectColor(manifestObject: ManifestObject): string {
  const resolvedObject = materializeCompiledWorldObject(manifestObject);
  const sprite = getSpriteComponent(manifestObject);
  if (objectUsesImageSprite(manifestObject)) {
    return "transparent";
  }
  if (sprite?.asset.color) {
    return sprite.asset.color;
  }

  const riveActor = resolvedObject.components.find(
    (
      component,
    ): component is Extract<
      ResolvedManifestObject["components"][number],
      { type: "rive_actor" }
    > => component.type === "rive_actor",
  );
  return riveActor?.fallbackColor ?? colors.paper;
}

export function getObjectLabel(manifestObject: ManifestObject): string {
  return getWorldObjectLabel(manifestObject);
}
