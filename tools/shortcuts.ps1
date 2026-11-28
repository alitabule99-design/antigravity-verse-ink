# Verse Ink：改造 / 还原 Antigravity 的桌面和开始菜单快捷方式
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\shortcuts.ps1 -Action install
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\shortcuts.ps1 -Action restore
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\shortcuts.ps1 -Action status
#
# install：先把原快捷方式备份到 %LOCALAPPDATA%\verse-ink\shortcut-backup，再改成
#          「带调试端口启动 Antigravity + 隐藏运行 node verse-ink.mjs --auto」。图标和应用标识（AUMID）保持不变。
# restore：用备份把快捷方式原样还原。

param(
  [ValidateSet('install', 'restore', 'status')]
  [string]$Action = 'status',
  # 仅测试用：指定要扫描的目录和状态目录，不碰真实快捷方式
  [string[]]$Dirs = @(),
  [string]$StateDir = ''
)

$ErrorActionPreference = 'Stop'
# 用 -File 调用时数组参数会作为一个逗号分隔的字符串传进来
$Dirs = @($Dirs | ForEach-Object { $_ -split ',' } | Where-Object { $_ })
$root = Split-Path -Parent $PSScriptRoot
$stateDir = if ($StateDir) { $StateDir } else { Join-Path $env:LOCALAPPDATA 'verse-ink' }
$backupDir = Join-Path $stateDir 'shortcut-backup'
$manifestPath = Join-Path $backupDir 'manifest.json'
$psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$shell = New-Object -ComObject WScript.Shell
$shellApp = New-Object -ComObject Shell.Application

function Get-Aumid([string]$lnk) {
  $item = $shellApp.Namespace((Split-Path $lnk)).ParseName((Split-Path $lnk -Leaf))
  if ($item) { return [string]$item.ExtendedProperty('System.AppUserModel.ID') }
  return ''
}

function Test-Ours($link) {
  return ($link.TargetPath -like '*\powershell.exe') -and ($link.Arguments -like '*verse-ink.mjs*')
}

function Find-AntigravityShortcuts {
  $dirs = if ($Dirs.Count) { $Dirs } else { @([Environment]::GetFolderPath('Desktop'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs')) }
  foreach ($d in $dirs) {
    Get-ChildItem -LiteralPath $d -Recurse -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object {
      $link = $shell.CreateShortcut($_.FullName)
      $ours = Test-Ours $link
      if ($ours -or ($link.TargetPath -like '*\Antigravity.exe')) {
        [pscustomobject]@{ Path = $_.FullName; Ours = $ours; Link = $link }
      }
    }
  }
}

function Read-Manifest {
  if (Test-Path -LiteralPath $manifestPath) {
    $obj = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $map = @{}
    foreach ($p in $obj.PSObject.Properties) { $map[$p.Name] = [string]$p.Value }
    return $map
  }
  return @{}
}

function Save-Manifest($map) {
  New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
  $json = ($map | ConvertTo-Json)
  [IO.File]::WriteAllText($manifestPath, $json, (New-Object Text.UTF8Encoding $false))
}

function Quote-Single([string]$s) { return "'" + $s.Replace("'", "''") + "'" }

if ($Action -eq 'status') {
  $found = @(Find-AntigravityShortcuts)
  if (-not $found.Count) { Write-Host '没有找到 Antigravity 的快捷方式。' }
  foreach ($s in $found) {
    $state = if ($s.Ours) { '已改造（Verse Ink）' } else { '原版' }
    Write-Host ("{0}  [{1}]  AUMID={2}" -f $s.Path, $state, (Get-Aumid $s.Path))
  }
  exit 0
}

if ($Action -eq 'install') {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw '找不到 node，请先安装 Node.js 22 或更高版本。' }
  $map = Read-Manifest
  $found = @(Find-AntigravityShortcuts)
  if (-not $found.Count) { Write-Host '没有找到 Antigravity 的快捷方式。'; exit 1 }
  New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

  foreach ($s in $found) {
    if ($s.Ours) { Write-Host "已经改造过，跳过：$($s.Path)"; continue }

    # 备份（快捷方式被 Antigravity 更新重置后再运行，会用当前原版刷新备份）
    $name = [IO.Path]::GetFileNameWithoutExtension($s.Path)
    $tag = [BitConverter]::ToString([Security.Cryptography.MD5]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($s.Path.ToLowerInvariant()))).Replace('-', '').Substring(0, 8)
    $backup = Join-Path $backupDir "$name-$tag.lnk"
    Copy-Item -LiteralPath $s.Path -Destination $backup -Force
    $map[$s.Path] = $backup

    $aumid = Get-Aumid $s.Path
    $exe = $s.Link.TargetPath
    $cmd = "Start-Process -FilePath $(Quote-Single $exe) -ArgumentList '--remote-debugging-port=0'; " +
           "Start-Process -FilePath node -ArgumentList 'verse-ink.mjs','--auto' -WorkingDirectory $(Quote-Single $root) -WindowStyle Hidden"

    $link = $s.Link
    $link.TargetPath = $psExe
    $link.Arguments = "-NoProfile -WindowStyle Hidden -Command `"$cmd`""
    $link.WorkingDirectory = $root
    $link.WindowStyle = 7
    $link.IconLocation = "$exe,0"
    $link.Description = 'Antigravity (Verse Ink)'
    $link.Save()

    $after = Get-Aumid $s.Path
    if ($after -ne $aumid) {
      Copy-Item -LiteralPath $backup -Destination $s.Path -Force
      Write-Warning "应用标识（AUMID）没能保留（原 $aumid，改后 $after），已还原这个快捷方式：$($s.Path)"
      continue
    }
    Write-Host "已改造：$($s.Path)（AUMID $aumid 保持不变）"
  }
  Save-Manifest $map
  Write-Host "备份位置：$backupDir"
  Write-Host '完全退出 Antigravity 后，从桌面或开始菜单打开即可自动带上皮肤。'
  exit 0
}

if ($Action -eq 'restore') {
  $map = Read-Manifest
  if (-not $map.Count) { Write-Host '没有备份记录，无需还原。'; exit 0 }
  foreach ($path in @($map.Keys)) {
    $backup = $map[$path]
    if (Test-Path -LiteralPath $backup) {
      Copy-Item -LiteralPath $backup -Destination $path -Force
      Write-Host "已还原：$path"
      $map.Remove($path)
    } else {
      Write-Warning "找不到备份：$backup"
    }
  }
  if ($map.Count) { Save-Manifest $map } else { Remove-Item -LiteralPath $backupDir -Recurse -Force }
  exit 0
}
