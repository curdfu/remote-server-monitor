<template>
  <section class="network-page" aria-label="网络">
    <div class="page-head net-page-head">
      <div class="title-block">
        <h1>网络流量</h1>
        <i class="split"></i>
        <span class="meta range-date"><AppIcon name="calendar" :size="15" />{{ timeWindow }}</span>
      </div>
      <div class="actions">
        <label class="select-control">
          <AppIcon name="clock" :size="16" />
          <span>{{ presetLabel }}</span>
          <AppIcon name="chevron" :size="14" />
          <select aria-label="时间范围" :value="selectedPresetHours ?? 'custom'" :disabled="initializing" @change="changePeriod">
            <option v-for="preset in presetOptions" :key="preset.hours" :value="preset.hours">{{ preset.label }}</option>
            <option value="custom">自定义时间</option>
          </select>
        </label>
        <button type="button" class="btn" aria-haspopup="dialog" :disabled="initializing" @click="openFilters">
          <AppIcon name="filter" :size="16" />筛选
        </button>
        <button type="button" class="btn refresh" aria-label="刷新数据" title="刷新数据" :disabled="isLoading" @click="refreshApps">
          <AppIcon name="refresh" :size="16" />{{ isLoading ? '刷新中…' : '刷新' }}
        </button>
      </div>
    </div>

    <div class="stack">
      <p v-if="errorMessage" class="notice error" role="alert">{{ errorMessage }}</p>
      <p v-if="migrationError" class="notice error" role="alert">{{ migrationError }}</p>
      <p v-if="settingsDefaultWarning" class="notice" role="status">{{ settingsDefaultWarning }}</p>
      <p v-if="hasPendingFilterChanges" class="notice" role="status">
        筛选条件已修改，当前结果仍为 {{ scopeLabel }} · {{ directionLabel }}　{{ timeWindow }}
      </p>

      <section class="card sheet network-summary" aria-label="流量概览" :aria-busy="isLoading">
        <template v-if="totalsSummary">
          <div v-for="entry in summaryReadings" :key="entry.icon" class="total">
            <div class="line">
              <span :class="entry.tone"><AppIcon :name="entry.icon" :size="17" /></span>{{ entry.label }}
            </div>
            <div class="reading" :class="{ 'long-reading': entry.value.length > 5 }">
              {{ entry.value }}<span class="unit">{{ entry.unit }}</span>
            </div>
          </div>
        </template>
        <p v-else class="small summary-unavailable">{{ isLoading ? '正在加载流量汇总…' : '流量汇总尚不可用' }}</p>
        <div class="distribution">
          <div role="heading" aria-level="2" class="dist-label">全网{{ activeFilters.direction === 'total' ? '流量' : directionLabel }}分布</div>
          <template v-if="overviewSummary">
            <div class="band" aria-hidden="true">
              <i v-for="part in bandParts" :key="part.label" :style="{ '--part': String(part.value), '--fill': part.color }"></i>
            </div>
            <div class="key">
              <span v-for="part in distribution" :key="part.label" :title="formatBytes(part.value)">
                <i :style="{ '--fill': part.color }"></i>{{ part.label }} {{ formatRatioPercent(part.percent) }}
                <span class="sr-only">{{ formatBytes(part.value) }}</span>
              </span>
            </div>
          </template>
          <p v-else class="small">{{ isLoading ? '正在加载网络分布…' : '网络分布尚不可用' }}</p>
        </div>
      </section>

      <section class="card sheet network-list" aria-labelledby="ranking-title" :aria-busy="isLoading">
        <div class="space card-head net-head">
          <div class="line">
            <h2 id="ranking-title">应用流量排行</h2>
            <span class="small">{{ appliedFilters ? topRanking.length : '--' }} 个应用</span>
          </div>
          <div class="actions">
            <label class="select-control net-scope">
              <span>{{ scopeLabels[filters.scope] }}</span>
              <AppIcon name="chevron" :size="14" />
              <select v-model="filters.scope" aria-label="网络范围">
                <option v-for="(label, scope) in scopeLabels" :key="scope" :value="scope">{{ label }}</option>
              </select>
            </label>
            <div class="seg" role="group" aria-label="排行依据">
              <button
                v-for="(label, direction) in directionLabels"
                :key="direction"
                type="button"
                :aria-pressed="filters.direction === direction"
                @click="filters.direction = direction"
              >{{ label }}</button>
            </div>
          </div>
        </div>
        <div class="list">
          <div class="row hd net-row" aria-hidden="true">
            <span>#</span>
            <span>应用名称</span>
            <span class="end">上传</span>
            <span class="end">下载</span>
            <span>{{ directionLabel }}占比</span>
            <span class="line end">{{ directionLabel }}<AppIcon name="down" :size="13" /></span>
            <span></span>
          </div>
          <template v-if="showRankingSkeleton">
            <div v-for="placeholder in 4" :key="placeholder" class="row net-row net-skeleton" aria-hidden="true">
              <span class="rank"></span><span class="identity"></span>
              <span class="net-breakdown"></span><span class="net-breakdown"></span>
              <span class="mobile-flow"></span><span class="measure"></span><span class="net-sum"></span>
            </div>
          </template>
          <template v-else-if="topRanking.length">
            <button
              v-for="({ app, upload, download, value, percent, label }, index) in topRanking"
              :key="app.appKey"
              type="button"
              class="row net-row"
              aria-haspopup="dialog"
              :aria-label="label"
              @click="selectApp(app, $event)"
            >
              <span class="rank">{{ index + 1 }}</span>
              <span class="identity line" :title="app.executablePath || app.processName">
                <ApplicationIcon :process-name="app.processName" :app-key="app.appKey" />
                <span>{{ appName(app) }}</span>
              </span>
              <span class="net-breakdown end">{{ upload }}</span>
              <span class="net-breakdown end">{{ download }}</span>
              <span class="mobile-flow"><span>上传 {{ upload }}</span><span>下载 {{ download }}</span></span>
              <span class="measure">
                <span class="track" aria-hidden="true"><i v-if="percent != null" :style="{ '--amount': `${Math.min(100, percent)}%` }"></i></span>
                <b>{{ formatRatioPercent(percent) }}</b>
              </span>
              <b class="net-sum">{{ value }}</b>
              <AppIcon name="right" :size="16" />
            </button>
          </template>
          <div v-else class="zero">
            {{ appliedFilters ? '当前范围没有可显示的应用' : '暂无查询结果' }}
            <button type="button" class="btn" @click="resetFilters">重置筛选</button>
            <button type="button" class="btn" aria-haspopup="dialog" @click="openFilters">调整筛选</button>
          </div>
        </div>
        <div class="net-bottom space">
          <div class="net-when">{{ scopeLabel }} · 按{{ directionLabel }}降序<span class="net-end">　{{ timeWindow }}</span></div>
          <button ref="ignoredButton" type="button" class="text-link" aria-haspopup="dialog" @click="openIgnoredApps">
            已忽略 {{ ignoredApps.length }}<AppIcon name="right" :size="15" />
          </button>
        </div>
      </section>
    </div>

    <AccessibleModal
      v-if="filterDraft"
      class="network-filters"
      :open="true"
      title="筛选条件"
      :return-focus="filterTrigger"
      @close="closeFilters"
    >
      <div class="space modal-head">
        <h2>筛选条件</h2>
        <button type="button" class="square" aria-label="关闭筛选条件" @click="closeFilters"><AppIcon name="close" :size="20" /></button>
      </div>
      <form class="modal-form" novalidate @submit.prevent="applyFilters" @input="filterError = ''">
        <label>开始时间<input v-model="filterDraft.from" type="datetime-local" name="from" required /></label>
        <label>结束时间<input v-model="filterDraft.to" type="datetime-local" name="to" required /></label>
        <label>排行数量<input v-model.number="filterDraft.topN" type="number" min="1" max="100" name="limit" required /></label>
        <p class="small">累计流量跟随网络范围；全网分布跟随排行方向。忽略应用只影响排行榜。</p>
        <p v-if="filterError" class="err" role="alert">{{ filterError }}</p>
        <div class="modal-foot">
          <button type="button" class="btn only-small" :disabled="isLoading" @click="refreshApps">
            <AppIcon name="refresh" :size="16" />刷新数据
          </button>
          <button type="button" class="btn" @click="closeFilters">取消</button>
          <button type="submit" class="btn primary">应用筛选</button>
        </div>
      </form>
    </AccessibleModal>

    <AccessibleModal
      v-if="showIgnoredApps"
      class="network-ignored"
      :open="true"
      title="已忽略的应用"
      :return-focus="ignoredButton"
      @close="showIgnoredApps = false"
    >
      <div class="space modal-head">
        <h2>已忽略的应用</h2>
        <button ref="ignoredClose" type="button" class="square" aria-label="关闭已忽略的应用" @click="showIgnoredApps = false">
          <AppIcon name="close" :size="20" />
        </button>
      </div>
      <p v-if="errorMessage" class="err" role="alert">{{ errorMessage }}</p>
      <div v-for="app in ignoredApps" :key="app.appKey" class="info-row">
        <button
          type="button"
          class="line ignored-app"
          aria-haspopup="dialog"
          :aria-label="`查看 ${appName(app)} 流量明细`"
          :title="app.executablePath || app.processName"
          @click="selectApp(app, $event)"
        >
          <ApplicationIcon :process-name="app.processName" :app-key="app.appKey" />{{ appName(app) }}
        </button>
        <button type="button" class="btn" :aria-label="`恢复 ${appName(app)} 排行`" :disabled="isIgnoreMutationPending" @click="restoreIgnoredApp(app.appKey)">恢复</button>
      </div>
      <p v-if="!ignoredApps.length" class="small">没有已忽略的应用。可在应用流量明细中选择忽略。</p>
    </AccessibleModal>

    <AccessibleModal
      v-if="selectedApp"
      class="wide network-detail"
      :open="true"
      :title="`${appName(selectedApp)} 应用流量明细`"
      description="明细按当前时间、网络范围和方向查询"
      :return-focus="dialogTrigger"
      @close="closeAppSegmentsPanel"
    >
      <div class="space modal-head">
        <h2 class="line">
          <ApplicationIcon :process-name="selectedApp.processName" :app-key="selectedApp.appKey" />{{ appName(selectedApp) }}
        </h2>
        <button type="button" class="square" aria-label="关闭应用流量明细" @click="closeAppSegmentsPanel">
          <AppIcon name="close" :size="20" />
        </button>
      </div>
      <p class="path">{{ selectedApp.executablePath || selectedApp.processName }}</p>
      <div class="detail-stats">
        <span>上传<b class="num">{{ formatBytes(detailStats.upload) }}</b></span>
        <span>下载<b class="num">{{ formatBytes(detailStats.download) }}</b></span>
        <span>总量<b class="num">{{ formatBytes(detailStats.total) }}</b></span>
      </div>
      <div class="small">{{ scopeLabel }} · {{ directionLabel }}　{{ timeWindow }}</div>
      <p v-if="selectedAppIgnored" class="small">已忽略此应用，不参与排行。</p>
      <p v-else-if="!selectedSummary" class="small">该应用不在当前排行范围内，详情仍按当前筛选条件查询。</p>
      <p v-if="segmentsErrorMessage" class="err" role="alert">{{ segmentsErrorMessage }}</p>
      <p v-else-if="isSegmentsLoading" class="zero" role="status">正在加载应用分段流量…</p>
      <p v-else-if="!segmentRows.length" class="zero">当前筛选范围内没有该应用的分段流量</p>
      <NetworkSegments v-else :segments="segmentRows" :direction-label="directionLabel" />
      <p v-if="errorMessage" class="err" role="alert">{{ errorMessage }}</p>
      <div class="modal-foot">
        <button v-if="selectedAppIgnored" type="button" class="btn" :disabled="isIgnoreMutationPending" @click="restoreIgnoredApp(selectedApp.appKey)">恢复排行</button>
        <button v-else type="button" class="btn" :disabled="isIgnoreMutationPending" @click="ignoreApp(selectedApp)">从排行中忽略</button>
        <button type="button" class="btn primary" @click="closeAppSegmentsPanel">完成</button>
      </div>
    </AccessibleModal>

    <Teleport to="body">
      <div v-if="recentlyIgnoredApp" class="toast network-toast" role="status" aria-live="polite">
        已忽略 {{ appName(recentlyIgnoredApp) }}
        <button type="button" :disabled="isIgnoreMutationPending" @click="undoLastIgnore">撤销</button>
      </div>
    </Teleport>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import AccessibleModal from '../components/AccessibleModal.vue';
import AppIcon from '../components/AppIcon.vue';
import ApplicationIcon from '../components/ApplicationIcon.vue';
import NetworkSegments from '../components/NetworkSegments.vue';
import {
  getNetworkAppSegments,
  getNetworkDashboard,
  getSettings,
  ignoreNetworkApp,
  restoreNetworkApp
} from '../services/api';
import type {
  AppTrafficSegmentDto,
  AppTrafficSummaryDto,
  IgnoredNetworkAppDto,
  NetworkPeriodSummaryDto
} from '../types/monitor';
import {
  byteReading,
  createFilterSnapshot,
  directionLabels,
  formatBytes,
  formatNetworkTime,
  formatRatioPercent,
  networkDistribution,
  presetRange,
  rankingMetrics,
  scopedTraffic,
  scopeLabels,
  segmentReading,
  segmentTotals,
  toLocalInputValue
} from '../utils/networkPresentation';
import type { NetworkFilters } from '../utils/networkPresentation';
import { createNetworkReloadController } from '../utils/networkReload';

const presetOptions = [
  { hours: 1, label: '最近 1 小时' },
  { hours: 6, label: '最近 6 小时' },
  { hours: 12, label: '最近 12 小时' },
  { hours: 24, label: '最近 24 小时' },
  { hours: 72, label: '最近 3 天' },
  { hours: 168, label: '最近 1 周' },
  { hours: 720, label: '最近 30 天' }
];
const selectedPresetHours = ref<number | null>(24);
const presetLabel = computed(() => presetOptions.find((option) => option.hours === selectedPresetHours.value)?.label ?? '自定义时间');
const filters = reactive<NetworkFilters>({ ...presetRange(24), topN: 10, scope: 'all', direction: 'total' });
const filterDraft = ref<NetworkFilters | null>(null);
const filterTrigger = ref<HTMLElement | null>(null);
const filterError = ref('');
const appliedFilters = ref<NetworkFilters | null>(null);
const activeFilters = computed(() => appliedFilters.value ?? filters);
const scopeLabel = computed(() => scopeLabels[activeFilters.value.scope]);
const directionLabel = computed(() => directionLabels[activeFilters.value.direction]);
const timeWindow = computed(() => `${formatNetworkTime(activeFilters.value.from)} – ${formatNetworkTime(activeFilters.value.to)}`);
const hasPendingFilterChanges = computed(() => appliedFilters.value != null && JSON.stringify(filters) !== JSON.stringify(appliedFilters.value));

const items = ref<AppTrafficSummaryDto[]>([]);
const overviewSummary = ref<NetworkPeriodSummaryDto | null>(null);
const totalsSummary = ref<NetworkPeriodSummaryDto | null>(null);
const initializing = ref(true);
const isLoading = ref(true);
const loadingSource = ref<'filter' | 'manual'>('filter');
const errorMessage = ref('');
const migrationError = ref('');
const settingsDefaultWarning = ref('');
let isViewActive = false;
let dashboardAbortController: AbortController | null = null;
let dashboardRequestVersion = 0;

const ignoredAppsStorageKey = 'monitor.network.ignored-apps.v1';
const ignoredApps = ref<IgnoredNetworkAppDto[]>([]);
const ignoredAppKeys = computed(() => new Set(ignoredApps.value.map((app) => app.appKey)));
const ignoredButton = ref<HTMLElement | null>(null);
const ignoredClose = ref<HTMLElement | null>(null);
const showIgnoredApps = ref(false);
const recentlyIgnoredApp = ref<IgnoredNetworkAppDto | null>(null);
const isIgnoreMutationPending = ref(false);
let ignoreUndoTimer: number | null = null;

const dialogTrigger = ref<HTMLElement | null>(null);
const selectedApp = ref<IgnoredNetworkAppDto | null>(null);
const selectedAppIgnored = computed(() => selectedApp.value != null && ignoredAppKeys.value.has(selectedApp.value.appKey));
const selectedSummary = computed(() => items.value.find((app) => app.appKey === selectedApp.value?.appKey));
const appSegments = ref<AppTrafficSegmentDto[]>([]);
const isSegmentsLoading = ref(false);
const segmentsErrorMessage = ref('');
let segmentsRequestVersion = 0;

// Display all values against the last successful snapshot, not an in-flight filter selection.
const summaryReadings = computed(() => {
  if (!totalsSummary.value) return [];
  const { upload, download, total } = scopedTraffic(totalsSummary.value, 'all');
  const label = activeFilters.value.scope === 'all' ? '累计流量' : `${scopeLabel.value} 总量`;
  return [
    { icon: 'both', label, tone: '', ...byteReading(total) },
    { icon: 'up', label: '上传', tone: 'up', ...byteReading(upload) },
    { icon: 'down', label: '下载', tone: 'down', ...byteReading(download) }
  ] as const;
});
const distribution = computed(() => overviewSummary.value
  ? networkDistribution(overviewSummary.value, activeFilters.value.direction)
  : []);
const bandParts = computed(() => distribution.value.filter((part) => part.value != null && part.value > 0));
const topRanking = computed(() => items.value
  .filter((app) => !ignoredAppKeys.value.has(app.appKey))
  .slice(0, activeFilters.value.topN)
  .map((app, index) => {
    const metrics = rankingMetrics(app, totalsSummary.value, activeFilters.value);
    const upload = formatBytes(metrics.upload);
    const download = formatBytes(metrics.download);
    const value = formatBytes(metrics.value);
    const percent = metrics.percent;
    const total = activeFilters.value.direction === 'total' ? `总流量 ${value}，` : '';
    const label = `查看 ${appName(app)} 流量明细，排名 ${index + 1}，上传 ${upload}，下载 ${download}，${total}${directionLabel.value}占比 ${formatRatioPercent(percent)}`;
    return { app, upload, download, value, percent, label };
  }));
const showRankingSkeleton = computed(() => isLoading.value && (!topRanking.value.length || loadingSource.value === 'filter'));
const segmentRows = computed(() => appSegments.value.map((segment) => segmentReading(segment, activeFilters.value)));
const detailStats = computed(() => selectedSummary.value
  ? scopedTraffic(selectedSummary.value, activeFilters.value.scope)
  : segmentTotals(segmentRows.value));

const reloadController = createNetworkReloadController({
  schedule: (callback, delay) => window.setTimeout(callback, delay),
  cancel: (timer) => window.clearTimeout(timer),
  getPreset: () => selectedPresetHours.value,
  advancePreset: applyPreset,
  load: (source) => { void loadApps(source); }
});

onMounted(() => {
  isViewActive = true;
  void initializeNetworkPage();
});

onUnmounted(() => {
  isViewActive = false;
  segmentsRequestVersion++;
  dashboardAbortController?.abort();
  reloadController.dispose();
  clearIgnoreUndo();
});

watch(filters, () => {
  if (initializing.value) return;
  // Invalidate the old response immediately, including the debounce interval.
  dashboardAbortController?.abort();
  reloadController.filtersChanged();
}, { flush: 'sync' });

async function initializeNetworkPage() {
  try {
    await migrateLegacyIgnoredApps();
  } catch (error) {
    const detail = error instanceof Error ? error.message : '迁移旧版忽略列表失败。';
    migrationError.value = `${detail}；旧数据已保留，可刷新页面后重试。`;
  }
  if (!isViewActive) return;
  try {
    const settings = await getSettings();
    filters.topN = settings.topNDefault;
  } catch {
    settingsDefaultWarning.value = '未读取到默认排行数量，已使用 10 条；可在设置页调整。';
  }
  if (!isViewActive) return;
  initializing.value = false;
  await loadApps('filter');
}

async function loadApps(source: 'filter' | 'manual') {
  dashboardAbortController?.abort();
  const requestController = new AbortController();
  const requestVersion = ++dashboardRequestVersion;
  dashboardAbortController = requestController;
  loadingSource.value = source;
  isLoading.value = true;
  errorMessage.value = '';

  try {
    const snapshot = createFilterSnapshot(filters);
    if ('error' in snapshot) {
      errorMessage.value = snapshot.error;
      return;
    }
    const dashboard = await getNetworkDashboard({ ...snapshot, signal: requestController.signal });
    if (!isViewActive || requestController.signal.aborted || requestVersion !== dashboardRequestVersion) return;

    items.value = dashboard.apps;
    ignoredApps.value = dashboard.ignoredApps ?? [];
    overviewSummary.value = dashboard.overview;
    totalsSummary.value = dashboard.totals;
    appliedFilters.value = snapshot;
    if (selectedApp.value) {
      selectedApp.value = selectedSummary.value ?? selectedApp.value;
      void loadSelectedAppSegments();
    }
  } catch (error) {
    if (!isViewActive || requestController.signal.aborted || requestVersion !== dashboardRequestVersion) return;
    const detail = error instanceof Error ? error.message : '加载网络汇总失败。';
    errorMessage.value = appliedFilters.value ? `本次加载失败，仍显示上次成功结果：${detail}` : detail;
  } finally {
    if (dashboardAbortController === requestController) {
      dashboardAbortController = null;
      isLoading.value = false;
    }
  }
}

function refreshApps() {
  closeFilters();
  reloadController.refresh();
}

function changePeriod(event: Event) {
  const select = event.currentTarget as HTMLSelectElement;
  if (select.value === 'custom') {
    select.value = String(selectedPresetHours.value ?? 'custom');
    openFilters(event);
    return;
  }
  applyPreset(Number(select.value));
}

function applyPreset(hours: number) {
  selectedPresetHours.value = hours;
  Object.assign(filters, presetRange(hours));
}

function resetFilters() {
  filters.scope = 'all';
  filters.direction = 'total';
  selectedPresetHours.value = 24;
  refreshApps();
}

function openFilters(event: Event) {
  filterTrigger.value = event.currentTarget as HTMLElement;
  filterError.value = '';
  filterDraft.value = { ...filters, from: toLocalInputValue(filters.from), to: toLocalInputValue(filters.to) };
}

function closeFilters() {
  filterDraft.value = null;
}

function applyFilters() {
  const draft = filterDraft.value;
  if (!draft) return;
  const customTime = draft.from !== toLocalInputValue(filters.from) || draft.to !== toLocalInputValue(filters.to);
  const snapshot = createFilterSnapshot(customTime ? draft : { ...filters, topN: draft.topN });
  if ('error' in snapshot) {
    filterError.value = snapshot.error;
    return;
  }
  if (customTime) selectedPresetHours.value = null;
  Object.assign(filters, snapshot);
  closeFilters();
}

function appName(app: IgnoredNetworkAppDto) {
  return app.displayName || app.processName;
}

function selectApp(app: IgnoredNetworkAppDto, event: Event) {
  dialogTrigger.value = event.currentTarget as HTMLElement;
  selectedApp.value = app;
  void loadSelectedAppSegments();
}

function closeAppSegmentsPanel() {
  selectedApp.value = null;
  appSegments.value = [];
  segmentsErrorMessage.value = '';
  isSegmentsLoading.value = false;
  segmentsRequestVersion++;
}

async function loadSelectedAppSegments() {
  const app = selectedApp.value;
  if (!app) return;
  const requestVersion = ++segmentsRequestVersion;
  const { from, to, scope, direction } = activeFilters.value;
  isSegmentsLoading.value = true;
  segmentsErrorMessage.value = '';
  appSegments.value = [];
  try {
    const segments = await getNetworkAppSegments(app.appKey, { from, to, scope, direction });
    if (requestVersion !== segmentsRequestVersion) return;
    appSegments.value = segments;
  } catch (error) {
    if (requestVersion !== segmentsRequestVersion) return;
    segmentsErrorMessage.value = error instanceof Error ? error.message : '加载应用分段流量失败。';
  } finally {
    if (requestVersion === segmentsRequestVersion) isSegmentsLoading.value = false;
  }
}

function openIgnoredApps() {
  showIgnoredApps.value = true;
}

async function ignoreApp(app: IgnoredNetworkAppDto) {
  if (ignoredAppKeys.value.has(app.appKey) || isIgnoreMutationPending.value) return;
  const record: IgnoredNetworkAppDto = {
    appKey: app.appKey,
    processName: app.processName,
    displayName: app.displayName ?? null,
    executablePath: app.executablePath ?? null
  };
  isIgnoreMutationPending.value = true;
  errorMessage.value = '';
  try {
    const updated = await ignoreNetworkApp(record);
    if (!isViewActive) return;
    ignoredApps.value = updated;
    clearIgnoreUndo();
    recentlyIgnoredApp.value = record;
    ignoreUndoTimer = window.setTimeout(clearIgnoreUndo, 6000);
    if (selectedApp.value?.appKey === app.appKey) {
      closeAppSegmentsPanel();
      await nextTick();
      ignoredButton.value?.focus({ preventScroll: true });
    }
    // Undo must be available as soon as persistence succeeds, even on a slow dashboard reload.
    void loadApps('manual');
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '保存全局忽略设置失败。';
  } finally {
    isIgnoreMutationPending.value = false;
  }
}

async function restoreIgnoredApp(appKey: string) {
  if (isIgnoreMutationPending.value) return;
  isIgnoreMutationPending.value = true;
  errorMessage.value = '';
  try {
    const updated = await restoreNetworkApp(appKey);
    if (!isViewActive) return;
    ignoredApps.value = updated;
    if (recentlyIgnoredApp.value?.appKey === appKey) clearIgnoreUndo();
    if (selectedApp.value?.appKey === appKey) closeAppSegmentsPanel();
    await nextTick();
    ignoredClose.value?.focus();
    await loadApps('manual');
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '恢复全局排行设置失败。';
  } finally {
    isIgnoreMutationPending.value = false;
  }
}

function undoLastIgnore() {
  if (recentlyIgnoredApp.value) void restoreIgnoredApp(recentlyIgnoredApp.value.appKey);
}

function clearIgnoreUndo() {
  recentlyIgnoredApp.value = null;
  if (ignoreUndoTimer !== null) window.clearTimeout(ignoreUndoTimer);
  ignoreUndoTimer = null;
}

async function migrateLegacyIgnoredApps() {
  const legacyApps = loadLegacyIgnoredApps();
  if (!legacyApps.length) return;
  for (const app of legacyApps) {
    if (!isViewActive) return;
    ignoredApps.value = await ignoreNetworkApp(app);
  }
  window.localStorage.removeItem(ignoredAppsStorageKey);
}

function loadLegacyIgnoredApps(): IgnoredNetworkAppDto[] {
  try {
    const rawValue = window.localStorage.getItem(ignoredAppsStorageKey);
    if (!rawValue) return [];
    const parsedValue: unknown = JSON.parse(rawValue);
    if (!Array.isArray(parsedValue)) return [];
    const seenKeys = new Set<string>();
    return parsedValue.flatMap((value) => {
      if (!isIgnoredAppRecord(value) || seenKeys.has(value.appKey)) return [];
      seenKeys.add(value.appKey);
      return [value];
    });
  } catch {
    return [];
  }
}

function isIgnoredAppRecord(value: unknown): value is IgnoredNetworkAppDto {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.appKey === 'string'
    && typeof record.processName === 'string'
    && (typeof record.displayName === 'string' || record.displayName === null)
    && (typeof record.executablePath === 'string' || record.executablePath === null)
  );
}
</script>
