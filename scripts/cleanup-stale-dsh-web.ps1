<#
.SYNOPSIS
    清理本机残留的 DSH web 开发服务器进程，并在前后报告可用内存。
    Kill stale DSH web dev-server processes on this machine and report available memory before/after.

.DESCRIPTION
    背景 / Background:
    每次验证都会用 `pnpm --dir deepseek\deepseek-harness dsh web --port <n>` 拉起一个开发服务器，
    而会话结束时这些进程往往不会被关掉；几十个实例叠加能把 32 GB 内存吃到 98%。
    Each verification run starts `pnpm ... dsh web --port <n>`; those servers usually outlive the
    session, and dozens of instances piled up until 32 GB of RAM hit 98% used.

    本脚本只匹配「dsh web --port」调用链上的进程并直接结束它们；它从不向上追溯父进程，
    因此绝不会误杀桌面宿主 DeepSeek Harness.exe（那是正在跑本会话的程序）。
    This script only matches processes on the `dsh web --port` call chain and stops them directly.
    It never walks up to parents, so it can never hit the desktop host DeepSeek Harness.exe.

    实际匹配的三类命令行 / The three command-line shapes that get matched:
      1. node --import tsx/esm apps/cli/src/bin.ts web --port 3704 --no-open
      2. node pnpm.cjs --dir deepseek\deepseek-harness dsh web --port 3660 --no-open
      3. cmd.exe /d /s /c "... pnpm ^"dsh^" ^"web^" ^"--port^" ^"3100^" ..."
         （第 3 类的引号被 cmd 转义，需先去掉 ^ 和 " 再判断 / quotes are cmd-escaped, normalize first）

.PARAMETER KeepPort
    要保留的端口（例如正在使用的那个实例）。Keep these ports alive.

.PARAMETER ReportOnly
    只报告命中项，不结束任何进程。Report matches without killing anything.

.EXAMPLE
    powershell -NoProfile -File scripts\cleanup-stale-dsh-web.ps1 -ReportOnly
    powershell -NoProfile -File scripts\cleanup-stale-dsh-web.ps1 -KeepPort 3080
#>
[CmdletBinding()]
param(
    [int[]]$KeepPort = @(),
    [switch]$ReportOnly
)

$ErrorActionPreference = 'Stop'

# 桌面宿主进程名，永远不会出现在清理目标里 / Desktop host name, never a cleanup target.
$HOST_PROCESS_NAME = 'DeepSeek Harness.exe'

function Get-MemorySnapshot {
    # 采样一次物理内存 / Sample physical memory once.
    $os = Get-CimInstance Win32_OperatingSystem
    $totalMB = [math]::Round($os.TotalVisibleMemorySize / 1024, 0)
    $freeMB = [math]::Round($os.FreePhysicalMemory / 1024, 0)
    [pscustomobject]@{
        FreeMB  = $freeMB
        UsedPct = [math]::Round(($totalMB - $freeMB) / $totalMB * 100, 1)
    }
}

function Get-DshDevServerPort {
    # 从命令行解析端口；转义形式 --port^" ^"3700^" 也能匹配。
    # Extract the port; escaped forms like --port^" ^"3700^" are matched too.
    param([string]$CommandLine)
    if ($CommandLine -notmatch '--port\D{0,8}(\d+)') { return $null }
    return [int]$Matches[1]
}

function Test-IsDshWebLauncher {
    # 判断一个进程是否属于 `dsh web --port` 调用链。
    # Decide whether a process belongs to a `dsh web --port` call chain.
    param([string]$RawCommandLine)

    if (-not $RawCommandLine) { return $false }
    # 去掉 cmd 的 ^ 转义与引号，让三种命令行形态统一 / strip cmd escapes and quotes.
    $cmdline = ($RawCommandLine -replace '\^', '') -replace '"', ''
    if ($cmdline -notmatch '--port') { return $false }

    # 形态 1：直接执行 CLI 入口 / shape 1: run the CLI entry directly.
    if ($cmdline -match 'bin\.ts web --port') { return $true }

    # 形态 2/3：经 pnpm 转发的 dsh web 调用 / shapes 2 & 3: dsh web forwarded through pnpm.
    return ($cmdline -match '\bdsh web\b' -or $cmdline -match '\bdsh .{0,40} web\b|web .{0,40} --port')
}

$before = Get-MemorySnapshot
Write-Host ("[before ] free={0} MB, used={1}%" -f $before.FreeMB, $before.UsedPct)

$hits = @()
foreach ($proc in (Get-CimInstance Win32_Process)) {
    if ($proc.Name -eq $HOST_PROCESS_NAME) { continue }          # 宿主安全线 / host safety line
    if ($proc.ProcessId -eq $PID) { continue }                   # 不匹配自己 / never match self
    if (-not (Test-IsDshWebLauncher -RawCommandLine $proc.CommandLine)) { continue }

    $port = Get-DshDevServerPort -CommandLine $proc.CommandLine
    if ($null -eq $port) { continue }
    if ($KeepPort -contains $port) { continue }

    $runtime = Get-Process -Id $proc.ProcessId -ErrorAction SilentlyContinue
    $hits += [pscustomobject]@{
        Pid     = $proc.ProcessId
        Port    = $port
        Name    = $proc.Name
        WS_MB   = if ($runtime) { [math]::Round($runtime.WorkingSet64 / 1MB, 0) } else { 0 }
        Started = if ($runtime) { $runtime.StartTime.ToString('MM-dd HH:mm') } else { '?' }
    }
}

if ($hits.Count -eq 0) {
    Write-Host '[cleanup] no stale dsh web dev server found.'
    exit 0
}

$hits | Sort-Object Port, Pid | Format-Table -AutoSize | Out-String -Width 120 | Write-Host
$totalWSmb = [math]::Round(($hits | Measure-Object WS_MB -Sum).Sum, 0)
$ports = ($hits | Select-Object -ExpandProperty Port -Unique | Sort-Object) -join ', '
Write-Host ("[cleanup] {0} processes on ports {1}, working set {2} MB" -f $hits.Count, $ports, $totalWSmb)

if ($ReportOnly) {
    Write-Host '[cleanup] report only, nothing killed.'
    exit 0
}

foreach ($hit in $hits) {
    # 直接结束命中的进程（不 /T），避免顺带杀掉宿主派生出来的其他子进程。
    # Stop matched processes directly (no /T) so other host children are never touched.
    try {
        Stop-Process -Id $hit.Pid -Force -ErrorAction Stop
    } catch {
        Write-Warning ("failed to stop pid {0}: {1}" -f $hit.Pid, $_.Exception.Message)
    }
}

Start-Sleep -Seconds 3
$after = Get-MemorySnapshot
Write-Host ("[after  ] free={0} MB, used={1}%, reclaimed={2} MB" -f `
        $after.FreeMB, $after.UsedPct, ($after.FreeMB - $before.FreeMB))
