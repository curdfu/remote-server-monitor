using System.Security.Cryptography;
using System.Text;
using Monitor.Contracts.Dtos;
using Monitor.Hardware.Models;

namespace Monitor.WebApi.Services;

internal static class ProcessCpuMapping
{
    public static ProcessCpuRealtimeDto ToRealtimeDto(this ProcessCpuSnapshot? snapshot) => new()
    {
        SampleTime = snapshot?.SampleTime,
        IsReady = snapshot?.IsReady == true,
        Processes = snapshot?.Processes.Select(process => new ProcessCpuUsageDto
        {
            ProcessId = process.ProcessId,
            ProcessName = process.ProcessName,
            IconKey = process.GetIconKey(),
            CpuUsagePercent = process.CpuUsagePercent
        }).ToArray() ?? []
    };

    public static string? GetIconKey(this ProcessCpuUsage process)
    {
        // 只有带启动时间的身份才能查图标，不能使用受保护进程的名称兜底身份。
        if (process.StartTimeUtcTicks is not > 0 || process.ProcessId <= 0)
        {
            return null;
        }

        var identity = FormattableString.Invariant($"{process.ProcessId}:{process.StartTimeUtcTicks}");
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(identity)));
    }
}
