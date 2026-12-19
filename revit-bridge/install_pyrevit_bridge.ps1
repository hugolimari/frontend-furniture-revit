<#
.SYNOPSIS
    Instalador en 1 clic de KubicBIM / MuebleGen Live Bridge para pyRevit (Revit 2024-2027).
.PARAMETER WebAppUrl
    URL opcional de produccion de KubicBIM Web (por ejemplo https://app.kubicbim.com) para autorizarla automaticamente en CORS.
.PARAMETER Uninstall
    Desinstala la extension de %APPDATA%\pyRevit\Extensions\.
#>
param(
    [string]$WebAppUrl = "",
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$sourceExt = Join-Path $scriptDir "MuebleGenBridge.extension"
$pyRevitRoot = Join-Path $env:APPDATA "pyRevit"
$extensionsDir = Join-Path $pyRevitRoot "Extensions"
$targetExt = Join-Path $extensionsDir "MuebleGenBridge.extension"
$configDir = Join-Path $env:APPDATA "MuebleGen"
$configPath = Join-Path $configDir "revit_bridge_config.json"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  KubicBIM / MuebleGen Live Bridge - Instalador pyRevit" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host ""

if ($Uninstall) {
    if (Test-Path $targetExt) {
        Remove-Item -Path $targetExt -Recurse -Force
        Write-Host "[OK] Extension eliminada de: $targetExt" -ForegroundColor Green
    } else {
        Write-Host "[INFO] La extension no estaba instalada en: $targetExt" -ForegroundColor Yellow
    }
    Write-Host "Recarga pyRevit o reinicia Revit para aplicar cambios."
    exit 0
}

if (-not (Test-Path $sourceExt)) {
    Write-Host "[ERROR] No se encontro la carpeta 'MuebleGenBridge.extension' junto al instalador." -ForegroundColor Red
    exit 1
}

# Verificar si Revit 2024-2027 esta instalado (informativo)
$revitFound = @()
foreach ($ver in @("2024", "2025", "2026", "2027")) {
    if (Test-Path "C:\Program Files\Autodesk\Revit $ver\Revit.exe") {
        $revitFound += $ver
    }
}
if ($revitFound.Count -gt 0) {
    Write-Host "[OK] Autodesk Revit detectado: $($revitFound -join ', ')" -ForegroundColor Green
} else {
    Write-Host "[AVISO] No se detecto Revit 2024-2027 en C:\Program Files\Autodesk." -ForegroundColor Yellow
}

# Verificar pyRevit
$pyRevitInstalled = (Test-Path $pyRevitRoot) -or (Test-Path "C:\Program Files\pyRevit-Master") -or (Test-Path "$env:ProgramData\pyRevit")
if (-not $pyRevitInstalled) {
    Write-Host "[AVISO] No se detecto pyRevit instalado todavia." -ForegroundColor Yellow
    Write-Host "        Descargalo gratis desde: https://github.com/pyrevitlabs/pyRevit/releases" -ForegroundColor Yellow
    Write-Host "        Igual dejaremos la extension lista en $extensionsDir." -ForegroundColor Yellow
    Write-Host ""
}

if (-not (Test-Path $extensionsDir)) {
    New-Item -Path $extensionsDir -ItemType Directory -Force | Out-Null
}

if (Test-Path $targetExt) {
    Remove-Item -Path $targetExt -Recurse -Force
}

Copy-Item -Path $sourceExt -Destination $targetExt -Recurse -Force

# Limpiar cualquier __pycache__ residual
Get-ChildItem -Path $targetExt -Directory -Recurse -Filter "__pycache__" -ErrorAction SilentlyContinue |
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "[OK] Extension instalada en: $targetExt" -ForegroundColor Green

# Configurar WebAppUrl / allowedOrigins si se proporciono
if ($WebAppUrl -and ($WebAppUrl.StartsWith("http://") -or $WebAppUrl.StartsWith("https://"))) {
    if (-not (Test-Path $configDir)) {
        New-Item -Path $configDir -ItemType Directory -Force | Out-Null
    }
    $cfg = @{}
    if (Test-Path $configPath) {
        try {
            $loaded = Get-Content -Path $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
            foreach ($prop in $loaded.PSObject.Properties) {
                $cfg[$prop.Name] = $prop.Value
            }
        } catch {
            $cfg = @{}
        }
    }
    $uri = [System.Uri]$WebAppUrl
    $origin = "$($uri.Scheme)://$($uri.Authority)"
    $origins = New-Object System.Collections.Generic.List[string]
    $defaults = @(
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:3000",
        "http://127.0.0.1:3000"
    )
    foreach ($o in $defaults) { [void]$origins.Add($o) }
    if ($cfg.ContainsKey("allowedOrigins") -and $cfg["allowedOrigins"]) {
        foreach ($o in $cfg["allowedOrigins"]) {
            if (-not $origins.Contains([string]$o)) { [void]$origins.Add([string]$o) }
        }
    }
    if (-not $origins.Contains($origin)) { [void]$origins.Add($origin) }

    $cfg["port"] = if ($cfg.ContainsKey("port")) { [int]$cfg["port"] } else { 48621 }
    $cfg["webAppUrl"] = $WebAppUrl.TrimEnd("/")
    $cfg["allowedOrigins"] = $origins.ToArray()
    $cfg | ConvertTo-Json -Depth 6 | Set-Content -Path $configPath -Encoding UTF8
    Write-Host "[OK] Origen autorizado guardado en: $configPath ($origin)" -ForegroundColor Green
}

Write-Host ""
Write-Host "SIGUIENTES PASOS:" -ForegroundColor White
Write-Host "  1. Abre Autodesk Revit (o pulsa pyRevit -> Reload si ya estaba abierto)."
Write-Host "  2. Ve a la pestana 'MuebleGen' -> 'MuebleGen Live Bridge'."
Write-Host "  3. Pulsa 'Abrir KubicBIM Web ya conectado' o haz clic en 'Vincular con Revit' desde la web."
Write-Host ""
