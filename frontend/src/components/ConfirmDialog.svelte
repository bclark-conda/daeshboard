<script lang="ts">
  import { createEventDispatcher } from 'svelte';

  export let title: string = 'Confirm Action';
  export let message: string = 'Are you sure you want to proceed?';
  export let confirmText: string = 'Confirm';
  export let cancelText: string = 'Cancel';
  export let confirmClass: string = 'bg-red-600 hover:bg-red-700';

  const dispatch = createEventDispatcher();

  function handleConfirm() {
    dispatch('confirm');
  }

  function handleCancel() {
    dispatch('cancel');
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      handleCancel();
    }
  }
</script>

<svelte:window on:keydown={handleKeydown} />

<!-- svelte-ignore a11y-click-events-have-key-events -->
<!-- svelte-ignore a11y-no-static-element-interactions -->
<div
  class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
  on:click={handleCancel}
>
  <!-- svelte-ignore a11y-click-events-have-key-events -->
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div
    class="bg-dark-surface border border-dark-border rounded-lg p-6 max-w-md w-full mx-4 shadow-xl"
    on:click|stopPropagation
  >
    <h3 class="text-lg font-semibold text-dark-text mb-3">{title}</h3>
    <p class="text-dark-text-secondary mb-6">{message}</p>

    <div class="flex justify-end gap-3">
      <button
        class="px-4 py-2 rounded bg-dark-border hover:bg-dark-border/80 text-dark-text transition-colors"
        on:click={handleCancel}
      >
        {cancelText}
      </button>
      <button
        class="px-4 py-2 rounded {confirmClass} text-white transition-colors"
        on:click={handleConfirm}
      >
        {confirmText}
      </button>
    </div>
  </div>
</div>

<style>
  :global(.light) .bg-dark-surface {
    @apply bg-light-surface;
  }

  :global(.light) .border-dark-border {
    @apply border-light-border;
  }

  :global(.light) .text-dark-text {
    @apply text-light-text;
  }

  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }

  :global(.light) .bg-dark-border {
    @apply bg-light-border;
  }
</style>
