<#
.SYNOPSIS
  Headless IE11 profiling suite for the FluidJS canvas demo.
  Builds an IE-transpiled profiling-only unity HTML in profile/out/, drives a
  deterministic workload through hidden Internet Explorer via COM, and prints
  timing breakdowns + writes a JSON report. Production builds are untouched.
#>
param(
  [int]$Frames = 90,
  [int]$Warmup = 10,
  [int]$Width = 1366,
  [int]$Height = 768,
  [int]$SplatsPerFrame = 3,
  [int]$DocMode = 11,
  [int]$Runs = 1,
  [string]$ReportPath = 'profile/report.json'
)

# IE11 COM automation requires 32-bit Windows PowerShell 5.1.
if ([IntPtr]::Size -ne 4) {
  $ps32 = Join-Path $env:WINDIR 'SysWOW64\WindowsPowerShell\v1.0\powershell.exe'
  if (-not (Test-Path $ps32)) { throw "32-bit Windows PowerShell not found at $ps32" }
  $forward = @()
  foreach ($key in $PSBoundParameters.Keys) {
    $val = $PSBoundParameters[$key]
    if ($val -is [switch]) { if ($val) { $forward += "-$key" } }
    else { $forward += "-$key"; $forward += [string]$val }
  }
  & $ps32 -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath @forward
  exit $LASTEXITCODE
}

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$buildScript = Join-Path $PSScriptRoot 'build-profile.js'
$htmlPath = Join-Path $PSScriptRoot 'out\index.profile.html'

function Get-Median([double[]]$values) {
  if ($values.Count -eq 0) { return 0.0 }
  $sorted = @($values | Sort-Object)
  $mid = [int][math]::Floor($sorted.Count / 2)
  if (($sorted.Count % 2) -eq 0) { return ($sorted[$mid - 1] + $sorted[$mid]) / 2.0 }
  return [double]$sorted[$mid]
}

Write-Host "=== FluidJS IE profiler ===" -ForegroundColor Cyan

& node $buildScript "--docmode=$DocMode"
if ($LASTEXITCODE -ne 0) { throw "Profiling build failed (node exit $LASTEXITCODE)" }
if (-not (Test-Path $htmlPath)) { throw "Profiling HTML not generated: $htmlPath" }

$serveScript = Join-Path $PSScriptRoot 'serve.js'
$tcp = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
$tcp.Start()
$port = $tcp.LocalEndpoint.Port
$tcp.Stop()
$serverProc = Start-Process -FilePath 'node' -ArgumentList @("`"$serveScript`"", "$port") -PassThru -WindowStyle Hidden
$uri = "http://127.0.0.1:$port/index.profile.html"

$ready = $false
for ($i = 0; $i -lt 50; $i++) {
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $client.Connect('127.0.0.1', $port)
    $client.Close()
    $ready = $true
    break
  } catch { Start-Sleep -Milliseconds 100 }
}
if (-not $ready) { throw "Local profiling server failed to start on port $port" }

$ie = $null
try {
  $ie = New-Object -ComObject InternetExplorer.Application
  $ie.Visible = $false
  $ie.Silent = $true
  $ie.Navigate($uri)

  $deadline = (Get-Date).AddSeconds(25)
  while ($ie.ReadyState -ne 4 -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 100 }
  if ($ie.ReadyState -ne 4) { throw "IE did not finish loading $uri" }

  $win = $null
  while ((Get-Date) -lt $deadline) {
    try { $win = $ie.Document.parentWindow; if ($null -ne $win) { break } } catch {}
    Start-Sleep -Milliseconds 100
  }
  if ($null -eq $win) { throw 'Could not obtain IE parentWindow via COM' }

  $results = @()
  for ($run = 1; $run -le $Runs; $run++) {
    $js = "window.FluidProfiler.run({frames:$Frames,warmup:$Warmup,width:$Width,height:$Height,splatsPerFrame:$SplatsPerFrame})"
    $win.execScript($js, 'JScript')
    $title = [string]$ie.Document.title
    if (-not $title.StartsWith('{')) { throw "Profiler did not return JSON (run $run): $title" }
    $results += ($title | ConvertFrom-Json)
    Write-Host "Run $run/$Runs complete: $([math]::Round($results[-1].framesSummary.avgMsPerFrame, 2)) ms/frame"
  }

  # Aggregate across runs (median per function, median frame time).
  $functions = @{}
  foreach ($r in $results) {
    foreach ($fn in $r.functionsByTotal) {
      if (-not $functions.ContainsKey($fn.name)) { $functions[$fn.name] = @() }
      $functions[$fn.name] += [double]$fn.totalMs
    }
  }
  $fnTable = @()
  foreach ($name in $functions.Keys) {
    $sample = $results[0].functionsByTotal | Where-Object { $_.name -eq $name } | Select-Object -First 1
    $medianTotal = Get-Median $functions[$name]
    $avgFrame = Get-Median ([double[]]@($results | ForEach-Object { $_.framesSummary.avgMsPerFrame }))
    $fnTable += [pscustomobject]@{
      Name         = $name
      Calls        = $sample.calls
      CallsPerFrame = $sample.callsPerFrame
      TotalMs      = [math]::Round($medianTotal, 3)
      SelfMs       = [math]::Round($sample.selfMs, 3)
      AvgMs        = $sample.avgMs
      MaxMs        = $sample.maxMs
      PctOfFrame   = if ($avgFrame -gt 0) { [math]::Round(($medianTotal / ($avgFrame * $Frames)) * 100, 1) } else { 0 }
    }
  }
  $fnTable = @($fnTable | Sort-Object TotalMs -Descending)

  $envInfo = $results[-1].env
  $frameSummary = $results[-1].framesSummary
  $frameSummary.avgMsPerFrame = [math]::Round((Get-Median ([double[]]@($results | ForEach-Object { $_.framesSummary.avgMsPerFrame }))), 3)

  Write-Host ''
  Write-Host '--- Environment ---' -ForegroundColor Yellow
  Write-Host ("  UA: {0}" -f $envInfo.ua)
  Write-Host ("  DocumentMode: {0} | pointerEnabled: {1} | Wrapper overhead: {2} ms/call" -f $envInfo.docMode, $envInfo.pointerEnabled, $envInfo.wrapperOverheadMsPerCall)
  Write-Host ("  Canvas: {0} | Grid: {1} | Dye: {2} | Frames: {3} (warmup {4}, splats/frame {5})" -f $envInfo.canvas, $envInfo.grid, $envInfo.dyeGrid, $envInfo.frames, $envInfo.warmup, $envInfo.splatsPerFrame)

  Write-Host ''
  Write-Host '--- Frame summary (median) ---' -ForegroundColor Yellow
  Write-Host ("  Avg: {0} ms/frame (~{1} FPS) | p50: {2} | p95: {3} | max: {4} | total: {5} ms" -f `
    $frameSummary.avgMsPerFrame, $frameSummary.estFps, $frameSummary.p50MsPerFrame, $frameSummary.p95MsPerFrame, $frameSummary.maxMsPerFrame, $frameSummary.wallTotalMs)
  Write-Host ("  DyedFluid.step: {0} ms | Fluid.step: {1} ms | draw: {2} ms | drawImage: {3} ms | putImageData: {4} ms" -f `
    $frameSummary.dyedStepMs, $frameSummary.fluidStepMs, $frameSummary.drawMs, $frameSummary.drawImageMs, $frameSummary.putImageDataMs)

  Write-Host ''
  Write-Host '--- Functions by total time (median across runs) ---' -ForegroundColor Yellow
  $fnTable | Format-Table Name, Calls, CallsPerFrame, TotalMs, SelfMs, PctOfFrame, AvgMs, MaxMs -AutoSize | Out-String -Width 200 | Write-Host

  Write-Host '--- Top exclusive (self) time ---' -ForegroundColor Yellow
  $fnTable | Sort-Object SelfMs -Descending | Select-Object -First 8 Name, SelfMs, TotalMs, CallsPerFrame |
    Format-Table -AutoSize | Out-String -Width 120 | Write-Host

  $reportPath = if ([System.IO.Path]::IsPathRooted($ReportPath)) { $ReportPath } else { Join-Path $root $ReportPath }
  $reportDir = Split-Path -Parent $reportPath
  if (-not (Test-Path $reportDir)) { New-Item -ItemType Directory -Path $reportDir -Force | Out-Null }
  $aggregate = [pscustomobject]@{
    env = $envInfo
    framesSummary = $frameSummary
    runs = $results.Count
    functions = $fnTable
    rawRuns = $results
  }
  $aggregate | ConvertTo-Json -Depth 15 | Set-Content -Path $reportPath -Encoding UTF8
  Write-Host ("Report written: {0}" -f $reportPath) -ForegroundColor Green
}
finally {
  if ($null -ne $ie) {
    try { $ie.Quit() } catch {}
    try { [System.Runtime.InteropServices.Marshal]::ReleaseComObject($ie) | Out-Null } catch {}
  }
  if ($null -ne $serverProc) {
    try { Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue } catch {}
  }
}
