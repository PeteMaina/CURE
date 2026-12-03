[CmdletBinding()]
param(
    [string]$PostgresServiceName = $env:CURE_POSTGRES_SERVICE
)

$ErrorActionPreference = "Stop"

$backendDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$repositoryRoot = Split-Path -Parent $backendDirectory
$dotnetCommand = Get-Command dotnet -ErrorAction SilentlyContinue
if ($null -eq $dotnetCommand) {
    throw ".NET SDK 10 is required to start the backend."
}
if ([string]::IsNullOrWhiteSpace($env:Database__ConnectionString)) {
    throw "Set Database__ConnectionString to the restricted application connection string. Apply database changes separately before starting the backend."
}

$environmentNames = @(
    "ASPNETCORE_ENVIRONMENT",
    "DOTNET_ENVIRONMENT",
    "ASPNETCORE_URLS"
)
$previousEnvironment = @{}
foreach ($name in $environmentNames) {
    $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, "Process")
}

Push-Location $repositoryRoot
try {
    $postgresServices = @(Get-Service -Name "postgresql*" -ErrorAction SilentlyContinue)
    if (-not [string]::IsNullOrWhiteSpace($PostgresServiceName)) {
        $postgresService = Get-Service -Name $PostgresServiceName -ErrorAction SilentlyContinue
        if ($null -eq $postgresService) {
            throw "PostgreSQL Windows service '$PostgresServiceName' was not found."
        }
    }
    elseif ($postgresServices.Count -eq 1) {
        $postgresService = $postgresServices[0]
    }
    else {
        $runningServices = @($postgresServices | Where-Object Status -eq "Running")
        if ($runningServices.Count -eq 1) {
            $postgresService = $runningServices[0]
        }
        elseif ($postgresServices.Count -eq 0) {
            throw "A native PostgreSQL Windows service was not found. Start your database separately or use the Docker workflow."
        }
        else {
            throw "Multiple PostgreSQL services were found. Specify one with -PostgresServiceName or CURE_POSTGRES_SERVICE."
        }
    }

    if ($postgresService.Status -ne "Running") {
        try {
            Start-Service -Name $postgresService.Name
            $postgresService = Get-Service -Name $postgresService.Name
            $postgresService.WaitForStatus("Running", [TimeSpan]::FromSeconds(60))
        }
        catch {
            throw "Could not start PostgreSQL service '$($postgresService.Name)'. Try running PowerShell as Administrator. $($_.Exception.Message)"
        }
    }

    $postgresPort = 5432
    if (-not [string]::IsNullOrWhiteSpace($env:CURE_POSTGRES_PORT)) {
        if (-not [int]::TryParse($env:CURE_POSTGRES_PORT, [ref]$postgresPort) -or $postgresPort -lt 1 -or $postgresPort -gt 65535) {
            throw "CURE_POSTGRES_PORT must be a valid TCP port."
        }
    }

    $portReady = $false
    $deadline = [DateTime]::UtcNow.AddSeconds(60)
    while ([DateTime]::UtcNow -lt $deadline) {
        $portReady = Test-NetConnection -ComputerName "localhost" -Port $postgresPort `
            -InformationLevel Quiet -WarningAction SilentlyContinue
        if ($portReady) {
            break
        }
        Start-Sleep -Seconds 2
    }
    if (-not $portReady) {
        throw "PostgreSQL service '$($postgresService.Name)' did not accept connections on localhost:$postgresPort."
    }

    & $dotnetCommand.Source build backend/CURE.Api/CURE.Api.csproj
    if ($LASTEXITCODE -ne 0) {
        throw "The API build failed."
    }
    & $dotnetCommand.Source build backend/CURE.Worker/CURE.Worker.csproj
    if ($LASTEXITCODE -ne 0) {
        throw "The worker build failed."
    }

    $env:ASPNETCORE_ENVIRONMENT = "Development"
    $env:DOTNET_ENVIRONMENT = "Development"
    if ([string]::IsNullOrWhiteSpace($env:ASPNETCORE_URLS)) {
        $env:ASPNETCORE_URLS = "http://localhost:8080"
    }

    $apiProcess = Start-Process -FilePath $dotnetCommand.Source `
        -ArgumentList @("run", "--no-build", "--project", "backend/CURE.Api") `
        -WorkingDirectory $repositoryRoot -PassThru
    $workerProcess = Start-Process -FilePath $dotnetCommand.Source `
        -ArgumentList @("run", "--no-build", "--project", "backend/CURE.Worker") `
        -WorkingDirectory $repositoryRoot -PassThru

    Write-Host "CURE API and worker started locally in separate windows (processes $($apiProcess.Id), $($workerProcess.Id))."
    Write-Host "API: http://localhost:8080"
    Write-Host "No database migrations or seeds were run."
}
finally {
    Pop-Location
    foreach ($name in $environmentNames) {
        [Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name], "Process")
    }
}
