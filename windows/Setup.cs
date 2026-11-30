using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class Setup : Form
{
    private readonly string programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
    private readonly string source = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "plugin");
    private readonly Label status = new Label {
        AutoSize = true,
        Text = "安装后从开始菜单打开 Antigravity (Skin)，再点击左侧的「主题」。",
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
        ClientSize = new Size(520, 190);
        MinimumSize = new Size(460, 228);
        MaximizeBox = false;

        var layout = new TableLayoutPanel {
            Dock = DockStyle.Fill,
            Padding = new Padding(20),
            ColumnCount = 1,
            RowCount = 3,
        };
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
        layout.Controls.Add(status, 0, 1);
        layout.Controls.Add(actions, 0, 2);
        Controls.Add(layout);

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
            status.Text = await RunNode(source, "setup.mjs", mode + " \"" + programs + "\"");
        }
        catch (Exception error) { status.Text = error.Message; }
        finally {
            working = false;
            install.Enabled = uninstall.Enabled = true;
            open.Enabled = File.Exists(Shortcut);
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
            var messages = await Task.WhenAll(output, child.StandardError.ReadToEndAsync());
            child.WaitForExit();
            if (child.ExitCode != 0) throw new InvalidOperationException(messages[1].Trim());
            return messages[0].Trim();
        }
    }

    private static void Launch()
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
                const string prefix = "startup ";
                if (splash != null || !line.StartsWith(prefix, StringComparison.Ordinal)) return;
                try {
                    var appearance = serializer.Deserialize<StartupAppearance>(line.Substring(prefix.Length));
                    splash = new StartupSplash(appearance);
                    splash.Show();
                }
                catch (Exception) {
                    if (splash != null) splash.Dispose();
                }
            };
            EventHandler start = null;
            start = async delegate {
                Application.Idle -= start;
                try { await RunNode(AppDomain.CurrentDomain.BaseDirectory, "sidecar.mjs", "--launch", receive); }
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

    [STAThread]
    private static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if (Array.IndexOf(args, "--launch") >= 0) {
            Launch();
            return;
        }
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
