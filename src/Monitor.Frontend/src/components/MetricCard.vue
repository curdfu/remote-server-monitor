<template>
  <div class="gauge" :class="{ danger: pressure === 'danger' }">
    <div class="line gauge-label">
      <AppIcon :name="icon" :size="18" />{{ label }}
      <span v-if="badge" class="flag"><AppIcon name="alarm" :size="13" />{{ badge }}</span>
    </div>
    <div class="gauge-body">
      <strong class="reading" :class="{ warning: badge }">{{ value }}<span
        v-if="value !== '--'"
        class="unit"
        :class="{ pct: unit === '%' }"
      >{{ unit }}</span></strong>
      <svg
        class="spark"
        viewBox="0 0 120 42"
        preserveAspectRatio="none"
        aria-hidden="true"
        :style="{ color: colors[icon] }"
      >
        <g v-for="path in sparkPaths" :key="path.timestamp" transform="translate(1 5)">
          <circle v-if="path.single" :cx="path.single.x" :cy="path.single.y" r="1.8" fill="currentColor" />
          <template v-else>
            <polygon :points="path.area" fill="currentColor" fill-opacity=".085" />
            <polyline
              :points="path.line"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linejoin="round"
              stroke-linecap="round"
              vector-effect="non-scaling-stroke"
            />
          </template>
        </g>
      </svg>
    </div>
    <div class="hint"><slot /></div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import AppIcon from './AppIcon.vue';
import { buildTrendPaths, getTrendGapMs, getTrendWindow, splitTrendSegments } from '../utils/trendGeometry';
import type { ResourcePressure } from '../utils/telemetryState';
import type { TrendGeometryPoint } from '../utils/trendGeometry';

const props = defineProps<{
  label: string;
  icon: 'cpu' | 'memory' | 'temp';
  value: string;
  unit: string;
  pressure: ResourcePressure;
  badge?: string;
  points: TrendGeometryPoint[];
  windowEndMs: number;
  sampleIntervalMs: number | null;
}>();

const colors = { cpu: 'var(--signal)', memory: 'var(--memory)', temp: 'var(--hot)' };
const sparkPaths = computed(() => {
  const window = getTrendWindow(props.points, 15 * 60 * 1000, props.windowEndMs);
  const recent = props.points.filter((point) => Date.parse(point.time) >= window.startMs);
  const segments = splitTrendSegments(recent, getTrendGapMs(props.sampleIntervalMs));
  if (!segments.length) return [];
  const values = segments.flatMap(({ points }) => points.map(({ value }) => value));
  const min = Math.min(...values);
  const max = Math.max(min + 1, ...values);
  return buildTrendPaths(segments, window, { min, max }, 116, 30, 12, 37);
});
</script>
