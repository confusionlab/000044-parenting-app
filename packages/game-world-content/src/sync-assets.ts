import { syncManagedAssets } from "./assets";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const result = await syncManagedAssets({ dryRun });

  const summary = [
    `uploaded=${result.uploaded.length}`,
    `deleted=${result.deletedStorageKeys.length}`,
    `catalog=${result.catalog.length}`,
    `imageManifest=${result.imageManifestEntries.length}`,
    dryRun ? "mode=dry-run" : "mode=apply",
  ].join(" ");

  console.log(summary);

  if (result.uploaded.length) {
    console.log(
      `uploaded keys: ${result.uploaded.map((entry) => entry.storageKey).join(", ")}`,
    );
  }
  if (result.deletedStorageKeys.length) {
    console.log(`deleted keys: ${result.deletedStorageKeys.join(", ")}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Asset sync failed.");
  process.exitCode = 1;
});
