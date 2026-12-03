# Stores the website's email + session settings in the Vercel project
# (production), so job applications and contact messages are emailed.
#
# Run from the project folder after `npx vercel login`:
#   .\scripts\setup-vercel-email.ps1
#
# You type the Gmail App Password yourself (input is hidden). Create one at
# https://myaccount.google.com/apppasswords (2-Step Verification must be on).

$ErrorActionPreference = 'Stop'
# Without this, Windows PowerShell puts a BOM in front of every value.
[Console]::InputEncoding = New-Object Text.UTF8Encoding $false
$Inbox = 'Techmunda21@gmail.com'

# Keep the Vercel tool's temporary files next to the project, so a full C:
# drive can't stop it. node_modules is never committed or uploaded.
$Cache = Join-Path (Split-Path $PSScriptRoot -Parent) 'node_modules\.cache'
New-Item -ItemType Directory -Force "$Cache/npm", "$Cache/tmp" | Out-Null
$env:npm_config_cache = "$Cache/npm"
$env:TEMP = "$Cache/tmp"
$env:TMP = "$Cache/tmp"

function Set-VercelEnv([string]$Name, [string]$Value) {
  Write-Host "  setting $Name ..." -NoNewline
  # A PowerShell pipe would add a BOM and a line break to the value, so write
  # the exact bytes. The value is never placed on a command line.
  $psi = New-Object Diagnostics.ProcessStartInfo
  $psi.FileName = 'cmd.exe'
  $psi.Arguments = "/d /c npx --yes vercel@latest env add $Name --environment production --sensitive --force --yes"
  $psi.WorkingDirectory = Split-Path $PSScriptRoot -Parent
  $psi.UseShellExecute = $false
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $p = [Diagnostics.Process]::Start($psi)
  $outTask = $p.StandardOutput.ReadToEndAsync()
  $errTask = $p.StandardError.ReadToEndAsync()
  $data = [Text.Encoding]::ASCII.GetBytes($Value)
  $p.StandardInput.BaseStream.Write($data, 0, $data.Length)
  $p.StandardInput.BaseStream.Close()
  $p.WaitForExit()
  if ($p.ExitCode -ne 0) {
    Write-Host ' failed' -ForegroundColor Red
    Write-Host $errTask.Result
    throw "Could not set $Name"
  }
  Write-Host ' ok' -ForegroundColor Green
}

Write-Host ''
Write-Host 'TechMunda - Vercel email setup' -ForegroundColor Green
Write-Host "Emails will be sent from and delivered to $Inbox."
Write-Host ''

$secure = Read-Host 'Paste the Gmail App Password (16 letters, hidden)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $appPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) -replace '\s', '' }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
if ($appPassword.Length -lt 16) { throw 'That does not look like a Gmail App Password (expected 16 letters).' }

$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$sessionSecret = -join ($bytes | ForEach-Object { $_.ToString('x2') })

Write-Host ''
Set-VercelEnv 'SMTP_HOST' 'smtp.gmail.com'
Set-VercelEnv 'SMTP_PORT' '587'
Set-VercelEnv 'SMTP_SECURE' 'false'
Set-VercelEnv 'SMTP_USER' $Inbox
Set-VercelEnv 'SMTP_PASS' $appPassword
Set-VercelEnv 'SMTP_FROM' "TechMunda Website <$Inbox>"
Set-VercelEnv 'HIRING_NOTIFY_EMAIL' $Inbox
Set-VercelEnv 'CONTACT_NOTIFY_EMAIL' $Inbox
Set-VercelEnv 'SITE_URL' 'https://www.techmunda.co.in'
Set-VercelEnv 'SESSION_SECRET' $sessionSecret

$appPassword = $null; $sessionSecret = $null
Write-Host ''
Write-Host 'Done. Redeploy for the settings to take effect:' -ForegroundColor Green
Write-Host '  npx vercel deploy --prod'
