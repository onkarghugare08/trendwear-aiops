<#
Runs Incident Helper with TrendWear's own runbooks and reports folder.

  .\aiops\incident.ps1 ingest                      index aiops\runbooks (again after editing them)
  .\aiops\incident.ps1 analyze backend             explain one container's errors
  .\aiops\incident.ps1 report frontend backend     write an incident report to aiops\reports
#>
[CmdletBinding(PositionalBinding = $false)]
param(
    [Parameter(Mandatory, Position = 0)][ValidateSet('ingest', 'analyze', 'report')][string]$Command,
    [Parameter(Position = 1, ValueFromRemainingArguments)][ValidateSet('frontend', 'backend', 'mongo', 'redis')][string[]]$Service,
    [string]$Since = '1h',
    [string]$HelperPath = $(if ($env:INCIDENT_HELPER) { $env:INCIDENT_HELPER } else { "$PSScriptRoot\..\..\Incident Helper" })
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path "$HelperPath\pyproject.toml")) { throw "Incident Helper not found at $HelperPath. Set INCIDENT_HELPER to its folder." }
if ($Command -ne 'ingest' -and -not $Service) { throw 'Name at least one service: frontend, backend, mongo or redis.' }

# Its own collection, so runbooks of other projects are never matched
$settings = @{
    CHROMA_COLLECTION = 'trendwear'
    RUNBOOKS_DIR      = "$PSScriptRoot\runbooks"
    REPORTS_DIR       = "$PSScriptRoot\reports"
}
$previous = @{}
foreach ($name in $settings.Keys) {
    $previous[$name] = [Environment]::GetEnvironmentVariable($name)
    [Environment]::SetEnvironmentVariable($name, $settings[$name])
}
try {
    docker compose --project-directory $HelperPath up -d chroma 2>&1 | Out-Null
    if ($LASTEXITCODE) { throw 'Chroma did not start. Is Docker running?' }
    $containers = @($Service | Where-Object { $_ } | ForEach-Object { "trendwear-aiops-$_-1" })
    switch ($Command) {
        'ingest'  { uv run --directory $HelperPath incident-ingest }
        'analyze' { foreach ($c in $containers) { uv run --directory $HelperPath incident docker $c --since $Since } }
        'report'  { uv run --directory $HelperPath incident report @containers --since $Since }
    }
    if ($LASTEXITCODE) { throw "Incident Helper failed (exit code $LASTEXITCODE)." }
}
finally {
    foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name]) }
}
