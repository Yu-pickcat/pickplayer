param([int]$WaitSeconds = 240)

# GitHub device-flow login via curl (node fetch times out at 10s on this network)
$clientId = '178c6fc778ccc68e1d6a'
$scope = 'repo%20read%3Aorg%20workflow'

$codeRaw = curl.exe -s --max-time 40 -H 'Accept: application/json' -X POST `
  -d "client_id=$clientId&scope=$scope" https://github.com/login/device/code
$code = $codeRaw | ConvertFrom-Json
if (-not $code.device_code) {
  Write-Output "no device code: $codeRaw"
  exit 1
}

Write-Output '=== GITHUB LOGIN ==='
Write-Output "OPEN: $($code.verification_uri)"
Write-Output "CODE: $($code.user_code)"
Write-Output '==================='

$deadline = (Get-Date).AddSeconds($WaitSeconds)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 5
  $raw = curl.exe -s --max-time 40 -H 'Accept: application/json' -X POST `
    -d "client_id=$clientId&device_code=$($code.device_code)&grant_type=urn:ietf:params:oauth:grant-type:device_code" `
    https://github.com/login/oauth/access_token
  try { $resp = $raw | ConvertFrom-Json } catch { continue }
  if ($resp.access_token) {
    Set-Content -Path '.gh-token' -Value $resp.access_token -NoNewline -Encoding ascii
    $me = curl.exe -s --max-time 40 -H 'Accept: application/json' -H "authorization: token $($resp.access_token)" https://api.github.com/user | ConvertFrom-Json
    Write-Output "OK: $($me.login)"
    exit 0
  }
  if ($resp.error -eq 'authorization_pending' -or $resp.error -eq 'slow_down') { continue }
  if ($resp.error) {
    Write-Output ("FAIL: " + $resp.error + " " + $resp.error_description)
    exit 1
  }
}
Write-Output 'TIMEOUT'
exit 1
