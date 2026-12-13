using System.Buffers.Binary;
using System.Diagnostics;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Monitor.Hardware.Abstractions;
using Monitor.Hardware.Models;
using Monitor.Hardware.Services;
using Monitor.Network.Abstractions;
using Monitor.Network.Models;
using Monitor.Storage.Abstractions;
using Monitor.Storage.Repositories;
using Monitor.WebApi.Endpoints;
using Monitor.WebApi.Extensions;
using Monitor.WebApi.Services;

namespace Monitor.Tests.Web;

public sealed class IconEndpointsTests
{
    private static readonly string LiveKey = new('A', 64);
    private static readonly string StoredKey = new('B', 64);
    private static readonly string IgnoredKey = new('C', 64);
    private static readonly string SystemExe = Path.Combine(Environment.SystemDirectory, "cmd.exe");

    [Fact]
    public async Task RegistryAndHistoryReturnPrivateTransparentPngButIgnoredPathsAreNeverUsed()
    {
        if (!OperatingSystem.IsWindows()) return;
        using var fixture = new Fixture();
        foreach (var key in new[] { LiveKey.ToLowerInvariant(), LiveKey, StoredKey })
        {
            using var response = await fixture.Client.GetAsync($"/api/icons/app/{key}.png");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.Equal("image/png", response.Content.Headers.ContentType?.MediaType);
            Assert.True(response.Headers.CacheControl?.Private);
            Assert.True(response.Headers.CacheControl?.MaxAge > TimeSpan.Zero);
            Assert.False(response.Headers.CacheControl?.NoStore);
            AssertTransparentPng(await response.Content.ReadAsByteArrayAsync());
        }

        await fixture.AssertMissingAsync($"/api/icons/app/{IgnoredKey}.png?path={Uri.EscapeDataString(SystemExe)}");
        await fixture.AssertMissingAsync($"/api/icons/app/{IgnoredKey}.png");
        Assert.Equal(3, fixture.Registry.Reads);
    }

    [Fact]
    public async Task MalformedKeysAndDirectPidRequestsAreRejectedBeforeLookup()
    {
        using var fixture = new Fixture();
        foreach (var key in new[] { "1234", "cmd.exe", "C:%5Ccmd.exe", LiveKey[1..], LiveKey + "A", LiveKey[1..] + "G" })
        {
            await fixture.AssertMissingAsync($"/api/icons/app/{key}.png");
            await fixture.AssertMissingAsync($"/api/icons/process/{key}.png");
        }
        Assert.Equal(0, fixture.Registry.Reads);
    }

    [Fact]
    public async Task OverviewSharesRealtimeKeysAndCachedIconsStillRequireCurrentIdentity()
    {
        using var fixture = new Fixture();
        var row = new ProcessCpuUsage { ProcessId = 17, ProcessName = "sample", StartTimeUtcTicks = 100 };
        var snapshot = new ProcessCpuSnapshot
        {
            IsReady = true,
            Processes = [row, new ProcessCpuUsage { ProcessId = 18, ProcessName = "protected" }]
        };
        fixture.Buffer.Set(snapshot);
        var overview = await fixture.Client.GetFromJsonAsync<JsonElement>("/api/overview");
        var processes = overview.GetProperty("processCpu").GetProperty("processes");
        var key = processes[0].GetProperty("iconKey").GetString();
        Assert.Matches("^[A-F0-9]{64}$", key);
        Assert.Equal(snapshot.ToRealtimeDto().Processes[0].IconKey, key);
        Assert.Equal(JsonValueKind.Null, processes[1].GetProperty("iconKey").ValueKind);
        Assert.False(processes[0].TryGetProperty("startTimeUtcTicks", out _));
        Assert.Equal(4, processes[0].EnumerateObject().Count());

        var url = $"/api/icons/process/{key}.png";
        await fixture.Cache.GetOrCreateAsync($"process:{key}", () => Task.FromResult<byte[]?>([1]), default);
        using var cached = await fixture.Client.GetAsync(url);
        Assert.Equal(HttpStatusCode.OK, cached.StatusCode);
        fixture.Buffer.Set(new ProcessCpuSnapshot
        {
            IsReady = true, Processes = [new ProcessCpuUsage { ProcessId = row.ProcessId, StartTimeUtcTicks = 101 }]
        });
        await fixture.AssertMissingAsync(url);
    }

    [Fact]
    public void ProcessPathRequiresExactCollectedStartTime()
    {
        if (!OperatingSystem.IsWindows()) return;
        using var current = Process.GetCurrentProcess();
        var ticks = current.StartTime.ToUniversalTime().Ticks;
        var row = new ProcessCpuUsage { ProcessId = current.Id, StartTimeUtcTicks = ticks };
        Assert.Equal(Environment.ProcessPath, WindowsApplicationIcon.GetProcessPath(row), ignoreCase: true);
        var stale = new ProcessCpuUsage { ProcessId = current.Id, StartTimeUtcTicks = ticks + 1 };
        Assert.Null(WindowsApplicationIcon.GetProcessPath(stale));
    }

    [Theory]
    [InlineData(@"\\server\share\app.exe")]
    [InlineData(@"\\?\C:\app.exe")]
    [InlineData(@"\\.\C:\app.exe")]
    [InlineData(@"C:\Windows\System32\cmd.exe:stream.exe")]
    [InlineData(@"C:\Windows\..\Windows\System32\cmd.exe")]
    [InlineData(@"C:\Windows\System32\NUL.exe")]
    [InlineData(@"C:\Windows\System32\shell32.dll")]
    [InlineData(@"cmd.exe")]
    public void InvalidPathsAreRejected(string path) => Assert.Null(WindowsApplicationIcon.ReadFile(path));

    [Fact]
    public async Task CacheCoalescesMissesAndLimitsParallelismEvenWhenAWaiterCancels()
    {
        using var cache = new ApplicationIconCache(NullLogger<ApplicationIconCache>.Instance);
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var calls = 0;
        async Task<byte[]?> Load()
        {
            if (Interlocked.Increment(ref calls) == 3) started.TrySetResult();
            await release.Task;
            return null;
        }

        using var cancellation = new CancellationTokenSource();
        var first = cache.GetOrCreateAsync("0", Load, cancellation.Token);
        var requests = Enumerable.Range(0, 12).Select(i => cache.GetOrCreateAsync(i.ToString(), Load, default)).ToArray();
        await started.Task.WaitAsync(TimeSpan.FromSeconds(5));
        cancellation.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => first);
        Assert.Equal(3, Volatile.Read(ref calls));
        release.SetResult();
        await Task.WhenAll(requests);
        Assert.Null(await cache.GetOrCreateAsync("0", Load, default));
        Assert.Equal(12, calls);
    }

    private static void AssertTransparentPng(byte[] png)
    {
        Assert.Equal(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 }, png[..8]);
        Assert.Equal(6, png[25]); // RGBA
        var size = BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(16));
        Assert.Equal(32, size);
        var length = BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(33));
        using var stream = new ZLibStream(new MemoryStream(png, 41, length), CompressionMode.Decompress);
        var stride = size * 4 + 1;
        var pixels = new byte[stride * size];
        stream.ReadExactly(pixels);
        var alpha = Enumerable.Range(0, size * size).Select(i => pixels[i * 4 + i / size + 4]).ToArray();
        Assert.Contains((byte)0, alpha);
        Assert.Contains((byte)255, alpha);
    }

    private sealed class Fixture : IDisposable
    {
        private readonly TestServer _server;
        private readonly TestDatabase _db = new();
        public HttpClient Client { get; }
        public ProcessCpuSnapshotBuffer Buffer { get; } = new();
        public TestRegistry Registry { get; } = new();
        public ApplicationIconCache Cache => _server.Services.GetRequiredService<ApplicationIconCache>();

        public Fixture()
        {
            using var connection = _db.CreateConnection();
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = """
                CREATE TABLE app_registry (app_key TEXT PRIMARY KEY, executable_path TEXT);
                CREATE TABLE ignored_network_apps (app_key TEXT PRIMARY KEY, executable_path TEXT);
                INSERT INTO app_registry VALUES ($stored, $path);
                INSERT INTO ignored_network_apps VALUES ($ignored, $path), ($stored, 'untrusted');
                """;
            command.Parameters.AddWithValue("$stored", StoredKey);
            command.Parameters.AddWithValue("$ignored", IgnoredKey);
            command.Parameters.AddWithValue("$path", SystemExe);
            command.ExecuteNonQuery();

            var hardware = new HardwareSnapshotBuffer();
            hardware.Add(new HardwareSnapshot());
            _server = new TestServer(new WebHostBuilder()
                .ConfigureServices(services =>
                {
                    services.AddRouting();
                    services.AddMonitorHttpDelivery();
                    services.AddSingleton<IHardwareSnapshotBuffer>(hardware);
                    services.AddSingleton<IProcessCpuSnapshotBuffer>(Buffer);
                    services.AddSingleton<IDiskUsageProvider, TestDisks>();
                    services.AddSingleton<DiskUsageSnapshotCache>();
                    services.AddSingleton<IAppRegistry>(Registry);
                    services.AddSingleton<IDbConnectionFactory>(_db);
                    services.AddSingleton<NetworkTrafficRepository>();
                    services.AddSingleton<ApplicationIconCache>();
                })
                .Configure(app =>
                {
                    app.UseMonitorHttpDelivery();
                    app.UseRouting();
                    app.UseEndpoints(endpoints => endpoints.MapIconEndpoints().MapOverviewEndpoints());
                }));
            Client = _server.CreateClient();
        }

        public async Task AssertMissingAsync(string path)
        {
            using var response = await Client.GetAsync(path);
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.True(response.Headers.CacheControl?.NoStore);
        }

        public void Dispose()
        {
            Client.Dispose();
            _server.Dispose();
            File.Delete(_db.DatabasePath);
        }
    }

    private sealed class TestDatabase : IDbConnectionFactory
    {
        public string DatabasePath { get; } = Path.Combine(Path.GetTempPath(), $"monitor-icons-{Guid.NewGuid():N}.sqlite");
        public SqliteConnection CreateConnection() => new(new SqliteConnectionStringBuilder { DataSource = DatabasePath, Pooling = false }.ToString());
    }

    private sealed class TestRegistry : IAppRegistry
    {
        public int Reads { get; private set; }
        public AppRegistryEntry? GetByAppKey(string appKey)
        {
            Reads++;
            return appKey == LiveKey ? new AppRegistryEntry { AppKey = appKey, ExecutablePath = SystemExe } : null;
        }
        public AppRegistryEntry GetOrAdd(int pid) => throw new NotSupportedException();
        public IReadOnlyList<AppRegistryEntry> GetAll() => [];
    }

    private sealed class TestDisks : IDiskUsageProvider
    {
        public IReadOnlyDictionary<uint, long?> GetCurrentUsedBytesByDiskNumber(IEnumerable<uint> diskNumbers) => new Dictionary<uint, long?>();
        public IReadOnlyList<DiskSpaceInfo> GetCurrentDiskSpaces() => [];
    }
}
