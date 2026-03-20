using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;
using Debug = UnityEngine.Debug;

namespace ConfusionLab.Grow.Editor
{
    public static class IosLibraryExporter
    {
        private const string BootstrapScenePath = "Assets/Shared/Scenes/Bootstrap.unity";
        private const string BeachScenePath = "Assets/Worlds/Beach/Scenes/Beach.unity";
        private const string BirdFlightScenePath = "Assets/MiniGames/BirdFlight/Scenes/BirdFlight.unity";
        private const string SandCastleScenePath = "Assets/MiniGames/SandCastleBuilder/Scenes/SandCastleBuilder.unity";
        private const string ToyBoxScenePath = "Assets/Worlds/ToyBox/Scenes/ToyBoxDemo.unity";

        private static readonly string[] ExportScenePaths =
        {
            BootstrapScenePath,
            BeachScenePath,
            BirdFlightScenePath,
            SandCastleScenePath,
            ToyBoxScenePath,
        };

        [MenuItem("Grow/Export iOS Library")]
        public static void ExportIOSLibrary()
        {
            var projectRoot = Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
            var exportPath = ReadRequiredPath("GROW_IOS_EXPORT_PATH", Path.Combine(projectRoot, "Builds/iOS"));
            var vendorPath = ReadRequiredPath(
                "GROW_NATIVE_VENDOR_PATH",
                Path.GetFullPath(Path.Combine(projectRoot, "../kids-native-shell/Vendor/Unity"))
            );
            var deviceExportPath = Path.Combine(exportPath, "iphoneos");
            var simulatorExportPath = Path.Combine(exportPath, "iphonesimulator");

            foreach (var scenePath in ExportScenePaths)
            {
                EnsureSceneExists(projectRoot, scenePath);
            }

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

            var originalSdkVersion = PlayerSettings.iOS.sdkVersion;

            try
            {
                var shouldExportSimulatorFramework = ShouldExportSimulatorFramework();
                var deviceFrameworkSource = ExportUnityFramework(
                    deviceExportPath,
                    sdkVersion: iOSSdkVersion.DeviceSDK,
                    destination: "generic/platform=iOS",
                    buildProductsFolderName: "BuildProducts-iphoneos"
                );
                var simulatorFrameworkSource = shouldExportSimulatorFramework
                    ? TryExportSimulatorFramework(simulatorExportPath)
                    : null;
                SyncVendorRuntime(
                    deviceExportPath,
                    deviceFrameworkSource,
                    simulatorFrameworkSource,
                    vendorPath,
                    shouldExportSimulatorFramework
                );
                AssetDatabase.Refresh();
            }
            finally
            {
                PlayerSettings.iOS.sdkVersion = originalSdkVersion;
            }
        }

        private static void EnsureSceneExists(string projectRoot, string scenePath)
        {
            var fullScenePath = Path.Combine(projectRoot, scenePath);
            if (!File.Exists(fullScenePath))
            {
                throw new Exception("Required scene is missing: " + scenePath);
            }
        }

        private static string ExportUnityFramework(
            string exportPath,
            iOSSdkVersion sdkVersion,
            string destination,
            string buildProductsFolderName
        )
        {
            PlayerSettings.iOS.sdkVersion = sdkVersion;

            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = ExportScenePaths,
                locationPathName = exportPath,
                target = BuildTarget.iOS,
                options = BuildOptions.None,
            });

            if (report.summary.result != BuildResult.Succeeded)
            {
                throw new Exception("Unity iOS export failed for SDK " + sdkVersion + ".");
            }

            if (sdkVersion == iOSSdkVersion.SimulatorSDK)
            {
                NormalizeSimulatorProjectArchitecture(exportPath);
            }

            return BuildUnityFramework(exportPath, sdkVersion, destination, buildProductsFolderName);
        }

        private static string TryExportSimulatorFramework(string exportPath)
        {
            try
            {
                return ExportUnityFramework(
                    exportPath,
                    sdkVersion: iOSSdkVersion.SimulatorSDK,
                    destination: "generic/platform=iOS Simulator",
                    buildProductsFolderName: "BuildProducts-iphonesimulator"
                );
            }
            catch (Exception exception)
            {
                Debug.LogWarning(
                    "Unity simulator framework export failed. Real-device builds remain available, " +
                    "but iOS Simulator builds need a working simulator UnityFramework.framework. " +
                    exception.Message
                );
                return null;
            }
        }

        private static string BuildUnityFramework(
            string exportPath,
            iOSSdkVersion sdkVersion,
            string destination,
            string buildProductsFolderName
        )
        {
            var xcodeProjectPath = Path.Combine(exportPath, "Unity-iPhone.xcodeproj");
            if (!Directory.Exists(xcodeProjectPath))
            {
                throw new Exception("Unity iOS export did not contain Unity-iPhone.xcodeproj.");
            }

            var buildProductsRoot = Path.Combine(exportPath, buildProductsFolderName);
            if (Directory.Exists(buildProductsRoot))
            {
                Directory.Delete(buildProductsRoot, true);
            }

            Directory.CreateDirectory(buildProductsRoot);

            var arguments = string.Join(
                " ",
                "-project", Quote(xcodeProjectPath),
                "-scheme", "UnityFramework",
                "-configuration", "Release",
                "-destination", Quote(destination),
                "CODE_SIGNING_ALLOWED=NO",
                "CODE_SIGNING_REQUIRED=NO",
                "BUILD_DIR=" + Quote(buildProductsRoot)
            );

            if (sdkVersion == iOSSdkVersion.SimulatorSDK)
            {
                arguments += " ARCHS=" + ResolveSimulatorArchitecture();
                arguments += " ONLY_ACTIVE_ARCH=YES";
            }

            arguments += " build";

            var startInfo = new ProcessStartInfo
            {
                FileName = "xcodebuild",
                Arguments = arguments,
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

        private static void SyncVendorRuntime(
            string exportPath,
            string deviceFrameworkSource,
            string simulatorFrameworkSource,
            string vendorPath,
            bool shouldExportSimulatorFramework
        )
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

            if (!Directory.Exists(deviceFrameworkSource))
            {
                Debug.LogWarning("Unity export did not contain the iPhoneOS UnityFramework.framework.");
            }
            else
            {
                CopyDirectory(deviceFrameworkSource, Path.Combine(vendorPath, "iphoneos", "UnityFramework.framework"));
            }

            var vendorSimulatorFrameworkPath = Path.Combine(vendorPath, "iphonesimulator", "UnityFramework.framework");
            if (!shouldExportSimulatorFramework)
            {
                return;
            }

            if (string.IsNullOrWhiteSpace(simulatorFrameworkSource))
            {
                if (Directory.Exists(vendorSimulatorFrameworkPath))
                {
                    Debug.Log("Preserving the existing simulator UnityFramework.framework because simulator export was unavailable.");
                }
                else
                {
                    Debug.LogWarning(
                        "Simulator UnityFramework.framework is unavailable. " +
                        "iOS Simulator builds of the native shell will fail until simulator export is fixed. " +
                        "Real-device builds remain available."
                    );
                }
            }
            else if (!Directory.Exists(simulatorFrameworkSource))
            {
                Debug.LogWarning("Unity export did not contain the iPhoneSimulator UnityFramework.framework.");
            }
            else
            {
                CopyDirectory(
                    simulatorFrameworkSource,
                    vendorSimulatorFrameworkPath
                );
            }
        }

        private static string Quote(string value)
        {
            return "\"" + value.Replace("\"", "\\\"") + "\"";
        }

        private static string ResolveSimulatorArchitecture()
        {
            return RuntimeInformation.OSArchitecture == Architecture.Arm64 ? "arm64" : "x86_64";
        }

        private static bool ShouldExportSimulatorFramework()
        {
            var rawValue = Environment.GetEnvironmentVariable("GROW_IOS_SKIP_SIMULATOR_EXPORT");
            if (string.IsNullOrWhiteSpace(rawValue))
            {
                return true;
            }

            return !string.Equals(rawValue, "1", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(rawValue, "true", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(rawValue, "yes", StringComparison.OrdinalIgnoreCase);
        }

        private static void NormalizeSimulatorProjectArchitecture(string exportPath)
        {
            var projectFilePath = Path.Combine(exportPath, "Unity-iPhone.xcodeproj", "project.pbxproj");
            if (!File.Exists(projectFilePath))
            {
                throw new Exception("Unity simulator export is missing project.pbxproj.");
            }

            var expectedArchitecture = ResolveSimulatorArchitecture();
            var projectContents = File.ReadAllText(projectFilePath);
            var updatedContents = projectContents.Replace("ARCHS = x86_64;", "ARCHS = " + expectedArchitecture + ";");

            if (!string.Equals(projectContents, updatedContents, StringComparison.Ordinal))
            {
                File.WriteAllText(projectFilePath, updatedContents);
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
