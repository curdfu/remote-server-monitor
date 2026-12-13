<template>
  <div class="layout">
    <a class="skip-link" href="#main-content">跳转到主要内容</a>
    <header class="top">
      <div class="wrap bar">
        <div class="line wordmark">
          <svg class="logo" width="33" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true">
            <path d="M2 9.2 15.3 2a3.7 3.7 0 0 1 3.4 0L32 9.2 17 17Z" fill="currentColor" />
            <path d="M2 13.2 17 21l15-7.8v4.6L17 25.6 2 17.8Z" fill="currentColor" opacity=".8" />
            <path d="M2 21.6 17 29l15-7.4v4.3L17 33 2 25.9Z" fill="currentColor" opacity=".53" />
            <path d="m11.7 9.8 3.8.1 1.6-3.3 1.8 5 1.5-2.9h2.4" stroke="var(--panel)" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" />
          </svg>
          服务器远程监控
        </div>
        <nav aria-label="主导航">
          <RouterLink to="/" class="line"><AppIcon name="home" />首页</RouterLink>
          <RouterLink to="/network" class="line"><AppIcon name="network" />网络</RouterLink>
          <RouterLink to="/settings" class="line"><AppIcon name="settings" />设置</RouterLink>
        </nav>
        <div class="top-tools line">
          <button
            ref="realtimeButtonRef" type="button" class="line health" :data-state="connectionState"
            :aria-label="'实时通道：' + connectionStatusText" aria-haspopup="dialog" @click="showRealtimePanel = true"
          >
            <i class="dot" aria-hidden="true"></i>{{ connectionStatusText }}
          </button>
          <button
            ref="themeButtonRef" type="button" class="square" aria-haspopup="dialog" title="切换主题"
            :aria-label="'切换主题：' + themePreferenceText" @click="showThemeMenu = true"
          >
            <AppIcon :name="isDark ? 'moon' : 'sun'" :size="20" />
          </button>
        </div>
      </div>
    </header>
    <main id="main-content" class="wrap" tabindex="-1">
      <div v-if="healthNotice" class="notice health-notice" role="status">{{ healthNotice }}</div>
      <RouterView />
    </main>

    <AccessibleModal :open="showRealtimePanel" title="实时通道" :return-focus="realtimeButtonRef" @close="showRealtimePanel = false">
      <div class="space modal-head">
        <h2>实时通道</h2>
        <button class="square" type="button" aria-label="关闭" @click="showRealtimePanel = false"><AppIcon name="close" :size="20" /></button>
      </div>
      <div class="info-row"><span>连接状态</span><b>{{ connectionStatusText }}</b></div>
      <div class="info-row"><span>运行时间</span><b>{{ formatUptime(runtimeSnapshot?.uptimeSeconds) }}</b></div>
      <div class="info-row"><span>开机时间</span><b>{{ formatBootTime(runtimeSnapshot?.sampleTime, runtimeSnapshot?.uptimeSeconds) }}</b></div>
      <p class="small" role="status">{{ connectionStatusDescription }}</p>
      <div v-if="connectionState === 'disconnected'" class="modal-foot">
        <button class="btn primary" type="button" @click="retryRealtimeConnection">重新连接</button>
      </div>
    </AccessibleModal>
    <AccessibleModal :open="showThemeMenu" title="外观" :return-focus="themeButtonRef" @close="showThemeMenu = false">
      <div class="space modal-head">
        <h2>外观</h2>
        <button class="square" type="button" aria-label="关闭" @click="showThemeMenu = false"><AppIcon name="close" :size="20" /></button>
      </div>
      <button
        v-for="option in themes" :key="option.value" type="button" class="choice"
        :aria-pressed="themePreference === option.value" @click="setThemePreference(option.value)"
      >
        <span class="line"><AppIcon :name="option.icon" />{{ option.label }}</span>
        <AppIcon v-if="themePreference === option.value" name="check" />
      </button>
    </AccessibleModal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import AccessibleModal from './components/AccessibleModal.vue';
import AppIcon from './components/AppIcon.vue';
import { getHardwareRealtime, getHealth } from './services/api';
import type { HealthDto } from './types/monitor';
import { formatBootTime, formatUptime, isRuntimeSnapshotNewer, type RuntimeSnapshot } from './utils/systemRuntime';
import {
  type RealtimeConnectionState,
  startRealtimeConnection,
  subscribeRealtimeConnectionState
} from './services/realtime';

const themes = [
  { value: 'system', icon: 'monitor', label: '跟随系统' },
  { value: 'light', icon: 'sun', label: '亮色' },
  { value: 'dark', icon: 'moon', label: '暗色' }
] as const;
type ThemePreference = typeof themes[number]['value'];

const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
const systemDark = ref(systemTheme.matches);
function handleSystemTheme() {
  systemDark.value = systemTheme.matches;
}

const themeStorageKey = 'monitor.frontend.theme';
const connectionState = ref<RealtimeConnectionState>('disconnected');
const themePreference = ref<ThemePreference>('system');
const showRealtimePanel = ref(false);
const showThemeMenu = ref(false);
const realtimeButtonRef = ref<HTMLElement | null>(null);
const themeButtonRef = ref<HTMLElement | null>(null);
let unsubscribeConnectionState: (() => void) | null = null;
const health = ref<HealthDto | null>(null);
const runtimeSnapshot = ref<RuntimeSnapshot | null>(null);
const healthUnavailable = ref(false);
let healthTimer: number | null = null;
let healthRequest: AbortController | null = null;
let healthPollingActive = false;

const healthNotice = computed(() => {
  if (healthUnavailable.value) return '采集健康状态暂不可用，网络统计完整性未知。';
  const network = health.value?.network;
  if (!network) return health.value ? '采集健康状态不完整，网络统计完整性未知。' : '';
  const notices: string[] = [];
  if (network.isRecovering) notices.push('网络采集恢复中');
  else if (network.isHealthy === false || network.collectorRunning === false) notices.push('网络采集状态异常');
  if (network.statisticsComplete === false) notices.push('本次运行的网络统计不完整');
  else if (network.statisticsComplete === undefined) notices.push('网络统计完整性未知');
  return notices.join('；');
});

function stopHealthPolling() {
  if (healthTimer !== null) window.clearTimeout(healthTimer);
  healthTimer = null;
  healthRequest?.abort();
  healthRequest = null;
}

async function pollHealth() {
  if (!healthPollingActive || document.hidden || healthRequest) return;
  const controller = new AbortController();
  healthRequest = controller;
  try {
    const [response] = await Promise.all([
      getHealth(controller.signal),
      getHardwareRealtime(controller.signal).then((snapshot) => {
        if (!controller.signal.aborted && healthPollingActive && isRuntimeSnapshotNewer(runtimeSnapshot.value, snapshot)) {
          runtimeSnapshot.value = { sampleTime: snapshot.sampleTime, uptimeSeconds: snapshot.uptimeSeconds };
        }
      }).catch(() => {
        // 读取运行时间失败时保留最近一次服务端快照，不推算不存在的新样本。
      })
    ]);
    if (!controller.signal.aborted && healthPollingActive) {
      health.value = response;
      healthUnavailable.value = false;
    }
  } catch {
    if (!controller.signal.aborted && healthPollingActive) healthUnavailable.value = true;
  } finally {
    if (healthRequest === controller) {
      healthRequest = null;
      if (healthPollingActive && !document.hidden) healthTimer = window.setTimeout(pollHealth, 30_000);
    }
  }
}

function handleHealthVisibility() {
  if (document.hidden) stopHealthPolling();
  else void pollHealth();
}

onMounted(() => {
  healthPollingActive = true;
  document.addEventListener('visibilitychange', handleHealthVisibility);
  void pollHealth();
  const savedTheme = readSavedThemePreference();
  themePreference.value = savedTheme;
  applyThemePreference(savedTheme);

  systemTheme.addEventListener('change', handleSystemTheme);

  unsubscribeConnectionState = subscribeRealtimeConnectionState((state) => {
    connectionState.value = state;
  });

  void startRealtimeConnection().catch(() => {
    connectionState.value = 'disconnected';
  });
});

onUnmounted(() => {
  healthPollingActive = false;
  stopHealthPolling();
  document.removeEventListener('visibilitychange', handleHealthVisibility);
  unsubscribeConnectionState?.();
  systemTheme.removeEventListener('change', handleSystemTheme);
});

watch(themePreference, (value) => {
  persistThemePreference(value);
  applyThemePreference(value);
});

const connectionStatusText = computed(() => {
  switch (connectionState.value) {
    case 'connected':
      return '已连接';
    case 'connecting':
      return '连接中';
    case 'reconnecting':
      return '重连中';
    default:
      return '未连接';
  }
});

const connectionStatusDescription = computed(() => {
  switch (connectionState.value) {
    case 'connected':
      return '实时通道已连接，采样时间与采集状态请以页面显示为准。';
    case 'connecting':
      return '正在建立连接，请稍候。';
    case 'reconnecting':
      return '连接中断后正在自动重试。';
    default:
      return '当前未连上后端实时通道，可手动重试。';
  }
});

const isDark = computed(() => themePreference.value === 'system' ? systemDark.value : themePreference.value === 'dark');
const themePreferenceText = computed(() => themes.find((option) => option.value === themePreference.value)?.label);

function readSavedThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';

  const saved = window.localStorage.getItem(themeStorageKey);
  if (saved === 'light' || saved === 'dark' || saved === 'system') {
    return saved;
  }

  return 'system';
}

function persistThemePreference(value: ThemePreference) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(themeStorageKey, value);
}

function applyThemePreference(value: ThemePreference) {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  if (value === 'system') {
    delete root.dataset.theme;
    return;
  }

  root.dataset.theme = value;
}

function setThemePreference(value: ThemePreference) {
  themePreference.value = value;
  showThemeMenu.value = false;
}

function retryRealtimeConnection() {
  void startRealtimeConnection().catch(() => {
    connectionState.value = 'disconnected';
  });
}
</script>
