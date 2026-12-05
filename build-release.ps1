$ErrorActionPreference = 'Stop'
$executable = Join-Path $PSScriptRoot 'release\win-unpacked\termgent.exe'

if (Get-Process -Name termgent -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $executable }) {
    throw "Close the running Termgent release before rebuilding $executable."
}

Push-Location -LiteralPath $PSScriptRoot
try {
    npm.cmd run package
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    if (!(Test-Path -LiteralPath $executable -PathType Leaf)) { throw "Missing release executable: $executable" }

    $termgentBin = Join-Path $env:USERPROFILE '.termgent\bin'
    New-Item -ItemType Directory -Path $termgentBin -Force | Out-Null
    Copy-Item 'dist\cli\*' -Destination $termgentBin -Force

    $desktop = [Environment]::GetFolderPath('DesktopDirectory')
    $shortcutPath = Join-Path $desktop 'Termgent (Release).lnk'
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = $executable
    $shortcut.Arguments = ''
    $shortcut.WorkingDirectory = $PSScriptRoot
    $shortcut.IconLocation = "$executable,0"
    $shortcut.Save()
    Write-Output $executable
    Write-Output $shortcutPath
} finally {
    Pop-Location
}
