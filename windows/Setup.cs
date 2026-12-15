using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

internal sealed class Setup : Form
{
    private static readonly string InstalledPlugin = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
        @".gemini\config\plugins\antigravity-skin");
    private readonly string programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
    private readonly string source = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "plugin");
    private readonly Label versions = new Label { AutoSize = true, Margin = new Padding(0, 0, 0, 10) };
    private readonly Label status = new Label {
        AutoSize = true,
        Text = "退出 Antigravity 后，点击「安装 / 更新」应用此安装包。",
    };
    private readonly Button install = MakeButton("安装 / 更新");
    private readonly Button uninstall = MakeButton("卸载");
    private readonly Button open = MakeButton("打开 Antigravity");
    private bool working;

    private Setup()
    {
        Text = "Antigravity Skin 安装器";
        Font = new Font("Microsoft YaHei UI", 10f);
        AutoScaleMode = AutoScaleMode.Dpi;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(520, 220);
        MinimumSize = new Size(460, 258);
        MaximizeBox = false;

        var layout = new TableLayoutPanel {
            Dock = DockStyle.Fill,
            Padding = new Padding(20),
            ColumnCount = 1,
            RowCount = 4,
        };
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100f));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        var heading = new Label {
            AutoSize = true,
            Font = new Font(Font.FontFamily, 16f, FontStyle.Bold),
            Text = "Antigravity Skin",
            Margin = new Padding(0, 0, 0, 10),
        };
        status.Dock = DockStyle.Fill;
        status.Margin = new Padding(0);
        var actions = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill, WrapContents = false };
        actions.Controls.AddRange(new Control[] { install, uninstall, open });
        layout.Controls.Add(heading, 0, 0);
        layout.Controls.Add(versions, 0, 1);
        layout.Controls.Add(status, 0, 2);
        layout.Controls.Add(actions, 0, 3);
        Controls.Add(layout);

        RefreshVersions();
        open.Enabled = File.Exists(Shortcut);
        open.Click += delegate {
            try { Process.Start(new ProcessStartInfo(Shortcut) { UseShellExecute = true }); }
            catch (Exception error) { status.Text = error.Message; }
        };
        install.Click += async delegate { await Change("install"); };
        uninstall.Click += async delegate {
            if (MessageBox.Show(this, "卸载主题插件并移除它的开始菜单入口？", Text,
                MessageBoxButtons.OKCancel, MessageBoxIcon.Question) == DialogResult.OK) await Change("uninstall");
        };
        FormClosing += delegate(object sender, FormClosingEventArgs args) { args.Cancel = working; };
    }

    private string Shortcut { get { return Path.Combine(programs, "Antigravity (Skin).lnk"); } }

    private static string ReadVersion(string directory)
    {
        try {
            var json = File.ReadAllText(Path.Combine(directory, "plugin.json"));
            var manifest = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
            object value;
            if (manifest != null && manifest.TryGetValue("version", out value) && value is string) {
                var version = (string)value;
                if (Regex.IsMatch(version, @"\A\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.+-]+)?\z")) return version;
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        catch (ArgumentException) { }
        catch (InvalidOperationException) { }
        return null;
    }

    private void RefreshVersions()
    {
        versions.Text = "安装包 " + (ReadVersion(source) ?? "版本未知")
            + "  ·  已安装 " + (ReadVersion(InstalledPlugin) ?? "未检测到");
    }

    private static Button MakeButton(string text)
    {
        return new Button { Text = text, AutoSize = true, Padding = new Padding(6, 2, 6, 2), Margin = new Padding(0, 0, 10, 0) };
    }

    private async Task Change(string mode)
    {
        working = true;
        install.Enabled = uninstall.Enabled = open.Enabled = false;
        status.Text = mode == "install" ? "正在安装插件…" : "正在卸载插件…";
        try {
            status.Text = await RunNode(source, "setup.mjs", mode + " \"" + programs.TrimEnd('\\') + "\"");
            try { RegisterCommunityProtocol(mode == "install"); }
            catch (Exception error) { status.Text += "\r\n无法更新网页一键换肤入口。 " + error.Message; }
        }
        catch (Exception error) { status.Text = error.Message; }
        finally {
            working = false;
            RefreshVersions();
            install.Enabled = uninstall.Enabled = true;
            open.Enabled = File.Exists(Shortcut);
        }
    }

    private static void RegisterCommunityProtocol(bool installing)
    {
        const string scheme = @"Software\Classes\antigravity-skin";
        var launcher = Path.Combine(InstalledPlugin, "Launcher.exe");
        var command = "\"" + launcher + "\" --community \"%1\"";
        using (var current = Registry.CurrentUser.OpenSubKey(scheme + @"\shell\open\command")) {
            var registered = current == null ? null : current.GetValue("") as string;
            if (registered != null && !String.Equals(registered, command, StringComparison.OrdinalIgnoreCase)) {
                if (installing) throw new InvalidOperationException("该协议已由其他应用注册。");
                return;
            }
            if (!installing && registered == null) return;
        }
        if (installing) {
            using (var key = Registry.CurrentUser.CreateSubKey(scheme)) {
                key.SetValue("", "URL:Antigravity Skin");
                key.SetValue("URL Protocol", "");
                using (var open = key.CreateSubKey(@"shell\open\command")) open.SetValue("", command);
            }
        } else {
            Registry.CurrentUser.DeleteSubKeyTree(scheme, false);
        }
    }

    private static async Task<string> ReadOutput(StreamReader output, Action<string> receive)
    {
        string line;
        while ((line = await output.ReadLineAsync()) != null) receive(line);
        return String.Empty;
    }

    private static async Task<string> RunNode(string root, string module, string args, Action<string> receive = null)
    {
        var script = Path.Combine(root, "app", module);
        var runtime = Path.Combine(root, "runtime", "node.exe");
        if (!File.Exists(script) || !File.Exists(runtime)) throw new IOException("请完整解压安装包后再打开安装器。");
        var start = new ProcessStartInfo(runtime, "\"" + script + "\" " + args) {
            WorkingDirectory = root,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
        };
        using (var child = Process.Start(start)) {
            var output = receive == null
                ? child.StandardOutput.ReadToEndAsync() : ReadOutput(child.StandardOutput, receive);
            var messages = await Task.WhenAll(output, child.StandardError.ReadToEndAsync()).ConfigureAwait(false);
            child.WaitForExit();
            if (child.ExitCode != 0) throw new InvalidOperationException(messages[1].Trim());
            return messages[0].Trim();
        }
    }

    private static void Launch(string application = null)
    {
        StartupSplash splash = null;
        string errorMessage = null;
        using (var context = new ApplicationContext()) {
            var serializer = new JavaScriptSerializer();
            Action<string> receive = delegate(string line) {
                if (line == "ready") {
                    if (splash != null) splash.Complete();
                    return;
                }
                if (line == "applied") {
                    if (splash == null) MessageBox.Show("主题已应用。", "Antigravity Skin");
                    return;
                }
                const string failure = "install-error ";
                if (line.StartsWith(failure, StringComparison.Ordinal)) {
                    if (splash != null) {
                        splash.Dispose();
                        splash = null;
                    }
                    MessageBox.Show(line.Substring(failure.Length), "Antigravity Skin", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }
                const string prefix = "startup ";
                if (splash != null || !line.StartsWith(prefix, StringComparison.Ordinal)) return;
                try {
                    var appearance = serializer.Deserialize<StartupAppearance>(line.Substring(prefix.Length));
                    splash = new StartupSplash(appearance);
                    splash.Show();
                }
                catch (Exception) {
                    if (splash != null) {
                        splash.Dispose();
                        splash = null;
                    }
                }
            };
            EventHandler start = null;
            start = async delegate {
                Application.Idle -= start;
                try {
                    var args = application == null ? "--launch" : "--launch --apply " + application;
                    await RunNode(AppDomain.CurrentDomain.BaseDirectory, "sidecar.mjs", args, receive);
                }
                catch (Exception error) { errorMessage = error.Message; }
                finally {
                    if (splash != null) splash.Dispose();
                    context.ExitThread();
                }
            };
            Application.Idle += start;
            Application.Run(context);
        }
        if (errorMessage != null) MessageBox.Show(errorMessage, "Antigravity Skin", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    private const string VersionPattern = @"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";
    private const string ThemeIdPattern = @"[a-z0-9][a-z0-9._-]{0,63}";

    private static void ImportTheme(string mode, string input)
    {
        string application;
        try {
            application = RunNode(AppDomain.CurrentDomain.BaseDirectory, "import-theme.mjs", mode + " \"" + input.TrimEnd('\\') + "\"")
                .GetAwaiter().GetResult();
            var expected = mode == "--select" ? ThemeIdPattern + @"(?: [0-9a-f]{64})?"
                : "community-" + VersionPattern + @" [0-9a-f]{64}";
            if (!Regex.IsMatch(application, @"\A" + expected + @"\z"))
                throw new InvalidOperationException("主题包的安装结果无效。");
        }
        catch (Exception error) {
            MessageBox.Show(error.Message, "Antigravity Skin", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return;
        }
        Launch(application);
    }

    private static void CreateThemePreview(string wallpaper, string destination)
    {
        using (var image = Image.FromFile(wallpaper)) {
            var scale = Math.Min(1.0, Math.Min(480.0 / image.Width, 320.0 / image.Height));
            var width = Math.Max(1, (int)Math.Round(image.Width * scale));
            var height = Math.Max(1, (int)Math.Round(image.Height * scale));
            using (var preview = new Bitmap(image, width, height)) {
                preview.Save(destination, System.Drawing.Imaging.ImageFormat.Jpeg);
            }
        }
    }

    [STAThread]
    private static void Main(string[] args)
    {
        if (args.Length == 3 && args[0] == "--theme-preview") {
            try { CreateThemePreview(args[1], args[2]); }
            catch (Exception) { Environment.ExitCode = 1; }
            return;
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if (args.Length == 2 && args[0] == "--community") {
            var version = Regex.Match(args[1], @"\Aantigravity-skin://install/(" + VersionPattern + @")\z");
            var selection = Regex.Match(args[1], @"\Aantigravity-skin://select/(" + ThemeIdPattern + @")\z");
            if (version.Success || selection.Success) {
                if (MessageBox.Show("在 Antigravity 中应用所选主题？", "Antigravity Skin",
                    MessageBoxButtons.OKCancel, MessageBoxIcon.Question) == DialogResult.OK) {
                    if (version.Success) ImportTheme("--online", version.Groups[1].Value);
                    else ImportTheme("--select", selection.Groups[1].Value);
                }
            }
            return;
        }
        if (args.Length == 1 && args[0] == "--import-theme") {
            using (var dialog = new OpenFileDialog { Filter = "Antigravity Skin 主题 (*.zip)|*.zip", CheckFileExists = true }) {
                if (dialog.ShowDialog() == DialogResult.OK) ImportTheme("--file", dialog.FileName);
            }
            return;
        }
        if (args.Length == 1 && args[0] == "--launch") {
            Launch();
            return;
        }
        if (args.Length != 0) return;
        using (var mutex = new Mutex(false, @"Local\AntigravitySkinSetup")) {
            try {
                if (!mutex.WaitOne(0)) {
                    MessageBox.Show("安装器已打开。", "Antigravity Skin");
                    return;
                }
            }
            catch (AbandonedMutexException) { }
            try { Application.Run(new Setup()); }
            finally { mutex.ReleaseMutex(); }
        }
    }
}
