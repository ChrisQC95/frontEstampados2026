param(
    [string]$IpAddress
)

$ErrorActionPreference = 'Stop'

$mkcert = Get-Command mkcert -ErrorAction SilentlyContinue
if (-not $mkcert) {
    throw 'mkcert no está instalado. Instálalo con: choco install mkcert'
}

$lanIp = $IpAddress
if (-not $lanIp) {
    try {
        $defaultRoute = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction Stop |
            Sort-Object RouteMetric |
            Select-Object -First 1
        if ($defaultRoute) {
            $lanIp = Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $defaultRoute.InterfaceIndex -ErrorAction Stop |
                Where-Object { $_.IPAddress -notlike '169.254.*' -and $_.IPAddress -ne '127.0.0.1' } |
                Select-Object -First 1 -ExpandProperty IPAddress
        }
    } catch {
        Write-Warning 'No se pudo detectar la IP automáticamente; puedes pasarla con -IpAddress.'
    }
}
if (-not $lanIp) {
    throw 'No se encontró la IP de la red local. Ejecuta el script con -IpAddress <IPv4>, por ejemplo -IpAddress 192.168.18.4.'
}

$clientDirectory = Split-Path -Parent $PSScriptRoot
$certificateDirectory = Join-Path $clientDirectory 'certs'
New-Item -ItemType Directory -Force -Path $certificateDirectory | Out-Null

Push-Location $clientDirectory
try {
    $installOutput = & $mkcert.Source -install 2>&1
    if ($LASTEXITCODE -ne 0) {
        Write-Warning 'mkcert no pudo registrar la CA en todos los almacenes (el almacén Java puede requerir permisos adicionales). La cámara del iPhone usa la CA que se instalará en iOS; continuaré con el certificado.'
    } else {
        $installOutput | ForEach-Object { Write-Host $_ }
    }

    & $mkcert.Source `
        -cert-file (Join-Path $certificateDirectory 'dev-cert.pem') `
        -key-file (Join-Path $certificateDirectory 'dev-key.pem') `
        $lanIp localhost 127.0.0.1
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo generar el certificado para la IP local.' }

    $caDirectory = (& $mkcert.Source -CAROOT).Trim()
    Write-Host "Certificado HTTPS creado para $lanIp."
    Write-Host "Copia SOLO este certificado público al iPhone: $(Join-Path $caDirectory 'rootCA.pem')"
    Write-Host 'No copies rootCA-key.pem: es la clave privada de la CA.'
    Write-Host "Luego abre https://${lanIp}:5173/loginTransportista"
} finally {
    Pop-Location
}
