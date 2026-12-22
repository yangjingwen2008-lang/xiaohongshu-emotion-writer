using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("字里行间")]
[assembly: System.Reflection.AssemblyProduct("字里行间")]
[assembly: System.Reflection.AssemblyVersion("0.2.4.0")]

sealed partial class Desktop : Form
{
    const string NameOfApp = "字里行间";
    internal const string LockName = @"Local\ChaoShiYuJi.Desktop.7E4B25D3";
    static string ProfilePath()
    {
        var configured = Environment.GetEnvironmentVariable("ZLHJ_HOME") ??
            Environment.GetEnvironmentVariable("CSYJ_HOME");
        if (!String.IsNullOrEmpty(configured)) return configured;
        var local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var previous = Path.Combine(local, "ChaoShiYuJi");
        return Directory.Exists(previous) ? previous : Path.Combine(local, "ZiLiHangJian");
    }

    static readonly string Home = ProfilePath();
    static readonly string Log = Path.Combine(Home, "logs", "desktop.log");
    readonly WebView2 browser = new WebView2 { Dock = DockStyle.Fill };
    readonly Process service = new Process();
    readonly bool smoke;
    bool closing, started, loaded, leaving;
    Uri origin;
    string session;

    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);

    [STAThread]
    static int Main(string[] args)
    {
        bool test = Array.IndexOf(args, "--smoke-test") >= 0;
        bool first;
        using (var gate = new Mutex(true, LockName, out first))
        {
            if (!first)
            {
                if (test) return 2;
                var me = Process.GetCurrentProcess();
                foreach (var other in Process.GetProcessesByName(me.ProcessName))
                {
                    if (other.Id == me.Id || other.SessionId != me.SessionId || other.MainWindowHandle == IntPtr.Zero) continue;
                    if (IsIconic(other.MainWindowHandle)) ShowWindowAsync(other.MainWindowHandle, 9);
                    SetForegroundWindow(other.MainWindowHandle);
                    break;
                }
                return 0;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(Log));
                if (new FileInfo(Log).Exists && new FileInfo(Log).Length > 1000000) File.Delete(Log);
                using (var window = new Desktop(test))
                {
                    try { Application.Run(window); }
                    finally { window.StopService(); }
                }
                return Environment.ExitCode;
            }
            catch (Exception ex)
            {
                Report(ex, test);
                return 1;
            }
        }
    }

    static void WriteLog(string text)
    {
        try { lock (Log) File.AppendAllText(Log, DateTime.Now.ToString("s") + " " + text + Environment.NewLine); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    static void Report(Exception error, bool test)
    {
        Environment.ExitCode = 1;
        WriteLog(error.ToString());
        if (test) return;
        if (error is WebView2RuntimeNotFoundException)
        {
            if (MessageBox.Show("需要 Microsoft Edge WebView2 运行时。打开微软官方下载页？安装后请重新启动字里行间。",
                NameOfApp, MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                OpenLink("https://developer.microsoft.com/microsoft-edge/webview2/");
            return;
        }
        MessageBox.Show(error.Message + "\n\n诊断日志位于 " + Log, NameOfApp, MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    Desktop(bool test)
    {
        smoke = test;
        Text = NameOfApp;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(250, 249, 245);
        browser.DefaultBackgroundColor = BackColor;
        Controls.Add(browser);
        ConfigureFrame();
        if (test) { ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Location = new Point(-5000, -5000); }
    }

    async Task<Uri> StartService()
    {
        var path = Path.Combine(Application.StartupPath, "service");
        var info = new ProcessStartInfo(Path.Combine(path, "RainService.exe"), "--desktop") {
            WorkingDirectory = path, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardErrorEncoding = Encoding.UTF8
        };
        info.EnvironmentVariables["ZLHJ_HOME"] = Home;
        info.EnvironmentVariables["PYTHONIOENCODING"] = "utf-8";
        service.StartInfo = info;
        service.ErrorDataReceived += (s, e) => { if (e.Data != null) WriteLog(e.Data); };
        service.SynchronizingObject = this;
        service.Exited += (s, e) => {
            if (!closing) Fail(new Exception("本地服务已退出，请重新打开字里行间。"));
        };
        started = service.Start();
        service.EnableRaisingEvents = true;
        service.BeginErrorReadLine();
        var line = service.StandardOutput.ReadLineAsync();
        if (await Task.WhenAny(line, Task.Delay(60000)) != line) throw new TimeoutException("本地服务启动超时。");
        var parts = ((await line) ?? "").Split(' ');
        int port;
        if (parts.Length != 4 || parts[0] != "READY" || !Int32.TryParse(parts[1], out port) || parts[3].Length != 64)
            throw new Exception("本地服务未正常启动。");
        session = parts[3];
        var url = new Uri("http://127.0.0.1:" + port + "/");
        using (var client = new WebClient { Proxy = null, Encoding = Encoding.UTF8 })
        {
            client.Headers[WebAssets.SessionHeader] = session;
            var response = client.DownloadStringTaskAsync(new Uri(url, "api/health"));
            if (await Task.WhenAny(response, Task.Delay(5000)) != response ||
                !(await response).Contains("\"instance_id\":\"" + parts[2] + "\"") || service.HasExited)
                throw new Exception("无法确认本地服务身份。");
        }
        return url;
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try
        {
            CoreWebView2Environment.GetAvailableBrowserVersionString();
            origin = await StartService();
            if (closing) return;
            if (smoke) WriteLog("Starting WebView2");
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Home, "WebView2"));
            if (closing) return;
            var init = browser.EnsureCoreWebView2Async(env);
            if (await Task.WhenAny(init, Task.Delay(25000)) != init) throw new TimeoutException("WebView2 启动超时，请检查系统运行时。");
            await init;
            if (closing) return;
            var core = browser.CoreWebView2;
            if (smoke) WriteLog("Ready WebView2");
            core.ProcessFailed += (s, failure) => {
                WriteLog("WebView2 " + failure.ProcessFailedKind + " " + failure.Reason);
                if (failure.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    failure.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    Fail(new Exception("WebView2 意外退出，请重新打开字里行间。"));
            };
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            // Keep text-editing commands available to writers without browser actions.
            core.ContextMenuRequested += (s, menu) => {
                var items = menu.MenuItems;
                for (int i = items.Count - 1; i >= 0; --i) {
                    switch (items[i].Name) {
                        case "undo": case "redo": case "cut": case "copy": case "paste":
                        case "pasteAndMatchStyle": case "selectAll": case "copyImage":
                            break;
                        default: items.RemoveAt(i); break;
                    }
                }
                menu.Handled = items.Count == 0;
            };
            new WebAssets().Attach(core, origin, session);
            core.NavigationStarting += (s, nav) => {
                if (leaving && nav.Uri == "about:blank") return;
                if (!origin.IsBaseOf(new Uri(nav.Uri))) {
                    nav.Cancel = true;
                    if (nav.IsUserInitiated) OpenLink(nav.Uri);
                }
            };
            core.NewWindowRequested += (s, request) => {
                request.Handled = true;
                if (request.IsUserInitiated && !origin.IsBaseOf(new Uri(request.Uri))) OpenLink(request.Uri);
            };
            core.NavigationCompleted += async (s, nav) => {
                if (closing) return;
                if (leaving) {
                    leaving = false;
                    if (nav.IsSuccess && core.Source == "about:blank") {
                        closing = true;
                        BeginInvoke(new Action(Close));
                    }
                    return;
                }
                if (smoke) WriteLog("Navigation " + nav.WebErrorStatus);
                if (!nav.IsSuccess && nav.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) {
                    Fail(new Exception("页面加载失败 " + nav.WebErrorStatus));
                    return;
                }
                loaded = nav.IsSuccess;
                if (!smoke || !loaded) return;
                try {
                    if (core.Settings.AreDevToolsEnabled || core.Settings.AreBrowserAcceleratorKeysEnabled)
                        throw new Exception("WebView2 开发工具或浏览器快捷键仍可用。");
                    await core.ExecuteScriptAsync(@"fetch('/api/health').then(r => {
                        window.rainHealthOK = r.ok;
                    })");
                    for (int i = 0; i < 80; ++i) {
                        if (await core.ExecuteScriptAsync(@"!!document.querySelector('#root > *') &&
                            document.title.includes('字里行间') && window.rainHealthOK && document.fonts.status === 'loaded' &&
                            getComputedStyle(document.documentElement).getPropertyValue('--canvas').trim() !== ''") == "true") {
                            WriteLog("PASS WebView2 React " + origin);
                            BeginInvoke(new Action(Close));
                            return;
                        }
                        await Task.Delay(150);
                    }
                    Fail(new Exception("工作台、样式、字体或本地接口验收失败。"));
                } catch (Exception ex) { Fail(ex); }
            };
            core.Navigate(origin.AbsoluteUri);
        }
        catch (Exception ex) { Fail(ex); }
    }

    static void OpenLink(string link)
    {
        Uri url;
        if (!Uri.TryCreate(link, UriKind.Absolute, out url) || (url.Scheme != "http" && url.Scheme != "https")) return;
        try { Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception ex) { WriteLog(ex.Message); }
    }

    void Fail(Exception error)
    {
        if (closing) return;
        closing = true;
        Report(error, smoke);
        Close();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        // Let the existing editor's beforeunload handler protect unsaved drafts.
        if (!closing && loaded && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            if (!leaving)
            {
                leaving = true;
                try { browser.CoreWebView2.Navigate("about:blank"); }
                catch (InvalidOperationException) { e.Cancel = false; closing = true; }
            }
            base.OnFormClosing(e);
            return;
        }
        closing = true;
        base.OnFormClosing(e);
    }

    void StopService()
    {
        closing = true;
        using (service)
        {
            if (!started || service.HasExited) return;
            service.EnableRaisingEvents = false;
            try { service.StandardInput.Close(); } catch (IOException) { }
            if (!service.WaitForExit(8000))
            {
                try { service.Kill(); service.WaitForExit(2000); }
                catch (InvalidOperationException) { }
            }
        }
    }
}
