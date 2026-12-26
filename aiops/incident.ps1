<#
Runs Incident Helper with TrendWear's own runbooks and reports folder.

  .\aiops\incident.ps1 ingest                      index aiops\runbooks (again after editing them)
  .\aiops\incident.ps1 analyze backend             explain one container's errors
  .\aiops\incident.ps1 report frontend backend     write an incident report to aiops\reports

On EKS (reads only the cluster in infra\.kubeconfig, as the read-only account incident-reader):
  .\aiops\incident.ps1 ingest -Kubernetes          index aiops\runbooks-k8s
  .\aiops\incident.ps1 report backend mongo -Kubernetes
  .\aiops\incident.ps1 watch                       write a report whenever an alert fires
#>
[CmdletBinding(PositionalBinding = $false)]
param(
    [Parameter(Mandatory, Position = 0)][ValidateSet('ingest', 'analyze', 'report', 'watch')][string]$Command,
    [Parameter(Position = 1, ValueFromRemainingArguments)][ValidateSet('frontend', 'backend', 'mongo', 'redis')][string[]]$Service,
    [string]$Since = '1h',
    [switch]$Kubernetes,
    [string]$HelperPath = $(if ($env:INCIDENT_HELPER) { $env:INCIDENT_HELPER } else { "$PSScriptRoot\..\..\Incident Helper" })
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path "$HelperPath\pyproject.toml")) { throw "Incident Helper not found at $HelperPath. Set INCIDENT_HELPER to its folder." }
if ($Command -eq 'watch') { $Kubernetes = $true }
if ($Command -eq 'analyze' -and $Kubernetes) { throw 'Use report instead of analyze on Kubernetes.' }
if ($Command -in 'analyze', 'report' -and -not $Service) { throw 'Name at least one service: frontend, backend, mongo or redis.' }

# Its own collection, so runbooks of other projects are never matched
$settings = @{
    CHROMA_COLLECTION = 'trendwear'
    RUNBOOKS_DIR      = "$PSScriptRoot\runbooks"
    REPORTS_DIR       = "$PSScriptRoot\reports"
}
if ($Kubernetes) {
    $settings.CHROMA_COLLECTION = 'trendwear-k8s'
    $settings.RUNBOOKS_DIR = "$PSScriptRoot\runbooks-k8s"
}
if ($Kubernetes -and $Command -ne 'ingest') {
    # This file holds only TrendWear's cluster, so kubectl's usual context is never used
    $config = "$PSScriptRoot\..\infra\.kubeconfig"
    if (-not (Test-Path $config)) { throw 'infra\.kubeconfig not found. Deploy to EKS first (infra/README.md).' }
    $context = kubectl --kubeconfig $config config current-context
    if ($LASTEXITCODE) { throw 'infra\.kubeconfig has no cluster in it.' }
    $settings.KUBECONFIG = (Resolve-Path $config).Path
    $settings.KUBE_CONTEXT = $context
    $settings.KUBE_NAMESPACE = 'trendwear'
    $settings.KUBE_AS = 'system:serviceaccount:trendwear:incident-reader'
    $settings.KUBE_WORKLOADS = 'frontend,backend,mongo,redis'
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
        'report'  {
            if ($Kubernetes) { uv run --directory $HelperPath incident k8s-report @Service --since $Since }
            else { uv run --directory $HelperPath incident report @containers --since $Since }
        }
        'watch'   { uv run --directory $HelperPath incident watch }
    }
    if ($LASTEXITCODE) { throw "Incident Helper failed (exit code $LASTEXITCODE)." }
}
finally {
    foreach ($name in $previous.Keys) { [Environment]::SetEnvironmentVariable($name, $previous[$name]) }
}
