using Microsoft.Extensions.Caching.Memory;

namespace Monitor.WebApi.Services;

internal sealed class ApplicationIconCache(ILogger<ApplicationIconCache> logger) : IDisposable
{
    private const int MaxPending = 128;
    private readonly MemoryCache _cache = new(new MemoryCacheOptions { SizeLimit = 256 });
    private readonly Dictionary<string, Task<byte[]?>> _pending = new();
    private readonly SemaphoreSlim _workers = new(3);

    public Task<byte[]?> GetOrCreateAsync(string key, Func<Task<byte[]?>> load, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        lock (_pending)
        {
            if (_cache.TryGetValue(key, out byte[]? cached))
            {
                return Task.FromResult(cached);
            }

            if (!_pending.TryGetValue(key, out var pending))
            {
                if (_pending.Count >= MaxPending)
                {
                    return Task.FromResult<byte[]?>(null);
                }

                // SQLite 和 Win32 可能同步阻塞。相同请求共用一次读取，单个客户端断开不取消其他等待者。
                pending = Task.Run(() => LoadAsync(key, load));
                _pending.Add(key, pending);
            }

            return pending.WaitAsync(cancellationToken);
        }
    }

    private async Task<byte[]?> LoadAsync(string key, Func<Task<byte[]?>> load)
    {
        await _workers.WaitAsync();
        byte[]? png = null;
        try
        {
            png = await load();
        }
        catch (Exception exception)
        {
            logger.LogDebug(exception, "Could not read application icon for {IconKey}.", key);
        }
        finally
        {
            _workers.Release();
            lock (_pending)
            {
                _pending.Remove(key);
                _cache.Set(key, png, new MemoryCacheEntryOptions
                {
                    Size = 1,
                    AbsoluteExpirationRelativeToNow = png is null ? TimeSpan.FromSeconds(30) : TimeSpan.FromMinutes(10)
                });
            }
        }

        return png;
    }

    public void Dispose() => _cache.Dispose();
}
