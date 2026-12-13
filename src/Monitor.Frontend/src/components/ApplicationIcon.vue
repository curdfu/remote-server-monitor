<template>
  <span class="appmark" aria-hidden="true">
    <img v-if="url" v-show="loaded" :key="url" :src="url" alt="" decoding="async" @load="onLoad" />
    <svg v-if="!loaded" viewBox="0 0 24 24">
      <template v-if="fallback === 'db'">
        <ellipse cx="12" cy="5.8" rx="8.8" ry="3.9" fill="#519cb4" />
        <path d="M3.2 7.9c3.5 4.2 14.1 4.2 17.6 0v4.4c0 5.6-17.6 5.6-17.6 0z" fill="#237d9b" />
        <path d="M3.2 14.5c3.5 4.3 14.1 4.3 17.6 0v3.6c0 5.7-17.6 5.7-17.6 0z" fill="#205e83" />
      </template>
      <template v-else-if="fallback === 'edge'">
        <path fill="#0fa6b1" d="M1 12.3a11 11 0 0 1 22-.5c0 3.5-3.8 5-8 3 6-6.7-6.5-11.4-14-2.5Z" />
        <path d="M18.5 14.7C17 5 4.5 5.4 1 12.3A11 11 0 0 0 19 20c-8 2.4-11.6-3.5-9.6-7.3 2.3-4.4 7.2-1.7 6.2 1.8z" fill="#2185d0" />
        <path d="M22 16.5a10 10 0 0 1-17.6-1.8 6.2 6.2 0 0 1 9.8-6.5c-6.8-1-6 10.5 7.8 8.3" fill="#2067ad" />
      </template>
      <template v-else-if="fallback === 'code'">
        <path fill="#258cc9" d="m18 1 5 2v18l-5 2L7.5 14.4l-4.6 3.5L1 16l4-4-4-4 1.9-1.9 4.6 3.5Zm-1 6L10.4 12l6.6 5Z" />
        <path fill="#1669ad" d="M17 1.9 7.5 9.6l2.9 2.4L17 7Z" />
      </template>
      <template v-else-if="fallback === 'shield'">
        <path fill="#2a88d3" d="M2.5 5 12 1l9.5 4v6c0 5.4-4.8 9.8-9.5 12C7.3 20.8 2.5 16.4 2.5 11Z" />
        <path fill="#1754a9" d="M12 1v11H2.5c.7 4.6 5 8.9 9.5 11V12h9.5V5Z" />
      </template>
      <template v-else-if="fallback === 'win'">
        <path fill="#398bd3" d="m2 4.8 8.4-1.2v7.6H2zm10-1.5L22 2v9.2H12zM2 12.8h8.4v7.6L2 19.2zm10 0h10V22l-10-1.3Z" />
      </template>
      <template v-else-if="fallback === 'shell'">
        <rect x="1" y="3" width="22" height="18" rx="3.5" fill="#445968" />
        <path fill="none" stroke="white" stroke-linecap="round" stroke-width="1.7" d="m5.5 8.5 4 3.5-4 3.5m6.5 0h5" />
      </template>
      <template v-else-if="fallback === 'cloud'">
        <path fill="#317ecd" d="M4 17A6 6 0 0 1 8 8a7 7 0 0 1 13 3l-6 6Z" />
        <path fill="#21a5dc" d="M1 15a5 5 0 0 1 7-5.5l5.5 2.5c5-4 9.5-1.1 9.5 3.2a4 4 0 0 1-4 4H5A4 4 0 0 1 1 15Z" />
        <path fill="#1461ba" d="M1.4 17.1 14 11.9 22 17q-1 2.2-3 2.2H5q-2.3 0-3.6-2.1" />
      </template>
      <template v-else-if="fallback === 'folder'">
        <path fill="#e8a839" d="M2 4h7l2 2h10v12H2Z" />
        <rect x="1" y="8" width="22" height="12" rx="2" fill="#f4c960" />
      </template>
      <g v-else>
        <rect x="1" y="2" width="22" height="20" rx="4" fill="var(--other)" />
        <path d="M5 8h14M6 12h5v5H6z" stroke="white" stroke-width="1.6" fill="none" />
      </g>
    </svg>
  </span>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { getApplicationIconUrl } from '../services/api';
import { fallbackIcon } from '../utils/applicationIcon';

const props = defineProps<{
  processName: string;
  iconKey?: string | null;
  appKey?: string | null;
}>();

const fallback = computed(() => fallbackIcon(props.processName));
const url = computed(() => props.appKey != null
  ? getApplicationIconUrl('app', props.appKey)
  : getApplicationIconUrl('process', props.iconKey));
const loaded = ref(false);

watch(url, () => { loaded.value = false; });

function onLoad(event: Event) {
  const image = event.currentTarget as HTMLImageElement;
  if (image.getAttribute('src') === url.value && image.naturalWidth > 0) loaded.value = true;
}
</script>

<style scoped>
.appmark > * { width: 100%; height: 100%; display: block; }
</style>
