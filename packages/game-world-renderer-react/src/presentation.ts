import { colors } from "@repo/design-tokens";
import type { CompiledWorldManifest } from "@repo/game-world-schema";

type ManifestObject = CompiledWorldManifest["objects"][number];

export function getObjectImageUrl(
  manifestObject: ManifestObject,
): string | null {
  const sprite = manifestObject.components.find(
    (
      component,
    ): component is Extract<
      ManifestObject["components"][number],
      { type: "sprite" }
    > => component.type === "sprite",
  );
  if (sprite?.asset.kind === "image" && sprite.asset.publicUrl) {
    return sprite.asset.publicUrl;
  }

  return null;
}

export function getObjectColor(manifestObject: ManifestObject): string {
  const sprite = manifestObject.components.find(
    (
      component,
    ): component is Extract<
      ManifestObject["components"][number],
      { type: "sprite" }
    > => component.type === "sprite",
  );
  if (sprite?.asset.color) {
    return sprite.asset.color;
  }

  const riveActor = manifestObject.components.find(
    (
      component,
    ): component is Extract<
      ManifestObject["components"][number],
      { type: "rive_actor" }
    > => component.type === "rive_actor",
  );
  return riveActor?.fallbackColor ?? colors.paper;
}

export function getObjectLabel(manifestObject: ManifestObject): string {
  const explicitLabel = manifestObject.components.find(
    (component) => component.type === "label",
  );
  if (explicitLabel?.type === "label") {
    return explicitLabel.text;
  }

  const riveActor = manifestObject.components.find(
    (component) => component.type === "rive_actor",
  );
  if (riveActor?.type === "rive_actor" && riveActor.label) {
    return riveActor.label;
  }

  const firstTextParameter = Object.values(manifestObject.parameterValues).find(
    (value) => typeof value === "string",
  );
  return typeof firstTextParameter === "string"
    ? firstTextParameter
    : manifestObject.id;
}
