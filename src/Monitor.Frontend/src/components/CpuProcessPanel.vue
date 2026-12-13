<template>
  <section class="card sheet dashboard-process-panel" aria-labelledby="process-cpu-title">
    <div class="space card-head">
      <h2 id="process-cpu-title">CPU 进程排行</h2>
      <span class="small" :title="`${statusText} · ${sampleText}`">条长相对首位</span>
    </div>
    <div class="list">
      <p v-if="stateMessage" class="notice" :class="{ error: state === 'error' || state === 'stale' }" role="status">
        {{ stateMessage }}
      </p>
      <p :class="state === 'fresh' ? 'sr-only' : 'small'">{{ statusText }} · {{ sampleText }}</p>
      <div v-if="processCpu?.processes.length" role="table" aria-label="进程占整机 CPU 的比例">
        <div class="row hd proc" role="row">
          <span role="columnheader" aria-label="排名">#</span>
          <span role="columnheader">进程名称</span>
          <span role="columnheader" class="end">PID</span>
          <span role="columnheader" class="line end" aria-sort="descending">CPU 占用 <AppIcon name="down" :size="13" /></span>
        </div>
        <div v-for="(process, index) in processCpu.processes" :key="processKey(process)" class="row proc" role="row">
          <span class="rank" role="cell">{{ index + 1 }}</span>
          <div class="line identity" role="cell">
            <ApplicationIcon :process-name="process.processName" :icon-key="process.iconKey" />
            <button
              type="button"
              class="process-cpu-name"
              :title="process.processName || '未知进程'"
              :aria-expanded="expandedProcessKey === processKey(process)"
              :aria-controls="`process-cpu-name-${process.processId}`"
              @click="toggleProcessName(process)"
            >{{ process.processName || '未知进程' }}</button>
          </div>
          <span class="pid end" role="cell">{{ process.processId }}</span>
          <span class="measure" role="cell">
            <span class="track" aria-hidden="true"><i :style="{ '--amount': relativeUsage(process.cpuUsagePercent) }"></i></span>
            <b class="num">{{ formatPercent(process.cpuUsagePercent) }}</b>
          </span>
          <span
            v-show="expandedProcessKey === processKey(process)"
            :id="`process-cpu-name-${process.processId}`"
            class="process-cpu-full-name"
            role="cell"
          >{{ process.processName || '未知进程' }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import AppIcon from './AppIcon.vue';
import ApplicationIcon from './ApplicationIcon.vue';
import type { ProcessCpuRealtimeDto } from '../types/monitor';

const props = defineProps<{
  processCpu: ProcessCpuRealtimeDto | null;
  state: 'waiting' | 'baseline' | 'empty' | 'fresh' | 'stale' | 'error';
  statusText: string;
  stateMessage: string;
  sampleText: string;
}>();

type ProcessCpu = ProcessCpuRealtimeDto['processes'][number];
const expandedProcessKey = ref('');

function processKey(process: ProcessCpu) {
  return `${process.processId}-${process.processName}`;
}

function toggleProcessName(process: ProcessCpu) {
  const key = processKey(process);
  expandedProcessKey.value = expandedProcessKey.value === key ? '' : key;
}

function relativeUsage(value: number) {
  const first = props.processCpu?.processes[0]?.cpuUsagePercent;
  if (!first || first <= 0 || !Number.isFinite(first) || !Number.isFinite(value)) return '0%';
  return `${Math.max(0, Math.min(100, value / first * 100))}%`;
}

function formatPercent(value: number) {
  return Number.isFinite(value) ? `${value.toFixed(1)}%` : '--';
}
</script>
