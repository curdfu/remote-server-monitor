<template>
  <svg class="icon" :width="size" :height="size" viewBox="0 0 24 24" aria-hidden="true">
    <template v-if="name === 'home'">
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </template>
    <template v-else-if="name === 'network'">
      <rect x="8.5" y="2.5" width="7" height="5.5" rx="1.3" />
      <rect x="2" y="16" width="7" height="5.5" rx="1.3" />
      <rect x="15" y="16" width="7" height="5.5" rx="1.3" />
      <path d="M12 8v4m-6.5 4v-4h13v4" />
    </template>
    <template v-else-if="name === 'settings'">
      <path d="M10 2h4l.7 2.7 2.1 1.2 2.7-.7 2 3.5-2 2v2.6l2 2-2 3.5-2.7-.7-2.1 1.2L14 22h-4l-.7-2.7-2.1-1.2-2.7.7-2-3.5 2-2v-2.6l-2-2 2-3.5 2.7.7 2.1-1.2z" />
      <circle cx="12" cy="12" r="3.4" />
    </template>
    <template v-else-if="name === 'refresh'">
      <path d="M20 5v5h-5M4 19v-5h5M20 10a8.2 8.2 0 0 0-14.8-3M4 14a8.2 8.2 0 0 0 14.8 3" />
    </template>
    <template v-else-if="name === 'clock'">
      <circle cx="12" cy="12" r="9.2" />
      <path d="M12 6.8V12l3.2 2" />
    </template>
    <template v-else-if="name === 'cpu'">
      <rect x="5" y="5" width="14" height="14" rx="2.5" />
      <path d="M9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3" />
    </template>
    <template v-else-if="name === 'memory'">
      <rect x="2" y="5" width="20" height="12" rx="2" />
      <path d="M2 14h20M6 17v2m4-2v2m4-2v2m4-2v2M7 9v2m5-2v2m5-2v2" />
    </template>
    <template v-else-if="name === 'temp'">
      <path d="M9 13.5V5a3 3 0 0 1 6 0v8.5a5 5 0 1 1-6 0Z" />
      <path d="M12 9v8m6-10h2m-2 4h1" />
      <circle cx="12" cy="17" r="1.2" />
    </template>
    <template v-else-if="name === 'drive'">
      <path d="M2.5 14 5.1 5.5a1.6 1.6 0 0 1 1.6-1.2h10.6a1.6 1.6 0 0 1 1.6 1.2l2.6 8.5" />
      <rect x="2" y="12.5" width="20" height="7.2" rx="2" />
      <path d="M6 16.2h.1m3.2 0h.1" />
    </template>
    <template v-else-if="name === 'wave'">
      <path d="M2 12h4l3-9 5 18 3-9h5" />
    </template>
    <template v-else-if="name === 'bolt'">
      <path d="M14 2 4 14h7l-1 8 10-13h-7z" />
    </template>
    <template v-else-if="name === 'sun'">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </template>
    <template v-else-if="name === 'moon'">
      <path d="M20.9 14.4A9.2 9.2 0 1 1 9.6 3.1a7.6 7.6 0 0 0 11.3 11.3Z" />
    </template>
    <template v-else-if="name === 'monitor'">
      <rect x="2" y="3.5" width="20" height="13.5" rx="2" />
      <path d="M8 21h8m-4-4v4" />
    </template>
    <template v-else-if="name === 'check'">
      <path d="m4 12 5 5L20 6" />
    </template>
    <template v-else-if="name === 'close'">
      <path d="m6 6 12 12M6 18 18 6" />
    </template>
    <template v-else-if="name === 'right'">
      <path d="m9 6 6 6-6 6" />
    </template>
    <template v-else-if="name === 'chevron'">
      <path d="m6 9 6 6 6-6" />
    </template>
    <template v-else-if="name === 'info'">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5m0-8h.01" />
    </template>
    <template v-else-if="name === 'alarm'">
      <path d="M10.6 4 2.5 18a1.5 1.5 0 0 0 1.3 2.3h16.4a1.5 1.5 0 0 0 1.3-2.3L13.4 4a1.6 1.6 0 0 0-2.8 0Z" />
      <path d="M12 9v4m0 3h.01" />
    </template>
    <template v-else-if="name === 'up'">
      <path d="M12 20V4m-6 6 6-6 6 6" />
    </template>
    <template v-else-if="name === 'down'">
      <path d="M12 4v16m-6-6 6 6 6-6" />
    </template>
    <template v-else-if="name === 'both'">
      <path d="M7 20V4l-4 4m4-4 4 4m6-4v16l4-4m-4 4-4-4" />
    </template>
    <template v-else-if="name === 'filter'">
      <path d="M3 7h4m4 0h10M3 17h10m4 0h4" />
      <circle cx="9" cy="7" r="2.2" />
      <circle cx="15" cy="17" r="2.2" />
    </template>
    <template v-else-if="name === 'calendar'">
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7.5 3v4m9-4v4M3 10h18" />
    </template>
    <template v-else-if="name === 'leaf'">
      <path d="M20 3C17 5 7 4 4.5 10.5a6.7 6.7 0 0 0 9 9C21 17 20 7 20 3ZM3 21l11-11" />
    </template>
    <template v-else-if="name === 'balance'">
      <path d="M4 19a10 10 0 1 1 16 0H4Zm8-4 5-6" />
      <circle cx="12" cy="15" r="1.3" />
    </template>
    <template v-else-if="name === 'sort'">
      <path d="M4 6h9m-9 6h6m-6 6h3M17 5v14l-3-3m3 3 3-3" />
    </template>
  </svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  name:
    | 'home'
    | 'network'
    | 'settings'
    | 'refresh'
    | 'clock'
    | 'cpu'
    | 'memory'
    | 'temp'
    | 'drive'
    | 'wave'
    | 'bolt'
    | 'sun'
    | 'moon'
    | 'monitor'
    | 'check'
    | 'close'
    | 'right'
    | 'chevron'
    | 'info'
    | 'alarm'
    | 'up'
    | 'down'
    | 'both'
    | 'filter'
    | 'calendar'
    | 'leaf'
    | 'balance'
    | 'sort';
  size?: number | string;
}>(), { size: 18 });
</script>
