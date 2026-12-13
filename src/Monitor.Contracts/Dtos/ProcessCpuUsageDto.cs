namespace Monitor.Contracts.Dtos;

public sealed class ProcessCpuUsageDto
{
    public int ProcessId { get; init; }
    public string ProcessName { get; init; } = string.Empty;
    public string? IconKey { get; init; }
    public double CpuUsagePercent { get; init; }
}
