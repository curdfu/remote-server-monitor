<template>
  <section class="dashboard-page" aria-label="系统概览">
    <div class="page-head home-head">
      <div class="title-block">
        <h1>系统概览</h1>
        <i class="split"></i>
        <div class="meta">
          <span class="line"><AppIcon name="clock" :size="15" />已运行 <b>{{ uptimeText }}</b></span>
          <i class="split bootsep"></i>
          <span class="boot" :title="bootTimeText">开机于 {{ shortBootTime }}</span>
        </div>
      </div>
      <div class="actions">
        <small class="updated">{{ updatedTime }} 更新</small>
        <button ref="hardwareButton" type="button" class="btn" aria-haspopup="dialog" @click="hardwareInfoOpen = true">
          <AppIcon name="cpu" :size="16" />硬件信息
        </button>
        <button
          type="button"
          class="btn refresh"
          aria-label="刷新数据"
          title="刷新数据"
          :disabled="isLoading"
          :aria-busy="isLoading"
          @click="refreshDashboard"
        >
          <AppIcon name="refresh" :size="16" />{{ isLoading ? '刷新中' : '刷新' }}
        </button>
      </div>
    </div>

    <div class="stack">
      <p v-if="errorMessage" class="notice error" role="alert">{{ errorMessage }}</p>
      <section class="card sheet key-grid dashboard-core-metrics-panel" aria-label="核心指标">
        <MetricCard
          icon="cpu"
          label="CPU 占用"
          :value="formatReading(hardware?.cpuUsagePercent)"
          unit="%"
          :pressure="cpuPressure"
          :badge="cpuPressure === 'danger' ? '繁忙' : cpuPressure === 'warning' ? '较高' : undefined"
          :points="cpuTrend"
          :window-end-ms="currentTimeMs"
          :sample-interval-ms="hardwareSampleIntervalMs"
        >
          <span>近 1 小时峰值</span><b>{{ formatPercent(cpuPeak) }}</b>
        </MetricCard>
        <MetricCard
          icon="memory"
          label="内存已用"
          :value="memoryReading.value"
          :unit="memoryReading.unit"
          :pressure="memoryPressure"
          :badge="memoryPressure === 'danger' ? '紧张' : memoryPressure === 'warning' ? '偏高' : undefined"
          :points="memoryTrend"
          :window-end-ms="currentTimeMs"
          :sample-interval-ms="hardwareSampleIntervalMs"
        >
          <span>共 {{ memoryCapacity }}</span>·<b>{{ formatPercent(memoryUsagePercent) }}</b>
        </MetricCard>
        <MetricCard
          icon="temp"
          label="CPU 温度"
          :value="formatReading(hardware?.cpuTemperatureC)"
          unit="°C"
          :pressure="temperaturePressure"
          :badge="temperatureBadge"
          :points="temperatureTrend"
          :window-end-ms="currentTimeMs"
          :sample-interval-ms="hardwareSampleIntervalMs"
        >
          <span>{{ temperatureHint }}</span>
        </MetricCard>
        <div class="aux">
          <div class="space mobile-temp" :class="{ warning: temperatureBadge, danger: temperaturePressure === 'danger' }">
            <span class="line">CPU 温度<span v-if="temperatureBadge" class="flag">{{ temperatureBadge }}</span></span>
            <b>{{ formatReading(hardware?.cpuTemperatureC) }} <small v-if="Number.isFinite(hardware?.cpuTemperatureC)">°C</small></b>
          </div>
          <div class="space">
            <span class="line"><AppIcon name="wave" :size="17" />CPU 频率</span>
            <b>{{ frequency.value }} <small>{{ frequency.unit }}</small></b>
          </div>
          <div class="space">
            <span class="line"><AppIcon name="bolt" :size="17" />CPU 功耗</span>
            <b>{{ formatReading(hardware?.cpuPowerWatts) }} <small v-if="Number.isFinite(hardware?.cpuPowerWatts)">W</small></b>
          </div>
          <div class="space" :title="hottestDiskName">
            <span class="line"><AppIcon name="drive" :size="17" />磁盘最高温</span>
            <b :class="{ warning: isHotDisk(hottestDisk?.temperatureC) }">
              {{ formatReading(hottestDisk?.temperatureC) }} <small v-if="hottestDisk">°C</small>
            </b>
          </div>
        </div>
      </section>

      <div class="duo">
        <section class="card sheet plot-sheet dashboard-trends-panel" aria-label="近 1 小时运行趋势">
          <div class="space card-head plot-head">
            <div class="line">
              <h2>运行趋势</h2><i class="split"></i><span class="small plot-meta">近 1 小时</span>
            </div>
            <div class="seg" role="group" aria-label="趋势指标">
              <button
                v-for="option in trendOptions"
                :key="option.id"
                type="button"
                :aria-pressed="activeTrendId === option.id"
                @click="activeTrendId = option.id"
              >{{ option.id === 'memory' ? '内存' : option.label }}</button>
            </div>
          </div>
          <p v-if="historyErrorMessage" class="notice error" role="alert">{{ historyErrorMessage }}</p>
          <MetricTrend
            :key="activeTrend.id"
            :title="activeTrend.label"
            :points="activeTrend.points.value"
            :unit="activeTrend.unit"
            :scale-kind="activeTrend.scaleKind"
            :window-end-ms="currentTimeMs"
            :sample-interval-ms="hardwareSampleIntervalMs"
            :tone="activeTrend.tone"
          />
        </section>
        <CpuProcessPanel
          :process-cpu="processCpu"
          :state="processCpuState"
          :status-text="processCpuStatusText"
          :state-message="processCpuStateMessage"
          :sample-text="processCpuSampleText"
        />
      </div>

      <div class="duo lower">
        <section class="card sheet dashboard-disk-space-panel" aria-label="磁盘空间">
          <div class="space card-head">
            <h2>磁盘空间</h2><span class="small">{{ sortedDiskSpaces.length }} 个卷</span>
          </div>
          <div class="list">
            <div class="row hd drive" aria-hidden="true">
              <span>磁盘卷</span><span>使用率</span><span class="end used">已用空间</span><span class="end">剩余空间</span>
            </div>
            <details v-for="disk in sortedDiskSpaces" :key="disk.name" class="drive-details">
              <summary class="row drive" :title="`总容量 ${formatDiskSize(disk.totalBytes)}`">
                <span class="line"><AppIcon name="drive" :size="18" /><b>{{ disk.name }}</b></span>
                <span class="measure" :class="{ warning: disk.warning }">
                  <span class="track" aria-hidden="true"><i :style="{ '--amount': `${disk.percent ?? 0}%` }"></i></span>
                  <b class="num"><span class="sr-only">使用率 </span>{{ formatPercent(disk.percent) }}</b>
                </span>
                <span class="num end used"><span class="sr-only">已用空间 </span>{{ formatDiskSize(disk.usedBytes) }}</span>
                <span class="num end"><span class="sr-only">剩余空间 </span>{{ formatDiskSize(disk.freeBytes) }}</span>
              </summary>
              <dl class="drive-info">
                <div><dt>总容量</dt><dd class="num">{{ formatDiskSize(disk.totalBytes) }}</dd></div>
                <div><dt>已用空间</dt><dd class="num">{{ formatDiskSize(disk.usedBytes) }}</dd></div>
                <div><dt>剩余空间</dt><dd class="num">{{ formatDiskSize(disk.freeBytes) }}</dd></div>
              </dl>
            </details>
            <p v-if="!sortedDiskSpaces.length" class="small">当前没有可展示的磁盘空间数据。</p>
          </div>
        </section>

        <section class="card sheet dashboard-disk-temperature-panel" aria-label="磁盘温度">
          <div class="space card-head">
            <h2>磁盘温度</h2><span class="small">{{ sortedDisks.length }} 块物理磁盘</span>
          </div>
          <div class="list" role="table" aria-label="磁盘温度">
            <div class="row hd disk" role="row">
              <span role="columnheader">磁盘型号</span>
              <span role="columnheader" :aria-sort="diskSortDescending ? 'descending' : 'ascending'">
                <button class="line end" type="button" aria-label="按磁盘温度排序" @click="toggleDiskSort('temperatureC')">
                  当前温度 <AppIcon :name="diskSortDescending ? 'down' : 'up'" :size="13" />
                </button>
              </span>
            </div>
            <div v-for="disk in sortedDisks" :key="`${disk.name}-${disk.temperatureSource ?? 'none'}`" class="row disk" role="row">
              <span class="line" role="cell"><AppIcon name="drive" :size="17" />{{ disk.name }}</span>
              <b class="num end" role="cell" :class="{ warning: isHotDisk(disk.temperatureC) }">
                {{ Number.isFinite(disk.temperatureC) ? `${formatReading(disk.temperatureC)} °C` : '--' }}
              </b>
            </div>
          </div>
          <p v-if="!sortedDisks.length" class="list small">当前没有可展示的磁盘温度数据。</p>
        </section>
      </div>
    </div>

    <AccessibleModal
      :open="hardwareInfoOpen"
      title="硬件信息"
      :return-focus="hardwareButton"
      @close="hardwareInfoOpen = false"
    >
      <div class="space modal-head">
        <h2>硬件信息</h2>
        <button type="button" class="square" aria-label="关闭" @click="hardwareInfoOpen = false">
          <AppIcon name="close" :size="20" />
        </button>
      </div>
      <div class="info-row"><span>处理器</span><b>{{ hardware?.cpuName?.trim() || 'CPU 名称不可用' }}</b></div>
      <div class="info-row"><span>物理内存</span><b>{{ memoryCapacity }}</b></div>
      <div v-for="disk in sortedDiskSpaces" :key="disk.name" class="info-row hardware-drive">
        <span>磁盘 {{ disk.name }}</span><b>{{ formatDiskSize(disk.totalBytes) }}</b>
      </div>
      <div class="info-row"><span>最高温磁盘</span><b>{{ hottestDiskName }}</b></div>
      <div class="info-row"><span>开机时间</span><b>{{ bootTimeText }}</b></div>
      <div class="info-row"><span>最近更新</span><b>{{ formatDateTime(hardware?.sampleTime) }}</b></div>
      <p v-if="temperatureBadge" class="small hardware-note">CPU 温度{{ temperatureBadge }}，{{ temperatureHint }}。</p>
    </AccessibleModal>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AccessibleModal from '../components/AccessibleModal.vue';
import AppIcon from '../components/AppIcon.vue';
import CpuProcessPanel from '../components/CpuProcessPanel.vue';
import MetricCard from '../components/MetricCard.vue';
import MetricTrend from '../components/MetricTrend.vue';
import { useTelemetryClock, useTelemetryFreshness } from '../composables/useTelemetryFreshness';
import { getHardwareHistory, getOverview, getSettings } from '../services/api';
import { startRealtimeConnection, subscribeHardwareRealtime, subscribeHardwareTopicReady, subscribeProcessCpuRealtime, subscribeRealtimeConnectionState } from '../services/realtime';
import { findHottestDisk, mergeHistorySamples } from '../utils/hardwareHistory';
import { formatBootTime, formatUptime } from '../utils/systemRuntime';
import { getResourcePressure, shouldAcceptSnapshot } from '../utils/telemetryState';
import type {
  DiskSpaceDto,
  DiskTemperatureDto,
  HardwareRealtimeDto,
  ProcessCpuRealtimeDto,
  RealtimeOverviewDto
} from '../types/monitor';

const hardware = ref<RealtimeOverviewDto['hardware'] | null>(null);
const processCpu = ref<ProcessCpuRealtimeDto | null>(null);
const hardwareButton = ref<HTMLButtonElement | null>(null);
const hardwareInfoOpen = ref(false);
const isLoading = ref(false);
const overviewErrorMessage = ref('');
const realtimeErrorMessage = ref('');
const settingsMetadataErrorMessage = ref('');
const errorMessage = computed(() => [
  overviewErrorMessage.value,
  realtimeErrorMessage.value,
  settingsMetadataErrorMessage.value,
  hardwareFreshnessNotice.value
].filter(Boolean).join(' '));
const historyErrorMessage = ref('');
const history = ref<HardwareRealtimeDto[]>([]);
const diskSortField = ref<'temperatureC'>('temperatureC');
const diskSortDescending = ref(true);
let unsubscribeHardware: (() => void) | null = null;
let unsubscribeProcessCpu: (() => void) | null = null;
let unsubscribeConnectionState: (() => void) | null = null;
let unsubscribeTopicReady: (() => void) | null = null;
let wasConnected = false;
let isViewActive = false;
let overviewRequestVersion = 0;
let historyRequestVersion = 0;
const hardwareSampleIntervalMs = ref<number | null>(null);
const telemetryClock = useTelemetryClock();
const currentTimeMs = telemetryClock.nowMs;

const uptimeText = computed(() => formatUptime(hardware.value?.uptimeSeconds).replace(/(\d)(天|小时|分)/g, '$1 $2'));
const bootTimeText = computed(() => formatBootTime(hardware.value?.sampleTime, hardware.value?.uptimeSeconds));
const shortBootTime = computed(() => {
  const match = bootTimeText.value.match(/^\d+\/(\d+)\/(\d+)\s+(\d+:\d+):\d+$/);
  return match ? `${match[1].padStart(2, '0')}/${match[2].padStart(2, '0')} ${match[3]}` : bootTimeText.value;
});
const updatedTime = computed(() => {
  const time = Date.parse(hardware.value?.sampleTime ?? '');
  return Number.isFinite(time) ? new Date(time).toLocaleTimeString('zh-CN', { hour12: false }) : '--';
});

const sortedDisks = computed(() => [...(hardware.value?.disks ?? [])].sort(compareDisks));
const sortedDiskSpaces = computed(() => (hardware.value?.diskSpaces ?? [])
  .map((disk) => {
    const percent = getCapacityPercent(disk.usedBytes, disk.totalBytes);
    return { ...disk, percent, warning: percent !== null && percent > 90 };
  })
  .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN')));
const hottestDisk = computed(() => findHottestDisk(hardware.value?.disks ?? []));
const hottestDiskName = computed(() => hottestDisk.value?.name.trim() || '磁盘名称不可用');

const visibleHistory = computed(() => {
  const fromMs = currentTimeMs.value - 60 * 60 * 1000;
  return history.value.filter((sample) => {
    const sampleMs = Date.parse(sample.sampleTime);
    return Number.isFinite(sampleMs) && sampleMs >= fromMs && sampleMs <= currentTimeMs.value;
  });
});
const cpuTrend = computed(() => toTrendPoints((sample) => sample.cpuUsagePercent));
const memoryTrend = computed(() => toTrendPoints((sample) => sample.memoryUsagePercent));
const temperatureTrend = computed(() => toTrendPoints((sample) => sample.cpuTemperatureC));
const trendOptions = [
  { id: 'cpu', label: 'CPU 占用', points: cpuTrend, unit: '%', scaleKind: 'percent', tone: 'signal' },
  { id: 'memory', label: '内存占用', points: memoryTrend, unit: '%', scaleKind: 'percent', tone: 'memory' },
  { id: 'temperature', label: 'CPU 温度', points: temperatureTrend, unit: '°C', scaleKind: 'temperature', tone: 'hot' }
] as const;
const activeTrendId = ref<(typeof trendOptions)[number]['id']>('cpu');
const activeTrend = computed(() => trendOptions.find((option) => option.id === activeTrendId.value) ?? trendOptions[0]);
const cpuPeak = computed(() => {
  let peak: number | null = null;
  for (const { value } of cpuTrend.value) {
    if (value !== null && Number.isFinite(value) && (peak === null || value > peak)) peak = value;
  }
  return peak;
});
const cpuPressure = computed(() => getResourcePressure(hardware.value?.cpuUsagePercent, 70, 90));
const memoryPressure = computed(() => getResourcePressure(memoryUsagePercent.value, 75, 90));
const temperaturePressure = computed(() => getResourcePressure(hardware.value?.cpuTemperatureC, 65, 80));
const temperatureBadge = computed(() => {
  if (temperaturePressure.value === 'danger') return '高温';
  if (temperaturePressure.value === 'warning') return '偏高';
  return undefined;
});
const temperatureHint = computed(() => {
  switch (temperaturePressure.value) {
    case 'danger': return '建议检查散热';
    case 'warning': return '注意通风与散热';
    case 'normal': return '温度正常';
    default: return '暂无温度数据';
  }
});
const frequency = computed(() => {
  const mhz = hardware.value?.cpuFrequencyMhz;
  if (mhz == null || !Number.isFinite(mhz)) return { value: '--', unit: '' };
  return mhz >= 1000 ? { value: (mhz / 1000).toFixed(2), unit: 'GHz' } : { value: mhz.toFixed(1), unit: 'MHz' };
});
const memoryUsagePercent = computed(() => {
  const usage = hardware.value?.memoryUsagePercent;
  return Number.isFinite(usage) ? usage : getCapacityPercent(hardware.value?.memoryUsedMb, hardware.value?.memoryTotalMb);
});
// LibreHardwareMonitor may already report these nominal MB fields in GB.
const memoryInGb = computed(() => {
  const total = hardware.value?.memoryTotalMb;
  return total != null && total > 0 && total < 512;
});
const memoryReading = computed(() => {
  const used = hardware.value?.memoryUsedMb;
  if (used == null || !Number.isFinite(used)) return { value: '--', unit: '' };
  if (memoryInGb.value) return { value: used.toFixed(1), unit: 'GB' };
  if (used < 1024) return { value: used.toFixed(1), unit: 'MB' };
  return { value: (used / 1024).toFixed(1), unit: 'GB' };
});
const memoryCapacity = computed(() => {
  const total = hardware.value?.memoryTotalMb;
  if (total == null || !Number.isFinite(total) || total <= 0) return '--';
  const gb = memoryInGb.value ? total : total / 1024;
  return `${Number(gb.toFixed(1))} GB`;
});

const hardwareSampleTime = computed(() => hardware.value?.sampleTime);
const processCpuSampleTime = computed(() => processCpu.value?.sampleTime);
const hardwareFreshness = useTelemetryFreshness(
  hardwareSampleTime,
  hardwareSampleIntervalMs,
  telemetryClock.nowMs
);
const hardwareFreshnessNotice = computed(() => {
  if (hardwareFreshness.value.state === 'stale') return '监控数据已过期，当前显示最近一次采样结果。';
  if (hardwareFreshness.value.state === 'invalid-time') return '样本时间异常，请检查主机时间与采集服务。';
  return '';
});
const processCpuFreshness = useTelemetryFreshness(
  processCpuSampleTime,
  hardwareSampleIntervalMs,
  telemetryClock.nowMs
);

const processCpuState = computed<'waiting' | 'baseline' | 'empty' | 'fresh' | 'stale' | 'error'>(() => {
  if (!processCpu.value) return 'waiting';
  if (processCpuFreshness.value.state === 'stale') return 'stale';
  if (processCpuFreshness.value.state === 'invalid-time') return 'error';
  if (!processCpu.value.isReady) return 'baseline';
  return processCpu.value.processes.length > 0 ? 'fresh' : 'empty';
});

const processCpuStatusText = computed(() => {
  switch (processCpuState.value) {
    case 'fresh': return '新鲜样本';
    case 'stale': return '样本已过期';
    case 'baseline': return '建立基线';
    case 'empty': return '暂无数据';
    case 'error': return '时间异常';
    default: return '等待采样';
  }
});

const processCpuStateMessage = computed(() => {
  switch (processCpuState.value) {
    case 'waiting': return '等待进程 CPU 采样结果。';
    case 'baseline': return '正在建立进程 CPU 采样基线，约一个采样周期后显示。';
    case 'empty': return '当前没有可展示的进程 CPU 数据，可能是权限或进程瞬时退出。';
    case 'stale': return '样本已过期，保留最近一次排行；请检查实时通道或采集服务。';
    case 'error': return '样本时间异常，暂不判断排行是否为当前状态。';
    default: return '';
  }
});

const processCpuSampleText = computed(() => {
  if (!processCpu.value?.sampleTime) return '样本时间：--';
  if (processCpuFreshness.value.state === 'invalid-time') return '样本时间异常';
  return `样本时间：${formatDateTime(processCpu.value.sampleTime)}`;
});

onMounted(() => {
  isViewActive = true;
  // 进入首页时先调用后端 /api/overview，保证首屏有完整概览数据
  void loadOverview();
  void loadHistory();
  void loadHardwareSampleInterval();
  unsubscribeConnectionState = subscribeRealtimeConnectionState((state) => {
    if (state === 'connected') {
      realtimeErrorMessage.value = '';
      if (wasConnected) {
        void loadHistory();
        void loadOverview();
        void loadHardwareSampleInterval();
      }
      wasConnected = true;
    }
  });
  // 再连接后端 /hubs/monitor，后续通过 SignalR 增量刷新硬件实时数据
  void startRealtimeConnection().catch(() => {
    if (!isViewActive || wasConnected) return;
    realtimeErrorMessage.value = 'SignalR 实时通道连接失败，将继续保留当前页面数据。';
  });

  // 服务端确认订阅后再次回填，覆盖连接成功但主题重试期间的缺口。
  unsubscribeTopicReady = subscribeHardwareTopicReady(() => { void loadHistory(); });
  // 订阅后端 hardwareRealtime 推送：首页卡片收到新数据后直接更新本地状态
  unsubscribeHardware = subscribeHardwareRealtime((hardware) => {
    if (!shouldAcceptSnapshot(windowHardwareSampleTime(), hardware.sampleTime)) return;
    updateHardwareState(mergeHardwarePayload(hardware, hardwareState()));
    appendHistorySample(hardware);
  });
  unsubscribeProcessCpu = subscribeProcessCpuRealtime((snapshot) => {
    if (!shouldAcceptSnapshot(processCpu.value?.sampleTime, snapshot.sampleTime)) return;
    processCpu.value = snapshot;
  });
});

onUnmounted(() => {
  isViewActive = false;
  unsubscribeHardware?.();
  unsubscribeProcessCpu?.();
  unsubscribeConnectionState?.();
  unsubscribeTopicReady?.();
});

async function loadOverview() {
  const requestVersion = ++overviewRequestVersion;
  isLoading.value = true;
  overviewErrorMessage.value = '';

  try {
    // 调用后端 /api/overview：获取首页概览所需的硬件与网络快照
    const overview = await getOverview();
    if (!isViewActive || requestVersion !== overviewRequestVersion) return;
    if (shouldAcceptSnapshot(windowHardwareSampleTime(), overview.hardware.sampleTime)) {
      updateHardwareState(mergeHardwarePayload(overview.hardware, hardwareState()));
    }
    if (overview.processCpu && shouldAcceptSnapshot(processCpu.value?.sampleTime, overview.processCpu.sampleTime)) {
      processCpu.value = overview.processCpu;
    }
  } catch (error) {
    if (isViewActive && requestVersion === overviewRequestVersion) {
      overviewErrorMessage.value = error instanceof Error ? error.message : '加载总览数据失败。';
    }
  } finally {
    if (requestVersion === overviewRequestVersion) isLoading.value = false;
  }
}

async function loadHardwareSampleInterval() {
  try {
    const settings = await getSettings();
    if (isViewActive) {
      hardwareSampleIntervalMs.value = settings.hardwareSampleIntervalMs;
      settingsMetadataErrorMessage.value = '';
    }
  } catch {
    if (isViewActive) {
      hardwareSampleIntervalMs.value = null;
      settingsMetadataErrorMessage.value = '未读取到硬件采样间隔，已使用 180 秒的保守过期阈值。';
    }
  }
}

async function loadHistory() {
  const requestVersion = ++historyRequestVersion;
  historyErrorMessage.value = '';
  const to = new Date();
  const from = new Date(to.getTime() - 60 * 60 * 1000);

  try {
    const incoming = await getHardwareHistory(from.toISOString(), to.toISOString());
    if (!isViewActive || requestVersion !== historyRequestVersion) return;
    history.value = mergeHistorySamples(history.value, incoming, Date.now());
  } catch {
    if (isViewActive && requestVersion === historyRequestVersion) {
      historyErrorMessage.value = '历史趋势暂时不可用，实时指标仍会继续更新。';
    }
  }
}

async function refreshDashboard() {
  await Promise.allSettled([loadOverview(), loadHistory()]);
}

function appendHistorySample(sample: HardwareRealtimeDto) {
  const to = Date.parse(sample.sampleTime);
  if (!Number.isFinite(to)) return;
  history.value = mergeHistorySamples(history.value, [sample], Date.now());
}

function toTrendPoints(selector: (sample: HardwareRealtimeDto) => number | null) {
  return visibleHistory.value.map((sample) => ({ time: sample.sampleTime, value: selector(sample) }));
}

function windowHardwareSampleTime() {
  return hardware.value?.sampleTime ?? null;
}

function formatReading(value?: number | null) {
  return value == null || !Number.isFinite(value) ? '--' : value.toFixed(1);
}

function formatPercent(value?: number | null) {
  return value == null || !Number.isFinite(value) ? '--' : `${value.toFixed(1)}%`;
}

function isHotDisk(value?: number | null) {
  return value != null && Number.isFinite(value) && value >= 65;
}

function formatDiskSize(value?: number | null) {
  if (value == null || !Number.isFinite(value) || value < 0) return '--';
  if (value >= 1024 ** 4) return `${(value / 1024 ** 4).toFixed(2)} TB`;
  return `${(value / 1024 ** 3).toFixed(1)} GB`;
}

function formatDateTime(value?: string | null) {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';
  return date.toLocaleString();
}

function getCapacityPercent(used?: number | null, total?: number | null) {
  if (
    used == null || total == null || !Number.isFinite(used) || !Number.isFinite(total) ||
    used < 0 || total <= 0
  ) return null;
  return Math.max(0, Math.min(100, (used / total) * 100));
}

function toggleDiskSort(field: 'temperatureC') {
  if (diskSortField.value === field) {
    diskSortDescending.value = !diskSortDescending.value;
    return;
  }

  diskSortField.value = field;
  diskSortDescending.value = true;
}

function compareDisks(left: DiskTemperatureDto, right: DiskTemperatureDto) {
  const a = left[diskSortField.value];
  const b = right[diskSortField.value];
  const aMissing = a == null || !Number.isFinite(a);
  const bMissing = b == null || !Number.isFinite(b);
  if (aMissing !== bMissing) return aMissing ? 1 : -1;
  if (!aMissing && !bMissing && a !== b) return diskSortDescending.value ? b - a : a - b;
  return left.name.localeCompare(right.name, 'zh-CN');
}

function mergeHardwareDisks(
  hardware: RealtimeOverviewDto['hardware'],
  previousDisks: DiskTemperatureDto[]
) {
  const previousByName = new Map(previousDisks.map((disk) => [disk.name, disk]));

  return {
    ...hardware,
    disks: hardware.disks.map((disk) => {
      const previous = previousByName.get(disk.name);
      return {
        ...disk,
        sizeBytes: disk.sizeBytes ?? previous?.sizeBytes ?? null,
        usedBytes: disk.usedBytes ?? previous?.usedBytes ?? null
      };
    }),
    diskSpaces: hardware.diskSpaces
  };
}

function mergeHardwarePayload(
  hardware: RealtimeOverviewDto['hardware'],
  previousHardware?: RealtimeOverviewDto['hardware']
) {
  // SignalR 推送有时只带最新传感器值，磁盘容量/已用空间可能为空；这里保留上一帧可用的磁盘补充字段。
  return {
    ...mergeHardwareDisks(hardware, previousHardware?.disks ?? []),
    diskSpaces: mergeDiskSpaces(hardware.diskSpaces, previousHardware?.diskSpaces ?? [])
  };
}

function mergeDiskSpaces(currentDiskSpaces: DiskSpaceDto[], previousDiskSpaces: DiskSpaceDto[]) {
  return currentDiskSpaces.length > 0 ? currentDiskSpaces : previousDiskSpaces;
}

function hardwareState() {
  return hardware.value ?? undefined;
}

function updateHardwareState(nextHardware: RealtimeOverviewDto['hardware']) {
  if (!hardware.value) {
    hardware.value = nextHardware;
    return;
  }

  applyHardwarePayload(hardware.value, nextHardware);
}

function applyHardwarePayload(
  target: RealtimeOverviewDto['hardware'],
  next: RealtimeOverviewDto['hardware']
) {
  // 保持 disks/diskSpaces 数组引用稳定，避免表格和卡片在实时刷新时出现不必要的 DOM 重建。
  Object.assign(target, next, {
    disks: target.disks,
    diskSpaces: target.diskSpaces
  });

  syncNamedItems(target.disks, next.disks);
  syncNamedItems(target.diskSpaces, next.diskSpaces);
}

function syncNamedItems<T extends { name: string }>(target: T[], next: T[]) {
  // 按名称复用已有对象，既更新内容，又尽量保留 Vue 对列表项的响应式跟踪。
  const existingByName = new Map(target.map((item) => [item.name, item]));
  const normalizedItems = next.map((item) => {
    const existing = existingByName.get(item.name);
    if (existing) {
      Object.assign(existing, item);
      return existing;
    }

    return { ...item };
  });

  target.splice(0, target.length, ...normalizedItems);
}
</script>
