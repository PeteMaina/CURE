using System.Diagnostics;

var backendDirectory = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", ".."));
var configuration = new DirectoryInfo(AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar)).Parent?.Name
    ?? "Debug";
var shutdown = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
Process? apiProcess = null;
Process? workerProcess = null;

ConsoleCancelEventHandler cancelHandler = (_, eventArgs) =>
{
    eventArgs.Cancel = true;
    shutdown.TrySetResult();
};

Console.CancelKeyPress += cancelHandler;

try
{
    apiProcess = StartProject("CURE.Api\\CURE.Api.csproj", backendDirectory, configuration, startApi: true);
    workerProcess = StartProject("CURE.Worker\\CURE.Worker.csproj", backendDirectory, configuration, startApi: false);

    var apiUrl = Environment.GetEnvironmentVariable("ASPNETCORE_URLS");
    Console.WriteLine($"CURE API and Worker are running. API: {(string.IsNullOrWhiteSpace(apiUrl) ? "http://localhost:5181" : apiUrl)}");
    Console.WriteLine("Press Ctrl+C to stop both processes.");

    var apiExit = apiProcess.WaitForExitAsync();
    var workerExit = workerProcess.WaitForExitAsync();
    var completed = await Task.WhenAny(apiExit, workerExit, shutdown.Task);

    if (completed == shutdown.Task)
    {
        return 0;
    }

    await completed;
    var exitedProcess = completed == apiExit ? apiProcess : workerProcess;
    Console.Error.WriteLine(
        $"CURE {(exitedProcess == apiProcess ? "API" : "Worker")} exited unexpectedly with code {exitedProcess.ExitCode}.");
    return exitedProcess.ExitCode == 0 ? 1 : exitedProcess.ExitCode;
}
finally
{
    Console.CancelKeyPress -= cancelHandler;
    await StopProcessTreeAsync(workerProcess);
    await StopProcessTreeAsync(apiProcess);
}

static Process StartProject(string projectPath, string backendDirectory, string configuration, bool startApi)
{
    var environment = Environment.GetEnvironmentVariable("DOTNET_ENVIRONMENT")
        ?? Environment.GetEnvironmentVariable("ASPNETCORE_ENVIRONMENT")
        ?? "Development";
    var startInfo = new ProcessStartInfo("dotnet")
    {
        WorkingDirectory = backendDirectory,
        UseShellExecute = false,
    };

    startInfo.ArgumentList.Add("run");
    startInfo.ArgumentList.Add("--no-launch-profile");
    startInfo.ArgumentList.Add("--no-build");
    startInfo.ArgumentList.Add("--configuration");
    startInfo.ArgumentList.Add(configuration);
    startInfo.ArgumentList.Add("--project");
    startInfo.ArgumentList.Add(projectPath);

    startInfo.Environment["DOTNET_ENVIRONMENT"] = environment;
    startInfo.Environment["ASPNETCORE_ENVIRONMENT"] = environment;
    if (startApi && string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("ASPNETCORE_URLS")))
    {
        startInfo.Environment["ASPNETCORE_URLS"] = "http://localhost:5181";
    }

    return Process.Start(startInfo)
        ?? throw new InvalidOperationException($"Could not start backend project '{projectPath}'.");
}

static async Task StopProcessTreeAsync(Process? process)
{
    if (process is null)
    {
        return;
    }

    if (!process.HasExited)
    {
        try
        {
            process.Kill(entireProcessTree: true);
        }
        catch (InvalidOperationException)
        {
        }
    }

    await process.WaitForExitAsync();
    process.Dispose();
}
