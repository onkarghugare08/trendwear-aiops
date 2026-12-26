<#
Failure drill on EKS: stops one TrendWear workload long enough for an alert, then restores it.
THE SHOP IS DOWN MEANWHILE. Start ".\aiops\incident.ps1 watch" in another terminal first.

  .\aiops\drill-k8s.ps1 mongo
  .\aiops\drill-k8s.ps1 redis
  .\aiops\drill-k8s.ps1 backend

Argo CD would repair MongoDB and Redis within seconds, so its automatic sync is off during the drill.
Turning it on again is what brings them back.
#>
param(
    [Parameter(Mandatory)][ValidateSet('mongo', 'redis', 'backend')][string]$Service,
    # The alert needs about 3 minutes, the report up to 2 more
    [ValidateRange(60, 1800)][int]$Seconds = 360
)
$ErrorActionPreference = 'Stop'
# Only this project's own cluster, never kubectl's current context
$config = "$PSScriptRoot\..\infra\.kubeconfig"
if (-not (Test-Path $config)) { throw 'infra\.kubeconfig not found. Deploy to EKS first (infra/README.md).' }

function Invoke-Kube {
    $output = kubectl --kubeconfig $config @args
    if ($LASTEXITCODE) { throw "kubectl $($args -join ' ') failed." }
    $output
}
function Set-AutoSync($Automated) {
    $file = New-TemporaryFile
    try {
        @{ spec = @{ syncPolicy = @{ automated = $Automated } } } | ConvertTo-Json -Depth 5 | Set-Content $file
        Invoke-Kube -n argocd patch application trendwear --type merge --patch-file $file.FullName | Out-Null
    }
    finally { Remove-Item $file }
}

$ready = Invoke-Kube -n trendwear get rollout backend -o 'jsonpath={.status.phase}'
if ($ready -ne 'Healthy') { throw "The backend is '$ready', not Healthy. Fix that before a drill." }
$automated = (Invoke-Kube -n argocd get application trendwear -o json | ConvertFrom-Json).spec.syncPolicy.automated
if (-not $automated) { throw 'Automatic sync is already off. Turn it on first: ansible-playbook infra/ansible/install.yml --tags app' }
$replicas = Invoke-Kube -n trendwear get rollout backend -o 'jsonpath={.spec.replicas}'

try {
    if ($Service -eq 'backend') { Invoke-Kube -n trendwear scale rollout backend --replicas=0 | Out-Null }
    else {
        Set-AutoSync $null
        Invoke-Kube -n trendwear scale statefulset $Service --replicas=0 | Out-Null
    }
    Write-Host "$(Get-Date -Format HH:mm:ss) Stopped $Service for $Seconds s. The watcher should write a report in this time."
    Start-Sleep -Seconds $Seconds
}
finally {
    if ($Service -eq 'backend') { Invoke-Kube -n trendwear scale rollout backend --replicas=$replicas | Out-Null }
    else { Set-AutoSync $automated }
    Write-Host "$(Get-Date -Format HH:mm:ss) Restoring $Service..."
}

$deadline = (Get-Date).AddMinutes(5)
do {
    if ((Get-Date) -gt $deadline) { throw 'Not healthy again after 5 minutes. Check: kubectl -n trendwear get pods' }
    Start-Sleep -Seconds 5
    $workload = if ($Service -eq 'backend') { 'rollout/backend' } else { "statefulset/$Service" }
    $up = Invoke-Kube -n trendwear get $workload -o 'jsonpath={.status.readyReplicas}'
    $api = Invoke-Kube -n trendwear get rollout backend -o 'jsonpath={.status.readyReplicas}'
} until ([int]$up -ge 1 -and [int]$api -ge 1)
Write-Host "$(Get-Date -Format HH:mm:ss) Recovered."
