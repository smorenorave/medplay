param([switch]$CheckOnly, [switch]$Deploy)

$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$git = 'C:\Program Files\Git\cmd\git.exe'
$logDirectory = Join-Path $repo '.logs'
New-Item -ItemType Directory -Force -Path $logDirectory | Out-Null
$log = Join-Path $logDirectory 'repository-sync.log'
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'Never'
$env:PM2_HOME = 'C:\Users\juanz\.pm2'
$env:Path = 'C:\Program Files\nodejs;' + $env:Path
$pm2 = 'C:\Users\juanz\AppData\Roaming\npm\pm2.cmd'
$deployedFile = Join-Path $logDirectory 'repository-deployed.txt'

function Invoke-Program([string]$Program, [string[]]$ProgramArguments) {
    $previousPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        & $Program @ProgramArguments >> (Join-Path $logDirectory 'repository-deploy.log') 2>&1
        $programExitCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previousPreference }
    if ($programExitCode -ne 0) { throw "$Program fallo (codigo $programExitCode). Revisar repository-deploy.log." }
}

function Write-Log([string]$Message) {
    Add-Content -LiteralPath $log -Value "$(Get-Date -Format o) $Message"
}

function Invoke-Git([string[]]$GitArguments) {
    # Windows PowerShell can treat Git progress on stderr as a terminating error.
    $previousPreference = $ErrorActionPreference
    try {
        $ErrorActionPreference = 'Continue'
        $output = & $git -C $repo @GitArguments 2>&1
        $gitExitCode = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $previousPreference
    }
    if ($gitExitCode -ne 0) { throw ($output -join "`n") }
    return ($output -join "`n").Trim()
}

$mutex = New-Object System.Threading.Mutex($false, 'Global\MedplayRepositorySync')
$locked = $false
try {
    $locked = $mutex.WaitOne(0)
    if (-not $locked) { exit 0 }
    if ((Test-Path $log) -and (Get-Item $log).Length -gt 5MB) {
        Move-Item -LiteralPath $log -Destination "$log.previous" -Force
    }
    $branch = Invoke-Git @('branch', '--show-current')
    if ($branch -ne 'main') { throw "Rama actual: $branch. Se requiere main." }
    Invoke-Git @('-c', 'credential.helper=', '-c', 'credential.interactive=false', 'fetch', '--quiet', 'origin', 'refs/heads/main:refs/remotes/origin/main') | Out-Null
    $local = Invoke-Git @('rev-parse', 'HEAD')
    $remote = Invoke-Git @('rev-parse', 'refs/remotes/origin/main')
    if ($CheckOnly) {
        Write-Output "Conexion correcta. HEAD=$local origin/main=$remote"
        exit 0
    }
    if ($Deploy -and $local -ne $remote) {
        $dirty = (Invoke-Git @('diff', '--name-only', 'HEAD')) -split "`n" | Where-Object { $_ }
        if ($dirty | Where-Object { $_ -notlike 'src/generated/prisma/*' }) {
            throw 'Cambios locales fuera del cliente generado. Se requiere revision antes de desplegar.'
        }
        if ($dirty.Count -gt 0) {
            # Keep a recoverable copy before replacing machine-specific generated metadata.
            $generatedBackup = Join-Path $logDirectory ('prisma-before-deploy-' + (Get-Date -Format yyyyMMddHHmmss))
            Copy-Item -LiteralPath (Join-Path $repo 'src/generated/prisma') -Destination $generatedBackup -Recurse
            Invoke-Git @('restore', '--worktree', '--', 'src/generated/prisma') | Out-Null
        }
    }
    if ($local -ne $remote) {
        # Fast-forward only: Git refuses divergent history and overlapping local edits.
        $result = Invoke-Git @('merge', '--ff-only', '--no-edit', 'refs/remotes/origin/main')
        Write-Log "Sincronizacion: $result"
    }
    if ($Deploy) {
        $deployed = if (Test-Path $deployedFile) { (Get-Content $deployedFile -Raw).Trim() } else { $local }
        if ($deployed -ne $remote) {
            $changed = (Invoke-Git @('diff', '--name-only', $deployed, $remote)) -split "`n"
            $dependenciesChanged = ($changed -contains 'package.json') -or ($changed -contains 'package-lock.json')
            Write-Log "Aplicando $remote; dependencias=$dependenciesChanged"
            Push-Location $repo
            try {
                # Back up the same production database that prestart will migrate.
                Invoke-Program 'C:\Program Files\nodejs\node.exe' @('scripts/backup-before-deploy.cjs')
                Invoke-Program $pm2 @('stop', 'medplay')
                if ($dependenciesChanged) {
                    Invoke-Program 'C:\Program Files\nodejs\npm.cmd' @('ci', '--ignore-scripts', '--no-audit', '--no-fund')
                }
                Invoke-Program 'C:\Program Files\nodejs\node.exe' @('node_modules/prisma/build/index.js', 'generate')
                Invoke-Program 'C:\Program Files\nodejs\node.exe' @('scripts/prepare-database.cjs', 'production')
                Invoke-Program 'C:\Program Files\nodejs\npm.cmd' @('run', 'build')
                Invoke-Program $pm2 @('restart', 'medplay')
                $healthy = $false
                for ($attempt = 0; $attempt -lt 12; $attempt++) {
                    try {
                        $response = Invoke-WebRequest 'http://localhost:3000' -UseBasicParsing -TimeoutSec 10
                        if ($response.StatusCode -eq 200) { $healthy = $true; break }
                    } catch { Start-Sleep -Seconds 5 }
                }
                if (-not $healthy) { throw 'Medplay no responde HTTP 200 tras el reinicio.' }
                Set-Content -LiteralPath $deployedFile -Value $remote
                Write-Log "Aplicacion reiniciada y verificada: $remote"
            } finally { Pop-Location }
        }
    }
    Set-Content -LiteralPath (Join-Path $logDirectory 'repository-sync-status.txt') -Value "$(Get-Date -Format o) OK main=$remote"
} catch {
    Write-Log "ERROR: $($_.Exception.Message)"
    Set-Content -LiteralPath (Join-Path $logDirectory 'repository-sync-status.txt') -Value "$(Get-Date -Format o) ERROR: $($_.Exception.Message)"
    Write-Error $_ -ErrorAction Continue
    exit 1
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
