using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using ConfusionLab.Grow.Runtime;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Debug = UnityEngine.Debug;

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

            GrowDemoContentBuilder.GenerateDemoContent();
            EnsureBootstrapScene(projectRoot);

            if (Directory.Exists(exportPath))
            {
                Directory.Delete(exportPath, true);
            }

            var exportRoot = Path.GetDirectoryName(exportPath);
            if (!string.IsNullOrEmpty(exportRoot))
            {
                Directory.CreateDirectory(exportRoot);
            }
            Directory.CreateDirectory(vendorPath);

            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { BootstrapScenePath, GrowDemoContentBuilder.DemoScenePath },
                locationPathName = exportPath,
                target = BuildTarget.iOS,
                options = BuildOptions.None,
            });

            if (report.summary.result != BuildResult.Succeeded)
            {
                throw new Exception("Unity iOS export failed.");
            }

            var frameworkSource = BuildUnityFramework(exportPath);
            SyncVendorRuntime(exportPath, frameworkSource, vendorPath);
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

            var scene = File.Exists(fullScenePath)
                ? EditorSceneManager.OpenScene(BootstrapScenePath, OpenSceneMode.Single)
                : EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects, NewSceneMode.Single);

            var bootstrap = FindOrCreateBootstrapRoot(scene);
            EnsureComponent<GrowBootstrapController>(bootstrap);
            EnsureComponent<GrowSnapshotStore>(bootstrap);
            EnsureComponent<GrowSceneBootstrapper>(bootstrap);
            SetSerializedString(
                bootstrap.GetComponent<GrowSceneBootstrapper>(),
                "sceneName",
                "GrowToyBoxDemo"
            );
            EditorSceneManager.SaveScene(scene, BootstrapScenePath);
        }

        private static GameObject FindOrCreateBootstrapRoot(Scene scene)
        {
            var existingController = UnityEngine.Object.FindFirstObjectByType<GrowBootstrapController>();
            if (existingController != null)
            {
                return existingController.gameObject;
            }

            var existingStore = UnityEngine.Object.FindFirstObjectByType<GrowSnapshotStore>();
            if (existingStore != null)
            {
                return existingStore.gameObject;
            }

            var root = new GameObject("GrowBootstrap");
            SceneManager.MoveGameObjectToScene(root, scene);
            return root;
        }

        private static void EnsureComponent<T>(GameObject gameObject) where T : Component
        {
            if (gameObject.GetComponent<T>() == null)
            {
                gameObject.AddComponent<T>();
            }
        }

        private static void SetSerializedString(UnityEngine.Object target, string propertyName, string value)
        {
            var serializedObject = new SerializedObject(target);
            var property = serializedObject.FindProperty(propertyName);
            property.stringValue = value;
            serializedObject.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(target);
        }

        private static string BuildUnityFramework(string exportPath)
        {
            var xcodeProjectPath = Path.Combine(exportPath, "Unity-iPhone.xcodeproj");
            if (!Directory.Exists(xcodeProjectPath))
            {
                throw new Exception("Unity iOS export did not contain Unity-iPhone.xcodeproj.");
            }

            var buildProductsRoot = Path.Combine(exportPath, "BuildProducts");
            if (Directory.Exists(buildProductsRoot))
            {
                Directory.Delete(buildProductsRoot, true);
            }

            Directory.CreateDirectory(buildProductsRoot);

            var startInfo = new ProcessStartInfo
            {
                FileName = "xcodebuild",
                Arguments = string.Join(
                    " ",
                    "-project", Quote(xcodeProjectPath),
                    "-scheme", "UnityFramework",
                    "-configuration", "Release",
                    "-destination", Quote("generic/platform=iOS"),
                    "CODE_SIGNING_ALLOWED=NO",
                    "CODE_SIGNING_REQUIRED=NO",
                    "BUILD_DIR=" + Quote(buildProductsRoot),
                    "build"
                ),
                UseShellExecute = false,
            };

            using var process = Process.Start(startInfo);
            if (process == null)
            {
                throw new Exception("Failed to start xcodebuild for UnityFramework.");
            }

            process.WaitForExit();
            if (process.ExitCode != 0)
            {
                throw new Exception("xcodebuild failed while building UnityFramework.framework.");
            }

            var builtFramework = Directory
                .GetDirectories(buildProductsRoot, "UnityFramework.framework", SearchOption.AllDirectories)
                .OrderBy(path => path.Length)
                .FirstOrDefault();

            if (string.IsNullOrWhiteSpace(builtFramework))
            {
                throw new Exception("UnityFramework.framework was not produced by xcodebuild.");
            }

            return builtFramework;
        }

        private static void SyncVendorRuntime(string exportPath, string frameworkSource, string vendorPath)
        {
            var dataSource = Path.Combine(exportPath, "Data");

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

        private static string Quote(string value)
        {
            return "\"" + value.Replace("\"", "\\\"") + "\"";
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
