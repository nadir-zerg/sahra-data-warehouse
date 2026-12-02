#Requires -RunAsAdministrator
# Resets the password of the local PostgreSQL 18 user "postgres" and saves it in sahra\.env
# How: temporarily trusts local connections, sets the new password, then ALWAYS restores the original
# pg_hba.conf (even if something fails) and restarts the service.
$ErrorActionPreference = 'Stop'
$pgDir   = 'C:\Program Files\PostgreSQL\18'
$hba     = Join-Path $pgDir 'data\pg_hba.conf'
$svc     = 'postgresql-x64-18'
$envFile = Join-Path $PSScriptRoot '.env'

$secure = Read-Host 'Choose a NEW password for the postgres user' -AsSecureString
$plain  = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
if ([string]::IsNullOrWhiteSpace($plain)) { throw 'The password cannot be empty.' }

Copy-Item $hba "$hba.bak" -Force
try {
    (Get-Content $hba) -replace '^(host\s+all\s+all\s+(127\.0\.0\.1/32|::1/128)\s+)scram-sha-256', '${1}trust' |
        Set-Content $hba -Encoding ascii
    Restart-Service $svc
    Start-Sleep -Seconds 3
    $esc = $plain.Replace("'", "''")
    & "$pgDir\bin\psql.exe" -h 127.0.0.1 -U postgres -d postgres -w -q -c "ALTER USER postgres WITH PASSWORD '$esc';"
    if ($LASTEXITCODE -ne 0) { throw 'psql could not change the password.' }
}
finally {
    Copy-Item "$hba.bak" $hba -Force        # restore the original security settings
    Restart-Service $svc
    Remove-Item "$hba.bak" -Force
}

$lines = Get-Content $envFile | ForEach-Object { if ($_ -match '^PGPASSWORD=') { "PGPASSWORD=$plain" } else { $_ } }
[IO.File]::WriteAllLines($envFile, $lines)   # UTF-8 without BOM
Write-Host 'Done: the password is changed and saved in sahra\.env (security settings restored).' -ForegroundColor Green
