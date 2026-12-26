param(
  [string]$RawDir = '',
  [Parameter(Mandatory=$true)][string]$OutDir,
  [string]$ChibiSheetA = 'chibi_sheet_a.png',
  [string]$ChibiSheetB = 'chibi_sheet_b.png',
  [string]$ChibiSheetC = '',
  [string]$ChibiParts  = 'chibi_parts.png',
  [string]$PixelSheetA = 'pixel_sheet_a.png',
  [string]$PixelSheetB = 'pixel_sheet_b.png',
  [string]$PixelSheetC = '',
  [string]$PixelParts  = 'pixel_parts.png',
  [int]$PaletteColors  = 96,
  [switch]$FixChibiTypingEye,
  [switch]$FixChibiReadingEye,
  [switch]$AnchorsOnly
)

$ErrorActionPreference = 'Stop'

$code = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class MascotV4Builder {
  // Unified logical canvas: 72 x 68 (2x -> 144 x 136 on screen)
  // Chibi uses 4x logical = 288 x 272 (crisp on 200% HiDPI)
  // Pixel uses 1x logical = 72 x 68 (rendered 2x pixelated)
  const int LOG_W = 72;
  const int LOG_H = 68;
  const int CHIBI_MULT = 4;
  const int CHIBI_W = LOG_W * CHIBI_MULT;
  const int CHIBI_H = LOG_H * CHIBI_MULT;

  static readonly string[] POSES_A = { "idle", "listening", "thinking", "typing", "working", "happy" };
  static readonly string[] POSES_B = { "shy", "sleeping", "error", "hiss", "drag", "eating" };
  static readonly string[] POSES_C = { "drawing", "compacting", "delegating", "reading", "searching", "sulk" };
  static readonly string[] BASE_POSES = {
    "idle", "listening", "thinking", "typing", "working", "happy",
    "shy", "sleeping", "error", "hiss", "drag", "eating"
  };
  static readonly HashSet<string> OPEN_EYE = new HashSet<string> {
    "idle", "listening", "thinking", "typing", "working", "error", "hiss", "drag",
    "drawing", "compacting", "delegating", "reading", "sulk"
  };
  static readonly string[] EAR_STATES = { "normal", "droop", "perk", "flat" };
  static readonly string[] TAIL_STATES = { "idle", "swish", "droop", "bristle" };

  struct RawImg {
    public int W, H;
    public byte[] RGBA;
  }

  struct Box {
    public int MinX, MinY, MaxX, MaxY, Area;
    public int W { get { return MaxX - MinX + 1; } }
    public int H { get { return MaxY - MinY + 1; } }
    public double CX { get { return (MinX + MaxX) * 0.5; } }
    public double CY { get { return (MinY + MaxY) * 0.5; } }
  }

  static RawImg LoadBitmap(string path) {
    using (var bmp = new Bitmap(path)) {
      int W = bmp.Width, H = bmp.Height;
      var data = bmp.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
      byte[] bgra = new byte[Math.Abs(data.Stride) * H];
      Marshal.Copy(data.Scan0, bgra, 0, bgra.Length);
      int stride = data.Stride;
      bmp.UnlockBits(data);
      byte[] rgba = new byte[W * H * 4];
      for (int y = 0; y < H; y++) {
        int ro = y * stride, dst = y * W * 4;
        for (int x = 0; x < W; x++) {
          rgba[dst + x * 4 + 0] = bgra[ro + x * 4 + 2];
          rgba[dst + x * 4 + 1] = bgra[ro + x * 4 + 1];
          rgba[dst + x * 4 + 2] = bgra[ro + x * 4 + 0];
          rgba[dst + x * 4 + 3] = bgra[ro + x * 4 + 3];
        }
      }
      return new RawImg { W = W, H = H, RGBA = rgba };
    }
  }

  static void SavePng(RawImg img, string path) {
    Directory.CreateDirectory(Path.GetDirectoryName(path));
    using (var bmp = new Bitmap(img.W, img.H, PixelFormat.Format32bppArgb)) {
      var data = bmp.LockBits(new Rectangle(0, 0, img.W, img.H), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
      byte[] bgra = new byte[Math.Abs(data.Stride) * img.H];
      int stride = data.Stride;
      for (int y = 0; y < img.H; y++) {
        int ro = y * stride, src = y * img.W * 4;
        for (int x = 0; x < img.W; x++) {
          bgra[ro + x * 4 + 0] = img.RGBA[src + x * 4 + 2];
          bgra[ro + x * 4 + 1] = img.RGBA[src + x * 4 + 1];
          bgra[ro + x * 4 + 2] = img.RGBA[src + x * 4 + 0];
          bgra[ro + x * 4 + 3] = img.RGBA[src + x * 4 + 3];
        }
      }
      Marshal.Copy(bgra, 0, data.Scan0, bgra.Length);
      bmp.UnlockBits(data);
      bmp.Save(path, ImageFormat.Png);
    }
  }

  static RawImg NewImg(int w, int h) {
    return new RawImg { W = w, H = h, RGBA = new byte[w * h * 4] };
  }

  static RawImg CropImg(RawImg src, int x0, int y0, int w, int h) {
    var dst = NewImg(w, h);
    for (int y = 0; y < h; y++) {
      int sy = y0 + y;
      if (sy < 0 || sy >= src.H) continue;
      for (int x = 0; x < w; x++) {
        int sx = x0 + x;
        if (sx < 0 || sx >= src.W) continue;
        int si = (sy * src.W + sx) * 4;
        int di = (y * w + x) * 4;
        dst.RGBA[di] = src.RGBA[si];
        dst.RGBA[di + 1] = src.RGBA[si + 1];
        dst.RGBA[di + 2] = src.RGBA[si + 2];
        dst.RGBA[di + 3] = src.RGBA[si + 3];
      }
    }
    return dst;
  }

  static RawImg ChromaKeySmooth(RawImg src) {
    int W = src.W, H = src.H;
    var dst = NewImg(W, H);
    Array.Copy(src.RGBA, dst.RGBA, src.RGBA.Length);

    bool[] isBg = new bool[W * H];
    var q = new Queue<int>();
    Func<int, bool> isStrongGreen = (idx) => {
      int o = idx * 4;
      int r = src.RGBA[o], g = src.RGBA[o + 1], b = src.RGBA[o + 2];
      return g > 115 && (g - Math.Max(r, b)) > 42;
    };
    Action<int> trySeed = (idx) => {
      if (!isBg[idx] && isStrongGreen(idx)) { isBg[idx] = true; q.Enqueue(idx); }
    };
    for (int x = 0; x < W; x++) { trySeed(x); trySeed((H - 1) * W + x); }
    for (int y = 0; y < H; y++) { trySeed(y * W); trySeed(y * W + (W - 1)); }
    while (q.Count > 0) {
      int cur = q.Dequeue();
      int cx = cur % W, cy = cur / W;
      if (cx > 0) trySeed(cur - 1);
      if (cx < W - 1) trySeed(cur + 1);
      if (cy > 0) trySeed(cur - W);
      if (cy < H - 1) trySeed(cur + W);
    }
    for (int i = 0; i < W * H; i++) {
      if (isBg[i]) continue;
      int o = i * 4;
      int r = src.RGBA[o], g = src.RGBA[o + 1], b = src.RGBA[o + 2];
      if (g > 155 && (g - Math.Max(r, b)) > 75) isBg[i] = true;
    }

    byte[] distBg = new byte[W * H];
    for (int i = 0; i < W * H; i++) distBg[i] = isBg[i] ? (byte)0 : (byte)255;
    for (int pass = 0; pass < 3; pass++) {
      for (int y = 1; y < H - 1; y++) {
        for (int x = 1; x < W - 1; x++) {
          int idx = y * W + x;
          if (distBg[idx] == 0) continue;
          byte m = distBg[idx];
          if (distBg[idx - 1] + 1 < m) m = (byte)(distBg[idx - 1] + 1);
          if (distBg[idx + 1] + 1 < m) m = (byte)(distBg[idx + 1] + 1);
          if (distBg[idx - W] + 1 < m) m = (byte)(distBg[idx - W] + 1);
          if (distBg[idx + W] + 1 < m) m = (byte)(distBg[idx + W] + 1);
          distBg[idx] = m;
        }
      }
    }

    for (int i = 0; i < W * H; i++) {
      int o = i * 4;
      if (isBg[i]) {
        dst.RGBA[o] = dst.RGBA[o + 1] = dst.RGBA[o + 2] = dst.RGBA[o + 3] = 0;
        continue;
      }
      int r = src.RGBA[o], g = src.RGBA[o + 1], b = src.RGBA[o + 2];
      int maxRB = Math.Max(r, b);
      int gExcess = g - maxRB;

      if (distBg[i] <= 2 && gExcess > 8) {
        double spill = gExcess / 190.0;
        double a = Math.Max(0.0, Math.Min(1.0, 1.0 - spill * 1.35));
        if (a < 0.06) {
          dst.RGBA[o] = dst.RGBA[o + 1] = dst.RGBA[o + 2] = dst.RGBA[o + 3] = 0;
        } else {
          int despillG = Math.Min(g, (r + b) / 2);
          dst.RGBA[o]     = (byte)Math.Min(255, (int)Math.Round(r / a));
          dst.RGBA[o + 1] = (byte)Math.Min(255, (int)Math.Round(despillG / a));
          dst.RGBA[o + 2] = (byte)Math.Min(255, (int)Math.Round(b / a));
          dst.RGBA[o + 3] = (byte)Math.Round(a * 255.0);
        }
      } else if (gExcess > 6) {
        dst.RGBA[o + 1] = (byte)Math.Min(g, maxRB + 2);
        dst.RGBA[o + 3] = 255;
      } else {
        dst.RGBA[o + 3] = 255;
      }
    }
    return dst;
  }

  static RawImg ChromaKeyHard(RawImg src, int minCompArea) {
    int W = src.W, H = src.H;
    var dst = NewImg(W, H);
    bool[] isBg = new bool[W * H];
    var bgQ = new Queue<int>();
    Func<int, bool> isGreenBg = (idx) => {
      int o = idx * 4;
      int r = src.RGBA[o], g = src.RGBA[o + 1], b = src.RGBA[o + 2];
      return g > 110 && (g - Math.Max(r, b)) > 38;
    };
    Action<int> seedBg = (idx) => {
      if (!isBg[idx] && isGreenBg(idx)) { isBg[idx] = true; bgQ.Enqueue(idx); }
    };
    for (int x = 0; x < W; x++) { seedBg(x); seedBg((H - 1) * W + x); }
    for (int y = 0; y < H; y++) { seedBg(y * W); seedBg(y * W + (W - 1)); }
    while (bgQ.Count > 0) {
      int cur = bgQ.Dequeue();
      int cx = cur % W, cy = cur / W;
      if (cx > 0) seedBg(cur - 1);
      if (cx < W - 1) seedBg(cur + 1);
      if (cy > 0) seedBg(cur - W);
      if (cy < H - 1) seedBg(cur + W);
    }
    // Also remove enclosed pure chroma-key green pockets (e.g. between arms/hair), preserving soft mint glass
    for (int i = 0; i < W * H; i++) {
      if (isBg[i]) continue;
      int o = i * 4;
      int r = src.RGBA[o], g = src.RGBA[o + 1], b = src.RGBA[o + 2];
      if (g > 195 && r < 95 && b < 95 && (g - Math.Max(r, b)) > 115) isBg[i] = true;
    }

    bool[] fg = new bool[W * H];
    for (int i = 0; i < W * H; i++) {
      if (isBg[i]) continue;
      int o = i * 4;
      int r = src.RGBA[o], g = src.RGBA[o + 1], b = src.RGBA[o + 2];
      int maxRB = Math.Max(r, b);
      fg[i] = true;
      bool nearBg = (i % W > 0 && isBg[i - 1]) || (i % W < W - 1 && isBg[i + 1]) || (i >= W && isBg[i - W]) || (i < (H - 1) * W && isBg[i + W]);
      int dg = (nearBg && g > maxRB + 6) ? Math.Min(g, maxRB + 2) : g;
      dst.RGBA[o] = (byte)r;
      dst.RGBA[o + 1] = (byte)dg;
      dst.RGBA[o + 2] = (byte)b;
      dst.RGBA[o + 3] = 255;
    }
    if (minCompArea > 0) {
      bool[] vis = new bool[W * H];
      var q = new Queue<int>();
      var comp = new List<int>();
      for (int i = 0; i < W * H; i++) {
        if (!fg[i] || vis[i]) continue;
        comp.Clear();
        vis[i] = true; q.Enqueue(i);
        int minY = H, maxY = 0;
        while (q.Count > 0) {
          int cur = q.Dequeue();
          comp.Add(cur);
          int cx = cur % W, cy = cur / W;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;
          if (cx > 0 && fg[cur - 1] && !vis[cur - 1]) { vis[cur - 1] = true; q.Enqueue(cur - 1); }
          if (cx < W - 1 && fg[cur + 1] && !vis[cur + 1]) { vis[cur + 1] = true; q.Enqueue(cur + 1); }
          if (cy > 0 && fg[cur - W] && !vis[cur - W]) { vis[cur - W] = true; q.Enqueue(cur - W); }
          if (cy < H - 1 && fg[cur + W] && !vis[cur + W]) { vis[cur + W] = true; q.Enqueue(cur + W); }
        }
        int bh = maxY - minY + 1;
        bool isFlatDash = (bh <= 10 && comp.Count < 350);
        if (comp.Count < minCompArea || isFlatDash) {
          foreach (int idx in comp) {
            int o = idx * 4;
            dst.RGBA[o] = dst.RGBA[o + 1] = dst.RGBA[o + 2] = dst.RGBA[o + 3] = 0;
          }
        }
      }
    }
    return dst;
  }

  static Box GetAlphaBox(RawImg img, int alphaThresh) {
    int minX = img.W, maxX = -1, minY = img.H, maxY = -1, area = 0;
    for (int y = 0; y < img.H; y++) {
      for (int x = 0; x < img.W; x++) {
        if (img.RGBA[(y * img.W + x) * 4 + 3] >= alphaThresh) {
          area++;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    return new Box { MinX = minX, MinY = minY, MaxX = maxX, MaxY = maxY, Area = area };
  }

  static List<RawImg> ExtractParts12(RawImg cleanedSheet) {
    int W = cleanedSheet.W, H = cleanedSheet.H;
    bool[] vis = new bool[W * H];
    var comps = new List<Box>();
    var q = new Queue<int>();
    for (int y = 0; y < H; y++) {
      for (int x = 0; x < W; x++) {
        int idx = y * W + x;
        if (vis[idx] || cleanedSheet.RGBA[idx * 4 + 3] < 20) continue;
        int minX = x, maxX = x, minY = y, maxY = y, area = 0;
        vis[idx] = true; q.Enqueue(idx);
        while (q.Count > 0) {
          int cur = q.Dequeue();
          int cx = cur % W, cy = cur / W;
          area++;
          if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
          int[] nx = { cx - 1, cx + 1, cx, cx };
          int[] ny = { cy, cy, cy - 1, cy + 1 };
          for (int k = 0; k < 4; k++) {
            if (nx[k] >= 0 && nx[k] < W && ny[k] >= 0 && ny[k] < H) {
              int ni = ny[k] * W + nx[k];
              if (!vis[ni] && cleanedSheet.RGBA[ni * 4 + 3] >= 20) {
                vis[ni] = true; q.Enqueue(ni);
              }
            }
          }
        }
        if (area > 1500) comps.Add(new Box { MinX = minX, MinY = minY, MaxX = maxX, MaxY = maxY, Area = area });
      }
    }
    if (comps.Count != 12) throw new Exception("Expected 12 parts, found " + comps.Count);
    comps.Sort((a, b) => a.CY.CompareTo(b.CY));
    var ordered = new List<Box>();
    for (int row = 0; row < 3; row++) {
      var g = comps.GetRange(row * 4, 4);
      g.Sort((a, b) => a.CX.CompareTo(b.CX));
      ordered.AddRange(g);
    }
    var results = new List<RawImg>();
    foreach (var b in ordered) results.Add(CropImg(cleanedSheet, b.MinX, b.MinY, b.W, b.H));
    return results;
  }

  static RawImg ResizeSmooth(RawImg src, int dstW, int dstH, double scale, double offsetX, double offsetY) {
    using (var srcBmp = new Bitmap(src.W, src.H, PixelFormat.Format32bppArgb)) {
      var sd = srcBmp.LockBits(new Rectangle(0, 0, src.W, src.H), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
      byte[] sbgra = new byte[Math.Abs(sd.Stride) * src.H];
      for (int y = 0; y < src.H; y++) {
        int ro = y * sd.Stride, so = y * src.W * 4;
        for (int x = 0; x < src.W; x++) {
          sbgra[ro + x * 4 + 0] = src.RGBA[so + x * 4 + 2];
          sbgra[ro + x * 4 + 1] = src.RGBA[so + x * 4 + 1];
          sbgra[ro + x * 4 + 2] = src.RGBA[so + x * 4 + 0];
          sbgra[ro + x * 4 + 3] = src.RGBA[so + x * 4 + 3];
        }
      }
      Marshal.Copy(sbgra, 0, sd.Scan0, sbgra.Length);
      srcBmp.UnlockBits(sd);

      using (var dstBmp = new Bitmap(dstW, dstH, PixelFormat.Format32bppArgb)) {
        using (var g = Graphics.FromImage(dstBmp)) {
          g.Clear(Color.Transparent);
          g.InterpolationMode = InterpolationMode.HighQualityBicubic;
          g.PixelOffsetMode = PixelOffsetMode.HighQuality;
          g.SmoothingMode = SmoothingMode.HighQuality;
          g.CompositingQuality = CompositingQuality.HighQuality;
          using (var attr = new ImageAttributes()) {
            attr.SetWrapMode(WrapMode.TileFlipXY);
            var destRect = new RectangleF((float)offsetX, (float)offsetY, (float)(src.W * scale), (float)(src.H * scale));
            g.DrawImage(srcBmp, new PointF[] {
              new PointF(destRect.Left, destRect.Top),
              new PointF(destRect.Right, destRect.Top),
              new PointF(destRect.Left, destRect.Bottom)
            }, new RectangleF(0, 0, src.W, src.H), GraphicsUnit.Pixel, attr);
          }
        }
        var dd = dstBmp.LockBits(new Rectangle(0, 0, dstW, dstH), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        byte[] dbgra = new byte[Math.Abs(dd.Stride) * dstH];
        Marshal.Copy(dd.Scan0, dbgra, 0, dbgra.Length);
        dstBmp.UnlockBits(dd);
        var res = NewImg(dstW, dstH);
        for (int y = 0; y < dstH; y++) {
          int ro = y * dd.Stride, doff = y * dstW * 4;
          for (int x = 0; x < dstW; x++) {
            res.RGBA[doff + x * 4 + 0] = dbgra[ro + x * 4 + 2];
            res.RGBA[doff + x * 4 + 1] = dbgra[ro + x * 4 + 1];
            res.RGBA[doff + x * 4 + 2] = dbgra[ro + x * 4 + 0];
            res.RGBA[doff + x * 4 + 3] = dbgra[ro + x * 4 + 3];
          }
        }
        return res;
      }
    }
  }

  static RawImg ResamplePixelGrid(RawImg src, int dstW, int dstH, double scale, double offsetX, double offsetY) {
    var dst = NewImg(dstW, dstH);
    double invScale = 1.0 / scale;

    for (int ly = 0; ly < dstH; ly++) {
      double syCenter = (ly + 0.5 - offsetY) * invScale;
      double syHalf = invScale * 0.36;
      int sy0 = Math.Max(0, (int)Math.Floor(syCenter - syHalf));
      int sy1 = Math.Min(src.H - 1, (int)Math.Ceiling(syCenter + syHalf));
      if (sy0 > sy1) continue;

      for (int lx = 0; lx < dstW; lx++) {
        double sxCenter = (lx + 0.5 - offsetX) * invScale;
        double sxHalf = invScale * 0.36;
        int sx0 = Math.Max(0, (int)Math.Floor(sxCenter - sxHalf));
        int sx1 = Math.Min(src.W - 1, (int)Math.Ceiling(sxCenter + sxHalf));
        if (sx0 > sx1) continue;

        int total = 0, opaque = 0;
        var samples = new List<int[]>();
        int darkCnt = 0, rDark = 0, gDark = 0, bDark = 0;
        int vividCnt = 0, rViv = 0, gViv = 0, bViv = 0;
        int whiteCnt = 0, rW = 0, gW = 0, bW = 0;

        for (int sy = sy0; sy <= sy1; sy++) {
          for (int sx = sx0; sx <= sx1; sx++) {
            total++;
            int si = (sy * src.W + sx) * 4;
            if (src.RGBA[si + 3] < 128) continue;
            opaque++;
            int r = src.RGBA[si], g = src.RGBA[si + 1], b = src.RGBA[si + 2];
            samples.Add(new int[] { r, g, b });
            int lum = (r * 30 + g * 59 + b * 11) / 100;
            if (lum < 72) {
              darkCnt++; rDark += r; gDark += g; bDark += b;
            }
            bool isPink = (r > 175 && b > 105 && r - g > 60);
            bool isGold = (r > 185 && g > 110 && b < 110 && r - b > 85);
            if (isPink || isGold) {
              vividCnt++; rViv += r; gViv += g; bViv += b;
            }
            if (r > 236 && g > 234 && b > 232) {
              whiteCnt++; rW += r; gW += g; bW += b;
            }
          }
        }

        if (total == 0 || opaque * 100 < total * 46) continue;

        int outR, outG, outB;
        if (darkCnt * 100 >= opaque * 38) {
          outR = rDark / darkCnt; outG = gDark / darkCnt; outB = bDark / darkCnt;
        } else if (vividCnt * 100 >= opaque * 35) {
          outR = rViv / vividCnt; outG = gViv / vividCnt; outB = bViv / vividCnt;
        } else if (whiteCnt * 100 >= opaque * 45) {
          outR = rW / whiteCnt; outG = gW / whiteCnt; outB = bW / whiteCnt;
        } else {
          int bestIdx = 0, bestScore = int.MaxValue;
          for (int i = 0; i < samples.Count; i++) {
            int s = 0;
            int[] a = samples[i];
            for (int j = 0; j < samples.Count; j++) {
              int[] bb = samples[j];
              int dr = a[0] - bb[0], dg = a[1] - bb[1], db = a[2] - bb[2];
              int d = dr * dr + dg * dg + db * db;
              s += (d > 4000) ? 4000 : d;
            }
            if (s < bestScore) { bestScore = s; bestIdx = i; }
          }
          int[] m = samples[bestIdx];
          int sr = 0, sg = 0, sb = 0, cn = 0;
          for (int j = 0; j < samples.Count; j++) {
            int[] bb = samples[j];
            if (Math.Abs(bb[0]-m[0]) + Math.Abs(bb[1]-m[1]) + Math.Abs(bb[2]-m[2]) <= 48) {
              sr += bb[0]; sg += bb[1]; sb += bb[2]; cn++;
            }
          }
          outR = sr / cn; outG = sg / cn; outB = sb / cn;
        }

        if (outG > Math.Max(outR, outB) + 4) outG = Math.Max(outR, outB);
        int di = (ly * dstW + lx) * 4;
        dst.RGBA[di] = (byte)outR;
        dst.RGBA[di + 1] = (byte)outG;
        dst.RGBA[di + 2] = (byte)outB;
        dst.RGBA[di + 3] = 255;
      }
    }

    var clean = NewImg(dstW, dstH);
    Array.Copy(dst.RGBA, clean.RGBA, dst.RGBA.Length);
    for (int y = 0; y < dstH; y++) {
      for (int x = 0; x < dstW; x++) {
        int di = (y * dstW + x) * 4;
        if (dst.RGBA[di + 3] == 0) continue;
        int nb = 0;
        if (x > 0 && dst.RGBA[di - 4 + 3] > 0) nb++;
        if (x < dstW - 1 && dst.RGBA[di + 4 + 3] > 0) nb++;
        if (y > 0 && dst.RGBA[di - dstW * 4 + 3] > 0) nb++;
        if (y < dstH - 1 && dst.RGBA[di + dstW * 4 + 3] > 0) nb++;
        if (nb == 0) {
          clean.RGBA[di] = clean.RGBA[di + 1] = clean.RGBA[di + 2] = clean.RGBA[di + 3] = 0;
        }
      }
    }
    return clean;
  }

  static void FixChibiTypingLeftEye(RawImg img) {
    for (int y = 104; y < 174; y++) {
      for (int x = 76; x < 144; x++) {
        int o = (y * img.W + x) * 4;
        if (img.RGBA[o + 3] < 128) continue;
        int r = img.RGBA[o], g = img.RGBA[o + 1], b = img.RGBA[o + 2];
        int maxC = Math.Max(r, Math.Max(g, b));
        int minC = Math.Min(r, Math.Min(g, b));
        int sat = maxC - minC;
        bool isGoldIris = (r > 120 && g > 65 && b < 155 && (r - b) > 48 && sat > 45 && g >= b + 15);
        bool isDarkAmber = (r > 70 && r < 145 && g > 38 && g < 95 && b < 68 && (r - b) > 32);
        if (isGoldIris || isDarkAmber) {
          double lum = (0.35 * r + 0.55 * g + 0.10 * b) / 255.0;
          double s = Math.Min(1.0, sat / 160.0);
          img.RGBA[o]     = (byte)Math.Min(255, (int)Math.Round(70 + lum * 205));
          img.RGBA[o + 1] = (byte)Math.Max(14, Math.Min(235, (int)Math.Round(lum * lum * 215 * (1.0 - 0.55 * s) + 12)));
          img.RGBA[o + 2] = (byte)Math.Min(255, (int)Math.Round(55 + lum * 175 + s * 25));
        }
      }
    }
  }

  static bool IsSkinColor(byte r, byte g, byte b) {
    return r > 224 && g > 190 && g < 242 && b > 170 && b < 228 && r >= g && g >= b - 4 && (r - b) < 64 && (r - g) < 42;
  }

  struct EyePair {
    public bool Found;
    public int LCX, LCY, LRX, LRY;
    public int RCX, RCY, RRX, RRY;
    public byte SkinR, SkinG, SkinB;
  }

  static EyePair DetectEyes(RawImg img, bool isChibi, string pose) {
    int W = img.W, H = img.H;
    int m = isChibi ? CHIBI_MULT : 1;

    int searchY0 = (int)(H * 0.22);
    int searchY1 = (pose == "drag") ? (int)(H * 0.54) : (int)(H * 0.72);
    int searchX0 = (int)(W * 0.22);
    int searchX1 = (int)(W * 0.78);

    long sX = 0, sY = 0, sR = 0, sG = 0, sB = 0, sCnt = 0;
    for (int y = searchY0; y < searchY1; y++) {
      for (int x = searchX0; x < searchX1; x++) {
        int o = (y * W + x) * 4;
        if (img.RGBA[o + 3] < 200) continue;
        byte r = img.RGBA[o], g = img.RGBA[o + 1], b = img.RGBA[o + 2];
        if (IsSkinColor(r, g, b)) {
          sX += x; sY += y; sR += r; sG += g; sB += b; sCnt++;
        }
      }
    }

    var ep = new EyePair();
    if (sCnt < (isChibi ? 200 : 12)) return ep;
    int faceCX = (int)(sX / sCnt);
    int faceCY = (int)(sY / sCnt);
    ep.SkinR = (byte)(sR / sCnt);
    ep.SkinG = (byte)(sG / sCnt);
    ep.SkinB = (byte)(sB / sCnt);

    int eyeBandY0 = Math.Max(0, faceCY - (pose == "drag" ? 8 : 9) * m);
    int eyeBandY1 = Math.Min(H - 1, faceCY + 5 * m);
    int lxMin = Math.Max(0, faceCX - (pose == "drag" ? 11 : 13) * m);
    int lxMax = Math.Min(W - 1, faceCX - 1 * m);
    int rxMin = Math.Max(0, faceCX + 1 * m);
    int rxMax = Math.Min(W - 1, faceCX + (pose == "drag" ? 11 : 13) * m);

    double pSumX = 0, pSumY = 0, pW = 0;
    double gSumX = 0, gSumY = 0, gW = 0;

    for (int y = eyeBandY0; y <= eyeBandY1; y++) {
      for (int x = lxMin; x <= lxMax; x++) {
        int o = (y * W + x) * 4;
        if (img.RGBA[o + 3] < 200) continue;
        int r = img.RGBA[o], g = img.RGBA[o + 1], b = img.RGBA[o + 2];
        if (r > 135 && r >= b - 8 && (r - g) > 52 && g < 150) {
          double w = (r - g) * (r > b ? 1.6 : 0.8);
          pSumX += x * w; pSumY += y * w; pW += w;
        }
      }
      for (int x = rxMin; x <= rxMax; x++) {
        int o = (y * W + x) * 4;
        if (img.RGBA[o + 3] < 200) continue;
        int r = img.RGBA[o], g = img.RGBA[o + 1], b = img.RGBA[o + 2];
        if (r > 145 && g > 80 && b < 130 && (r - b) > 65 && (g - b) > 22) {
          double w = (r - b);
          gSumX += x * w; gSumY += y * w; gW += w;
        }
      }
    }

    if (pW < (isChibi ? 800 : 120) || gW < (isChibi ? 800 : 120)) return ep;

    ep.LCX = (int)Math.Round(pSumX / pW);
    ep.LCY = (int)Math.Round(pSumY / pW);
    ep.RCX = (int)Math.Round(gSumX / gW);
    ep.RCY = (int)Math.Round(gSumY / gW);

    if (pose == "drag") {
      ep.LRX = ep.RRX = isChibi ? 11 : 3;
      ep.LRY = ep.RRY = isChibi ? 11 : 3;
    } else {
      ep.LRX = ep.RRX = isChibi ? 16 : 3;
      ep.LRY = ep.RRY = isChibi ? 15 : 3;
    }
    ep.Found = true;
    return ep;
  }

  static bool IsHairPixel(byte r, byte g, byte b) {
    return (b > r + 4 && b > g + 14 && b > 105);
  }

  static RawImg MakeChibiEyeVariant(RawImg baseImg, EyePair ep, string mode) {
    var outImg = NewImg(baseImg.W, baseImg.H);
    Array.Copy(baseImg.RGBA, outImg.RGBA, baseImg.RGBA.Length);
    if (!ep.Found) return outImg;

    int[][] eyes = {
      new int[] { ep.LCX, ep.LCY, ep.LRX, ep.LRY },
      new int[] { ep.RCX, ep.RCY, ep.RRX, ep.RRY }
    };

    if (mode == "lookL" || mode == "lookR") {
      int shift = (mode == "lookL") ? -5 : 5;
      foreach (var e in eyes) {
        int cx = e[0], cy = e[1], rx = e[2], ry = e[3];
        int x0 = Math.Max(0, cx - rx), x1 = Math.Min(baseImg.W - 1, cx + rx);
        int y0 = Math.Max(0, cy - ry), y1 = Math.Min(baseImg.H - 1, cy + ry);
        int ew = x1 - x0 + 1, eh = y1 - y0 + 1;
        bool[,] interior = new bool[ew, eh];
        bool[,] iris = new bool[ew, eh];

        for (int y = y0; y <= y1; y++) {
          for (int x = x0; x <= x1; x++) {
            double nx = (x - cx) / (double)(rx + 0.5);
            double ny = (y - cy) / (double)(ry + 0.5);
            if (nx * nx + ny * ny > 1.0) continue;
            int o = (y * baseImg.W + x) * 4;
            byte r = baseImg.RGBA[o], g = baseImg.RGBA[o + 1], b = baseImg.RGBA[o + 2];
            if (IsHairPixel(r, g, b) || IsSkinColor(r, g, b)) continue;
            bool isUpperLash = (ny < -0.45 && r < 105 && g < 85 && b < 110);
            if (isUpperLash) continue;
            interior[x - x0, y - y0] = true;
            bool isSclera = (r > 234 && g > 224 && b > 224 && Math.Abs(r - b) < 22);
            if (!isSclera) iris[x - x0, y - y0] = true;
          }
        }
        for (int y = y0; y <= y1; y++) {
          for (int x = x0; x <= x1; x++) {
            if (!iris[x - x0, y - y0]) continue;
            int o = (y * outImg.W + x) * 4;
            outImg.RGBA[o] = 253; outImg.RGBA[o + 1] = 247; outImg.RGBA[o + 2] = 249;
          }
        }
        for (int y = y0; y <= y1; y++) {
          for (int x = x0; x <= x1; x++) {
            if (!iris[x - x0, y - y0]) continue;
            int tx = x + shift;
            if (tx < x0 || tx > x1) continue;
            if (!interior[tx - x0, y - y0]) continue;
            int so = (y * baseImg.W + x) * 4;
            int to = (y * outImg.W + tx) * 4;
            outImg.RGBA[to]     = baseImg.RGBA[so];
            outImg.RGBA[to + 1] = baseImg.RGBA[so + 1];
            outImg.RGBA[to + 2] = baseImg.RGBA[so + 2];
          }
        }
      }
      return outImg;
    }

    bool isFull = (mode == "blink");
    foreach (var e in eyes) {
      int cx = e[0], cy = e[1], rx = e[2], ry = e[3];
      int x0 = Math.Max(0, cx - rx - 3), x1 = Math.Min(baseImg.W - 1, cx + rx + 3);
      int y0 = Math.Max(0, cy - ry - 3), y1 = Math.Min(baseImg.H - 1, cy + ry + 3);
      double lidY = isFull ? (cy + ry * 0.24) : (cy - ry * 0.08);

      for (int y = y0; y <= y1; y++) {
        for (int x = x0; x <= x1; x++) {
          int o = (y * baseImg.W + x) * 4;
          if (baseImg.RGBA[o + 3] < 128) continue;
          byte r = baseImg.RGBA[o], g = baseImg.RGBA[o + 1], b = baseImg.RGBA[o + 2];
          if (IsHairPixel(r, g, b)) continue;

          double nx = (x - cx) / (double)(rx + 2.0);
          double ny = (y - cy) / (double)(ry + 2.0);
          double ell = nx * nx + ny * ny;
          if (ell > 1.05) continue;

          double arc = isFull ? (-3.0 * (1.0 - nx * nx)) : (-2.0 * (1.0 - nx * nx));
          double curveY = lidY + arc;
          if (!isFull && y > curveY + 1.5) continue;

          double edgeFade = (ell > 0.78) ? Math.Max(0.0, Math.Min(1.0, (1.05 - ell) / 0.27)) : 1.0;
          double cornerTaper = Math.Max(0.0, 1.0 - Math.Pow(Math.Abs(nx) / 0.88, 3.0));
          double distLid = Math.Abs(y - curveY);
          double lashHalfThick = 2.0 * cornerTaper;

          if (cornerTaper > 0.08 && distLid <= lashHalfThick + 0.8) {
            double k = Math.Max(0.0, Math.Min(1.0, (lashHalfThick + 0.8 - distLid) / 1.3)) * cornerTaper;
            double sr = r * (1 - edgeFade) + ep.SkinR * edgeFade;
            double sg = g * (1 - edgeFade) + ep.SkinG * edgeFade;
            double sb = b * (1 - edgeFade) + ep.SkinB * edgeFade;
            outImg.RGBA[o]     = (byte)Math.Round(sr * (1 - k) + 62 * k);
            outImg.RGBA[o + 1] = (byte)Math.Round(sg * (1 - k) + 40 * k);
            outImg.RGBA[o + 2] = (byte)Math.Round(sb * (1 - k) + 68 * k);
          } else if (isFull || y < curveY) {
            if (!IsSkinColor(r, g, b) || ell < 0.75) {
              double shade = (y < curveY && curveY - y < 4.0) ? 0.965 : 1.0;
              double tr = Math.Min(255, ep.SkinR * shade);
              double tg = Math.Min(255, ep.SkinG * shade);
              double tb = Math.Min(255, ep.SkinB * shade);
              outImg.RGBA[o]     = (byte)Math.Round(r * (1 - edgeFade) + tr * edgeFade);
              outImg.RGBA[o + 1] = (byte)Math.Round(g * (1 - edgeFade) + tg * edgeFade);
              outImg.RGBA[o + 2] = (byte)Math.Round(b * (1 - edgeFade) + tb * edgeFade);
            }
          }
        }
      }
    }
    return outImg;
  }

  static RawImg MakePixelEyeVariant(RawImg baseImg, EyePair ep, string mode) {
    var outImg = NewImg(baseImg.W, baseImg.H);
    Array.Copy(baseImg.RGBA, outImg.RGBA, baseImg.RGBA.Length);
    if (!ep.Found) return outImg;

    int[][] eyes = {
      new int[] { ep.LCX, ep.LCY, ep.LRX, ep.LRY },
      new int[] { ep.RCX, ep.RCY, ep.RRX, ep.RRY }
    };

    if (mode == "lookL" || mode == "lookR") {
      int shift = (mode == "lookL") ? -1 : 1;
      foreach (var e in eyes) {
        int cx = e[0], cy = e[1], rx = e[2], ry = e[3];
        int x0 = Math.Max(0, cx - rx), x1 = Math.Min(baseImg.W - 1, cx + rx);
        int y0 = Math.Max(0, cy - ry), y1 = Math.Min(baseImg.H - 1, cy + ry);
        int ew = x1 - x0 + 1, eh = y1 - y0 + 1;
        bool[,] isEye = new bool[ew, eh];
        bool[,] isIris = new bool[ew, eh];

        for (int y = y0; y <= y1; y++) {
          for (int x = x0; x <= x1; x++) {
            int o = (y * baseImg.W + x) * 4;
            byte r = baseImg.RGBA[o], g = baseImg.RGBA[o + 1], b = baseImg.RGBA[o + 2];
            if (IsHairPixel(r, g, b) || IsSkinColor(r, g, b)) continue;
            if (y == y0 && r < 110 && g < 85 && b < 115) continue;
            isEye[x - x0, y - y0] = true;
            bool isWhite = (r > 230 && g > 224 && b > 224 && Math.Abs(r - b) < 20);
            if (!isWhite) isIris[x - x0, y - y0] = true;
          }
        }
        for (int y = y0; y <= y1; y++) {
          for (int x = x0; x <= x1; x++) {
            if (!isIris[x - x0, y - y0]) continue;
            int o = (y * outImg.W + x) * 4;
            outImg.RGBA[o] = 252; outImg.RGBA[o + 1] = 246; outImg.RGBA[o + 2] = 248;
          }
        }
        for (int y = y0; y <= y1; y++) {
          for (int x = x0; x <= x1; x++) {
            if (!isIris[x - x0, y - y0]) continue;
            int tx = x + shift;
            if (tx < x0 || tx > x1) continue;
            if (!isEye[tx - x0, y - y0]) continue;
            int so = (y * baseImg.W + x) * 4;
            int to = (y * outImg.W + tx) * 4;
            outImg.RGBA[to]     = baseImg.RGBA[so];
            outImg.RGBA[to + 1] = baseImg.RGBA[so + 1];
            outImg.RGBA[to + 2] = baseImg.RGBA[so + 2];
          }
        }
      }
      return outImg;
    }

    bool isFull = (mode == "blink");
    foreach (var e in eyes) {
      int cx = e[0], cy = e[1], rx = e[2], ry = e[3];
      int x0 = Math.Max(0, cx - rx), x1 = Math.Min(baseImg.W - 1, cx + rx);
      int y0 = Math.Max(0, cy - ry), y1 = Math.Min(baseImg.H - 1, cy + ry);
      int lidY = isFull ? (cy + 1) : cy;
      int coverEndY = isFull ? y1 : lidY;

      for (int y = y0; y <= coverEndY; y++) {
        for (int x = x0; x <= x1; x++) {
          int o = (y * outImg.W + x) * 4;
          if (outImg.RGBA[o + 3] == 0) continue;
          byte r = baseImg.RGBA[o], g = baseImg.RGBA[o + 1], b = baseImg.RGBA[o + 2];
          if (IsHairPixel(r, g, b)) continue;
          outImg.RGBA[o] = ep.SkinR;
          outImg.RGBA[o + 1] = ep.SkinG;
          outImg.RGBA[o + 2] = ep.SkinB;
        }
      }
      int lx0 = Math.Max(0, cx - 2), lx1 = Math.Min(outImg.W - 1, cx + 2);
      for (int x = lx0; x <= lx1; x++) {
        int ly = lidY;
        if (isFull && (x == lx0 || x == lx1)) ly = lidY - 1;
        if (ly < 0 || ly >= outImg.H) continue;
        int o = (ly * outImg.W + x) * 4;
        if (outImg.RGBA[o + 3] == 0) continue;
        byte r = baseImg.RGBA[o], g = baseImg.RGBA[o + 1], b = baseImg.RGBA[o + 2];
        if (IsHairPixel(r, g, b)) continue;
        outImg.RGBA[o] = 56; outImg.RGBA[o + 1] = 38; outImg.RGBA[o + 2] = 68;
      }
    }
    return outImg;
  }

  static void Blit(RawImg dst, RawImg src, int dx, int dy) {
    for (int y = 0; y < src.H; y++) {
      int ty = dy + y;
      if (ty < 0 || ty >= dst.H) continue;
      for (int x = 0; x < src.W; x++) {
        int tx = dx + x;
        if (tx < 0 || tx >= dst.W) continue;
        int si = (y * src.W + x) * 4;
        int sa = src.RGBA[si + 3];
        if (sa == 0) continue;
        int di = (ty * dst.W + tx) * 4;
        if (sa == 255 || dst.RGBA[di + 3] == 0) {
          dst.RGBA[di] = src.RGBA[si];
          dst.RGBA[di + 1] = src.RGBA[si + 1];
          dst.RGBA[di + 2] = src.RGBA[si + 2];
          dst.RGBA[di + 3] = (byte)sa;
        } else {
          double a = sa / 255.0;
          double da = dst.RGBA[di + 3] / 255.0;
          double outA = a + da * (1.0 - a);
          dst.RGBA[di]     = (byte)Math.Round((src.RGBA[si] * a + dst.RGBA[di] * da * (1 - a)) / outA);
          dst.RGBA[di + 1] = (byte)Math.Round((src.RGBA[si + 1] * a + dst.RGBA[di + 1] * da * (1 - a)) / outA);
          dst.RGBA[di + 2] = (byte)Math.Round((src.RGBA[si + 2] * a + dst.RGBA[di + 2] * da * (1 - a)) / outA);
          dst.RGBA[di + 3] = (byte)Math.Round(outA * 255.0);
        }
      }
    }
  }

  static RawImg ScaleNearest(RawImg src, int mult) {
    var dst = NewImg(src.W * mult, src.H * mult);
    for (int y = 0; y < src.H; y++) {
      for (int x = 0; x < src.W; x++) {
        int si = (y * src.W + x) * 4;
        for (int dy = 0; dy < mult; dy++) {
          for (int dx = 0; dx < mult; dx++) {
            int di = ((y * mult + dy) * dst.W + (x * mult + dx)) * 4;
            dst.RGBA[di] = src.RGBA[si];
            dst.RGBA[di + 1] = src.RGBA[si + 1];
            dst.RGBA[di + 2] = src.RGBA[si + 2];
            dst.RGBA[di + 3] = src.RGBA[si + 3];
          }
        }
      }
    }
    return dst;
  }

  struct PoseAnchors {
    public int EarLX, EarLY;
    public int EarRX, EarRY;
    public int TailX, TailY;
    public string DefaultEar;
    public string DefaultTail;
  }

  static PoseAnchors ComputeFineAnchor(string pose, RawImg body, int mult) {
    int W = body.W, H = body.H;

    // 1) Face skin centroid
    long sx = 0, sc = 0;
    int y0 = (int)(H * 0.20);
    int y1 = (pose == "drag") ? (int)(H * 0.56) : (int)(H * 0.72);
    int x0 = (int)(W * 0.18);
    int x1 = (int)(W * 0.82);
    for (int y = y0; y < y1; y++) {
      for (int x = x0; x < x1; x++) {
        int o = (y * W + x) * 4;
        if (body.RGBA[o + 3] < 200) continue;
        byte r = body.RGBA[o], g = body.RGBA[o + 1], b = body.RGBA[o + 2];
        if (r > 220 && g > 185 && g < 245 && b > 165 && b < 232 && r >= g && (r - b) < 68 && (r - g) < 45) {
          sx += x; sc++;
        }
      }
    }
    double faceCX = (sc > 0) ? ((double)sx / sc) / mult : 34.0;

    // 2) True head crown (first contiguous opaque run near faceCX with width >= 14 lpx)
    int crownY = 18;
    double crownCX = faceCX;
    int cxPx = Math.Max(0, Math.Min(W - 1, (int)Math.Round(faceCX * mult)));
    int halfMult = mult / 2;
    for (int ly = 0; ly < LOG_H; ly++) {
      int py = Math.Min(H - 1, ly * mult + halfMult);
      int seedX = -1;
      for (int dd = 0; dd <= 4 * mult; dd++) {
        if (cxPx + dd < W && body.RGBA[(py * W + (cxPx + dd)) * 4 + 3] > 128) { seedX = cxPx + dd; break; }
        if (cxPx - dd >= 0 && body.RGBA[(py * W + (cxPx - dd)) * 4 + 3] > 128) { seedX = cxPx - dd; break; }
      }
      if (seedX < 0) continue;
      int lx = seedX; while (lx > 0 && body.RGBA[(py * W + (lx - 1)) * 4 + 3] > 128) lx--;
      int rx = seedX; while (rx < W - 1 && body.RGBA[(py * W + (rx + 1)) * 4 + 3] > 128) rx++;
      if ((rx - lx + 1) / (double)mult >= 14.0) {
        crownY = ly;
        int ly2 = Math.Min(LOG_H - 1, ly + 2);
        int py2 = Math.Min(H - 1, ly2 * mult + halfMult);
        int seed2 = seedX;
        if (body.RGBA[(py2 * W + seed2) * 4 + 3] <= 128) {
          seed2 = -1;
          for (int dd = 0; dd <= 4 * mult; dd++) {
            if (cxPx + dd < W && body.RGBA[(py2 * W + (cxPx + dd)) * 4 + 3] > 128) { seed2 = cxPx + dd; break; }
            if (cxPx - dd >= 0 && body.RGBA[(py2 * W + (cxPx - dd)) * 4 + 3] > 128) { seed2 = cxPx - dd; break; }
          }
        }
        if (seed2 >= 0) {
          int lx2 = seed2; while (lx2 > 0 && body.RGBA[(py2 * W + (lx2 - 1)) * 4 + 3] > 128) lx2--;
          int rx2 = seed2; while (rx2 < W - 1 && body.RGBA[(py2 * W + (rx2 + 1)) * 4 + 3] > 128) rx2++;
          if ((rx2 - lx2 + 1) / (double)mult <= 28.0) {
            crownCX = (lx2 + rx2) / 2.0 / mult;
          }
        }
        break;
      }
    }

    // 3) Per-pose center / width tuning
    double dx = (pose == "drag") ? 7.5 : 10.0;
    if (mult == 1) {
      if (pose == "drag") { crownCX = 34.0; dx = 8.0; }
    }

    var a = new PoseAnchors();
    a.EarLX = (int)Math.Round(crownCX - dx);
    a.EarRX = (int)Math.Round(crownCX + dx);

    // 4) Exact scalp surface height (3 consecutive opaque logical rows to skip ahoge/stray pixels)
    Func<int, int> findSurf = (targetLX) => {
      int startLY = Math.Max(0, crownY - 1);
      int endLY = Math.Min(LOG_H - 3, crownY + 14);
      int px = Math.Max(0, Math.Min(W - 1, targetLX * mult + halfMult));
      for (int ly = startLY; ly <= endLY; ly++) {
        bool ok = true;
        for (int k = 0; k < 3; k++) {
          int py = Math.Min(H - 1, (ly + k) * mult + halfMult);
          if (body.RGBA[(py * W + px) * 4 + 3] <= 128) { ok = false; break; }
        }
        if (ok) return ly;
      }
      return crownY + 4;
    };

    int surfL = Math.Max(crownY, Math.Min(crownY + 8, findSurf(a.EarLX)));
    int surfR = Math.Max(crownY, Math.Min(crownY + 8, findSurf(a.EarRX)));
    bool isTilted = (pose == "listening" || pose == "thinking" || pose == "sleeping" || pose == "drag");
    if (!isTilted) {
      int symSurf = (int)Math.Round((surfL + surfR) * 0.5);
      surfL = symSurf;
      surfR = symSurf;
    }

    int embedY = (mult == 1) ? 5 : 5;
    a.EarLY = surfL + embedY;
    a.EarRY = surfR + embedY;

    // 4b) Per-pose 1-2px visual alignment polish for tilted/full-body poses
    if (mult == 1) {
      if (pose == "listening") { a.EarLY += 1; a.EarRY += 1; }
      else if (pose == "sleeping") { a.EarLX -= 1; a.EarLY += 2; a.EarRX -= 1; a.EarRY += 2; }
      else if (pose == "drag") { a.EarLX -= 1; a.EarLY += 2; a.EarRX -= 1; a.EarRY += 3; }
    } else {
      if (pose == "listening") { a.EarLY += 1; a.EarRX += 1; a.EarRY += 2; }
      else if (pose == "sleeping") { a.EarLX -= 1; a.EarLY += 2; a.EarRX -= 1; a.EarRY += 2; }
      else if (pose == "drag") { a.EarLX += 1; a.EarLY += 1; a.EarRX -= 1; a.EarRY += 2; }
    }

    // 5) Tail anchor relative to crownCX
    int tailBaseX = (int)Math.Round(crownCX);
    a.TailX = tailBaseX + 20;
    a.TailY = LOG_H - 7;
    if (pose == "typing" || pose == "compacting") {
      a.TailX = tailBaseX + 19;
    } else if (pose == "sulk") {
      a.TailX = tailBaseX + 19;
      a.TailY = LOG_H - 8;
    } else if (pose == "shy") {
      a.TailX = tailBaseX + 18;
      a.TailY = LOG_H - 10;
    } else if (pose == "sleeping") {
      a.TailX = tailBaseX + 20;
      a.TailY = LOG_H - 10;
    } else if (pose == "drag") {
      a.TailX = tailBaseX + 11;
      a.TailY = LOG_H - 22;
    }

    a.DefaultEar = (pose == "shy" || pose == "sleeping" || pose == "drag" || pose == "sulk") ? "droop"
                 : (pose == "hiss" || pose == "error") ? "flat"
                 : (pose == "listening" || pose == "happy" || pose == "delegating" || pose == "compacting") ? "perk" : "normal";
    a.DefaultTail = (pose == "shy" || pose == "sleeping" || pose == "drag" || pose == "sulk") ? "droop"
                  : (pose == "hiss" || pose == "error") ? "bristle"
                  : (pose == "happy" || pose == "eating" || pose == "drawing" || pose == "delegating") ? "swish" : "idle";
    return a;
  }

  static void QuantizeSharedPalette(List<RawImg> imgs, int maxColors) {
    if (maxColors <= 0) return;
    var hist = new Dictionary<int, int>();
    foreach (var img in imgs) {
      for (int i = 0; i < img.RGBA.Length; i += 4) {
        if (img.RGBA[i + 3] < 128) continue;
        int key = (img.RGBA[i] << 16) | (img.RGBA[i + 1] << 8) | img.RGBA[i + 2];
        int c;
        hist[key] = hist.TryGetValue(key, out c) ? c + 1 : 1;
      }
    }
    var entries = new List<int[]>();
    foreach (var kv in hist) {
      int r = (kv.Key >> 16) & 255, g = (kv.Key >> 8) & 255, b = kv.Key & 255;
      int w = kv.Value;
      bool vivid = (r > 165 && b > 95 && r - g > 55) || (r > 175 && g > 100 && b < 115 && r - b > 75);
      if (vivid) w *= 6;
      entries.Add(new[] { r, g, b, w });
    }
    var boxes = new List<List<int[]>> { entries };
    while (boxes.Count < maxColors) {
      int bestIdx = -1; double bestScore = -1; int bestAxis = 0;
      for (int i = 0; i < boxes.Count; i++) {
        var bx = boxes[i];
        if (bx.Count <= 1) continue;
        int minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
        long totalW = 0;
        foreach (var e in bx) {
          if (e[0] < minR) minR = e[0]; if (e[0] > maxR) maxR = e[0];
          if (e[1] < minG) minG = e[1]; if (e[1] > maxG) maxG = e[1];
          if (e[2] < minB) minB = e[2]; if (e[2] > maxB) maxB = e[2];
          totalW += e[3];
        }
        int rR = maxR - minR, rG = maxG - minG, rB = maxB - minB;
        int maxRange = Math.Max(rR, Math.Max(rG, rB));
        if (maxRange == 0) continue;
        double score = maxRange * Math.Sqrt(totalW);
        if (score > bestScore) {
          bestScore = score; bestIdx = i;
          bestAxis = (rR >= rG && rR >= rB) ? 0 : (rG >= rB ? 1 : 2);
        }
      }
      if (bestIdx < 0) break;
      var target = boxes[bestIdx];
      target.Sort((a, b) => a[bestAxis].CompareTo(b[bestAxis]));
      long halfW = 0; foreach (var e in target) halfW += e[3];
      halfW /= 2;
      long acc = 0; int split = 1;
      for (int i = 0; i < target.Count - 1; i++) {
        acc += target[i][3];
        if (acc >= halfW) { split = Math.Max(1, i + 1); break; }
      }
      boxes[bestIdx] = target.GetRange(0, split);
      boxes.Add(target.GetRange(split, target.Count - split));
    }
    int palN = boxes.Count;
    int[,] pal = new int[palN, 3];
    for (int i = 0; i < palN; i++) {
      long sr = 0, sg = 0, sb = 0, sw = 0;
      foreach (var e in boxes[i]) { sr += (long)e[0] * e[3]; sg += (long)e[1] * e[3]; sb += (long)e[2] * e[3]; sw += e[3]; }
      pal[i, 0] = (int)Math.Round((double)sr / sw);
      pal[i, 1] = (int)Math.Round((double)sg / sw);
      pal[i, 2] = (int)Math.Round((double)sb / sw);
    }
    var cache = new Dictionary<int, int>();
    foreach (var img in imgs) {
      for (int i = 0; i < img.RGBA.Length; i += 4) {
        if (img.RGBA[i + 3] < 128) continue;
        int r = img.RGBA[i], g = img.RGBA[i + 1], b = img.RGBA[i + 2];
        int key = (r << 16) | (g << 8) | b;
        int pi;
        if (!cache.TryGetValue(key, out pi)) {
          int bestD = int.MaxValue; pi = 0;
          for (int k = 0; k < palN; k++) {
            int dr = r - pal[k, 0], dg = g - pal[k, 1], db = b - pal[k, 2];
            int d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
            if (d < bestD) { bestD = d; pi = k; }
          }
          cache[key] = pi;
        }
        img.RGBA[i]     = (byte)pal[pi, 0];
        img.RGBA[i + 1] = (byte)pal[pi, 1];
        img.RGBA[i + 2] = (byte)pal[pi, 2];
      }
    }
    Console.WriteLine("  Quantized pixel skin from " + hist.Count + " unique colors -> " + palN + " crisp palette colors.");
  }

  public static void Run(
    string rawDir, string outRoot,
    string chibiSheetAName, string chibiSheetBName, string chibiSheetCName, string chibiPartsName,
    string pixelSheetAName, string pixelSheetBName, string pixelSheetCName, string pixelPartsName,
    int paletteColors, bool fixChibiTypingEye, bool fixChibiReadingEye, bool anchorsOnly
  ) {
    string chibiDir = Path.Combine(outRoot, "chibi");
    string pixelDir = Path.Combine(outRoot, "pixel");
    string verifyDir = Path.Combine(outRoot, "verify");
    Directory.CreateDirectory(chibiDir);
    Directory.CreateDirectory(pixelDir);
    Directory.CreateDirectory(verifyDir);

    var earLRoot = new Dictionary<string, double[]> {
      { "normal", new[] { 0.72, 0.78 } },
      { "droop",  new[] { 0.78, 0.62 } },
      { "perk",   new[] { 0.72, 0.80 } },
      { "flat",   new[] { 0.80, 0.58 } }
    };
    var earRRoot = new Dictionary<string, double[]> {
      { "normal", new[] { 0.28, 0.78 } },
      { "droop",  new[] { 0.22, 0.62 } },
      { "perk",   new[] { 0.28, 0.80 } },
      { "flat",   new[] { 0.20, 0.58 } }
    };
    var chibiEarLRoot = new Dictionary<string, double[]> {
      { "normal", new[] { 0.72, 0.78 } },
      { "droop",  new[] { 0.74, 0.64 } },
      { "perk",   new[] { 0.72, 0.80 } },
      { "flat",   new[] { 0.76, 0.56 } }
    };
    var chibiEarRRoot = new Dictionary<string, double[]> {
      { "normal", new[] { 0.28, 0.78 } },
      { "droop",  new[] { 0.26, 0.64 } },
      { "perk",   new[] { 0.28, 0.80 } },
      { "flat",   new[] { 0.24, 0.56 } }
    };
    var tailRoot = new Dictionary<string, double[]> {
      { "idle",    new[] { 0.14, 0.82 } },
      { "swish",   new[] { 0.16, 0.80 } },
      { "droop",   new[] { 0.16, 0.66 } },
      { "bristle", new[] { 0.16, 0.84 } }
    };

    var chibiBodies = new Dictionary<string, RawImg>();
    var pixelBodies = new Dictionary<string, RawImg>();
    var cEarL = new Dictionary<string, RawImg>();
    var cEarR = new Dictionary<string, RawImg>();
    var cTail = new Dictionary<string, RawImg>();
    var pEarL = new Dictionary<string, RawImg>();
    var pEarR = new Dictionary<string, RawImg>();
    var pTail = new Dictionary<string, RawImg>();
    var partDims = new Dictionary<string, int[]>();
    var chibiPartDims = new Dictionary<string, int[]>();
    string[] ALL_POSES;
    bool hasSheetC = false;

    if (anchorsOnly) {
      Console.WriteLine("[1-4/6] AnchorsOnly: loading existing processed sprites from " + outRoot + "...");
      var allPosesList = new List<string>(BASE_POSES);
      foreach (var p in POSES_C) {
        if (File.Exists(Path.Combine(pixelDir, p + "_body.png"))) {
          allPosesList.Add(p);
          hasSheetC = true;
        }
      }
      ALL_POSES = allPosesList.ToArray();
      foreach (var pose in ALL_POSES) {
        chibiBodies[pose] = LoadBitmap(Path.Combine(chibiDir, pose + "_body.png"));
        pixelBodies[pose] = LoadBitmap(Path.Combine(pixelDir, pose + "_body.png"));
      }
      for (int i = 0; i < 4; i++) {
        string st = EAR_STATES[i];
        cEarL[st] = LoadBitmap(Path.Combine(chibiDir, "earL_" + st + ".png"));
        pEarL[st] = LoadBitmap(Path.Combine(pixelDir, "earL_" + st + ".png"));
        int clw = (int)Math.Round(cEarL[st].W / (double)CHIBI_MULT), clh = (int)Math.Round(cEarL[st].H / (double)CHIBI_MULT);
        partDims["earL_" + st] = new[] { pEarL[st].W, pEarL[st].H, (int)Math.Round(pEarL[st].W * earLRoot[st][0]), (int)Math.Round(pEarL[st].H * earLRoot[st][1]) };
        chibiPartDims["earL_" + st] = new[] { clw, clh, (int)Math.Round(clw * chibiEarLRoot[st][0]), (int)Math.Round(clh * chibiEarLRoot[st][1]) };

        cEarR[st] = LoadBitmap(Path.Combine(chibiDir, "earR_" + st + ".png"));
        pEarR[st] = LoadBitmap(Path.Combine(pixelDir, "earR_" + st + ".png"));
        int crw = (int)Math.Round(cEarR[st].W / (double)CHIBI_MULT), crh = (int)Math.Round(cEarR[st].H / (double)CHIBI_MULT);
        partDims["earR_" + st] = new[] { pEarR[st].W, pEarR[st].H, (int)Math.Round(pEarR[st].W * earRRoot[st][0]), (int)Math.Round(pEarR[st].H * earRRoot[st][1]) };
        chibiPartDims["earR_" + st] = new[] { crw, crh, (int)Math.Round(crw * chibiEarRRoot[st][0]), (int)Math.Round(crh * chibiEarRRoot[st][1]) };

        string tst = TAIL_STATES[i];
        cTail[tst] = LoadBitmap(Path.Combine(chibiDir, "tail_" + tst + ".png"));
        pTail[tst] = LoadBitmap(Path.Combine(pixelDir, "tail_" + tst + ".png"));
        int ctw = (int)Math.Round(cTail[tst].W / (double)CHIBI_MULT), cth = (int)Math.Round(cTail[tst].H / (double)CHIBI_MULT);
        partDims["tail_" + tst] = new[] { pTail[tst].W, pTail[tst].H, (int)Math.Round(pTail[tst].W * tailRoot[tst][0]), (int)Math.Round(pTail[tst].H * tailRoot[tst][1]) };
        chibiPartDims["tail_" + tst] = new[] { ctw, cth, (int)Math.Round(ctw * tailRoot[tst][0]), (int)Math.Round(cth * tailRoot[tst][1]) };
      }
    } else {
      hasSheetC = !string.IsNullOrEmpty(chibiSheetCName) && !string.IsNullOrEmpty(pixelSheetCName)
        && File.Exists(Path.Combine(rawDir, chibiSheetCName))
        && File.Exists(Path.Combine(rawDir, pixelSheetCName));
      var allPosesList = new List<string>(BASE_POSES);
      if (hasSheetC) allPosesList.AddRange(POSES_C);
      ALL_POSES = allPosesList.ToArray();

      Console.WriteLine("[1/6] Loading and chroma-keying " + (hasSheetC ? "8" : "6") + " raw sheets...");
      var cSheetA = ChromaKeySmooth(LoadBitmap(Path.Combine(rawDir, chibiSheetAName)));
      var cSheetB = ChromaKeySmooth(LoadBitmap(Path.Combine(rawDir, chibiSheetBName)));
      var cSheetC = hasSheetC ? ChromaKeySmooth(LoadBitmap(Path.Combine(rawDir, chibiSheetCName))) : new RawImg();
      var cPartsSheet = ChromaKeySmooth(LoadBitmap(Path.Combine(rawDir, chibiPartsName)));

      var pSheetA = ChromaKeyHard(LoadBitmap(Path.Combine(rawDir, pixelSheetAName)), 80);
      var pSheetB = ChromaKeyHard(LoadBitmap(Path.Combine(rawDir, pixelSheetBName)), 80);
      var pSheetC = hasSheetC ? ChromaKeyHard(LoadBitmap(Path.Combine(rawDir, pixelSheetCName)), 80) : new RawImg();
      var pPartsSheet = ChromaKeyHard(LoadBitmap(Path.Combine(rawDir, pixelPartsName)), 120);

      Console.WriteLine("[2/6] Slicing " + ALL_POSES.Length + " poses & measuring unified scale...");
      var rawChibi = new Dictionary<string, RawImg>();
      var rawPixel = new Dictionary<string, RawImg>();

      Action<RawImg, string[], Dictionary<string, RawImg>> slice2x3 = (sheet, names, dict) => {
        int cw = sheet.W / 3, ch = sheet.H / 2;
        for (int i = 0; i < 6; i++) {
          int r = i / 3, c = i % 3;
          var cell = CropImg(sheet, c * cw, r * ch, cw, ch);
          var b = GetAlphaBox(cell, 24);
          dict[names[i]] = CropImg(cell, b.MinX, b.MinY, b.W, b.H);
        }
      };
      slice2x3(cSheetA, POSES_A, rawChibi);
      slice2x3(cSheetB, POSES_B, rawChibi);
      slice2x3(pSheetA, POSES_A, rawPixel);
      slice2x3(pSheetB, POSES_B, rawPixel);
      if (hasSheetC) {
        slice2x3(cSheetC, POSES_C, rawChibi);
        slice2x3(pSheetC, POSES_C, rawPixel);
      }

      double targetLogH = 62.0;
      double targetLogMaxW = 65.0;

      int cRefW = 1, cRefH = 1, pRefW = 1, pRefH = 1;
      foreach (var pose in BASE_POSES) {
        if (pose == "sleeping" || pose == "drag") continue;
        if (rawChibi[pose].W > cRefW) cRefW = rawChibi[pose].W;
        if (rawChibi[pose].H > cRefH) cRefH = rawChibi[pose].H;
        if (rawPixel[pose].W > pRefW) pRefW = rawPixel[pose].W;
        if (rawPixel[pose].H > pRefH) pRefH = rawPixel[pose].H;
      }
      double cUniScale = Math.Min((targetLogMaxW * CHIBI_MULT) / cRefW, (targetLogH * CHIBI_MULT) / cRefH);
      double pUniScale = Math.Min(targetLogMaxW / pRefW, targetLogH / pRefH);
      Console.WriteLine(string.Format("  Chibi ref={0}x{1} scale={2:F4} | Pixel ref={3}x{4} scale={5:F4} (invStep={6:F2}px/lpx)",
        cRefW, cRefH, cUniScale, pRefW, pRefH, pUniScale, 1.0 / pUniScale));

      Console.WriteLine("[3/6] Normalizing " + ALL_POSES.Length + " bodies + precision eye variants...");
      foreach (var pose in ALL_POSES) {
        var rc = rawChibi[pose];
        var rp = rawPixel[pose];

        double cs = cUniScale, ps = pUniScale;
        double cOffY, pOffY;
        if (pose == "drag") {
          cs = Math.Min((targetLogMaxW * CHIBI_MULT) / rc.W, (64.0 * CHIBI_MULT) / rc.H);
          ps = Math.Min(targetLogMaxW / rp.W, 64.0 / rp.H);
          cOffY = (CHIBI_H - rc.H * cs) * 0.55;
          pOffY = Math.Round((LOG_H - rp.H * ps) * 0.55);
        } else {
          // Guard against slightly wider/taller prop poses clipping canvas bounds
          double maxFitC = Math.Min((69.0 * CHIBI_MULT) / rc.W, (65.0 * CHIBI_MULT) / rc.H);
          double maxFitP = Math.Min(69.0 / rp.W, 65.0 / rp.H);
          if (cs > maxFitC) cs = maxFitC;
          if (ps > maxFitP) ps = maxFitP;
          cOffY = CHIBI_H - rc.H * cs;
          pOffY = LOG_H - Math.Round(rp.H * ps);
        }
        double cOffX = (CHIBI_W - rc.W * cs) * 0.5 - 1.5 * CHIBI_MULT;
        double pOffX = Math.Round((LOG_W - rp.W * ps) * 0.5 - 1.5);

        var cBody = ResizeSmooth(rc, CHIBI_W, CHIBI_H, cs, cOffX, cOffY);
        if (fixChibiTypingEye && pose == "typing") FixChibiTypingLeftEye(cBody);
        if (fixChibiReadingEye && pose == "reading") FixChibiTypingLeftEye(cBody);
        var pBody = ResamplePixelGrid(rp, LOG_W, LOG_H, ps, pOffX, pOffY);

        chibiBodies[pose] = cBody;
        pixelBodies[pose] = pBody;
        SavePng(cBody, Path.Combine(chibiDir, pose + "_body.png"));

        if (OPEN_EYE.Contains(pose)) {
          var cep = DetectEyes(cBody, true, pose);
          var pep = DetectEyes(pBody, false, pose);
          Console.WriteLine(string.Format("  Eyes [{0,-9}] Chibi={1} L({2},{3}) R({4},{5}) | Pixel={6} L({7},{8}) R({9},{10})",
            pose, cep.Found, cep.LCX, cep.LCY, cep.RCX, cep.RCY, pep.Found, pep.LCX, pep.LCY, pep.RCX, pep.RCY));

          string[] eyeModes = (pose == "idle") ? new[] { "half", "blink", "lookL", "lookR" } : new[] { "half", "blink" };
          foreach (var em in eyeModes) {
            var cv = MakeChibiEyeVariant(cBody, cep, em);
            var pv = MakePixelEyeVariant(pBody, pep, em);
            chibiBodies[pose + "_" + em] = cv;
            pixelBodies[pose + "_" + em] = pv;
            SavePng(cv, Path.Combine(chibiDir, pose + "_" + em + "_body.png"));
          }
        }
      }

      Console.WriteLine("[4/6] Extracting & normalizing 4-state ears & 4-state tails...");
      var cRawParts = ExtractParts12(cPartsSheet);
      var pRawParts = ExtractParts12(pPartsSheet);

      double cEarScale = (20.0 * CHIBI_MULT) / cRawParts[0].H;
      double pEarScale = 19.5 / pRawParts[0].H;
      double cTailScale = (23.5 * CHIBI_MULT) / cRawParts[8].H;
      double pTailScale = 23.5 / pRawParts[8].H;

      Func<RawImg, RawImg, double, double, string, Tuple<RawImg, RawImg, int[], int[]>> buildPart = (rcp, rpp, cs, ps, name) => {
        int plw = Math.Max(8, (int)Math.Round(rpp.W * ps));
        int plh = Math.Max(8, (int)Math.Round(rpp.H * ps));
        int clw = Math.Max(8, (int)Math.Round((rcp.W * cs) / CHIBI_MULT));
        int clh = Math.Max(8, (int)Math.Round((rcp.H * cs) / CHIBI_MULT));

        double cFit = Math.Min((clw * CHIBI_MULT - 2.0) / rcp.W, (clh * CHIBI_MULT - 2.0) / rcp.H);
        double cOx = (clw * CHIBI_MULT - rcp.W * cFit) * 0.5;
        double cOy = (clh * CHIBI_MULT - rcp.H * cFit) * 0.5;
        var cOut = ResizeSmooth(rcp, clw * CHIBI_MULT, clh * CHIBI_MULT, cFit, cOx, cOy);

        double pFit = Math.Min((double)plw / rpp.W, (double)plh / rpp.H);
        double pOx = (plw - rpp.W * pFit) * 0.5;
        double pOy = (plh - rpp.H * pFit) * 0.5;
        var pOut = ResamplePixelGrid(rpp, plw, plh, pFit, pOx, pOy);

        SavePng(cOut, Path.Combine(chibiDir, name + ".png"));
        return Tuple.Create(cOut, pOut, new[] { plw, plh }, new[] { clw, clh });
      };

      for (int i = 0; i < 4; i++) {
        string st = EAR_STATES[i];
        var resL = buildPart(cRawParts[i], pRawParts[i], cEarScale, pEarScale, "earL_" + st);
        cEarL[st] = resL.Item1; pEarL[st] = resL.Item2;
        partDims["earL_" + st] = new[] { resL.Item3[0], resL.Item3[1], (int)Math.Round(resL.Item3[0] * earLRoot[st][0]), (int)Math.Round(resL.Item3[1] * earLRoot[st][1]) };
        chibiPartDims["earL_" + st] = new[] { resL.Item4[0], resL.Item4[1], (int)Math.Round(resL.Item4[0] * chibiEarLRoot[st][0]), (int)Math.Round(resL.Item4[1] * chibiEarLRoot[st][1]) };

        var resR = buildPart(cRawParts[4 + i], pRawParts[4 + i], cEarScale, pEarScale, "earR_" + st);
        cEarR[st] = resR.Item1; pEarR[st] = resR.Item2;
        partDims["earR_" + st] = new[] { resR.Item3[0], resR.Item3[1], (int)Math.Round(resR.Item3[0] * earRRoot[st][0]), (int)Math.Round(resR.Item3[1] * earRRoot[st][1]) };
        chibiPartDims["earR_" + st] = new[] { resR.Item4[0], resR.Item4[1], (int)Math.Round(resR.Item4[0] * chibiEarRRoot[st][0]), (int)Math.Round(resR.Item4[1] * chibiEarRRoot[st][1]) };

        string tst = TAIL_STATES[i];
        double tScaleC = (tst == "droop") ? (18.5 * CHIBI_MULT) / cRawParts[8 + i].H : cTailScale;
        double tScaleP = (tst == "droop") ? 18.5 / pRawParts[8 + i].H : pTailScale;
        var resT = buildPart(cRawParts[8 + i], pRawParts[8 + i], tScaleC, tScaleP, "tail_" + tst);
        cTail[tst] = resT.Item1; pTail[tst] = resT.Item2;
        partDims["tail_" + tst] = new[] { resT.Item3[0], resT.Item3[1], (int)Math.Round(resT.Item3[0] * tailRoot[tst][0]), (int)Math.Round(resT.Item3[1] * tailRoot[tst][1]) };
        chibiPartDims["tail_" + tst] = new[] { resT.Item4[0], resT.Item4[1], (int)Math.Round(resT.Item4[0] * tailRoot[tst][0]), (int)Math.Round(resT.Item4[1] * tailRoot[tst][1]) };
      }

      Console.WriteLine("[4.5/6] Harmonizing pixel skin onto shared adaptive palette...");
      var allPxImgs = new List<RawImg>();
      foreach (var kv in pixelBodies) allPxImgs.Add(kv.Value);
      foreach (var kv in pEarL) allPxImgs.Add(kv.Value);
      foreach (var kv in pEarR) allPxImgs.Add(kv.Value);
      foreach (var kv in pTail) allPxImgs.Add(kv.Value);
      QuantizeSharedPalette(allPxImgs, paletteColors);
      foreach (var kv in pixelBodies) SavePng(kv.Value, Path.Combine(pixelDir, kv.Key + "_body.png"));
      foreach (var kv in pEarL) SavePng(kv.Value, Path.Combine(pixelDir, "earL_" + kv.Key + ".png"));
      foreach (var kv in pEarR) SavePng(kv.Value, Path.Combine(pixelDir, "earR_" + kv.Key + ".png"));
      foreach (var kv in pTail) SavePng(kv.Value, Path.Combine(pixelDir, "tail_" + kv.Key + ".png"));
    }

    Console.WriteLine("[5/6] Computing skin-specific anchors & writing rig-meta.json (UTF-8 without BOM)...");
    var pixelAnchors = new Dictionary<string, PoseAnchors>();
    var chibiAnchors = new Dictionary<string, PoseAnchors>();
    foreach (var pose in ALL_POSES) {
      pixelAnchors[pose] = ComputeFineAnchor(pose, pixelBodies[pose], 1);
      chibiAnchors[pose] = ComputeFineAnchor(pose, chibiBodies[pose], CHIBI_MULT);
    }

    var metaSb = new StringBuilder();
    metaSb.AppendLine("{");
    metaSb.AppendLine(string.Format("  \"logicalWidth\": {0}, \"logicalHeight\": {1},", LOG_W, LOG_H));
    metaSb.AppendLine("  \"parts\": {");
    int pk = 0;
    foreach (var kv in partDims) {
      string comma = (++pk < partDims.Count) ? "," : "";
      metaSb.AppendLine(string.Format("    \"{0}\": {{ \"w\": {1}, \"h\": {2}, \"rx\": {3}, \"ry\": {4} }}{5}",
        kv.Key, kv.Value[0], kv.Value[1], kv.Value[2], kv.Value[3], comma));
    }
    metaSb.AppendLine("  },");
    metaSb.AppendLine("  \"chibiParts\": {");
    int cpk = 0;
    foreach (var kv in chibiPartDims) {
      string comma = (++cpk < chibiPartDims.Count) ? "," : "";
      metaSb.AppendLine(string.Format("    \"{0}\": {{ \"w\": {1}, \"h\": {2}, \"rx\": {3}, \"ry\": {4} }}{5}",
        kv.Key, kv.Value[0], kv.Value[1], kv.Value[2], kv.Value[3], comma));
    }
    metaSb.AppendLine("  },");
    metaSb.AppendLine("  \"anchors\": {");
    for (int i = 0; i < ALL_POSES.Length; i++) {
      var pose = ALL_POSES[i];
      var a = pixelAnchors[pose];
      string comma = (i < ALL_POSES.Length - 1) ? "," : "";
      metaSb.AppendLine(string.Format("    \"{0}\": {{ \"earL\": [{1}, {2}], \"earR\": [{3}, {4}], \"tail\": [{5}, {6}] }}{7}",
        pose, a.EarLX, a.EarLY, a.EarRX, a.EarRY, a.TailX, a.TailY, comma));
    }
    metaSb.AppendLine("  },");
    metaSb.AppendLine("  \"chibiAnchors\": {");
    for (int i = 0; i < ALL_POSES.Length; i++) {
      var pose = ALL_POSES[i];
      var a = chibiAnchors[pose];
      string comma = (i < ALL_POSES.Length - 1) ? "," : "";
      metaSb.AppendLine(string.Format("    \"{0}\": {{ \"earL\": [{1}, {2}], \"earR\": [{3}, {4}], \"tail\": [{5}, {6}] }}{7}",
        pose, a.EarLX, a.EarLY, a.EarRX, a.EarRY, a.TailX, a.TailY, comma));
    }
    metaSb.AppendLine("  }");
    metaSb.AppendLine("}");
    File.WriteAllText(Path.Combine(outRoot, "rig-meta.json"), metaSb.ToString(), new UTF8Encoding(false));

    Console.WriteLine("[6/6] Rendering visual verification sheets...");
    int rowsPerSkin = (ALL_POSES.Length + 5) / 6;
    int totalRows = rowsPerSkin * 2;
    int pad = 20;
    int cellW = CHIBI_W + 40;
    int cellH = CHIBI_H + 44;
    var vAll = NewImg(cellW * 6 + pad * 2, cellH * totalRows + pad * 2);
    for (int i = 0; i < vAll.W * vAll.H; i++) {
      vAll.RGBA[i * 4 + 0] = 21; vAll.RGBA[i * 4 + 1] = 29; vAll.RGBA[i * 4 + 2] = 24; vAll.RGBA[i * 4 + 3] = 255;
    }
    for (int r = 0; r < totalRows; r++) {
      int floorY = pad + r * cellH + 32 + CHIBI_H;
      if (floorY >= 0 && floorY < vAll.H) {
        for (int x = pad; x < vAll.W - pad; x++) {
          int o = (floorY * vAll.W + x) * 4;
          vAll.RGBA[o] = 56; vAll.RGBA[o + 1] = 82; vAll.RGBA[o + 2] = 66; vAll.RGBA[o + 3] = 255;
        }
      }
    }

    for (int idx = 0; idx < ALL_POSES.Length; idx++) {
      string pose = ALL_POSES[idx];
      var aC = chibiAnchors[pose];
      var aP = pixelAnchors[pose];
      int row = idx / 6, col = idx % 6;
      int ox = pad + col * cellW + 8;
      int oyC = pad + row * cellH + 32;
      int oyP = pad + (row + rowsPerSkin) * cellH + 32;

      var dELC = chibiPartDims["earL_" + aC.DefaultEar];
      var dERC = chibiPartDims["earR_" + aC.DefaultEar];
      var dTC  = chibiPartDims["tail_" + aC.DefaultTail];
      var dELP = partDims["earL_" + aP.DefaultEar];
      var dERP = partDims["earR_" + aP.DefaultEar];
      var dTP  = partDims["tail_" + aP.DefaultTail];

      Blit(vAll, cTail[aC.DefaultTail], ox + (aC.TailX - dTC[2]) * CHIBI_MULT, oyC + (aC.TailY - dTC[3]) * CHIBI_MULT);
      Blit(vAll, chibiBodies[pose],     ox, oyC);
      Blit(vAll, cEarL[aC.DefaultEar],  ox + (aC.EarLX - dELC[2]) * CHIBI_MULT, oyC + (aC.EarLY - dELC[3]) * CHIBI_MULT);
      Blit(vAll, cEarR[aC.DefaultEar],  ox + (aC.EarRX - dERC[2]) * CHIBI_MULT, oyC + (aC.EarRY - dERC[3]) * CHIBI_MULT);

      var pxComp = NewImg(LOG_W + 16, LOG_H + 12);
      Blit(pxComp, pTail[aP.DefaultTail], (aP.TailX - dTP[2]) + 4,  (aP.TailY - dTP[3]) + 8);
      Blit(pxComp, pixelBodies[pose],     4, 8);
      Blit(pxComp, pEarL[aP.DefaultEar],  (aP.EarLX - dELP[2]) + 4, (aP.EarLY - dELP[3]) + 8);
      Blit(pxComp, pEarR[aP.DefaultEar],  (aP.EarRX - dERP[2]) + 4, (aP.EarRY - dERP[3]) + 8);
      Blit(vAll, ScaleNearest(pxComp, CHIBI_MULT), ox - 4 * CHIBI_MULT, oyP - 8 * CHIBI_MULT);
    }
    SavePng(vAll, Path.Combine(verifyDir, "_verify-assembled-v4.png"));

    // Render all 4 ear states across 12 key poses (Left 4 cols = Chibi, Right 4 cols = Pixel)
    string[] earVerifyPosesAll = { "idle", "listening", "working", "happy", "shy", "sleeping", "error", "hiss", "drag", "eating", "compacting", "sulk" };
    var earVerifyPoses = new List<string>();
    foreach (var p in earVerifyPosesAll) if (pixelBodies.ContainsKey(p)) earVerifyPoses.Add(p);
    int eCols = 8;
    int eCellW = CHIBI_W + 32;
    int eCellH = CHIBI_H + 40;
    var vEars = NewImg(eCellW * eCols + pad * 2 + 24, eCellH * earVerifyPoses.Count + pad * 2);
    for (int i = 0; i < vEars.W * vEars.H; i++) {
      vEars.RGBA[i * 4 + 0] = 21; vEars.RGBA[i * 4 + 1] = 29; vEars.RGBA[i * 4 + 2] = 24; vEars.RGBA[i * 4 + 3] = 255;
    }
    for (int r = 0; r < earVerifyPoses.Count; r++) {
      string pose = earVerifyPoses[r];
      var aC = chibiAnchors[pose];
      var aP = pixelAnchors[pose];
      int oy = pad + r * eCellH + 28;
      int floorY = oy + CHIBI_H;
      if (floorY < vEars.H) {
        for (int x = pad; x < vEars.W - pad; x++) {
          int o = (floorY * vEars.W + x) * 4;
          vEars.RGBA[o] = 56; vEars.RGBA[o + 1] = 82; vEars.RGBA[o + 2] = 66; vEars.RGBA[o + 3] = 255;
        }
      }
      for (int c = 0; c < 4; c++) {
        string est = EAR_STATES[c];
        var dELC = chibiPartDims["earL_" + est];
        var dERC = chibiPartDims["earR_" + est];
        var dTC  = chibiPartDims["tail_" + aC.DefaultTail];
        var dELP = partDims["earL_" + est];
        var dERP = partDims["earR_" + est];
        var dTP  = partDims["tail_" + aP.DefaultTail];

        int oxC = pad + c * eCellW + 8;
        Blit(vEars, cTail[aC.DefaultTail], oxC + (aC.TailX - dTC[2]) * CHIBI_MULT, oy + (aC.TailY - dTC[3]) * CHIBI_MULT);
        Blit(vEars, chibiBodies[pose],     oxC, oy);
        Blit(vEars, cEarL[est],            oxC + (aC.EarLX - dELC[2]) * CHIBI_MULT, oy + (aC.EarLY - dELC[3]) * CHIBI_MULT);
        Blit(vEars, cEarR[est],            oxC + (aC.EarRX - dERC[2]) * CHIBI_MULT, oy + (aC.EarRY - dERC[3]) * CHIBI_MULT);

        int oxP = pad + (c + 4) * eCellW + 24 + 8;
        var pxComp = NewImg(LOG_W + 16, LOG_H + 12);
        Blit(pxComp, pTail[aP.DefaultTail], (aP.TailX - dTP[2]) + 4,  (aP.TailY - dTP[3]) + 8);
        Blit(pxComp, pixelBodies[pose],     4, 8);
        Blit(pxComp, pEarL[est],            (aP.EarLX - dELP[2]) + 4, (aP.EarLY - dELP[3]) + 8);
        Blit(pxComp, pEarR[est],            (aP.EarRX - dERP[2]) + 4, (aP.EarRY - dERP[3]) + 8);
        Blit(vEars, ScaleNearest(pxComp, CHIBI_MULT), oxP - 4 * CHIBI_MULT, oy - 8 * CHIBI_MULT);
      }
    }
    SavePng(vEars, Path.Combine(verifyDir, "_verify-ears-all-v4.png"));

    if (!anchorsOnly) {
      string[] eyeChecks = hasSheetC
        ? new[] { "idle", "idle_blink", "drawing", "drawing_blink", "compacting", "compacting_blink", "delegating", "delegating_blink", "reading", "reading_blink", "sulk", "sulk_blink" }
        : new[] { "idle", "idle_half", "idle_blink", "idle_lookL", "idle_lookR", "typing", "listening_blink", "error_blink", "drag_blink" };
      var vEyes = NewImg(CHIBI_W * eyeChecks.Length + 20, CHIBI_H * 2 + 30);
      for (int i = 0; i < vEyes.W * vEyes.H; i++) {
        vEyes.RGBA[i * 4 + 0] = 21; vEyes.RGBA[i * 4 + 1] = 29; vEyes.RGBA[i * 4 + 2] = 24; vEyes.RGBA[i * 4 + 3] = 255;
      }
      for (int i = 0; i < eyeChecks.Length; i++) {
        string k = eyeChecks[i];
        if (chibiBodies.ContainsKey(k)) Blit(vEyes, chibiBodies[k], 10 + i * CHIBI_W, 10);
        if (pixelBodies.ContainsKey(k)) Blit(vEyes, ScaleNearest(pixelBodies[k], CHIBI_MULT), 10 + i * CHIBI_W, 20 + CHIBI_H);
      }
      SavePng(vEyes, Path.Combine(verifyDir, "_verify-eyes-v4.png"));
    }

    Console.WriteLine("ALL V4 MASCOT ASSETS BUILT SUCCESSFULLY!");
  }
}
"@

if (-not $AnchorsOnly -and [string]::IsNullOrWhiteSpace($RawDir)) {
  throw 'RawDir is required unless -AnchorsOnly is specified.'
}

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing
[MascotV4Builder]::Run(
  $RawDir, $OutDir,
  $ChibiSheetA, $ChibiSheetB, $ChibiSheetC, $ChibiParts,
  $PixelSheetA, $PixelSheetB, $PixelSheetC, $PixelParts,
  $PaletteColors, [bool]$FixChibiTypingEye, [bool]$FixChibiReadingEye, [bool]$AnchorsOnly
)
