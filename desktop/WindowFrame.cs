using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;

sealed partial class Desktop
{
    const int WM_NCCALCSIZE = 0x83, WM_NCHITTEST = 0x84, WM_DPICHANGED = 0x2E0;
    const int HTCAPTION = 2, HTTOP = 12, HTTOPLEFT = 13, HTTOPRIGHT = 14;
    static readonly string PlacementFile = Path.Combine(Home, "window.txt");
    readonly bool customFrame = !SystemInformation.HighContrast;
    readonly Button[] caption = new Button[3];
    int scaleDpi = 96;
    bool wasMaximized;

    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr window);

    int Px(int logical) { return (int)Math.Round(logical * scaleDpi / 96.0); }

    void ConfigureFrame()
    {
        StartPosition = FormStartPosition.Manual;
        var work = Screen.FromPoint(Cursor.Position).WorkingArea;
        Size size = new Size(work.Width * 9 / 10, work.Height * 9 / 10);
        bool maximize = !smoke;
        if (!smoke && File.Exists(PlacementFile))
        {
            try
            {
                var fields = File.ReadAllText(PlacementFile).Trim().Split(' ');
                int width, height;
                if (fields.Length == 3 && (fields[0] == "normal" || fields[0] == "max") &&
                    Int32.TryParse(fields[1], out width) && Int32.TryParse(fields[2], out height) &&
                    width >= 480 && height >= 400)
                {
                    size = new Size(Math.Min(width, work.Width), Math.Min(height, work.Height));
                    maximize = fields[0] == "max";
                }
            }
            catch (IOException ex) { WriteLog(ex.Message); }
            catch (UnauthorizedAccessException ex) { WriteLog(ex.Message); }
        }
        MinimumSize = new Size(480, 400);
        Bounds = new Rectangle(work.X + (work.Width - size.Width) / 2,
                               work.Y + (work.Height - size.Height) / 2, size.Width, size.Height);
        if (customFrame)
        {
            DoubleBuffered = true;
            ResizeRedraw = true;
            caption[0] = FrameButton("最小化", "\uE921", () => WindowState = FormWindowState.Minimized);
            caption[1] = FrameButton("最大化", "\uE922", () => WindowState = wasMaximized ?
                FormWindowState.Normal : FormWindowState.Maximized);
            caption[2] = FrameButton("关闭", "\uE8BB", Close);
            caption[2].FlatAppearance.MouseOverBackColor = Color.FromArgb(179, 70, 47);
            caption[2].FlatAppearance.MouseDownBackColor = Color.FromArgb(144, 54, 36);
            caption[2].MouseEnter += (s, e) => caption[2].ForeColor = Color.White;
            caption[2].MouseLeave += (s, e) => caption[2].ForeColor = caption[0].ForeColor;
            Controls.AddRange(caption);
        }
        if (maximize) WindowState = FormWindowState.Maximized;
        LayoutCaption();
    }

    Button FrameButton(string name, string glyph, Action action)
    {
        var button = new Button {
            FlatStyle = FlatStyle.Flat, TabStop = false, AccessibleName = name, Text = glyph,
            BackColor = BackColor, ForeColor = Color.FromArgb(61, 61, 58),
            Font = new Font("Segoe MDL2 Assets", 10f, GraphicsUnit.Point),
        };
        button.FlatAppearance.BorderSize = 0;
        button.FlatAppearance.MouseOverBackColor = Color.FromArgb(239, 233, 222);
        button.FlatAppearance.MouseDownBackColor = Color.FromArgb(232, 224, 210);
        button.Click += (s, e) => action();
        return button;
    }

    void LayoutCaption()
    {
        if (WindowState == FormWindowState.Minimized) return;
        wasMaximized = WindowState == FormWindowState.Maximized;
        if (!customFrame || caption[2] == null) return;
        int height = Px(34), buttonWidth = Px(46), inset = wasMaximized ? 0 : Px(4);
        Padding = new Padding(0, height, 0, 0);
        caption[1].Text = wasMaximized ? "\uE923" : "\uE922";
        caption[1].AccessibleName = wasMaximized ? "还原" : "最大化";
        for (int i = 0; i < caption.Length; i++)
            caption[i].SetBounds(ClientSize.Width - (3 - i) * buttonWidth, inset, buttonWidth, height - inset - 1);
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        scaleDpi = (int)GetDpiForWindow(Handle);
        LayoutCaption();
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        LayoutCaption();
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        base.OnPaint(e);
        if (!customFrame || Padding.Top == 0) return;
        using (var rule = new Pen(Color.FromArgb(230, 223, 216)))
            e.Graphics.DrawLine(rule, 0, Padding.Top - 1, ClientSize.Width, Padding.Top - 1);
        TextRenderer.DrawText(e.Graphics, NameOfApp, SystemFonts.MessageBoxFont,
            new Rectangle(0, 0, ClientSize.Width, Padding.Top - 1), Color.FromArgb(108, 106, 100),
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
    }

    protected override void WndProc(ref Message m)
    {
        if (customFrame && m.Msg == WM_NCCALCSIZE)
        {
            // Preserve Windows' resize frame and maximize insets, replacing just the caption.
            int left = Marshal.ReadInt32(m.LParam), top = Marshal.ReadInt32(m.LParam, 4);
            base.WndProc(ref m);
            int inset = IsZoomed(m.HWnd) ? Math.Max(0, Marshal.ReadInt32(m.LParam) - left) : 0;
            Marshal.WriteInt32(m.LParam, 4, top + inset);
            return;
        }
        if (customFrame && m.Msg == WM_NCHITTEST)
        {
            var point = PointToClient(new Point(unchecked((int)m.LParam.ToInt64())));
            if (ClientRectangle.Contains(point) && point.Y < Padding.Top)
            {
                int hit = HTCAPTION;
                if (!wasMaximized && point.Y < Px(5))
                    hit = point.X < Px(8) ? HTTOPLEFT : point.X >= ClientSize.Width - Px(8) ? HTTOPRIGHT : HTTOP;
                m.Result = (IntPtr)hit;
                return;
            }
        }
        base.WndProc(ref m);
        if (m.Msg == WM_DPICHANGED)
        {
            scaleDpi = (int)GetDpiForWindow(Handle);
            LayoutCaption();
        }
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        if (!smoke && loaded && Environment.ExitCode == 0)
        {
            var size = WindowState == FormWindowState.Normal ? Size : RestoreBounds.Size;
            try { File.WriteAllText(PlacementFile, (wasMaximized ? "max " : "normal ") + size.Width + " " + size.Height); }
            catch (IOException ex) { WriteLog(ex.Message); }
            catch (UnauthorizedAccessException ex) { WriteLog(ex.Message); }
        }
        base.OnFormClosed(e);
    }
}
