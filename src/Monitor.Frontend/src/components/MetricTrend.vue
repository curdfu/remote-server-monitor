<template>
  <div
    ref="plot"
    class="plot"
    tabindex="0"
    role="img"
    :aria-label="summary"
    @pointermove="moveProbe"
    @pointerdown="moveProbe"
    @pointerleave="clearProbe"
    @pointercancel="clearProbe"
    @keydown="onKeydown"
    @blur="clearProbe"
  >
    <svg v-if="samples.length" :viewBox="`0 0 ${width} ${height}`" aria-hidden="true">
      <g :transform="`translate(${left} ${top})`" :style="{ color: `var(--${tone})` }">
        <g v-for="(tick, index) in domain.ticks" :key="tick" :transform="`translate(0 ${index * plotHeight / 4})`">
          <line :x2="plotWidth" stroke="var(--rule)" :stroke-dasharray="tick === domain.min ? undefined : '3 4'" />
          <text x="-9" y="4" text-anchor="end">{{ tick }}{{ unit }}</text>
        </g>
        <text
          v-for="tick in timeTicks"
          :key="tick.time"
          :x="tick.x"
          :y="plotHeight + 25"
          :text-anchor="tick.anchor"
        >{{ formatTime(tick.time) }}</text>
        <g v-for="path in paths" :key="path.timestamp">
          <circle v-if="path.single" :cx="path.single.x" :cy="path.single.y" r="2.5" fill="currentColor" />
          <template v-else>
            <polygon :points="path.area" fill="currentColor" opacity=".075" />
            <polyline
              :points="path.line"
              fill="none"
              stroke="currentColor"
              stroke-width="1.95"
              stroke-linejoin="round"
              stroke-linecap="round"
            />
          </template>
        </g>
        <g v-if="lastPoint" :transform="`translate(${lastPoint.x} ${lastPoint.y})`" fill="currentColor">
          <circle r="5.7" opacity=".17" />
          <circle r="3.6" stroke="var(--panel)" stroke-width="1.4" />
        </g>
        <g v-if="peak && !probe" class="peak">
          <line :x1="peak.labelX" :y1="peak.y - 12" :x2="peak.x" :y2="peak.y" stroke="currentColor" />
          <circle :cx="peak.x" :cy="peak.y" r="3.3" stroke="var(--panel)" stroke-width="1.3" fill="currentColor" />
          <text class="value-tag" :x="peak.labelX" :y="peak.y - 17" text-anchor="middle">峰值 {{ formatValue(peak.value) }}</text>
        </g>
        <g v-if="probe" class="probe" :transform="`translate(${probe.x} 0)`">
          <line :y2="plotHeight" stroke="var(--muted)" stroke-dasharray="3 3" />
          <circle :cy="probe.y" r="4.5" stroke="var(--panel)" stroke-width="2" fill="currentColor" />
        </g>
      </g>
    </svg>
    <p v-else class="trend-empty">等待足够的历史样本。</p>
    <div v-if="probe" class="tooltip" :style="tooltipStyle">
      {{ formatTime(probe.timestamp, true) }}<b>{{ formatValue(probe.value) }}</b>
    </div>
  </div>
  <span class="sr-only" aria-live="polite" aria-atomic="true">{{ probeText }}</span>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import {
  buildTrendPaths, getTrendDomain, getTrendGapMs, getTrendWindow, nearestTrendIndex,
  projectTrendPoint, splitTrendSegments
} from '../utils/trendGeometry';
import type { TrendGeometryPoint, TrendSegment } from '../utils/trendGeometry';

const props = withDefaults(defineProps<{
  title: string;
  points: TrendGeometryPoint[];
  unit: string;
  scaleKind: 'percent' | 'temperature';
  windowEndMs: number;
  sampleIntervalMs: number | null;
  tone: 'signal' | 'memory' | 'hot';
  maxPlotPoints?: number;
}>(), {
  maxPlotPoints: 240
});

const plot = ref<HTMLElement | null>(null);
const width = ref(360);
const height = ref(235);
let observer: ResizeObserver | undefined;
onMounted(() => {
  const element = plot.value;
  if (!element) return;
  const resize = () => {
    width.value = element.clientWidth;
    height.value = element.clientHeight;
  };
  resize();
  observer = new ResizeObserver(resize);
  observer.observe(element);
});
onUnmounted(() => observer?.disconnect());

const top = 24;
const left = computed(() => props.unit === '%' ? 39 : 47);
const plotWidth = computed(() => Math.max(1, width.value - left.value - 8));
const plotHeight = computed(() => Math.max(1, height.value - top - 29));
const window = computed(() => getTrendWindow(props.points, 60 * 60 * 1000, props.windowEndMs));
const domain = computed(() => getTrendDomain(props.scaleKind, props.points));
const gapMs = computed(() => getTrendGapMs(props.sampleIntervalMs));
const segments = computed(() => splitTrendSegments(props.points, gapMs.value));
const samples = computed(() => segments.value.flatMap((segment) => segment.points));
const paths = computed(() => buildTrendPaths(
  segments.value, window.value, domain.value, plotWidth.value, plotHeight.value, props.maxPlotPoints
));
const timeTicks = computed(() => {
  const count = width.value < 430 ? 3 : 6;
  const { startMs, endMs } = window.value;
  return Array.from({ length: count + 1 }, (_, i) => ({
    time: startMs + (endMs - startMs) * i / count,
    x: plotWidth.value * i / count,
    anchor: i === 0 ? 'start' : i === count ? 'end' : 'middle'
  }));
});

type Sample = TrendSegment['points'][number];
function project(sample: Sample) {
  return {
    ...sample,
    ...projectTrendPoint(sample, window.value, domain.value, plotWidth.value, plotHeight.value)
  };
}

const lastPoint = computed(() => {
  const last = samples.value.at(-1);
  return last ? project(last) : null;
});
const peak = computed(() => {
  if (!samples.value.length) return null;
  const point = project(samples.value.reduce((max, sample) => sample.value > max.value ? sample : max));
  const labelX = Math.max(48, Math.min(point.x, plotWidth.value - 48));
  return { ...point, labelX };
});
const summary = computed(() => {
  if (!peak.value) return `${props.title}暂无历史数据`;
  const minimum = Math.min(...samples.value.map((sample) => sample.value));
  const last = props.points.at(-1)?.value;
  return `近一小时${props.title}，区间末样本 ${formatValue(last)}，最低 ${formatValue(minimum)}，峰值 ${formatValue(peak.value.value)}，有效样本 ${samples.value.length} 个。断线表示缺测。左右键查看样本。`;
});

// Keep the selected instant stable as new readings arrive and the window moves.
const selectedTime = ref<number | null>(null);
const selectedIndex = computed(() => {
  if (selectedTime.value === null) return -1;
  const index = nearestTrendIndex(samples.value, selectedTime.value);
  return samples.value[index]?.timestamp === selectedTime.value ? index : -1;
});
const probe = computed(() => selectedIndex.value < 0 ? null : project(samples.value[selectedIndex.value]));
const probeText = computed(() => probe.value
  ? `${formatTime(probe.value.timestamp, true)} ${props.title} ${formatValue(probe.value.value)}`
  : '');
const tooltipStyle = computed(() => {
  if (!probe.value) return {};
  const x = left.value + probe.value.x;
  return {
    left: `${x}px`,
    top: `${Math.max(0, top + probe.value.y - 52)}px`,
    transform: `translateX(clamp(${-x}px, -50%, calc(${width.value - x}px - 100%)))`
  };
});

function moveProbe(event: PointerEvent) {
  if (!plot.value || !samples.value.length) return;
  const x = event.clientX - plot.value.getBoundingClientRect().left - left.value;
  const { startMs, endMs } = window.value;
  const time = startMs + Math.max(0, Math.min(1, x / plotWidth.value)) * (endMs - startMs);
  const sample = samples.value[nearestTrendIndex(samples.value, time)];
  // Isolated dots must remain hittable even when one pixel spans many sample intervals.
  const tolerance = Math.max(gapMs.value / 2, 4 * (endMs - startMs) / plotWidth.value);
  selectedTime.value = Math.abs(sample.timestamp - time) <= tolerance ? sample.timestamp : null;
}

function clearProbe() {
  selectedTime.value = null;
}

function onKeydown(event: KeyboardEvent) {
  if (!samples.value.length) return;
  const last = samples.value.length - 1;
  let index = selectedIndex.value < 0 ? last : selectedIndex.value;
  switch (event.key) {
    case 'ArrowLeft': index = Math.max(0, index - 1); break;
    case 'ArrowRight': index = Math.min(last, index + 1); break;
    case 'Home': index = 0; break;
    case 'End': index = last; break;
    case 'Escape': clearProbe(); return;
    default: return;
  }
  event.preventDefault();
  selectedTime.value = samples.value[index].timestamp;
}

function formatValue(value?: number | null) {
  return value == null || !Number.isFinite(value) ? '--' : `${value.toFixed(1)}${props.unit}`;
}

function formatTime(timestamp: number, seconds = false) {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return seconds ? `${time}:${pad(date.getSeconds())}` : time;
}
</script>
