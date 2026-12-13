using System.Reflection.PortableExecutable;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;
using Monitor.Hardware.Models;

namespace Monitor.WebApi.Services;

internal static class WindowsApplicationIcon
{
    private const uint QueryLimitedInformation = 0x1000;
    private const uint OpenReparsePoint = 0x00200000;
    private const uint BackupSemantics = 0x02000000;
    private const uint GenericRead = 0x80000000;
    private const int MaxPath = 260;

    public static byte[]? ReadProcess(ProcessCpuUsage process) => ReadFile(GetProcessPath(process));

    internal static string? GetProcessPath(ProcessCpuUsage process)
    {
        if (!OperatingSystem.IsWindows() || process.StartTimeUtcTicks is not > 0 || process.ProcessId <= 0)
        {
            return null;
        }

        // 用同一个受限查询句柄核对采集时的启动时间并读取路径，避免两次打开时 PID 已被复用。
        using var handle = OpenProcess(QueryLimitedInformation, false, process.ProcessId);
        if (handle.IsInvalid || !GetProcessTimes(handle, out var created, out _, out _, out _) ||
            DateTime.FromFileTimeUtc(created).Ticks != process.StartTimeUtcTicks)
        {
            return null;
        }

        var size = MaxPath;
        var path = new StringBuilder(size);
        return QueryFullProcessImageName(handle, 0, path, ref size) ? path.ToString() : null;
    }

    public static byte[]? ReadFile(string? path)
    {
        if (!OperatingSystem.IsWindows() || path is not { Length: > 3 and < MaxPath } ||
            !char.IsAsciiLetter(path[0]) || path[1] != ':' || path[2] != '\\' ||
            !path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || path.Contains('%'))
        {
            return null;
        }

        var parts = path[3..].Split('\\');
        if (parts.Any(IsInvalidComponent) || !IsLocalVolume(path[..2]))
        {
            return null;
        }

        // 逐级打开目录本身而非链接目标，提取完成前不共享写入或删除，避免检查后替换路径。
        var handles = new List<SafeFileHandle>();
        try
        {
            var current = path[..2];
            for (var i = 0; i < parts.Length; i++)
            {
                current += "\\" + parts[i];
                var isDirectory = i < parts.Length - 1;
                var handle = CreateFile(current, GenericRead, FileShare.Read,
                    0, FileMode.Open, OpenReparsePoint | (isDirectory ? BackupSemantics : 0), 0);
                handles.Add(handle);
                if (handle.IsInvalid || (File.GetAttributes(handle) & FileAttributes.ReparsePoint) != 0)
                {
                    return null;
                }
            }

            using var file = new FileStream(handles[^1], FileAccess.Read);
            using var pe = new PEReader(file);
            var characteristics = pe.PEHeaders.CoffHeader.Characteristics;
            if (pe.PEHeaders.PEHeader is null || (characteristics & (Characteristics.ExecutableImage | Characteristics.Dll)) != Characteristics.ExecutableImage)
            {
                return null;
            }

            return IconPng.Extract(path);
        }
        finally
        {
            foreach (var handle in handles)
            {
                handle.Dispose();
            }
        }
    }

    private static bool IsLocalVolume(string drive)
    {
        // 映射盘和 SUBST 也有盘符，不能只检查路径前缀。
        const string prefix = @"\Device\HarddiskVolume";
        var target = new StringBuilder(MaxPath);
        if (QueryDosDevice(drive, target, target.Capacity) == 0)
        {
            return false;
        }

        var name = target.ToString();
        return name.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) &&
               name.Length > prefix.Length && name[prefix.Length..].All(char.IsAsciiDigit);
    }

    private static bool IsInvalidComponent(string part)
    {
        if (part.Length == 0 || part[^1] is '.' or ' ' || part.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
        {
            return true;
        }

        var name = part.Split('.', 2)[0].TrimEnd().ToUpperInvariant();
        return name is "CON" or "CONIN$" or "CONOUT$" or "PRN" or "AUX" or "NUL" ||
               (name.Length == 4 && name[..3] is "COM" or "LPT" && "0123456789¹²³".Contains(name[3]));
    }

    [DllImport("kernel32.dll")]
    private static extern SafeProcessHandle OpenProcess(uint access, bool inherit, int processId);

    [DllImport("kernel32.dll")]
    private static extern bool GetProcessTimes(SafeProcessHandle process, out long creation, out long exit,
        out long kernelTime, out long userTime);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern bool QueryFullProcessImageName(SafeProcessHandle process, int flags, StringBuilder path, ref int size);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern int QueryDosDevice(string drive, StringBuilder target, int size);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern SafeFileHandle CreateFile(string path, uint access, FileShare share, nint security,
        FileMode mode, uint flags, nint template);
}
