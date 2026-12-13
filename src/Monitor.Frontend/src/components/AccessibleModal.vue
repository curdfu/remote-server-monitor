<template>
  <dialog
    ref="dialogElement"
    class="accessible-modal"
    :aria-label="title"
    :aria-describedby="description ? descriptionId : undefined"
    @cancel="handleCancel"
    @click.self="handleBackdropClick"
  >
    <p v-if="description" :id="descriptionId" class="sr-only">{{ description }}</p>
    <slot />
  </dialog>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';

const props = withDefaults(defineProps<{
  open: boolean;
  title: string;
  description?: string;
  returnFocus?: HTMLElement | null;
}>(), {
  description: ''
});

const emit = defineEmits<{
  close: [];
}>();

const dialogElement = ref<HTMLDialogElement | null>(null);
const descriptionId = `modal-description-${useId()}`;
let closeEventEmitted = false;

watch(() => props.open, (open) => {
  if (open) {
    void openDialog();
  } else {
    closeDialog(false);
  }
}, { immediate: true });

async function openDialog() {
  await nextTick();
  const dialog = dialogElement.value;
  if (!dialog || !props.open || dialog.open) return;

  closeEventEmitted = false;
  dialog.showModal();
  const firstFocusable = dialog.querySelector<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
  (firstFocusable ?? dialog).focus();
}

function handleCancel(event: Event) {
  event.preventDefault();
  closeDialog(true);
}

function handleBackdropClick(event: MouseEvent) {
  const bounds = dialogElement.value?.getBoundingClientRect();
  if (bounds && (event.clientX < bounds.left || event.clientX > bounds.right ||
    event.clientY < bounds.top || event.clientY > bounds.bottom)) {
    closeDialog(true);
  }
}

function closeDialog(emitClose: boolean) {
  const dialog = dialogElement.value;
  if (!dialog?.open) return;
  dialog.close();
  const target = props.returnFocus;
  if (target?.isConnected) target.focus({ preventScroll: true });
  if (emitClose && !closeEventEmitted) {
    closeEventEmitted = true;
    emit('close');
  }
}

onBeforeUnmount(() => {
  closeDialog(false);
});
</script>
