<template>
  <section class="settings-page" aria-labelledby="settings-title">
    <div class="page-head">
      <h1 id="settings-title">监控设置</h1>
      <div class="actions">
        <span class="small" role="status">{{ syncStatus }}</span>
        <button type="button" class="btn" :disabled="isBusy" @click="refreshSettings()">
          <AppIcon name="refresh" :size="16" />重新读取
        </button>
      </div>
    </div>

    <p v-if="errorMessage && !isDirty" class="notice error" role="alert">{{ errorMessage }}</p>
    <form v-if="form" id="settings-form" class="stack" :aria-busy="isBusy" @submit.prevent="save" @input="clearMessages">
      <section class="card sheet settings-profile-panel" aria-labelledby="settings-profile-title">
        <div class="space card-head">
          <h2 id="settings-profile-title">运行策略</h2>
          <span class="small">当前：{{ activeProfile?.label ?? '自定义' }}</span>
        </div>
        <p class="subline small">仅调整硬件采样和网络处理间隔。</p>
        <div class="profile-list" role="group" aria-label="选择运行策略">
          <button
            v-for="profile in performanceProfiles"
            :key="profile.id"
            type="button"
            class="profile"
            :aria-pressed="activeProfile?.id === profile.id"
            :disabled="isBusy"
            @click="applyPerformanceProfile(profile)"
          >
            <span class="space">
              <b class="line"><AppIcon :name="profile.icon" :size="21" />{{ profile.label }}</b>
              <i class="radio" aria-hidden="true"></i>
            </span>
            <span>{{ profile.description }}</span>
            <small>每 {{ profile.values.hardwareSampleIntervalMs / 1000 }} 秒一次</small>
          </button>
        </div>
        <div class="impact">
          <span>每分钟采样<strong>{{ rate(60_000, 'hardwareSampleIntervalMs') }} 次</strong></span>
          <span>每天预计<strong>{{ rate(86_400_000, 'hardwareSampleIntervalMs') }} 条记录</strong></span>
          <span>每分钟网络处理<strong>{{ rate(60_000, 'networkProcessingIntervalMs') }} 次</strong></span>
        </div>
      </section>

      <div class="form-grid">
        <section v-for="group in fieldGroups" :key="group.title" class="card sheet settings-panel" :aria-label="group.title">
          <div class="card-head space"><h2>{{ group.title }}</h2></div>
          <div class="list">
            <label v-for="field in group.fields" :key="field.key" class="field-row" :for="field.id">
              <span>
                <b>{{ field.label }}</b>
                <small :id="`${field.id}-help`">{{ field.help }}</small>
                <span v-if="validation[field.key]" :id="`${field.id}-error`" class="err">{{ validation[field.key] }}</span>
              </span>
              <span class="field-input">
                <input
                  :id="field.id"
                  v-model.number="form[field.key]"
                  :name="field.key"
                  type="number"
                  inputmode="numeric"
                  :min="field.min"
                  :max="field.max"
                  step="1"
                  required
                  :disabled="isBusy"
                  :aria-label="field.unit ? `${field.label} (${field.unit})` : field.label"
                  :aria-invalid="Boolean(validation[field.key])"
                  :aria-describedby="validation[field.key] ? `${field.id}-help ${field.id}-error` : `${field.id}-help`"
                />
                <span>{{ field.unit }}</span>
              </span>
            </label>
          </div>
        </section>
      </div>

      <p class="footnote settings-note">
        <AppIcon name="info" :size="16" />修改 HTTP 端口需重启服务，其余设置保存后生效。
      </p>
      <div v-if="isDirty" class="save-bar">
        <span v-if="errorMessage" class="err" role="alert">{{ errorMessage }}</span>
        <span v-else class="small" role="status">{{ dirtyHint }}</span>
        <div class="actions">
          <button type="button" class="btn" :disabled="isBusy" @click="resetForm">放弃修改</button>
          <button type="submit" class="btn primary" :disabled="!canSave">
            {{ isSaving ? '保存中…' : '保存修改' }}
          </button>
        </div>
      </div>
    </form>

    <dialog ref="reloadDialog" aria-labelledby="reload-settings-title">
      <div class="space modal-head">
        <h2 id="reload-settings-title">重新读取设置？</h2>
        <button type="button" class="square" aria-label="关闭" @click="reloadDialog?.close()">
          <AppIcon name="close" :size="20" />
        </button>
      </div>
      <p>这会放弃尚未保存的修改。</p>
      <div class="modal-foot">
        <button type="button" class="btn" @click="reloadDialog?.close()">取消</button>
        <button type="button" class="btn primary" :disabled="isBusy" @click="loadSettings">重新读取</button>
      </div>
    </dialog>
    <div v-if="successMessage" class="toast" role="status">
      {{ successMessage }}<button type="button" aria-label="关闭提示" @click="clearMessages">关闭</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import AppIcon from '../components/AppIcon.vue';
import { getSettings, saveSettings } from '../services/api';
import type { AppSettingsDto } from '../types/monitor';
import { validateSettings } from '../utils/settingsValidation';

interface PerformanceProfile {
  id: 'economy' | 'balanced' | 'realtime';
  icon: 'leaf' | 'balance' | 'wave';
  label: string;
  description: string;
  values: Pick<AppSettingsDto, 'hardwareSampleIntervalMs' | 'networkProcessingIntervalMs'>;
}

const performanceProfiles: readonly PerformanceProfile[] = [
  {
    id: 'economy',
    icon: 'leaf',
    label: '节能',
    description: '适合长时间后台运行',
    values: { hardwareSampleIntervalMs: 5000, networkProcessingIntervalMs: 5000 }
  },
  {
    id: 'balanced',
    icon: 'balance',
    label: '均衡',
    description: '兼顾刷新速度和资源占用',
    values: { hardwareSampleIntervalMs: 2000, networkProcessingIntervalMs: 2000 }
  },
  {
    id: 'realtime',
    icon: 'wave',
    label: '实时',
    description: '适合短时间排查异常',
    values: { hardwareSampleIntervalMs: 1000, networkProcessingIntervalMs: 1000 }
  }
] as const;

interface SettingsField {
  key: keyof AppSettingsDto;
  id: string;
  label: string;
  help: string;
  min: number;
  max: number;
  unit: string;
}

const fieldGroups: { title: string; fields: SettingsField[] }[] = [
  {
    title: '采样与统计',
    fields: [
      {
        key: 'hardwareSampleIntervalMs', id: 'settings-hardware-interval', label: '硬件采样间隔',
        help: '每次读取硬件指标的间隔。', min: 500, max: 60000, unit: 'ms'
      },
      {
        key: 'networkProcessingIntervalMs', id: 'settings-network-interval', label: '网络处理间隔',
        help: '网络事件持续采集，按此间隔处理。', min: 500, max: 60000, unit: 'ms'
      },
      {
        key: 'aggregateIntervalSeconds', id: 'settings-aggregate-interval', label: '默认统计粒度',
        help: '网络流量历史记录的汇总时长。', min: 1, max: 3600, unit: '秒'
      }
    ]
  },
  {
    title: '访问与历史',
    fields: [
      {
        key: 'httpPort', id: 'settings-http-port', label: 'HTTP 端口',
        help: '修改端口后需重启服务。', min: 1, max: 65535, unit: ''
      },
      {
        key: 'historyRetentionDays', id: 'settings-retention-days', label: '历史保留时间',
        help: '自动清理超出期限的历史记录。', min: 1, max: 3650, unit: '天'
      },
      {
        key: 'topNDefault', id: 'settings-top-n', label: '默认排行数量',
        help: '网络页面打开时显示的应用数量。', min: 1, max: 100, unit: '项'
      }
    ]
  }
];

const fields = fieldGroups.flatMap((group) => group.fields);
const form = ref<AppSettingsDto>();
const original = ref<AppSettingsDto>();
const reloadDialog = ref<HTMLDialogElement>();
const isLoading = ref(false);
const isSaving = ref(false);
const errorMessage = ref('');
const successMessage = ref('');
let successMessageTimer: number | undefined;
let settingsRequestVersion = 0;

const validation = computed(() => form.value ? validateSettings(form.value) : {});
const isBusy = computed(() => isLoading.value || isSaving.value);
const changeCount = computed(() =>
  fields.filter(({ key }) => form.value?.[key] !== original.value?.[key]).length
);
const isDirty = computed(() => changeCount.value > 0);
const hasErrors = computed(() => Object.keys(validation.value).length > 0);
const canSave = computed(() => isDirty.value && !isBusy.value && !hasErrors.value);

const syncStatus = computed(() => {
  if (isLoading.value) return '读取中…';
  if (isSaving.value) return '保存中…';
  if (isDirty.value) return '尚未保存';
  return form.value && !errorMessage.value ? '已同步' : '未同步';
});

const dirtyHint = computed(() => {
  if (hasErrors.value) return '请检查输入范围';
  const portChanged = form.value?.httpPort !== original.value?.httpPort;
  return `${changeCount.value} 项待保存${portChanged ? ' · 端口修改需重启' : ''}`;
});

const activeProfile = computed(() => performanceProfiles.find(({ values }) =>
  form.value?.hardwareSampleIntervalMs === values.hardwareSampleIntervalMs &&
  form.value?.networkProcessingIntervalMs === values.networkProcessingIntervalMs
));

function rate(durationMs: number, key: keyof PerformanceProfile['values']) {
  if (!form.value || validation.value[key]) return '—';
  return Math.round(durationMs / form.value[key]).toLocaleString('zh-CN');
}

onMounted(() => {
  window.addEventListener('beforeunload', handleBeforeUnload);
  void loadSettings();
});

onBeforeUnmount(() => {
  settingsRequestVersion++;
  window.removeEventListener('beforeunload', handleBeforeUnload);
  window.clearTimeout(successMessageTimer);
});

onBeforeRouteLeave(() => {
  if (isSaving.value) {
    errorMessage.value = '正在保存，请稍候再离开此页面。';
    return false;
  }
  return !isDirty.value || window.confirm('当前设置尚未保存，确定要放弃这些修改吗？');
});

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (!isDirty.value && !isSaving.value) return;
  event.preventDefault();
  event.returnValue = '';
}

function refreshSettings() {
  if (isBusy.value) return;
  if (isDirty.value) {
    reloadDialog.value?.showModal();
    return;
  }
  void loadSettings();
}

function setSettings(settings: AppSettingsDto) {
  original.value = settings;
  form.value = { ...settings };
}

async function loadSettings() {
  if (isBusy.value) return;
  reloadDialog.value?.close();
  const requestVersion = ++settingsRequestVersion;
  const isRefresh = Boolean(form.value);
  isLoading.value = true;
  clearMessages();

  try {
    const loaded = await getSettings();
    if (requestVersion !== settingsRequestVersion) return;
    setSettings(loaded);
    if (isRefresh) showSuccessMessage('已重新读取设置');
  } catch (error) {
    if (requestVersion === settingsRequestVersion) {
      errorMessage.value = error instanceof Error ? error.message : '加载设置失败。';
    }
  } finally {
    if (requestVersion === settingsRequestVersion) isLoading.value = false;
  }
}

function resetForm() {
  if (isBusy.value || !original.value) return;
  form.value = { ...original.value };
  showSuccessMessage('已放弃未保存的修改');
}

function applyPerformanceProfile(profile: PerformanceProfile) {
  if (isBusy.value || !form.value) return;
  Object.assign(form.value, profile.values);
  clearMessages();
}

async function save() {
  if (!canSave.value || !form.value || !original.value) return;
  isSaving.value = true;
  clearMessages();
  const requestVersion = ++settingsRequestVersion;
  const payload = { ...form.value };

  try {
    const saved = await saveSettings(payload);
    if (requestVersion !== settingsRequestVersion) return;
    const portChanged = saved.httpPort !== original.value.httpPort;
    setSettings(saved);
    showSuccessMessage(portChanged ? '设置已保存，HTTP 端口变更需要重启服务。' : '设置已保存并生效。');
  } catch (error) {
    if (requestVersion === settingsRequestVersion) {
      errorMessage.value = error instanceof Error ? error.message : '保存设置失败。';
    }
  } finally {
    if (requestVersion === settingsRequestVersion) isSaving.value = false;
  }
}

function showSuccessMessage(message: string) {
  clearMessages();
  successMessage.value = message;
  successMessageTimer = window.setTimeout(clearMessages, 6000);
}

function clearMessages() {
  window.clearTimeout(successMessageTimer);
  successMessage.value = '';
  errorMessage.value = '';
}
</script>
