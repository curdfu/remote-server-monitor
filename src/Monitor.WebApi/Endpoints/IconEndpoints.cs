using Monitor.Hardware.Abstractions;
using Monitor.Hardware.Models;
using Monitor.Storage.Repositories;
using Monitor.WebApi.Services;

namespace Monitor.WebApi.Endpoints;

public static class IconEndpoints
{
    internal sealed class IconMetadata;

    public static IEndpointRouteBuilder MapIconEndpoints(this IEndpointRouteBuilder app)
    {
        var icons = app.MapGroup("/api/icons").WithMetadata(new IconMetadata());
        icons.MapGet("/process/{iconKey}.png", GetProcessIconAsync);
        icons.MapGet("/app/{appKey}.png", GetAppIconAsync);
        return app;
    }

    private static async Task<IResult> GetProcessIconAsync(
        string iconKey, IProcessCpuSnapshotBuffer buffer, ApplicationIconCache cache, CancellationToken cancellationToken)
    {
        if (!NetworkEndpoints.IsValidAppKey(iconKey))
        {
            return Results.NotFound();
        }

        // 命中缓存也必须是当前采集到的身份，不能只凭旧 key 返回图片。
        ProcessCpuUsage? FindCurrent() => buffer.GetLatest() is { IsReady: true } snapshot
            ? snapshot.Processes.FirstOrDefault(row => string.Equals(row.GetIconKey(), iconKey, StringComparison.OrdinalIgnoreCase))
            : null;

        var process = FindCurrent();
        if (process is null)
        {
            return Results.NotFound();
        }

        var png = await cache.GetOrCreateAsync($"process:{iconKey.ToUpperInvariant()}",
            () => Task.FromResult(WindowsApplicationIcon.ReadProcess(process)), cancellationToken);
        return png is not null && FindCurrent() is not null ? Results.File(png, "image/png") : Results.NotFound();
    }

    private static async Task<IResult> GetAppIconAsync(
        string appKey, NetworkTrafficRepository repository, ApplicationIconCache cache, CancellationToken cancellationToken)
    {
        if (!NetworkEndpoints.IsValidAppKey(appKey))
        {
            return Results.NotFound();
        }

        var key = appKey.ToUpperInvariant();
        var png = await cache.GetOrCreateAsync($"app:{key}", async () =>
        {
            var path = await repository.GetRegisteredExecutablePathAsync(key);
            return WindowsApplicationIcon.ReadFile(path);
        }, cancellationToken);
        return png is not null ? Results.File(png, "image/png") : Results.NotFound();
    }
}
