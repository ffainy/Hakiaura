param(
  [Parameter(Mandatory = $true)][string]$InputDir,
  [Parameter(Mandatory = $true)][string]$OutDir,
  [int]$Size = 256,
  [int]$Quality = 90,
  [string[]]$Files = @(),
  [string]$PreviewOut = ''
)

$ErrorActionPreference = 'Stop'

if ($PSVersionTable.PSEdition -ne 'Desktop') {
  $winPs = Get-Command powershell.exe -ErrorAction SilentlyContinue
  if (-not $winPs) {
    throw "System.Drawing requires Windows PowerShell (powershell.exe)."
  }
  $fwdArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-InputDir', $InputDir, '-OutDir', $OutDir, '-Size', "$Size", '-Quality', "$Quality")
  if ($Files.Count -gt 0) { $fwdArgs += @('-Files', ($Files -join ',')) }
  if ($PreviewOut) { $fwdArgs += @('-PreviewOut', $PreviewOut) }
  & $winPs.Source @fwdArgs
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

public static class AvatarBuilder {
  struct RawImg {
    public int W, H;
    public byte[] RGBA;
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

  static bool IsGreenScreenPixel(byte r, byte g, byte b) {
    // True chroma-key green has g significantly above both r and b.
    // Requiring g - b > 48 protects cyan/aqua hair highlights where b is also high.
    return g > 110 && (g - r) > 48 && (g - b) > 48;
  }

  static bool IsEnclosedGreenPocket(byte r, byte g, byte b) {
    return g > 150 && (g - r) > 78 && (g - b) > 68;
  }

  static RawImg ChromaKeyAvatar(RawImg src) {
    int W = src.W, H = src.H;
    var dst = new RawImg { W = W, H = H, RGBA = new byte[src.RGBA.Length] };
    Array.Copy(src.RGBA, dst.RGBA, src.RGBA.Length);

    // If image already has transparent corners, skip chroma keying
    if (src.RGBA[3] < 16 && src.RGBA[(W - 1) * 4 + 3] < 16) {
      return dst;
    }

    bool[] isBg = new bool[W * H];
    var q = new Queue<int>();
    Action<int> trySeed = (idx) => {
      if (isBg[idx]) return;
      int o = idx * 4;
      if (IsGreenScreenPixel(src.RGBA[o], src.RGBA[o + 1], src.RGBA[o + 2])) {
        isBg[idx] = true;
        q.Enqueue(idx);
      }
    };

    for (int x = 0; x < W; x++) {
      trySeed(x);
      trySeed((H - 1) * W + x);
    }
    for (int y = 0; y < H; y++) {
      trySeed(y * W);
      trySeed(y * W + (W - 1));
    }

    while (q.Count > 0) {
      int cur = q.Dequeue();
      int cx = cur % W, cy = cur / W;
      if (cx > 0) trySeed(cur - 1);
      if (cx < W - 1) trySeed(cur + 1);
      if (cy > 0) trySeed(cur - W);
      if (cy < H - 1) trySeed(cur + W);
    }

    // Flood-remove enclosed pure green pockets (gaps between hair strands / collar / fingers)
    for (int i = 0; i < W * H; i++) {
      if (isBg[i]) continue;
      int o = i * 4;
      if (IsEnclosedGreenPocket(src.RGBA[o], src.RGBA[o + 1], src.RGBA[o + 2])) {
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

    // Compute 3-pixel distance field from background for smooth edge matting & despill
    byte[] distBg = new byte[W * H];
    for (int i = 0; i < W * H; i++) distBg[i] = isBg[i] ? (byte)0 : (byte)255;
    for (int pass = 0; pass < 4; pass++) {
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
        if (a < 0.08) {
          dst.RGBA[o] = dst.RGBA[o + 1] = dst.RGBA[o + 2] = dst.RGBA[o + 3] = 0;
        } else {
          int despillG = Math.Min(g, (r + b) / 2);
          dst.RGBA[o]     = (byte)Math.Min(255, (int)Math.Round(r / a));
          dst.RGBA[o + 1] = (byte)Math.Min(255, (int)Math.Round(despillG / a));
          dst.RGBA[o + 2] = (byte)Math.Min(255, (int)Math.Round(b / a));
          dst.RGBA[o + 3] = (byte)Math.Round(a * 255.0);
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

  public static void ProcessOne(string inputPath, string outputPngPath, int size) {
    var raw = LoadBitmap(inputPath);
    var keyed = ChromaKeyAvatar(raw);
    using (var srcBmp = ToBitmap(keyed))
    using (var dstBmp = new Bitmap(size, size, PixelFormat.Format32bppArgb)) {
      using (var g = Graphics.FromImage(dstBmp)) {
        g.Clear(Color.Transparent);
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.SmoothingMode = SmoothingMode.HighQuality;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.CompositingQuality = CompositingQuality.HighQuality;
        g.DrawImage(srcBmp, new Rectangle(0, 0, size, size), new Rectangle(0, 0, srcBmp.Width, srcBmp.Height), GraphicsUnit.Pixel);
      }
      Directory.CreateDirectory(Path.GetDirectoryName(outputPngPath));
      dstBmp.Save(outputPngPath, ImageFormat.Png);
    }
  }
}
"@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing

if (-not (Get-Command cwebp -ErrorAction SilentlyContinue)) {
  throw "cwebp not found on PATH. Install libwebp (e.g. scoop install libwebp)."
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$expandedFiles = @()
foreach ($rawEntry in $Files) {
  foreach ($part in ($rawEntry -split ',')) {
    $trimmed = $part.Trim().Trim('"').Trim("'")
    if ($trimmed) { $expandedFiles += $trimmed }
  }
}

$pairs = @()
if ($expandedFiles.Count -gt 0) {
  foreach ($entry in $expandedFiles) {
    if ($entry -match '^(.+?)=(.+)$') {
      $pairs += [PSCustomObject]@{
        Src = Join-Path $InputDir $Matches[1]
        Name = $Matches[2]
      }
    } else {
      $srcPath = Join-Path $InputDir $entry
      $stem = [IO.Path]::GetFileNameWithoutExtension($entry)
      $pairs += [PSCustomObject]@{
        Src = $srcPath
        Name = $stem
      }
    }
  }
} else {
  Get-ChildItem -Path $InputDir -File | Where-Object { $_.Extension -in @('.png', '.jpg', '.jpeg', '.webp') } | ForEach-Object {
    $pairs += [PSCustomObject]@{
      Src = $_.FullName
      Name = [IO.Path]::GetFileNameWithoutExtension($_.Name)
    }
  }
}

$tmpDir = Join-Path $OutDir '.tmp-png'
New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null

try {
  foreach ($p in $pairs) {
    if (-not (Test-Path $p.Src)) {
      throw "Missing input file: $($p.Src)"
    }
    $pngPath = Join-Path $tmpDir "$($p.Name).png"
    $webpPath = Join-Path $OutDir "$($p.Name).webp"
    [AvatarBuilder]::ProcessOne($p.Src, $pngPath, $Size)
    & cwebp -quiet -q $Quality -alpha_q 100 -m 6 $pngPath -o $webpPath
    if ($LASTEXITCODE -ne 0) {
      throw "cwebp failed for $($p.Name)"
    }
    $bytes = (Get-Item $webpPath).Length
    Write-Host ("Built {0}.webp ({1}x{1}, {2:N1} KB)" -f $p.Name, $Size, ($bytes / 1024.0))
  }
} finally {
  if (Test-Path $tmpDir) {
    Remove-Item -Recurse -Force $tmpDir
  }
}

if ($PreviewOut -and (Get-Command magick -ErrorAction SilentlyContinue)) {
  $webpFiles = $pairs | ForEach-Object { Join-Path $OutDir "$($_.Name).webp" }
  $darkRow = Join-Path ([IO.Path]::GetDirectoryName($PreviewOut)) '.preview-dark.png'
  $lightRow = Join-Path ([IO.Path]::GetDirectoryName($PreviewOut)) '.preview-light.png'
  & magick montage @webpFiles -background "#141d18" -geometry "160x160+10+10" -tile "$($webpFiles.Count)x1" $darkRow
  & magick montage @webpFiles -background "#f7f1e6" -geometry "160x160+10+10" -tile "$($webpFiles.Count)x1" $lightRow
  & magick $darkRow $lightRow -append $PreviewOut
  Remove-Item -Force $darkRow, $lightRow -ErrorAction SilentlyContinue
  Write-Host "Preview sheet written to $PreviewOut"
}
