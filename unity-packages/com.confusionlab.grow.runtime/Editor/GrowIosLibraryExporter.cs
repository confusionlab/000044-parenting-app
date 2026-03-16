using System;
using System.IO;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace ConfusionLab.Grow.Editor
{
    public static class GrowIosLibraryExporter
    {
        private const string BootstrapScenePath = "Assets/Scenes/GrowBootstrap.unity";

        [MenuItem("Grow/Export iOS Library")]
        public static void ExportIOSLibrary()
        {
            var projectRoot = Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
            var exportPath = ReadRequiredPath("GROW_IOS_EXPORT_PATH", Path.Combine(projectRoot, "Builds/iOS"));
            var vendorPath = ReadRequiredPath(
                "GROW_NATIVE_VENDOR_PATH",
                Path.GetFullPath(Path.Combine(projectRoot, "../kids-native-shell/Vendor/Unity"))
            );

            EnsureBootstrapScene(projectRoot);

            Directory.CreateDirectory(exportPath);
            Directory.CreateDirectory(vendorPath);

            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { BootstrapScenePath },
                locationPathName = exportPath,
                target = BuildTarget.iOS,
                options = BuildOptions.AcceptExternalModificationsToPlayer,
            });

            if (report.summary.result != BuildResult.Succeeded)
            {
                throw new Exception("Unity iOS export failed.");
            }

            SyncVendorRuntime(exportPath, vendorPath);
            AssetDatabase.Refresh();
        }

        private static void EnsureBootstrapScene(string projectRoot)
        {
            var fullScenePath = Path.Combine(projectRoot, BootstrapScenePath);
            var scenesDirectory = Path.GetDirectoryName(fullScenePath);
            if (!string.IsNullOrEmpty(scenesDirectory))
            {
                Directory.CreateDirectory(scenesDirectory);
            }

            if (File.Exists(fullScenePath))
            {
                return;
            }

            var scene = EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);
            var bootstrap = new GameObject("GrowBootstrap");
            bootstrap.AddComponent<GrowBootstrapController>();
            EditorSceneManager.SaveScene(scene, BootstrapScenePath);
        }

        private static void SyncVendorRuntime(string exportPath, string vendorPath)
        {
            var dataSource = Path.Combine(exportPath, "Data");
            var frameworkSource = Path.Combine(exportPath, "UnityFramework.framework");

            if (!Directory.Exists(dataSource))
            {
                Debug.LogWarning("Unity export did not contain a Data folder.");
            }
            else
            {
                CopyDirectory(dataSource, Path.Combine(vendorPath, "Data"));
            }

            if (!Directory.Exists(frameworkSource))
            {
                Debug.LogWarning("Unity export did not contain UnityFramework.framework.");
            }
            else
            {
                CopyDirectory(frameworkSource, Path.Combine(vendorPath, "UnityFramework.framework"));
            }
        }

        private static void CopyDirectory(string sourcePath, string destinationPath)
        {
            if (Directory.Exists(destinationPath))
            {
                Directory.Delete(destinationPath, true);
            }

            Directory.CreateDirectory(destinationPath);

            foreach (var directoryPath in Directory.GetDirectories(sourcePath, "*", SearchOption.AllDirectories))
            {
                Directory.CreateDirectory(directoryPath.Replace(sourcePath, destinationPath));
            }

            foreach (var filePath in Directory.GetFiles(sourcePath, "*", SearchOption.AllDirectories))
            {
                var destinationFilePath = filePath.Replace(sourcePath, destinationPath);
                File.Copy(filePath, destinationFilePath, true);
            }
        }

        private static string ReadRequiredPath(string environmentKey, string fallback)
        {
            var value = Environment.GetEnvironmentVariable(environmentKey);
            if (string.IsNullOrWhiteSpace(value))
            {
                return fallback;
            }

            return value;
        }
    }
}
