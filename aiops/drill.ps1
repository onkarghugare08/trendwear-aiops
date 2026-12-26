<#
Failure drill: stops one local TrendWear container, sends traffic, starts it again,
then lets Incident Helper write the report. Needs PowerShell 7 and the running stack.

  .\aiops\drill.ps1 mongo
  .\aiops\drill.ps1 redis
  .\aiops\drill.ps1 backend
#>
param(
    [Parameter(Mandatory)][ValidateSet('mongo', 'redis', 'backend')][string]$Service,
    # Redis needs longer: requests wait for it, and nginx gives up after 60 s
    [int]$Seconds = $(if ($Service -eq 'redis') { 75 } else { 40 }),
    [string]$Url = 'http://localhost:8080'
)
$ErrorActionPreference = 'Stop'
$path = if ($Service -eq 'mongo') { '/api/products/category/jeans' } else { '/api/products/featured' }
$compose = @('compose', '--project-directory', "$PSScriptRoot\..")
$status = { param($u) curl.exe -s -o NUL -m 90 -w '%{http_code}' $u }

if ((& $status "$Url$path") -ne '200') { throw "The shop is not healthy at $Url$path. Start it first: docker compose up -d --wait" }
$since = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
Write-Host "Stopping $Service for about $Seconds s..."
docker @compose stop $Service 2>&1 | Out-Null
try {
    $traffic = 1..20 | ForEach-Object -ThrottleLimit 20 -AsJob -Parallel {
        Start-Sleep -Milliseconds ($_ * 500)
        curl.exe -s -o NUL -m 90 -w '%{http_code}' "$using:Url$using:path"
    }
    Start-Sleep -Seconds $Seconds
}
finally {
    docker @compose start $Service 2>&1 | Out-Null
}
$codes = $traffic | Receive-Job -Wait -AutoRemoveJob
Write-Host "Responses during the outage: $(($codes | Group-Object | ForEach-Object { "$($_.Count) x HTTP $($_.Name)" }) -join ', ')"

$deadline = (Get-Date).AddSeconds(60)
while ((& $status "$Url$path") -ne '200') {
    if ((Get-Date) -gt $deadline) { throw "The shop did not recover within 60 s of starting $Service." }
    Start-Sleep -Seconds 1
}
Write-Host 'The shop has recovered. Writing the incident report...'
$services = @('frontend', 'backend') + @($Service | Where-Object { $_ -ne 'backend' })
& "$PSScriptRoot\incident.ps1" report @services -Since $since
