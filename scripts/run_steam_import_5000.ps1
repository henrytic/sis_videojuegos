$ErrorActionPreference = "Stop"

# Allow Steam's store endpoint to recover after a rate-limit response.
Start-Sleep -Seconds 300

Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
& py -3.14 -u scripts/import_steam_bulk.py `
  --limit 5000 `
  --scan-limit 7000 `
  --workers 4 `
  --delay 1.5

exit $LASTEXITCODE
