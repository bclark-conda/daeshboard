<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import { settings, saveSettings } from '../stores/settings';

  export let ticketKey: string;
  export let terminalBuffer: string = '';

  const dispatch = createEventDispatcher<{
    cancel: void;
    confirm: { document: boolean };
  }>();

  $: documentationBehavior = $settings.killSession?.documentationBehavior || 'always_ask';
  $: docDirectory = $settings.directories?.documentationDefault || '';

  // Generate the documentation file path
  $: timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  $: docFileName = `${ticketKey}_session_${timestamp}.md`;
  $: docFilePath = docDirectory ? `${docDirectory}/${docFileName}` : docFileName;

  // Detect if Claude Code is likely running by checking the terminal buffer
  // Claude is NOT running if we see a typical shell prompt at the end
  $: isClaudeRunning = detectClaudeRunning(terminalBuffer);

  function detectClaudeRunning(buffer: string): boolean {
    if (!buffer || buffer.length === 0) return false;

    // Get the last ~500 chars to check for prompts
    const tail = buffer.slice(-500);

    // Strip ANSI escape codes for easier parsing
    const cleanTail = tail.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').trim();

    // Check for typical shell prompt endings (not Claude)
    // Shell prompts typically end with $, %, #, or > possibly with trailing spaces
    const shellPromptPattern = /[$%#>]\s*$/;

    // Check for Claude-specific indicators
    const hasClaudeIndicators =
      cleanTail.includes('Claude') ||
      cleanTail.includes('claude>') ||
      cleanTail.includes('Thinking') ||
      cleanTail.includes('Tool calls') ||
      cleanTail.includes('Reading') ||
      cleanTail.includes('Searching');

    // If we see Claude indicators, it's running
    if (hasClaudeIndicators) return true;

    // If it ends with a shell prompt and no Claude indicators, Claude is not running
    if (shellPromptPattern.test(cleanTail)) return false;

    // Default: assume Claude might be running if there's content
    return buffer.length > 100;
  }

  // Local state for the dialog - reactive to settings changes
  let shouldDocument: boolean;
  let localBehavior: string;

  // Initialize and update based on setting changes
  $: {
    localBehavior = documentationBehavior;
    if (documentationBehavior === 'auto_document') {
      shouldDocument = true;
    } else if (documentationBehavior === 'never') {
      shouldDocument = false;
    } else {
      // 'always_ask' - default to unchecked, let user decide
      shouldDocument = false;
    }
  }

  function handleConfirm() {
    dispatch('confirm', { document: shouldDocument });
  }

  function handleCancel() {
    dispatch('cancel');
  }

  async function handleBehaviorChange() {
    // Save the updated setting
    const newSettings = {
      ...$settings,
      killSession: { documentationBehavior: localBehavior as 'never' | 'always_ask' | 'auto_document' }
    };
    await saveSettings(newSettings);
  }

  function handleBackdropClick(event: MouseEvent) {
    if (event.target === event.currentTarget) {
      dispatch('cancel');
    }
  }
</script>

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<div
  class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
  on:click={handleBackdropClick}
  on:keypress={(e) => e.key === 'Escape' && dispatch('cancel')}
  role="dialog"
  aria-modal="true"
  tabindex="-1"
>
  <div class="card w-full max-w-lg mx-4 p-6 bg-dark-surface">
    <div class="flex items-center gap-3 mb-4">
      <div class="w-10 h-10 rounded-full bg-red-600/20 flex items-center justify-center">
        <svg class="w-5 h-5 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      </div>
      <div>
        <h2 class="text-lg font-semibold">Kill Session?</h2>
        <p class="text-sm text-dark-text-secondary">Terminate terminal for <span class="font-mono text-anaconda-green">{ticketKey}</span></p>
      </div>
    </div>

    <div class="space-y-4 mb-6">
      <!-- Documentation option -->
      <div class="p-4 rounded bg-dark-bg border border-dark-border">
        <div class="flex items-start gap-3">
          <input
            type="checkbox"
            id="documentSession"
            class="mt-1 w-4 h-4 rounded border-dark-border bg-dark-bg accent-anaconda-green"
            bind:checked={shouldDocument}
          />
          <div class="flex-1">
            <label for="documentSession" class="text-sm font-medium cursor-pointer">
              Document session before killing
            </label>

            {#if !isClaudeRunning}
              <div class="flex items-center gap-2 mt-2 p-2 rounded bg-yellow-500/10 border border-yellow-500/30">
                <svg class="w-4 h-4 text-yellow-500 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                  <path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
                </svg>
                <span class="text-xs text-yellow-500">Claude Code doesn't appear to be running. Documentation may not capture useful content.</span>
              </div>
            {/if}

            {#if shouldDocument}
              <div class="mt-2 p-2 rounded bg-dark-border/50">
                <p class="text-xs text-dark-text-secondary mb-1">Documentation will be saved to:</p>
                <p class="text-xs font-mono text-anaconda-green break-all">{docFilePath}</p>
              </div>
            {/if}
          </div>
        </div>
      </div>

      <!-- Setting preference -->
      <div class="flex items-center justify-between text-sm">
        <span class="text-dark-text-secondary">Default behavior:</span>
        <select
          class="bg-dark-bg border border-dark-border rounded px-2 py-1 text-sm"
          bind:value={localBehavior}
          on:change={handleBehaviorChange}
        >
          <option value="never">Never Document</option>
          <option value="always_ask">Always Ask</option>
          <option value="auto_document">Auto Document</option>
        </select>
      </div>
    </div>

    <div class="flex justify-end gap-3">
      <button class="btn btn-secondary" on:click={handleCancel}>
        Cancel
      </button>
      <button
        class="btn bg-red-600 hover:bg-red-700 text-white"
        on:click={handleConfirm}
      >
        {shouldDocument ? 'Document & Kill' : 'Kill Session'}
      </button>
    </div>
  </div>
</div>

<style>
  :global(.light) .bg-dark-surface {
    @apply bg-light-surface;
  }

  :global(.light) .bg-dark-bg {
    @apply bg-light-bg;
  }

  :global(.light) .border-dark-border {
    @apply border-light-border;
  }

  :global(.light) .bg-dark-border {
    @apply bg-light-border;
  }

  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }

  /* Fix select dropdown text and arrow color in light mode */
  :global(.light) select {
    color: #1A1A1A;
    background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%2357606A' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e");
    background-position: right 0.5rem center;
    background-repeat: no-repeat;
    background-size: 1.5em 1.5em;
    padding-right: 2.5rem;
    -webkit-appearance: none;
    -moz-appearance: none;
    appearance: none;
  }

  /* Dark mode select dropdown arrows */
  select {
    background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%238B949E' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e");
    background-position: right 0.5rem center;
    background-repeat: no-repeat;
    background-size: 1.5em 1.5em;
    padding-right: 2.5rem;
    -webkit-appearance: none;
    -moz-appearance: none;
    appearance: none;
  }
</style>
