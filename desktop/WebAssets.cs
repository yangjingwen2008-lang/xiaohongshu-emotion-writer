using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using Microsoft.Web.WebView2.Core;

// Only this WebView sees the packaged UI. Keep its existing origin so the
// editor's localStorage and relative /api links continue working on upgrade.
sealed class WebAssets
{
    public const string SessionHeader = "X-CSYJ-Session";
    readonly Dictionary<string, byte[]> files = new Dictionary<string, byte[]>(StringComparer.Ordinal);

    public WebAssets()
    {
        using (var stream = typeof(WebAssets).Assembly.GetManifestResourceStream("Rain.Web"))
        using (var bundle = new ZipArchive(stream, ZipArchiveMode.Read))
        {
            foreach (var entry in bundle.Entries)
            {
                if (entry.Name.Length == 0) continue;
                using (var source = entry.Open())
                using (var buffer = new MemoryStream((int)entry.Length))
                {
                    source.CopyTo(buffer);
                    files.Add("/" + entry.FullName.Replace('\\', '/'), buffer.ToArray());
                }
            }
        }
        if (!files.ContainsKey("/index.html")) throw new InvalidDataException("安装包缺少工作台页面。");
    }

    static string Mime(string path)
    {
        switch (Path.GetExtension(path).ToLowerInvariant())
        {
            case ".html": return "text/html; charset=utf-8";
            case ".js": return "text/javascript; charset=utf-8";
            case ".css": return "text/css; charset=utf-8";
            case ".json": return "application/json";
            case ".woff2": return "font/woff2";
            case ".svg": return "image/svg+xml";
            case ".ico": return "image/x-icon";
            case ".png": return "image/png";
            case ".webp": return "image/webp";
            case ".md": return "text/plain; charset=utf-8";
            default: return "application/octet-stream";
        }
    }

    public void Attach(CoreWebView2 core, Uri origin, string session)
    {
        core.AddWebResourceRequestedFilter(origin.AbsoluteUri + "*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (sender, e) => {
            var url = new Uri(e.Request.Uri);
            if (!origin.IsBaseOf(url)) return;
            var path = url.AbsolutePath == "/" ? "/index.html" : url.AbsolutePath;
            if (path.StartsWith("/api/", StringComparison.Ordinal))
            {
                e.Request.Headers.SetHeader(SessionHeader, session);
                return;
            }
            byte[] body;
            if (e.Request.Method != "GET" || !files.TryGetValue(path, out body))
            {
                e.Response = core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "Cache-Control: no-store");
                return;
            }
            // WebView2 consumes the stream asynchronously after this handler returns.
            e.Response = core.Environment.CreateWebResourceResponse(new MemoryStream(body, false), 200, "OK",
                "Content-Type: " + Mime(path) + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
        };
    }
}
