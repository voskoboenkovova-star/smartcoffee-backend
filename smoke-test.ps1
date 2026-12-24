$ErrorActionPreference = 'Stop'

$ps = docker compose ps --format json | ConvertFrom-Json
if ($ps.Count -lt 3) { throw 'Не всі контейнери запущені' }

$orders = Invoke-RestMethod -Uri 'http://localhost:5173/api/v1/orders'
if ($null -eq $orders) { throw 'Порожня відповідь GET /orders' }

$statusCode = 0
try {
  Invoke-WebRequest -Uri 'http://localhost:5173/api/v1/orders/1/status' -Method PATCH -ContentType 'application/json' -Body '{"status":"ready"}' -UseBasicParsing | Out-Null
} catch {
  $resp = $_.Exception.Response
  if ($resp -and $resp.StatusCode) { $statusCode = [int]$resp.StatusCode }
}
if ($statusCode -ne 401) { throw "Очікувався 401 без JWT, отримано: $statusCode" }

$login = Invoke-RestMethod -Uri 'http://localhost:5173/api/v1/auth/login' -Method POST -ContentType 'application/json' -Body '{"username":"barista","password":"7777"}'
$headers = @{ Authorization = "Bearer $($login.token)" }
$updated = Invoke-RestMethod -Uri 'http://localhost:5173/api/v1/orders/1/status' -Method PATCH -Headers $headers -ContentType 'application/json' -Body '{"status":"ready"}'
if (-not $updated.success) { throw 'PATCH з JWT не пройшов' }

Write-Host 'SMOKE TEST PASSED'
