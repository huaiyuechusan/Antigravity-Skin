using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;

internal static class StandaloneSetup
{
    [STAThread]
    private static int Main()
    {
        var temporaryPath = Path.Combine(Path.GetTempPath(), "AntigravitySkin-" + Guid.NewGuid().ToString("N"));
        var created = false;
        try {
            using (var packageStream = Assembly.GetExecutingAssembly().GetManifestResourceStream("AntigravitySkinPackage")) {
                if (packageStream == null) throw new IOException("安装包内容缺失，请重新下载。");
                Directory.CreateDirectory(temporaryPath);
                created = true;
                using (var archive = new ZipArchive(packageStream, ZipArchiveMode.Read)) {
                    archive.ExtractToDirectory(temporaryPath);
                }
            }

            var packagePath = Path.Combine(temporaryPath, "Antigravity-Skin-Plugin");
            var start = new ProcessStartInfo(Path.Combine(packagePath, "Antigravity Skin Setup.exe")) {
                WorkingDirectory = packagePath,
                UseShellExecute = false,
            };
            using (var setup = Process.Start(start)) {
                setup.WaitForExit();
                return setup.ExitCode;
            }
        }
        catch (Exception error) {
            MessageBox.Show(error.Message, "Antigravity Skin", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        finally {
            if (created) {
                try { Directory.Delete(temporaryPath, true); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
    }
}
