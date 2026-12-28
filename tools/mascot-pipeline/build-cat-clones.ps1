param(
  [Parameter(Mandatory = $true)][string]$RawDir,
  [string]$ChibiOutDir = (Join-Path $PSScriptRoot '..\..\assets\mascot\hakimi'),
  [string]$PixelOutDir = (Join-Path $PSScriptRoot '..\..\assets\mascot\hakimi-pixel'),
  [int]$LogicalW = 38,
  [int]$LogicalH = 25,
  [string]$PreviewOut = ''
)

$ErrorActionPreference = 'Stop'

if ($PSVersionTable.PSEdition -ne 'Desktop') {
  $winPs = Get-Command powershell.exe -ErrorAction SilentlyContinue
  if (-not $winPs) { throw 'System.Drawing requires Windows PowerShell (powershell.exe).' }
  $fwd = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-RawDir', $RawDir, '-ChibiOutDir', $ChibiOutDir, '-PixelOutDir', $PixelOutDir, '-LogicalW', "$LogicalW", '-LogicalH', "$LogicalH")
  if ($PreviewOut) { $fwd += @('-PreviewOut', $PreviewOut) }
  & $winPs.Source @fwd
  exit $LASTEXITCODE
}

$code = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class CatCloneBuilder {
  struct RawImg {
    public int W, H;
    public byte[] RGBA;
  }

  struct Box {
    public int MinX, MinY, MaxX, MaxY;
    public int W { get { return MaxX - MinX + 1; } }
    public int H { get { return MaxY - MinY + 1; } }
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

  static Bitmap ToBitmap(RawImg img) {
    var bmp = new Bitmap(img.W, img.H, PixelFormat.Format32bppArgb);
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
    return bmp;
  }

  static bool IsGreen(byte r, byte g, byte b) {
    return g > 110 && (g - r) > 48 && (g - b) > 48;
  }

  static RawImg ChromaKey(RawImg src, bool hardAlpha) {
    int W = src.W, H = src.H;
    var dst = new RawImg { W = W, H = H, RGBA = new byte[src.RGBA.Length] };
    Array.Copy(src.RGBA, dst.RGBA, src.RGBA.Length);

    bool[] isBg = new bool[W * H];
    var q = new Queue<int>();
    Action<int> trySeed = (idx) => {
      if (isBg[idx]) return;
      int o = idx * 4;
      if (IsGreen(src.RGBA[o], src.RGBA[o + 1], src.RGBA[o + 2])) {
        isBg[idx] = true;
        q.Enqueue(idx);
      }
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
      if (g > 155 && (g - r) > 78 && (g - b) > 68) {
        isBg[i] = true;
        q.Enqueue(i);
      }
    }
    while (q.Count > 0) {
      int cur = q.Dequeue();
      int cx = cur % W, cy = cur / W;
      if (cx > 0) trySeed(cur - 1);
      if (cx < W - 1) trySeed(cur + 1);
      if (cy > 0) trySeed(cur - W);
      if (cy < H - 1) trySeed(cur + W);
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
      for (int y = H - 2; y >= 1; y--) {
        for (int x = W - 2; x >= 1; x--) {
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

      if (distBg[i] <= 3 && gExcess > 6) {
        double spill = gExcess / 185.0;
        double a = Math.Max(0.0, Math.Min(1.0, 1.0 - spill * 1.45));
        if (hardAlpha ? (a < 0.45) : (a < 0.08)) {
          dst.RGBA[o] = dst.RGBA[o + 1] = dst.RGBA[o + 2] = dst.RGBA[o + 3] = 0;
        } else {
          int despillG = Math.Min(g, (r + b) / 2);
          dst.RGBA[o]     = (byte)Math.Min(255, (int)Math.Round(r / a));
          dst.RGBA[o + 1] = (byte)Math.Min(255, (int)Math.Round(despillG / a));
          dst.RGBA[o + 2] = (byte)Math.Min(255, (int)Math.Round(b / a));
          dst.RGBA[o + 3] = hardAlpha ? (byte)255 : (byte)Math.Round(a * 255.0);
        }
      } else if (distBg[i] <= 4 && gExcess > 4) {
        dst.RGBA[o + 1] = (byte)Math.Min(g, maxRB + 2);
        dst.RGBA[o + 3] = 255;
      } else {
        dst.RGBA[o + 3] = 255;
      }
    }
    return dst;
  }

  static Box AlphaBox(RawImg img, int thresh) {
    int minX = img.W, maxX = -1, minY = img.H, maxY = -1;
    for (int y = 0; y < img.H; y++) {
      for (int x = 0; x < img.W; x++) {
        if (img.RGBA[(y * img.W + x) * 4 + 3] >= thresh) {
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    return new Box { MinX = minX, MinY = minY, MaxX = maxX, MaxY = maxY };
  }

  public static void BuildChibi(string inPath, string outPath, int outW, int outH) {
    var keyed = ChromaKey(LoadBitmap(inPath), false);
    var box = AlphaBox(keyed, 32);
    double padX = 4;
    double padT = 3;
    double availW = outW - padX * 2;
    double availH = outH - padT;
    double scale = Math.Min(availW / box.W, availH / box.H);
    int dw = (int)Math.Round(box.W * scale);
    int dh = (int)Math.Round(box.H * scale);
    int dx = (outW - dw) / 2;
    int dy = outH - dh; // flush with desk bottom edge!

    using (var srcBmp = ToBitmap(keyed))
    using (var dstBmp = new Bitmap(outW, outH, PixelFormat.Format32bppArgb)) {
      using (var g = Graphics.FromImage(dstBmp)) {
        g.Clear(Color.Transparent);
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.SmoothingMode = SmoothingMode.HighQuality;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.CompositingQuality = CompositingQuality.HighQuality;
        g.DrawImage(srcBmp, new Rectangle(dx, dy, dw, dh), new Rectangle(box.MinX, box.MinY, box.W, box.H), GraphicsUnit.Pixel);
      }
      Directory.CreateDirectory(Path.GetDirectoryName(outPath));
      dstBmp.Save(outPath, ImageFormat.Png);
    }
  }

  public static void BuildPixel(string inPath, string outPath, int outW, int outH) {
    var keyed = ChromaKey(LoadBitmap(inPath), true);
    var box = AlphaBox(keyed, 128);
    // Keep 1px left/right breathing room, flush bottom
    double availW = outW - 2;
    double availH = outH - 1;
    double scale = Math.Min(availW / box.W, availH / box.H);
    int dw = Math.Max(1, (int)Math.Round(box.W * scale));
    int dh = Math.Max(1, (int)Math.Round(box.H * scale));
    int dx = (outW - dw) / 2;
    int dy = outH - dh;

    // Area-average sampling per target pixel with majority-opaque crisp threshold and dark outline preservation
    var outImg = new RawImg { W = outW, H = outH, RGBA = new byte[outW * outH * 4] };
    for (int py = 0; py < dh; py++) {
      double sy0 = box.MinY + py / scale;
      double sy1 = box.MinY + (py + 1) / scale;
      int iy0 = Math.Max(0, (int)Math.Floor(sy0));
      int iy1 = Math.Min(keyed.H - 1, (int)Math.Ceiling(sy1) - 1);
      if (iy1 < iy0) iy1 = iy0;
      for (int px = 0; px < dw; px++) {
        double sx0 = box.MinX + px / scale;
        double sx1 = box.MinX + (px + 1) / scale;
        int ix0 = Math.Max(0, (int)Math.Floor(sx0));
        int ix1 = Math.Min(keyed.W - 1, (int)Math.Ceiling(sx1) - 1);
        if (ix1 < ix0) ix1 = ix0;

        int total = 0, opaque = 0;
        double sr = 0, sg = 0, sb = 0;
        // Prefer center-weighted sample to keep crisp pixel-art boundaries & vivid eyes/star
        int bestO = -1;
        double bestLum = 999;
        int darkCount = 0;
        for (int y = iy0; y <= iy1; y++) {
          for (int x = ix0; x <= ix1; x++) {
            total++;
            int o = (y * keyed.W + x) * 4;
            if (keyed.RGBA[o + 3] >= 128) {
              opaque++;
              int r = keyed.RGBA[o], g = keyed.RGBA[o + 1], b = keyed.RGBA[o + 2];
              sr += r; sg += g; sb += b;
              double lum = 0.299 * r + 0.587 * g + 0.114 * b;
              if (lum < 90) {
                darkCount++;
                if (lum < bestLum) { bestLum = lum; bestO = o; }
              }
            }
          }
        }
        if (total == 0 || opaque * 3 < total) continue;
        int dstO = ((dy + py) * outW + (dx + px)) * 4;
        if (darkCount * 2 >= opaque && bestO >= 0) {
          outImg.RGBA[dstO + 0] = Math.Max((byte)44, keyed.RGBA[bestO + 0]);
          outImg.RGBA[dstO + 1] = Math.Max((byte)40, keyed.RGBA[bestO + 1]);
          outImg.RGBA[dstO + 2] = Math.Max((byte)92, keyed.RGBA[bestO + 2]);
          outImg.RGBA[dstO + 3] = 255;
        } else {
          // Sample median-nearest pixel in cell for crisp color instead of muddy average
          int cx = Math.Min(keyed.W - 1, Math.Max(0, (int)Math.Round((sx0 + sx1) * 0.5)));
          int cy = Math.Min(keyed.H - 1, Math.Max(0, (int)Math.Round((sy0 + sy1) * 0.5)));
          int co = (cy * keyed.W + cx) * 4;
          if (keyed.RGBA[co + 3] >= 128) {
            outImg.RGBA[dstO + 0] = keyed.RGBA[co + 0];
            outImg.RGBA[dstO + 1] = keyed.RGBA[co + 1];
            outImg.RGBA[dstO + 2] = keyed.RGBA[co + 2];
            outImg.RGBA[dstO + 3] = 255;
          } else {
            outImg.RGBA[dstO + 0] = (byte)Math.Round(sr / opaque);
            outImg.RGBA[dstO + 1] = (byte)Math.Round(sg / opaque);
            outImg.RGBA[dstO + 2] = (byte)Math.Round(sb / opaque);
            outImg.RGBA[dstO + 3] = 255;
          }
        }
      }
    }

    using (var dstBmp = ToBitmap(outImg)) {
      Directory.CreateDirectory(Path.GetDirectoryName(outPath));
      dstBmp.Save(outPath, ImageFormat.Png);
    }
  }
}
"@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing

$chibiW = $LogicalW * 4
$chibiH = $LogicalH * 4

for ($i = 0; $i -lt 3; $i++) {
  $n = $i + 1
  $cIn = Join-Path $RawDir "cat_chibi_$n.png"
  $pIn = Join-Path $RawDir "cat_pixel_$n.png"
  $cOut = Join-Path $ChibiOutDir "clone_$i.png"
  $pOut = Join-Path $PixelOutDir "clone_$i.png"
  if (Test-Path $cIn) {
    [CatCloneBuilder]::BuildChibi($cIn, $cOut, $chibiW, $chibiH)
    Write-Host "Built chibi clone_$i.png (${chibiW}x${chibiH})"
  }
  if (Test-Path $pIn) {
    [CatCloneBuilder]::BuildPixel($pIn, $pOut, $LogicalW, $LogicalH)
    Write-Host "Built pixel clone_$i.png (${LogicalW}x${LogicalH})"
  }
}

if ($PreviewOut -and (Get-Command magick -ErrorAction SilentlyContinue)) {
  # Compose a 1:1 desktop mockup: 3 loaf cats lying to the left of Hakimi on the same baseline!
  $tmpDir = Split-Path -Parent $PreviewOut
  $pxRow = Join-Path $tmpDir '.cat-preview-px.png'
  $chRow = Join-Path $tmpDir '.cat-preview-ch.png'
  $pxW = $LogicalW * 2; $pxH = $LogicalH * 2
  & magick -size "440x160" "xc:#141d18" `
    "(" (Join-Path $PixelOutDir 'clone_2.png') -filter point -resize "${pxW}x${pxH}" ")" -geometry "+20+110" -composite `
    "(" (Join-Path $PixelOutDir 'clone_1.png') -filter point -resize "${pxW}x${pxH}" ")" -geometry "+98+110" -composite `
    "(" (Join-Path $PixelOutDir 'clone_0.png') -filter point -resize "${pxW}x${pxH}" ")" -geometry "+176+110" -composite `
    "(" (Join-Path $PixelOutDir 'delegating_body.png') -filter point -resize "144x136" ")" -geometry "+276+24" -composite `
    $pxRow
  & magick -size "440x160" "xc:#141d18" `
    "(" (Join-Path $ChibiOutDir 'clone_2.png') -resize "${pxW}x${pxH}" ")" -geometry "+20+110" -composite `
    "(" (Join-Path $ChibiOutDir 'clone_1.png') -resize "${pxW}x${pxH}" ")" -geometry "+98+110" -composite `
    "(" (Join-Path $ChibiOutDir 'clone_0.png') -resize "${pxW}x${pxH}" ")" -geometry "+176+110" -composite `
    "(" (Join-Path $ChibiOutDir 'delegating_body.png') -resize "144x136" ")" -geometry "+276+24" -composite `
    $chRow
  & magick $pxRow $chRow -append $PreviewOut
  Remove-Item -Force $pxRow, $chRow -ErrorAction SilentlyContinue
  Write-Host "Mockup preview written to $PreviewOut"
}
