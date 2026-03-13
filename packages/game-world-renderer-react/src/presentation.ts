import { colors } from "@repo/design-tokens";
import {
  materializeCompiledWorldObject,
  type CompiledWorldManifest,
  type MaterializedWorldObject,
} from "@repo/game-world-schema";

type ManifestObject =
  | CompiledWorldManifest["objects"][number]
  | MaterializedWorldObject;
type ResolvedManifestObject = ReturnType<typeof materializeCompiledWorldObject>;

export function getObjectImageUrl(
  manifestObject: ManifestObject,
): string | null {
  const resolvedObject = materializeCompiledWorldObject(manifestObject);
  const sprite = resolvedObject.components.find(
    (
      component,
    ): component is Extract<
      ResolvedManifestObject["components"][number],
      { type: "sprite" }
    > => component.type === "sprite",
  );
  if (sprite?.asset.kind === "image" && sprite.asset.publicUrl) {
    return sprite.asset.publicUrl;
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
  const resolvedObject = materializeCompiledWorldObject(manifestObject);
  const explicitLabel = resolvedObject.components.find(
    (component) => component.type === "label",
  );
  if (explicitLabel?.type === "label") {
    return explicitLabel.text;
  }

  const riveActor = resolvedObject.components.find(
    (component) => component.type === "rive_actor",
  );
  if (riveActor?.type === "rive_actor" && riveActor.label) {
    return riveActor.label;
  }

  return manifestObject.id;
}
