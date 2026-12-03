# tools/generate_icons.ps1
# Chrome Extension용 PNG 아이콘 16/48/128 생성 (System.Drawing 사용).
#
# 디자인:
#  - YouTube 빨강 (#FF0033) 둥근 사각형 배경
#  - 흰색 ▶ 플레이 삼각형 (중앙, 시각적 무게중심 보정)
#  - 우측 하단에 흰 원 + 빨간 ↓ 다운로드 화살표 (48/128에만, 16은 생략)
#
# 사용 (이 폴더에서):
#   powershell.exe -ExecutionPolicy Bypass -File generate_icons.ps1
#
# 출력: ../icons/icon{16,48,128}.png

Add-Type -AssemblyName System.Drawing

function New-Icon {
    param(
        [int]$Size,
        [string]$OutPath
    )

    $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.Clear([System.Drawing.Color]::Transparent)

    # 1. 빨간 둥근 사각형 배경
    $bgColor = [System.Drawing.Color]::FromArgb(255, 255, 0, 51)
    $bgBrush = New-Object System.Drawing.SolidBrush($bgColor)
    $cornerRadius = [int]($Size * 0.18)
    if ($cornerRadius -lt 2) { $cornerRadius = 2 }
    $bgPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $cornerRadius * 2
    $bgPath.AddArc(0, 0, $d, $d, 180, 90)
    $bgPath.AddArc($Size - $d, 0, $d, $d, 270, 90)
    $bgPath.AddArc($Size - $d, $Size - $d, $d, $d, 0, 90)
    $bgPath.AddArc(0, $Size - $d, $d, $d, 90, 90)
    $bgPath.CloseFigure()
    $g.FillPath($bgBrush, $bgPath)

    # 2. 흰색 플레이 삼각형
    # 주의: New-Object 생성자에 [Type]::Static을 인라인으로 넘기면 PowerShell이
    # 배열로 해석해 null로 들어가는 케이스 있음 — 변수에 담아 전달.
    $whiteColor = [System.Drawing.Color]::White
    $whiteBrush = New-Object System.Drawing.SolidBrush -ArgumentList $whiteColor
    $cx = $Size / 2.0
    $cy = $Size / 2.0
    $triH = $Size * 0.46
    $triW = $triH * 0.86
    $offX = $Size * 0.04
    $triPoints = @(
        (New-Object System.Drawing.PointF(($cx - $triW / 2 + $offX), ($cy - $triH / 2))),
        (New-Object System.Drawing.PointF(($cx - $triW / 2 + $offX), ($cy + $triH / 2))),
        (New-Object System.Drawing.PointF(($cx + $triW / 2 + $offX), $cy))
    )
    $g.FillPolygon($whiteBrush, $triPoints)

    # 3. 다운로드 뱃지 (Size >= 40에서만)
    if ($Size -ge 40) {
        $badge = [int]($Size * 0.36)
        $bx = $Size - $badge - [int]($Size * 0.02)
        $by = $Size - $badge - [int]($Size * 0.02)
        $g.FillEllipse($whiteBrush, $bx, $by, $badge, $badge)

        $arrowBrush = New-Object System.Drawing.SolidBrush($bgColor)
        $aCx = $bx + $badge / 2.0
        $aTop = $by + $badge * 0.22
        $aBot = $by + $badge * 0.78
        $stemH = ($aBot - $aTop) * 0.55
        $stemW = $badge * 0.16
        $headW = $badge * 0.5

        $arrowPoints = @(
            (New-Object System.Drawing.PointF(($aCx - $stemW / 2), $aTop)),
            (New-Object System.Drawing.PointF(($aCx + $stemW / 2), $aTop)),
            (New-Object System.Drawing.PointF(($aCx + $stemW / 2), ($aTop + $stemH))),
            (New-Object System.Drawing.PointF(($aCx + $headW / 2), ($aTop + $stemH))),
            (New-Object System.Drawing.PointF($aCx, $aBot)),
            (New-Object System.Drawing.PointF(($aCx - $headW / 2), ($aTop + $stemH))),
            (New-Object System.Drawing.PointF(($aCx - $stemW / 2), ($aTop + $stemH)))
        )
        $g.FillPolygon($arrowBrush, $arrowPoints)
    }

    $bmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $bmp.Dispose()
    $fileLen = (Get-Item $OutPath).Length
    Write-Host "  -> ${OutPath} : ${Size}x${Size}, ${fileLen} bytes"
}

# 절대 경로로 직접 지정 (Join-Path + .. 조합이 환경에 따라 불안정)
$iconsDir = "c:\Contents\code_\youtube-video-collector\icons"
if (-not (Test-Path $iconsDir)) {
    New-Item -ItemType Directory -Path $iconsDir -Force | Out-Null
}

Write-Host "Generating icons in: $iconsDir"
New-Icon -Size 16  -OutPath "$iconsDir\icon16.png"
New-Icon -Size 48  -OutPath "$iconsDir\icon48.png"
New-Icon -Size 128 -OutPath "$iconsDir\icon128.png"
Write-Host "Done."
