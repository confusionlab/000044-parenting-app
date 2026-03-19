import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");

const assetCopies = [
  {
    source: path.join(repoRoot, "packages/ui-native/src/assets/paper-light.png"),
    targets: [
      path.join(
        repoRoot,
        "apps/kids-native-shell/react-native/assets/paper-light.png",
      ),
      path.join(repoRoot, "apps/native/assets/paper-light.png"),
    ],
  },
  {
    source: path.join(repoRoot, "packages/ui-native/src/assets/paper-dark.png"),
    targets: [
      path.join(
        repoRoot,
        "apps/kids-native-shell/react-native/assets/paper-dark.png",
      ),
      path.join(repoRoot, "apps/native/assets/paper-dark.png"),
    ],
  },
  {
    source: path.join(
      repoRoot,
      "packages/design-tokens/src/assets/fonts/Nunito-Regular.ttf",
    ),
    targets: [
      path.join(repoRoot, "apps/native/assets/fonts/Nunito-Regular.ttf"),
      path.join(
        repoRoot,
        "apps/kids-native-shell/react-native/assets/fonts/Nunito-Regular.ttf",
      ),
      path.join(repoRoot, "apps/web/app/fonts/Nunito-Regular.ttf"),
      path.join(repoRoot, "apps/kids-unity/Assets/Fonts/Nunito-Regular.ttf"),
    ],
  },
  {
    source: path.join(
      repoRoot,
      "packages/design-tokens/src/assets/fonts/Nunito-ExtraBold.ttf",
    ),
    targets: [
      path.join(repoRoot, "apps/native/assets/fonts/Nunito-ExtraBold.ttf"),
      path.join(
        repoRoot,
        "apps/kids-native-shell/react-native/assets/fonts/Nunito-ExtraBold.ttf",
      ),
      path.join(repoRoot, "apps/web/app/fonts/Nunito-ExtraBold.ttf"),
      path.join(repoRoot, "apps/kids-unity/Assets/Fonts/Nunito-ExtraBold.ttf"),
    ],
  },
];

async function syncFile(sourcePath, targetPath) {
  const sourceBuffer = await readFile(sourcePath);
  let targetBuffer = null;

  try {
    targetBuffer = await readFile(targetPath);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !("code" in error) ||
      error.code !== "ENOENT"
    ) {
      throw error;
    }
  }

  if (targetBuffer && Buffer.compare(sourceBuffer, targetBuffer) === 0) {
    return false;
  }

  await mkdir(path.dirname(targetPath), { recursive: true });
  await writeFile(targetPath, sourceBuffer);
  return true;
}

async function main() {
  let changedCount = 0;

  for (const assetCopy of assetCopies) {
    for (const targetPath of assetCopy.targets) {
      const changed = await syncFile(assetCopy.source, targetPath);
      if (changed) {
        changedCount += 1;
        console.log(
          `Synced ${path.relative(repoRoot, assetCopy.source)} -> ${path.relative(repoRoot, targetPath)}`,
        );
      }
    }
  }

  if (changedCount === 0) {
    console.log("UI native assets already up to date.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
