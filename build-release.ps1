$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

$tauriConf = Get-Content (Join-Path $root "src-tauri\tauri.conf.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$version = $tauriConf.version

Write-Host "==================================================" -ForegroundColor Cyan
Write-Host "  KuroHub v$version Windows 绿色单文件本地打包" -ForegroundColor Cyan
Write-Host "==================================================" -ForegroundColor Cyan

Write-Host "[1/3] 构建 React + Tailwind 前端..." -ForegroundColor Cyan
Set-Location $root
npm run build
if ($LASTEXITCODE -ne 0) { throw "前端构建失败" }

Write-Host "[2/3] 编译 Rust + Tauri 2 单文件成品（自动脱敏编译路径）..." -ForegroundColor Cyan
Set-Location (Join-Path $root "src-tauri")
$sep = [char]0x1f
$env:CARGO_ENCODED_RUSTFLAGS = "--remap-path-prefix=$env:USERPROFILE=/user$sep--remap-path-prefix=$root=/kurohub"
cargo build --release --features custom-protocol
Remove-Item Env:CARGO_ENCODED_RUSTFLAGS -ErrorAction SilentlyContinue
if ($LASTEXITCODE -ne 0) { throw "Rust 编译失败" }

$builtExe = Join-Path $root "src-tauri\target\release\wuwa-channel-sync.exe"
$destExe  = Join-Path $root "KuroHub.exe"

Write-Host "[3/3] 复制成品到 $destExe ..." -ForegroundColor Cyan
foreach ($procName in @("KuroHub", "WuwaChannelSync")) {
    $running = Get-Process -Name $procName -ErrorAction SilentlyContinue
    if ($running) {
        Write-Host "检测到运行中的 $procName，自动关闭后覆盖..." -ForegroundColor Yellow
        $running | Stop-Process -Force
        Start-Sleep -Milliseconds 400
    }
}
Copy-Item $builtExe $destExe -Force

$fileInfo = Get-Item $destExe
$sizeMb = [Math]::Round($fileInfo.Length / 1MB, 2)
$sha256 = (Get-FileHash $destExe -Algorithm SHA256).Hash

Write-Host ""
Write-Host "打包完成！" -ForegroundColor Green
Write-Host "  成品路径 : $destExe" -ForegroundColor White
Write-Host "  版本号   : v$version" -ForegroundColor White
Write-Host "  文件大小 : $sizeMb MB" -ForegroundColor White
Write-Host "  SHA-256  : $sha256" -ForegroundColor White
Write-Host ""
Write-Host "如需发布到 GitHub Releases（供软件内检查更新）：" -ForegroundColor Cyan
Write-Host "  1. 打开 https://github.com/kohlarnhin/KuroHub/releases/new" -ForegroundColor Gray
Write-Host "  2. Tag 填写 v$version（与 Cargo.toml / tauri.conf.json 保持一致）" -ForegroundColor Gray
Write-Host "  3. 上传本目录下的 KuroHub.exe 作为 Release 附件并发布即可" -ForegroundColor Gray
