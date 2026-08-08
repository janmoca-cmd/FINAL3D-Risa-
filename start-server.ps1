$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

function Find-FreePort([int]$startPort) {
    for ($p = $startPort; $p -lt ($startPort + 30); $p++) {
        $probe = $null
        try {
            $probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $p)
            $probe.Start()
            $probe.Stop()
            return $p
        } catch {
            if ($probe) { try { $probe.Stop() } catch {} }
        }
    }
    throw 'Nenasel jsem volny lokalni port.'
}

function Get-MimeType([string]$path) {
    switch ([System.IO.Path]::GetExtension($path).ToLowerInvariant()) {
        '.html'     { return 'text/html; charset=utf-8' }
        '.htm'      { return 'text/html; charset=utf-8' }
        '.js'       { return 'text/javascript; charset=utf-8' }
        '.mjs'      { return 'text/javascript; charset=utf-8' }
        '.css'      { return 'text/css; charset=utf-8' }
        '.json'     { return 'application/json; charset=utf-8' }
        '.webmanifest' { return 'application/manifest+json; charset=utf-8' }
        '.png'      { return 'image/png' }
        '.jpg'      { return 'image/jpeg' }
        '.jpeg'     { return 'image/jpeg' }
        '.webp'     { return 'image/webp' }
        '.svg'      { return 'image/svg+xml' }
        '.mp3'      { return 'audio/mpeg' }
        '.wav'      { return 'audio/wav' }
        '.ico'      { return 'image/x-icon' }
        default     { return 'application/octet-stream' }
    }
}

function Send-Response($stream, [int]$status, [string]$statusText, [byte[]]$body, [string]$mime) {
    $header = "HTTP/1.1 $status $statusText`r`n" +
              "Content-Type: $mime`r`n" +
              "Content-Length: $($body.Length)`r`n" +
              "Cache-Control: no-cache, no-store, must-revalidate`r`n" +
              "Connection: close`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
    $stream.Flush()
}

$port = Find-FreePort 8765
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
$listener.Start()
$url = "http://127.0.0.1:$port/"

Write-Host ''
Write-Host 'Hra bezi na:' -ForegroundColor Green
Write-Host "  $url" -ForegroundColor Cyan
Write-Host ''
Write-Host 'TOTO OKNO NEZAVIREJ během hraní.' -ForegroundColor Yellow
Write-Host 'Ukončení serveru: Ctrl+C nebo zavři toto okno.' -ForegroundColor DarkGray
Write-Host ''

Start-Process $url
$rootFull = [System.IO.Path]::GetFullPath($root).TrimEnd([System.IO.Path]::DirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 5000
            $client.SendTimeout = 5000
            $stream = $client.GetStream()
            $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
            $requestLine = $reader.ReadLine()
            if ([string]::IsNullOrWhiteSpace($requestLine)) { continue }

            # Consume HTTP headers.
            while ($true) {
                $line = $reader.ReadLine()
                if ($null -eq $line -or $line -eq '') { break }
            }

            if ($requestLine -notmatch '^(GET|HEAD)\s+(\S+)\s+HTTP/') {
                $body = [System.Text.Encoding]::UTF8.GetBytes('Method not allowed')
                Send-Response $stream 405 'Method Not Allowed' $body 'text/plain; charset=utf-8'
                continue
            }

            $method = $Matches[1]
            $requestTarget = $Matches[2]
            $urlPath = ($requestTarget -split '\?', 2)[0]
            $urlPath = [System.Uri]::UnescapeDataString($urlPath)
            if ($urlPath -eq '/') { $urlPath = '/index.html' }

            $relative = $urlPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $relative))

            if (-not $fullPath.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
                $body = [System.Text.Encoding]::UTF8.GetBytes('Forbidden')
                Send-Response $stream 403 'Forbidden' $body 'text/plain; charset=utf-8'
                continue
            }

            if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
                $body = [System.Text.Encoding]::UTF8.GetBytes('Not found')
                Send-Response $stream 404 'Not Found' $body 'text/plain; charset=utf-8'
                continue
            }

            $bytes = if ($method -eq 'HEAD') { [byte[]]::new(0) } else { [System.IO.File]::ReadAllBytes($fullPath) }
            $mime = Get-MimeType $fullPath
            if ($method -eq 'HEAD') {
                # HEAD is not needed by the game; return an empty valid response.
                Send-Response $stream 200 'OK' $bytes $mime
            } else {
                Send-Response $stream 200 'OK' $bytes $mime
            }
        } catch {
            Write-Host "Pozadavek selhal: $($_.Exception.Message)" -ForegroundColor DarkYellow
        } finally {
            if ($client) { $client.Close() }
        }
    }
} finally {
    $listener.Stop()
}
