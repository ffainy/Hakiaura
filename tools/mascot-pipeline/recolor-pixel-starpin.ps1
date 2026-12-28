param(
  [string]$PixelDir = (Join-Path $PSScriptRoot '..\..\assets\mascot\hakimi-pixel'),
  [string]$PreviewOut = ''
)

$ErrorActionPreference = 'Stop'

if ($PSVersionTable.PSEdition -ne 'Desktop') {
  $winPs = Get-Command powershell.exe -ErrorAction SilentlyContinue
  if (-not $winPs) { throw 'System.Drawing requires Windows PowerShell (powershell.exe).' }
  $fwd = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $PSCommandPath, '-PixelDir', $PixelDir)
  if ($PreviewOut) { $fwd += @('-PreviewOut', $PreviewOut) }
  & $winPs.Source @fwd
  exit $LASTEXITCODE
}

Add-Type -AssemblyName System.Drawing

function RecolorStarPin([string]$filePath, [string]$fileName) {
  $srcBytes = [IO.File]::ReadAllBytes($filePath)
  $ms = New-Object IO.MemoryStream(,$srcBytes)
  $bmp = [Drawing.Bitmap]::new($ms)
  $W = $bmp.Width; $H = $bmp.Height

  $isSleep = $fileName -like 'sleeping*'
  $isDrag = $fileName -like 'drag*'
  if ($isSleep) {
    $xMin = 35; $xMax = 49; $yMin = 26; $yMax = 39
  } elseif ($isDrag) {
    $xMin = 33; $xMax = 46; $yMin = 14; $yMax = 26
  } else {
    $xMin = 41; $xMax = 57; $yMin = 19; $yMax = 35
  }

  $isSeed = New-Object 'bool[,]' $W, $H
  $isCand = New-Object 'bool[,]' $W, $H
  for ($y = $yMin; $y -le $yMax; $y++) {
    for ($x = $xMin; $x -le $xMax; $x++) {
      $c = $bmp.GetPixel($x, $y)
      if ($c.A -lt 128) { continue }
      $r = $c.R; $g = $c.G; $b = $c.B
      if (($r - $b) -ge 45 -and ($g - $b) -ge 22 -and $r -ge 180) {
        $isSeed[$x, $y] = $true
        $isCand[$x, $y] = $true
      } elseif ((($r - $b) -ge 24 -and ($g - $b) -ge 10 -and $r -ge 95 -and $b -le 215) -or ($r -ge 242 -and $g -ge 235 -and $b -ge 225)) {
        $isCand[$x, $y] = $true
      }
    }
  }

  $vis = New-Object 'bool[,]' $W, $H
  $bestComp = @()
  $bestSeeds = 0
  for ($y = $yMin; $y -le $yMax; $y++) {
    for ($x = $xMin; $x -le $xMax; $x++) {
      if (-not $isSeed[$x, $y] -or $vis[$x, $y]) { continue }
      $q = New-Object 'System.Collections.Generic.Queue[int[]]'
      $comp = New-Object 'System.Collections.Generic.List[int[]]'
      $seeds = 0
      $q.Enqueue(@($x, $y))
      $vis[$x, $y] = $true
      while ($q.Count -gt 0) {
        $p = $q.Dequeue()
        $px = $p[0]; $py = $p[1]
        $comp.Add($p)
        if ($isSeed[$px, $py]) { $seeds++ }
        for ($dy = -1; $dy -le 1; $dy++) {
          for ($dx = -1; $dx -le 1; $dx++) {
            if ($dx -eq 0 -and $dy -eq 0) { continue }
            $nx = $px + $dx; $ny = $py + $dy
            if ($nx -lt $xMin -or $nx -gt $xMax -or $ny -lt $yMin -or $ny -gt $yMax) { continue }
            if ($vis[$nx, $ny] -or (-not $isCand[$nx, $ny])) { continue }
            $nc = $bmp.GetPixel($nx, $ny)
            if ($nc.R -gt 232 -and $nc.G -gt 195 -and $nc.B -gt 168 -and $nc.B -lt 220 -and ($ny -gt ($yMin + 10) -and $nx -lt ($xMin + 5))) { continue }
            $vis[$nx, $ny] = $true
            $q.Enqueue(@($nx, $ny))
          }
        }
      }
      if ($seeds -gt $bestSeeds) {
        $bestSeeds = $seeds
        $bestComp = $comp.ToArray()
      }
    }
  }

  $changed = 0
  if ($bestSeeds -ge 3) {
    $sx = 0.0; $sy = 0.0; $sn = 0
    foreach ($p in $bestComp) {
      $c = $bmp.GetPixel($p[0], $p[1])
      $lum = 0.299 * $c.R + 0.587 * $c.G + 0.114 * $c.B
      if ($lum -ge 145) { $sx += $p[0]; $sy += $p[1]; $sn++ }
    }
    if ($sn -eq 0) { $sn = 1 }
    $cx = $sx / $sn; $cy = $sy / $sn

    foreach ($p in $bestComp) {
      $px = $p[0]; $py = $p[1]
      $c = $bmp.GetPixel($px, $py)
      $lum = 0.299 * $c.R + 0.587 * $c.G + 0.114 * $c.B
      $dx = $px - $cx; $dy = $py - $cy
      $dist = [Math]::Sqrt($dx * $dx + $dy * $dy)

      if ($lum -lt 135) {
        $newC = [Drawing.Color]::FromArgb($c.A, 108, 78, 122)
      } elseif ($dist -lt 1.25 -or $lum -ge 242) {
        $newC = [Drawing.Color]::FromArgb($c.A, 250, 238, 255)
      } else {
        if ($dx -le 0 -and $dy -le 0) {
          $newC = if ($lum -ge 210) { [Drawing.Color]::FromArgb($c.A, 246, 198, 248) } else { [Drawing.Color]::FromArgb($c.A, 226, 150, 238) }
        } elseif ($dx -gt 0 -and $dy -le 0) {
          $newC = if ($lum -ge 210) { [Drawing.Color]::FromArgb($c.A, 242, 164, 236) } else { [Drawing.Color]::FromArgb($c.A, 206, 122, 228) }
        } elseif ($dx -le 0 -and $dy -gt 0) {
          $newC = if ($lum -ge 210) { [Drawing.Color]::FromArgb($c.A, 164, 224, 255) } else { [Drawing.Color]::FromArgb($c.A, 120, 194, 252) }
        } else {
          $newC = if ($lum -ge 210) { [Drawing.Color]::FromArgb($c.A, 174, 164, 252) } else { [Drawing.Color]::FromArgb($c.A, 136, 124, 238) }
        }
      }
      $bmp.SetPixel($px, $py, $newC)
      $changed++
    }
    $bmp.Save($filePath, [Drawing.Imaging.ImageFormat]::Png)
  }

  $bmp.Dispose()
  $ms.Dispose()
  return $changed
}

$files = Get-ChildItem (Join-Path $PixelDir '*_body.png') | Sort-Object Name
$updated = 0
foreach ($f in $files) {
  $n = RecolorStarPin $f.FullName $f.Name
  if ($n -gt 0) { $updated++ }
  else { Write-Warning "No gold star-pin found in $($f.Name)" }
}
Write-Host "Updated star-pin in $updated / $($files.Count) pixel body sprites."

if ($PreviewOut -and (Get-Command magick -ErrorAction SilentlyContinue)) {
  & magick montage ($files | ForEach-Object FullName) -background '#141d18' -filter point -resize '144x136' -geometry '144x136+6+6' -tile 6x $PreviewOut
  Write-Host "Preview written to $PreviewOut"
}
