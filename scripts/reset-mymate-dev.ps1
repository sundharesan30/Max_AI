$ErrorActionPreference = 'Stop'

$workspace = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\')
$workspaceNeedle = $workspace.ToLowerInvariant()
$managedNames = @('node.exe', 'electron.exe')
$blockedPorts = @(5000, 5180)

function Stop-VerifiedPortOwner([int]$port) {
  $listener = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if ($null -eq $listener) { return $false }

  $owner = Get-Process -Id $listener.OwningProcess -ErrorAction SilentlyContinue
  if ($null -eq $owner -or $owner.ProcessName -ne 'node') { return $false }

  try {
    if ($port -eq 5000) {
      $health = Invoke-RestMethod -Uri 'http://127.0.0.1:5000/health' -TimeoutSec 2
      if ($health.success -ne $true -or $health.data.status -ne 'ok') { return $false }
    } else {
      $page = Invoke-WebRequest -Uri 'http://127.0.0.1:5180' -UseBasicParsing -TimeoutSec 2
      if ($page.Content -notmatch '<title>MAX</title>' -and $page.Content -notmatch '<title>MyMate AI</title>') { return $false }
    }
  } catch {
    return $false
  }

  Stop-Process -Id $listener.OwningProcess -Force -ErrorAction SilentlyContinue
  return $true
}

try {
  $processes = @(Get-CimInstance Win32_Process)
} catch {
  # Some non-admin shells cannot read Win32_Process command lines. In that
  # case, remove Electron executables installed inside this workspace and
  # stop port owners only after their HTTP response identifies MAX.
  $fallbackCount = 0
  Get-Process electron -ErrorAction SilentlyContinue | ForEach-Object {
    $executablePath = [string]$_.Path
    if ($executablePath.ToLowerInvariant().Contains($workspaceNeedle)) {
      Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
      $fallbackCount += 1
    }
  }
  foreach ($port in $blockedPorts) {
    if (Stop-VerifiedPortOwner $port) { $fallbackCount += 1 }
  }
  if ($fallbackCount -gt 0) {
    Start-Sleep -Milliseconds 700
    Write-Host "Stopped $fallbackCount previous MAX development processes."
  }
  $processes = @()
}

$byParent = @{}
foreach ($process in $processes) {
  $parentId = [int]$process.ParentProcessId
  if (-not $byParent.ContainsKey($parentId)) {
    $byParent[$parentId] = [System.Collections.Generic.List[object]]::new()
  }
  $byParent[$parentId].Add($process)
}

$ownedIds = [System.Collections.Generic.HashSet[int]]::new()
$queue = [System.Collections.Generic.Queue[int]]::new()

foreach ($process in $processes) {
  if ($managedNames -notcontains $process.Name) { continue }
  $commandLine = [string]$process.CommandLine
  $executablePath = [string]$process.ExecutablePath
  $belongsToWorkspace = $commandLine.ToLowerInvariant().Contains($workspaceNeedle) `
    -or $executablePath.ToLowerInvariant().Contains($workspaceNeedle)
  if (-not $belongsToWorkspace) { continue }
  if ($ownedIds.Add([int]$process.ProcessId)) {
    $queue.Enqueue([int]$process.ProcessId)
  }
}

while ($queue.Count -gt 0) {
  $parentId = $queue.Dequeue()
  if (-not $byParent.ContainsKey($parentId)) { continue }
  foreach ($child in $byParent[$parentId]) {
    $childId = [int]$child.ProcessId
    if ($ownedIds.Add($childId)) {
      $queue.Enqueue($childId)
    }
  }
}

if ($ownedIds.Count -gt 0) {
  $depthById = @{}
  function Get-ProcessDepth([int]$processId) {
    if ($depthById.ContainsKey($processId)) { return $depthById[$processId] }
    $depth = 0
    $cursor = $processes | Where-Object { [int]$_.ProcessId -eq $processId } | Select-Object -First 1
    while ($null -ne $cursor -and $ownedIds.Contains([int]$cursor.ParentProcessId)) {
      $depth += 1
      $cursor = $processes | Where-Object { [int]$_.ProcessId -eq [int]$cursor.ParentProcessId } | Select-Object -First 1
    }
    $depthById[$processId] = $depth
    return $depth
  }

  $orderedIds = @($ownedIds) | Sort-Object { Get-ProcessDepth $_ } -Descending
  foreach ($processId in $orderedIds) {
    Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 700
  Write-Host "Stopped $($ownedIds.Count) previous MAX development processes."
}

$listeners = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $blockedPorts -contains $_.LocalPort })

if ($listeners.Count -gt 0) {
  $summary = ($listeners |
    Sort-Object LocalPort -Unique |
    ForEach-Object { "port $($_.LocalPort) (PID $($_.OwningProcess))" }) -join ', '
  throw "MAX cannot start because $summary is owned by another application. Close that application and run npm run dev again."
}
