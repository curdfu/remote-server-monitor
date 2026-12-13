export interface HealthDto {
  status?: 'ok' | 'degraded';
  network?: {
    collectorRunning?: boolean;
    isHealthy?: boolean;
    statisticsComplete?: boolean;
    isRecovering?: boolean;
    aggregation?: {
      isAccepting?: boolean;
      isProcessorRunning?: boolean;
      pendingEventCount?: number;
      eventQueueCapacity?: number;
      activeBucketCount?: number;
      pendingBucketCount?: number;
      bucketCapacity?: number;
      rejectedEvents?: number;
      rejectedBytes?: number;
      processingFailures?: number;
      persistenceFailures?: number;
      lastPersistenceFailureAt?: string | null;
      lastPersistenceSuccessAt?: string | null;
    };
  };
}

export interface HardwareRealtimeDto {
  sampleTime: string;
  cpuName?: string | null;
  cpuUsagePercent: number | null;
  cpuTemperatureC: number | null;
  cpuFrequencyMhz: number | null;
  cpuPowerWatts: number | null;
  memoryTotalMb: number | null;
  memoryUsedMb: number | null;
  memoryUsagePercent: number | null;
  diskTemperatureC: number | null;
  disks: DiskTemperatureDto[];
  diskSpaces: DiskSpaceDto[];
  uptimeSeconds: number;
}

export interface DiskTemperatureDto {
  name: string;
  sizeBytes?: number | null;
  usedBytes?: number | null;
  temperatureC: number | null;
  temperatureSource?: string | null;
}

export interface DiskSpaceDto {
  name: string;
  totalBytes?: number | null;
  usedBytes?: number | null;
  freeBytes?: number | null;
}

export interface AppTrafficSummaryDto {
  appKey: string;
  processName: string;
  displayName?: string | null;
  executablePath?: string | null;
  totalUploadBytes: number;
  totalDownloadBytes: number;
  wanUploadBytes: number;
  wanDownloadBytes: number;
  lanUploadBytes: number;
  lanDownloadBytes: number;
  loopbackUploadBytes: number;
  loopbackDownloadBytes: number;
  otherUploadBytes: number;
  otherDownloadBytes: number;
}

export interface IgnoredNetworkAppDto {
  appKey: string;
  processName: string;
  displayName?: string | null;
  executablePath?: string | null;
}

export interface AppTrafficSegmentDto {
  from: string;
  to: string;
  totalUploadBytes: number;
  totalDownloadBytes: number;
  wanUploadBytes: number;
  wanDownloadBytes: number;
  lanUploadBytes: number;
  lanDownloadBytes: number;
  loopbackUploadBytes: number;
  loopbackDownloadBytes: number;
  otherUploadBytes: number;
  otherDownloadBytes: number;
}

export interface NetworkPeriodSummaryDto {
  totalUploadBytes: number;
  totalDownloadBytes: number;
  wanUploadBytes: number;
  wanDownloadBytes: number;
  lanUploadBytes: number;
  lanDownloadBytes: number;
  loopbackUploadBytes: number;
  loopbackDownloadBytes: number;
  otherUploadBytes: number;
  otherDownloadBytes: number;
}

export interface NetworkDashboardDto {
  apps: AppTrafficSummaryDto[];
  ignoredApps: IgnoredNetworkAppDto[];
  overview: NetworkPeriodSummaryDto;
  totals: NetworkPeriodSummaryDto;
}

export interface AppSettingsDto {
  httpPort: number;
  hardwareSampleIntervalMs: number;
  networkProcessingIntervalMs: number;
  aggregateIntervalSeconds: number;
  historyRetentionDays: number;
  topNDefault: number;
}

export interface RealtimeOverviewDto {
  hardware: HardwareRealtimeDto;
  processCpu: ProcessCpuRealtimeDto;
}

export interface ProcessCpuUsageDto {
  processId: number;
  iconKey?: string | null;
  processName: string;
  cpuUsagePercent: number;
}

export interface ProcessCpuRealtimeDto {
  sampleTime: string | null;
  isReady: boolean;
  processes: ProcessCpuUsageDto[];
}
