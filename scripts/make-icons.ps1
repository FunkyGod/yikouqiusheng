# Generate PWA icons (public/icons/*.png): dark teal bg + Tuanzi bird face.
# Usage: powershell -ExecutionPolicy Bypass -File scripts/make-icons.ps1
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\public\icons'
New-Item -ItemType Directory -Force -Path $out | Out-Null

function Color([int]$r, [int]$g, [int]$b, [int]$a = 255) {
  return [System.Drawing.Color]::FromArgb($a, $r, $g, $b)
}

function New-Icon([int]$size, [string]$file, [double]$inset) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
  $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, (Color 22 58 64), (Color 10 28 33), 90)
  $g.FillRectangle($bg, $rect)
  $glow = New-Object System.Drawing.Drawing2D.GraphicsPath
  $glow.AddEllipse([single]($size * 0.08), [single]($size * 0.05), [single]($size * 0.84), [single]($size * 0.84))
  $pgb = New-Object System.Drawing.Drawing2D.PathGradientBrush($glow)
  $pgb.CenterColor = Color 255 200 120 70
  $pgb.SurroundColors = @((Color 255 200 120 0))
  $g.FillPath($pgb, $glow)

  $S = [double]$size
  $cx = $S * 0.5
  $cy = $S * (0.5 + 0.05 * $inset)
  $r = $S * (0.36 - 0.08 * $inset)

  $teal = New-Object System.Drawing.SolidBrush((Color 46 196 182))
  $tealD = New-Object System.Drawing.SolidBrush((Color 34 167 155))
  $tealL = New-Object System.Drawing.SolidBrush((Color 98 220 205))
  $cream = New-Object System.Drawing.SolidBrush((Color 255 243 214))
  $orange = New-Object System.Drawing.SolidBrush((Color 255 159 28))
  $white = New-Object System.Drawing.SolidBrush((Color 255 255 255))
  $black = New-Object System.Drawing.SolidBrush((Color 22 22 22))
  $pink = New-Object System.Drawing.SolidBrush((Color 255 154 162))

  $g.FillEllipse($tealL, [single]($cx - $r * 0.34), [single]($cy - $r * 1.36), [single]($r * 0.42), [single]($r * 0.72))
  $g.FillEllipse($tealL, [single]($cx - $r * 0.04), [single]($cy - $r * 1.30), [single]($r * 0.36), [single]($r * 0.66))
  $g.FillEllipse($teal, [single]($cx - $r), [single]($cy - $r), [single]($r * 2), [single]($r * 1.96))
  $g.FillEllipse($cream, [single]($cx - $r * 0.62), [single]($cy - $r * 0.18), [single]($r * 1.24), [single]($r * 1.08))
  foreach ($sx in @(-1, 1)) {
    $ex = $cx + $sx * $r * 0.40
    $ey = $cy - $r * 0.24
    $g.FillEllipse($white, [single]($ex - $r * 0.30), [single]($ey - $r * 0.34), [single]($r * 0.60), [single]($r * 0.70))
    $g.FillEllipse($black, [single]($ex - $r * 0.17), [single]($ey - $r * 0.19), [single]($r * 0.34), [single]($r * 0.40))
    $g.FillEllipse($white, [single]($ex - $r * 0.02), [single]($ey - $r * 0.16), [single]($r * 0.13), [single]($r * 0.15))
  }
  foreach ($sx in @(-1, 1)) {
    $g.FillEllipse($pink, [single]($cx + $sx * $r * 0.74 - $r * 0.14), [single]($cy + $r * 0.10), [single]($r * 0.28), [single]($r * 0.16))
  }
  $beak = @(
    (New-Object System.Drawing.PointF([single]$cx, [single]($cy + $r * 0.02))),
    (New-Object System.Drawing.PointF([single]($cx + $r * 0.16), [single]($cy + $r * 0.16))),
    (New-Object System.Drawing.PointF([single]$cx, [single]($cy + $r * 0.34))),
    (New-Object System.Drawing.PointF([single]($cx - $r * 0.16), [single]($cy + $r * 0.16)))
  )
  $g.FillPolygon($orange, $beak)
  $g.FillEllipse($tealD, [single]($cx - $r * 1.02), [single]($cy + $r * 0.02), [single]($r * 0.42), [single]($r * 0.74))
  $g.FillEllipse($tealD, [single]($cx + $r * 0.60), [single]($cy + $r * 0.02), [single]($r * 0.42), [single]($r * 0.74))

  $g.Dispose()
  $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Output "icon $file $size"
}

New-Icon 192 'icon-192.png' 0.0
New-Icon 512 'icon-512.png' 0.0
New-Icon 512 'icon-maskable-512.png' 0.55
New-Icon 180 'apple-touch-icon.png' 0.15
