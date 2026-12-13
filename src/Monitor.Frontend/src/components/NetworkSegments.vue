<template>
  <div ref="chart" class="hist">
    <div ref="scroll" class="hist-scroll" @scroll="positionTooltip">
      <div class="hist-plot" :style="{ width: `${width}px` }">
        <svg :viewBox="`0 0 ${width} ${height}`" aria-hidden="true">
          <line
            v-for="fraction in [0, 0.5, 1]"
            :key="fraction"
            x1="0"
            :x2="width"
            :y1="bottom * fraction + 1"
            :y2="bottom * fraction + 1"
            stroke="var(--rule)"
          />
          <rect
            v-for="(bar, index) in bars"
            :key="bar.from"
            :x="step * (index + 0.16)"
            :y="bottom - bar.height"
            :width="step * 0.68"
            :height="bar.height"
            rx="2"
            :fill="index === hoverIndex || index === selectedIndex ? 'var(--accent)' : 'var(--signal)'"
          />
          <text v-for="tick in ticks" :key="tick.index" :x="tick.index * step" :y="height - 5" :text-anchor="tick.anchor">
            {{ tick.label }}
          </text>
        </svg>
        <div
          class="hist-targets"
          role="group"
          :aria-label="`${segments.length} 个时段的${directionLabel}柱状图，使用左右方向键切换，按回车或空格选择`"
          @pointerleave="hoverIndex = null"
        >
          <button
            v-for="(segment, index) in segments"
            :key="segment.from"
            type="button"
            :tabindex="focusIndex === index ? 0 : -1"
            :aria-label="segmentLabel(segment)"
            :aria-pressed="selectedIndex === index"
            @pointerenter="showTooltip(index, $event)"
            @focus="showTooltip(index)"
            @blur="hoverIndex = null"
            @keydown="moveFocus($event, index)"
            @click="selectSegment(index)"
          ></button>
        </div>
      </div>
    </div>
    <div v-if="hovered" ref="tooltip" class="tooltip" aria-hidden="true" :style="{ left: `${tooltipLeft}px` }">
      {{ formatNetworkTime(hovered.from) }} – {{ formatNetworkTime(hovered.to) }}<b>{{ formatBytes(hovered.value) }}</b>
    </div>
  </div>
  <p v-if="width > viewportWidth" class="small">共 {{ segments.length }} 个时段，横向滚动或使用左右方向键查看。</p>
  <p v-if="selected" class="small segment-readout" role="status" aria-live="polite">已选分段　{{ segmentLabel(selected) }}</p>
  <details class="details">
    <summary>查看分段明细</summary>
    <div class="segment-table" role="region" aria-label="分段明细表，可横向滚动" tabindex="0">
      <table>
        <thead>
          <tr class="row hd time-row"><th>时间段</th><th class="end">上传</th><th class="end">下载</th></tr>
        </thead>
        <tbody>
          <tr v-for="(segment, index) in segments" :key="segment.from" class="row time-row">
            <td>
              <button type="button" :aria-pressed="selectedIndex === index" :aria-label="segmentLabel(segment)" @click="selectSegment(index)">
                <time :datetime="segment.from">{{ formatNetworkTime(segment.from, true) }}</time>
                至 <time :datetime="segment.to">{{ formatNetworkTime(segment.to, true) }}</time>
              </button>
            </td>
            <td class="end">{{ formatBytes(segment.upload) }}</td>
            <td class="end">{{ formatBytes(segment.download) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </details>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { formatBytes, formatNetworkTime, formatSegmentAxisTime } from '../utils/networkPresentation';
import type { SegmentReading } from '../utils/networkPresentation';

const props = defineProps<{
  segments: SegmentReading[];
  directionLabel: string;
}>();

const chart = ref<HTMLElement | null>(null);
const scroll = ref<HTMLElement | null>(null);
const tooltip = ref<HTMLElement | null>(null);
const tooltipLeft = ref(0);
const viewportWidth = ref(1);
const height = ref(203);
const focusIndex = ref(0);
const hoverIndex = ref<number | null>(null);
const selectedIndex = ref<number | null>(null);
const selected = computed(() => selectedIndex.value == null ? null : props.segments[selectedIndex.value]);
const hovered = computed(() => hoverIndex.value == null ? null : props.segments[hoverIndex.value]);

// Fit a full day on phones. Longer responses retain every server-provided segment and scroll locally.
const width = computed(() => props.segments.length <= 24 ? viewportWidth.value : Math.max(viewportWidth.value, props.segments.length * 14));
const step = computed(() => width.value / props.segments.length);
const bottom = computed(() => height.value - 28);
const bars = computed(() => {
  const max = Math.max(...props.segments.map((segment) => segment.value ?? 0));
  return props.segments.map(({ from, value }) => ({
    from,
    height: max > 0 && value != null ? (bottom.value - 15) * value / max : 0
  }));
});
const ticks = computed(() => {
  const count = props.segments.length;
  const first = props.segments[0].from;
  const last = props.segments[count - 1].to;
  const divisions = Math.min(count, width.value < 260 ? 2 : 4);
  return Array.from({ length: divisions + 1 }, (_, i) => {
    const index = Math.round(count * i / divisions);
    const time = index === count ? last : props.segments[index].from;
    return {
      index,
      anchor: index === 0 ? 'start' : index === count ? 'end' : 'middle',
      label: formatSegmentAxisTime(time, first, last).replace('-', '/')
    };
  });
});

let observer: ResizeObserver | undefined;
onMounted(() => {
  if (!chart.value) return;
  observer = new ResizeObserver(([entry]) => {
    if (!entry.contentRect.width || !entry.contentRect.height) return;
    viewportWidth.value = entry.contentRect.width;
    height.value = entry.contentRect.height;
    void nextTick(positionTooltip);
  });
  observer.observe(chart.value);
});
onUnmounted(() => observer?.disconnect());

function segmentLabel(segment: SegmentReading) {
  return [
    `${formatNetworkTime(segment.from, true)} 至 ${formatNetworkTime(segment.to, true)}`,
    ...(props.directionLabel === '总流量' ? [`总流量 ${formatBytes(segment.value)}`] : []),
    `上传 ${formatBytes(segment.upload)}`,
    `下载 ${formatBytes(segment.download)}`
  ].join('，');
}

function positionTooltip() {
  if (!tooltip.value || hoverIndex.value == null || !scroll.value) return;
  const x = (hoverIndex.value + 0.5) * step.value - scroll.value.scrollLeft;
  const tipWidth = tooltip.value.offsetWidth;
  tooltipLeft.value = Math.max(0, Math.min(viewportWidth.value - tipWidth, x - tipWidth / 2));
}

function showTooltip(index: number, event?: PointerEvent) {
  if (event?.pointerType === 'touch') return;
  hoverIndex.value = index;
  void nextTick(positionTooltip);
}

function selectSegment(index: number) {
  selectedIndex.value = index;
  focusIndex.value = index;
  hoverIndex.value = null;
}

function moveFocus(event: KeyboardEvent, index: number) {
  const last = props.segments.length - 1;
  let target: number;
  switch (event.key) {
    case 'ArrowLeft': target = Math.max(0, index - 1); break;
    case 'ArrowRight': target = Math.min(last, index + 1); break;
    case 'Home': target = 0; break;
    case 'End': target = last; break;
    default: return;
  }
  event.preventDefault();
  focusIndex.value = target;
  const buttons = scroll.value?.querySelectorAll('button');
  buttons?.[target]?.focus();
}
</script>
