using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Windows.Forms;

internal sealed class StartupAppearance
{
    public string Motion { get; set; }
    public string Wallpaper { get; set; }
    public string Accent { get; set; }
    public string Secondary { get; set; }
    public double FocusX { get; set; }
    public double FocusY { get; set; }
}

internal sealed class StartupSplash : Form
{
    private const int CanvasWidth = 620;
    private const int CanvasHeight = 352;
    private const int Overscan = 22;
    private const int MaximumWait = 10000;
    private const int FadeDuration = 220;
    private const int SpiGetClientAreaAnimation = 0x1042;
    private const int WsExTransparent = 0x20;
    private const int WsExNoActivate = 0x08000000;
    private static readonly Rectangle Canvas = new Rectangle(0, 0, CanvasWidth, CanvasHeight);
    private static readonly Color Ink = Color.FromArgb(12, 17, 28);

    private readonly StartupAppearance appearance;
    private readonly Color accent;
    private readonly Color secondary;
    private readonly Bitmap wallpaper;
    private readonly Font statusFont = new Font("Microsoft YaHei UI", 15f, FontStyle.Regular, GraphicsUnit.Pixel);
    private readonly Timer timer = new Timer { Interval = 25 };
    private readonly Stopwatch clock = new Stopwatch();
    private readonly bool animate;
    private long? fadeAt;
    private bool ready;

    internal StartupSplash(StartupAppearance appearance)
    {
        this.appearance = appearance;
        accent = ColorTranslator.FromHtml(appearance.Accent);
        secondary = ColorTranslator.FromHtml(appearance.Secondary);
        wallpaper = LoadWallpaper(appearance);
        int motionEnabled;
        animate = !SystemParametersInfo(SpiGetClientAreaAnimation, 0, out motionEnabled, 0) || motionEnabled != 0;

        Text = "Antigravity Skin 启动动画";
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        TopMost = true;
        DoubleBuffered = true;
        Opacity = animate ? 0.22 : 0.99;

        Rectangle area = Screen.FromPoint(Cursor.Position).WorkingArea;
        float scale = Math.Min(1f, Math.Min((area.Width - 32f) / CanvasWidth, (area.Height - 32f) / CanvasHeight));
        ClientSize = new Size((int)(CanvasWidth * scale), (int)(CanvasHeight * scale));
        Location = new Point(area.Left + (area.Width - Width) / 2, area.Top + (area.Height - Height) / 2);
        using (var corners = RoundedRectangle(ClientSize, 16 * scale)) Region = new Region(corners);
        timer.Tick += Advance;
    }

    [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")]
    private static extern bool SystemParametersInfo(int action, int parameter, out int value, int flags);

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get {
            var parameters = base.CreateParams;
            parameters.ExStyle |= WsExTransparent | WsExNoActivate;
            return parameters;
        }
    }

    protected override void OnShown(EventArgs args)
    {
        base.OnShown(args);
        clock.Start();
        timer.Start();
    }

    internal void Complete()
    {
        if (IsDisposed || fadeAt.HasValue) return;
        if (!animate) {
            Close();
            return;
        }
        ready = true;
        fadeAt = Math.Max(clock.ElapsedMilliseconds + 100, 550);
    }

    private void Advance(object sender, EventArgs args)
    {
        long elapsed = clock.ElapsedMilliseconds;
        if (elapsed >= MaximumWait && !fadeAt.HasValue) fadeAt = MaximumWait;
        long fading = elapsed - (fadeAt ?? MaximumWait);
        if (fadeAt.HasValue && fading >= (animate ? FadeDuration : 0)) {
            Close();
            return;
        }
        if (!animate) return;
        double opening = Math.Min(1, elapsed / 190.0);
        double closing = 1 - Math.Max(0, (double)fading / FadeDuration);
        Opacity = Math.Max(0.01, (0.22 + 0.77 * opening) * closing);
        Invalidate();
    }

    protected override void OnPaint(PaintEventArgs args)
    {
        Graphics graphics = args.Graphics;
        graphics.ScaleTransform(ClientSize.Width / (float)CanvasWidth, ClientSize.Height / (float)CanvasHeight);
        graphics.SmoothingMode = SmoothingMode.AntiAlias;
        graphics.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;

        double time = animate ? clock.Elapsed.TotalSeconds : 0;
        PaintBackground(graphics, time);
        if (animate) PaintMotion(graphics, time);
        using (var shade = new LinearGradientBrush(Canvas, Color.FromArgb(0, Ink), Ink, LinearGradientMode.Vertical)) {
            shade.InterpolationColors = new ColorBlend {
                Colors = new[] { Color.FromArgb(0, Ink), Color.FromArgb(28, Ink), Color.FromArgb(178, Ink), Color.FromArgb(224, Ink) },
                Positions = new[] { 0f, 0.62f, 0.81f, 1f },
            };
            graphics.FillRectangle(shade, Canvas);
        }

        using (var caption = new SolidBrush(Color.FromArgb(225, 231, 242))) {
            graphics.DrawString(ready ? "启动完成" : "正在启动 Antigravity…", statusFont, caption, 39, 283);
        }
        PaintProgress(graphics, time);
    }

    private void PaintBackground(Graphics graphics, double time)
    {
        using (var gradient = new LinearGradientBrush(Canvas, Ink, Color.FromArgb(65, 78, 126), 32f)) {
            graphics.FillRectangle(gradient, Canvas);
        }
        if (wallpaper != null) {
            var offset = new PointF((float)Math.Sin(time * 0.72) * 15, (float)Math.Sin(time * 0.51) * 9);
            var bounds = new RectangleF(offset.X - Overscan, offset.Y - Overscan, wallpaper.Width, wallpaper.Height);
            graphics.DrawImage(wallpaper, bounds);
        } else {
            LightBand(graphics, new RectangleF(260, 0, 360, CanvasHeight), secondary, 113, LinearGradientMode.Horizontal);
        }
    }

    private void PaintMotion(Graphics graphics, double time)
    {
        switch (appearance.Motion) {
        case "mist":
            LightBand(graphics, new RectangleF(0, 87 + (float)Math.Sin(time * 1.7) * 29, CanvasWidth, 77),
                Color.White, 110, LinearGradientMode.Vertical);
            LightBand(graphics, new RectangleF(0, 172 - (float)Math.Sin(time * 1.2) * 32, CanvasWidth, 53),
                secondary, 95, LinearGradientMode.Vertical);
            break;
        case "moonlight":
            float orbit = (float)(time * 112);
            using (var ring = new Pen(Color.FromArgb(168, accent), 1.8f)) {
                graphics.DrawArc(ring, 369, 22, 200, 200, orbit, 103);
                ring.Color = Color.FromArgb(133, Color.White);
                graphics.DrawArc(ring, 384, 37, 170, 170, 179 - orbit, 62);
            }
            PaintMotes(graphics, time, accent, 12, 15);
            break;
        case "sunlight":
            float window = 362 + (float)Math.Sin(time * 1.35) * 94;
            PaintShine(graphics, window, 113, Color.FromArgb(255, 221, 166), 123, -22);
            PaintShine(graphics, window + 88, 72, secondary, 109, -22);
            PaintMotes(graphics, time, Color.FromArgb(255, 230, 167), 18, 10);
            break;
        case "rain":
            PaintRain(graphics, time);
            break;
        case "pop":
            PaintPop(graphics, time);
            break;
        case "tide":
            PaintTide(graphics, time);
            break;
        default:
            PaintShine(graphics, 240 + (float)Math.Sin(time * 1.7) * 205, 155, accent, 108, 28);
            PaintMotes(graphics, time, secondary, 13, 10);
            break;
        }
    }

    private static void PaintShine(Graphics graphics, float left, float width, Color color, int alpha, float angle)
    {
        GraphicsState frame = graphics.Save();
        graphics.TranslateTransform(left, 0);
        graphics.RotateTransform(angle);
        LightBand(graphics, new RectangleF(0, -260, width, 840), color, alpha, LinearGradientMode.Horizontal);
        graphics.Restore(frame);
    }

    private static void LightBand(Graphics graphics, RectangleF bounds, Color color, int alpha, LinearGradientMode direction)
    {
        using (var light = new LinearGradientBrush(bounds, color, color, direction)) {
            light.InterpolationColors = new ColorBlend {
                Colors = new[] { Color.FromArgb(0, color), Color.FromArgb(alpha, color), Color.FromArgb(0, color) },
                Positions = new[] { 0f, 0.5f, 1f },
            };
            graphics.FillRectangle(light, bounds);
        }
    }

    private static void PaintMotes(Graphics graphics, double time, Color color, int count, int speed)
    {
        using (var mote = new SolidBrush(color)) {
            for (int index = 0; index < count; index++) {
                float x = 265 + index * 73 % 335 + (float)Math.Sin(time * 0.8 + index) * 11;
                float y = 253 - (float)((index * 49 + time * speed) % 240);
                float diameter = 2 + index % 4;
                mote.Color = Color.FromArgb(88 + (int)(54 * Math.Sin(time * 2.8 + index)), color);
                graphics.FillEllipse(mote, x, y, diameter, diameter);
            }
        }
    }

    private void PaintRain(Graphics graphics, double time)
    {
        using (var streak = new Pen(accent, 1.15f)) {
            for (int index = 0; index < 32; index++) {
                float y = (float)((index * 101 + time * (135 + index % 5 * 23)) % 440) - 44;
                float x = 164 + index * 137 % 526 - y * 0.23f;
                float length = 12 + index % 6 * 5;
                streak.Color = Color.FromArgb(66 + index % 5 * 20, index % 2 == 0 ? accent : secondary);
                graphics.DrawLine(streak, x, y, x - length * 0.29f, y + length);
            }
        }
    }

    private void PaintPop(Graphics graphics, double time)
    {
        using (var outline = new Pen(accent, 2.4f))
        using (var confetti = new SolidBrush(secondary)) {
            for (int index = 0; index < 11; index++) {
                float bounce = (float)Math.Sin(time * 3.5 + index * 0.87);
                float x = 302 + index * 67 % 282;
                float y = 15 + index * 57 % 220 + 18 * bounce;
                float size = 7 + index % 4 * 4 + 2 * bounce;
                outline.Color = Color.FromArgb(173, index % 2 == 0 ? accent : Color.FromArgb(254, 213, 133));
                confetti.Color = Color.FromArgb(202, index % 2 == 0 ? Color.FromArgb(143, 206, 233) : secondary);
                if (index % 3 == 0) graphics.DrawEllipse(outline, x, y, size, size);
                else graphics.FillPolygon(confetti, new[] {
                    new PointF(x, y - size / 2), new PointF(x + size, y),
                    new PointF(x, y + size / 2), new PointF(x - size / 3, y),
                });
            }
        }
    }

    private void PaintTide(Graphics graphics, double time)
    {
        using (var water = new Pen(Color.FromArgb(135, secondary), 1.5f)) {
            for (int index = 0; index < 3; index++) {
                float wave = (float)Math.Sin(time * 1.7 + index * 0.64) * 24;
                float y = 242 + index * 18;
                graphics.DrawBezier(water, 156, y, 290, y - 65 + wave, 478, y + 13 - wave, CanvasWidth, y - 56);
            }
            for (int index = 0; index < 9; index++) {
                float life = (float)((time * (26 + index % 4 * 5) + index * 46) % 262);
                float x = 355 + index * 61 % 255 + (float)Math.Sin(time * 1.9 + index) * 15;
                float diameter = 5 + index % 5 * 4;
                water.Color = Color.FromArgb(122 - (int)(life * 0.35), Color.White);
                graphics.DrawEllipse(water, x, 276 - life, diameter, diameter);
            }
        }
    }

    private void PaintProgress(Graphics graphics, double time)
    {
        var track = new Rectangle(41, 314, 538, 3);
        using (var muted = new SolidBrush(Color.FromArgb(58, Color.White))) graphics.FillRectangle(muted, track);
        var tint = Color.FromArgb((accent.R + 255) / 2, (accent.G + 255) / 2, (accent.B + 255) / 2);
        if (ready || !animate) {
            using (var fill = new SolidBrush(tint)) {
                graphics.FillRectangle(fill, track.X, track.Y, ready ? track.Width : 78, track.Height);
            }
        } else {
            const int span = 176;
            float x = track.X - span + (float)(time / 1.55 % 1) * (track.Width + span);
            GraphicsState frame = graphics.Save();
            graphics.SetClip(track);
            LightBand(graphics, new RectangleF(x, track.Y, span, track.Height), tint, 255, LinearGradientMode.Horizontal);
            graphics.Restore(frame);
        }
    }

    private static Bitmap LoadWallpaper(StartupAppearance appearance)
    {
        if (String.IsNullOrEmpty(appearance.Wallpaper)) return null;
        Bitmap frame = null;
        try {
            using (var source = Image.FromFile(appearance.Wallpaper)) {
                frame = new Bitmap(CanvasWidth + 2 * Overscan, CanvasHeight + 2 * Overscan, PixelFormat.Format32bppPArgb);
                float scale = Math.Max(frame.Width / (float)source.Width, frame.Height / (float)source.Height);
                float width = source.Width * scale;
                float height = source.Height * scale;
                using (var graphics = Graphics.FromImage(frame)) {
                    graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    graphics.DrawImage(source, (frame.Width - width) * (float)appearance.FocusX,
                        (frame.Height - height) * (float)appearance.FocusY, width, height);
                }
            }
            return frame;
        }
        catch (Exception) {
            if (frame != null) frame.Dispose();
            return null;
        }
    }

    private static GraphicsPath RoundedRectangle(Size size, float radius)
    {
        var corners = new GraphicsPath();
        float diameter = radius * 2;
        corners.AddArc(0, 0, diameter, diameter, 180, 90);
        corners.AddArc(size.Width - diameter, 0, diameter, diameter, 270, 90);
        corners.AddArc(size.Width - diameter, size.Height - diameter, diameter, diameter, 0, 90);
        corners.AddArc(0, size.Height - diameter, diameter, diameter, 90, 90);
        corners.CloseFigure();
        return corners;
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing && !IsDisposed) {
            timer.Dispose();
            statusFont.Dispose();
            if (wallpaper != null) wallpaper.Dispose();
        }
        base.Dispose(disposing);
    }
}
