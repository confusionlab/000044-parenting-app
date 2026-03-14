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

export function getObjectImageUrl(
  manifestObject: ManifestObject,
  assetLookup: Map<string, AssetManifestEntry>,
  assetBaseUrl: string | null,
): string | null {
  if (!assetBaseUrl) {
    return null;
  }
  const resolvedObject = materializeCompiledWorldObject(manifestObject);
  const sprite = resolvedObject.components.find(
    (
      component,
    ): component is Extract<
      ResolvedManifestObject["components"][number],
      { type: "sprite" }
    > => component.type === "sprite",
  );
  if (sprite?.asset.kind === "image" && typeof sprite.asset.assetKey === "string") {
    const storageKey = assetLookup.get(sprite.asset.assetKey)?.storageKey ?? null;
    return storageKey ? buildAssetDeliveryUrl(assetBaseUrl, storageKey) : null;
  }

  return null;
}

export function getObjectColor(manifestObject: ManifestObject): string {
  const resolvedObject = materializeCompiledWorldObject(manifestObject);
  const sprite = resolvedObject.components.find(
    (
      component,
    ): component is Extract<
      ResolvedManifestObject["components"][number],
      { type: "sprite" }
    > => component.type === "sprite",
  );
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
