<script lang="ts">
  import { createEventDispatcher, onMount } from 'svelte';
  import { settings, saveSettings, validateDirectories, createDirectory, type Settings } from '../stores/settings';

  const dispatch = createEventDispatcher();

  let terminalDir = '';
  let docDir = '';
  let omniDir = '';
  let terminalValid = false;
  let docValid = false;
  let omniValid = true; // Optional, so valid by default
  let isValidating = false;
  let isBrowsing = false;

  onMount(async () => {
    terminalDir = $settings.directories?.terminalDefault || '';
    docDir = $settings.directories?.documentationDefault || '';
    omniDir = $settings.directories?.omniWorkingDirectory || '';

    // Validate initial values
    if (terminalDir) {
      terminalValid = await validatePath(terminalDir);
    }
    if (docDir) {
      docValid = await validatePath(docDir);
    }
    if (omniDir) {
      omniValid = await validatePath(omniDir);
    }

    // If required dirs are valid, close immediately
    if (terminalValid && docValid) {
      dispatch('complete');
    }
  });

  async function validatePath(path: string): Promise<boolean> {
    if (!path) return false;
    try {
      const res = await fetch('/api/directories/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path })
      });
      const data = await res.json();
      return data.valid;
    } catch {
      return false;
    }
  }

  async function handleTerminalDirChange() {
    if (terminalDir) {
      terminalValid = await validatePath(terminalDir);
    } else {
      terminalValid = false;
    }
  }

  async function handleDocDirChange() {
    if (docDir) {
      docValid = await validatePath(docDir);
    } else {
      docValid = false;
    }
  }

  async function handleOmniDirChange() {
    if (omniDir) {
      omniValid = await validatePath(omniDir);
    } else {
      omniValid = true; // Empty is valid (optional)
    }
  }

  async function browseDirectory(type: 'terminal' | 'doc' | 'omni') {
    isBrowsing = true;
    try {
      const res = await fetch('/api/directories/browse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await res.json();
      if (data.success && data.path) {
        if (type === 'terminal') {
          terminalDir = data.path;
          await handleTerminalDirChange();
        } else if (type === 'doc') {
          docDir = data.path;
          await handleDocDirChange();
        } else if (type === 'omni') {
          omniDir = data.path;
          await handleOmniDirChange();
        }
      }
    } catch (error) {
      console.error('Browse failed:', error);
    }
    isBrowsing = false;
  }

  async function handleSave() {
    isValidating = true;

    // Validate required directories
    terminalValid = await validatePath(terminalDir);
    docValid = await validatePath(docDir);

    // Validate optional omni directory if provided
    if (omniDir) {
      omniValid = await validatePath(omniDir);
    } else {
      omniValid = true;
    }

    if (terminalValid && docValid && omniValid) {
      const newSettings: Settings = {
        ...$settings,
        directories: {
          terminalDefault: terminalDir,
          documentationDefault: docDir,
          omniWorkingDirectory: omniDir
        }
      };
      await saveSettings(newSettings);
      await validateDirectories();
      dispatch('complete');
    }

    isValidating = false;
  }

  async function handleCreateDir(type: 'terminal' | 'doc' | 'omni') {
    let path = '';
    if (type === 'terminal') path = terminalDir;
    else if (type === 'doc') path = docDir;
    else if (type === 'omni') path = omniDir;

    if (!path) return;

    const success = await createDirectory(path);
    if (success) {
      if (type === 'terminal') terminalValid = true;
      else if (type === 'doc') docValid = true;
      else if (type === 'omni') omniValid = true;
    }
  }
</script>

<div class="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
  <div class="card w-full max-w-lg mx-4 p-6 bg-dark-surface">
    <h2 class="text-xl font-semibold mb-2">Directory Setup Required</h2>
    <p class="text-sm text-dark-text-secondary mb-6">
      Please configure the default directories before continuing.
    </p>

    <div class="space-y-6">
      <!-- Terminal Directory -->
      <div>
        <div class="flex items-center gap-2 mb-1">
          <label class="text-sm font-medium">Default Terminal Directory</label>
          {#if terminalDir && !terminalValid}
            <svg class="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20">
              <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
            </svg>
          {/if}
          {#if terminalValid}
            <svg class="w-4 h-4 text-anaconda-green" fill="currentColor" viewBox="0 0 20 20">
              <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
            </svg>
          {/if}
        </div>
        <p class="text-xs text-dark-text-secondary mb-2">Where new terminal sessions will start</p>
        <div class="flex gap-2">
          <input
            type="text"
            class="flex-1 text-sm bg-dark-bg border rounded px-3 py-2 text-dark-text focus:outline-none {terminalDir && !terminalValid ? 'border-red-500' : 'border-dark-border focus:border-anaconda-green'}"
            placeholder="/Users/username/Github/data-build"
            bind:value={terminalDir}
            on:blur={handleTerminalDirChange}
          />
          <button
            class="btn btn-secondary text-sm px-3"
            on:click={() => browseDirectory('terminal')}
            disabled={isBrowsing}
          >
            Browse
          </button>
        </div>
        {#if terminalDir && !terminalValid}
          <div class="flex items-center gap-2 mt-2">
            <span class="text-xs text-red-500">Directory does not exist</span>
            <button
              class="text-xs text-anaconda-green hover:underline"
              on:click={() => handleCreateDir('terminal')}
            >
              Create it
            </button>
          </div>
        {/if}
      </div>

      <!-- Documentation Directory -->
      <div>
        <div class="flex items-center gap-2 mb-1">
          <label class="text-sm font-medium">Default Documentation Directory</label>
          {#if docDir && !docValid}
            <svg class="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20">
              <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
            </svg>
          {/if}
          {#if docValid}
            <svg class="w-4 h-4 text-anaconda-green" fill="currentColor" viewBox="0 0 20 20">
              <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
            </svg>
          {/if}
        </div>
        <p class="text-xs text-dark-text-secondary mb-2">Where conversation documentation files are saved</p>
        <div class="flex gap-2">
          <input
            type="text"
            class="flex-1 text-sm bg-dark-bg border rounded px-3 py-2 text-dark-text focus:outline-none {docDir && !docValid ? 'border-red-500' : 'border-dark-border focus:border-anaconda-green'}"
            placeholder="/Users/username/Documents/daeshboard_md_files"
            bind:value={docDir}
            on:blur={handleDocDirChange}
          />
          <button
            class="btn btn-secondary text-sm px-3"
            on:click={() => browseDirectory('doc')}
            disabled={isBrowsing}
          >
            Browse
          </button>
        </div>
        {#if docDir && !docValid}
          <div class="flex items-center gap-2 mt-2">
            <span class="text-xs text-red-500">Directory does not exist</span>
            <button
              class="text-xs text-anaconda-green hover:underline"
              on:click={() => handleCreateDir('doc')}
            >
              Create it
            </button>
          </div>
        {/if}
      </div>

      <!-- Omni Working Directory (Optional) -->
      <div>
        <div class="flex items-center gap-2 mb-1">
          <label class="text-sm font-medium">Omni Working Directory</label>
          <span class="text-xs text-dark-text-secondary">(optional)</span>
          {#if omniDir && !omniValid}
            <svg class="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20">
              <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
            </svg>
          {/if}
          {#if omniDir && omniValid}
            <svg class="w-4 h-4 text-anaconda-green" fill="currentColor" viewBox="0 0 20 20">
              <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
            </svg>
          {/if}
        </div>
        <p class="text-xs text-dark-text-secondary mb-2">Where Omni worktrees are stored (for auto-detection)</p>
        <div class="flex gap-2">
          <input
            type="text"
            class="flex-1 text-sm bg-dark-bg border rounded px-3 py-2 text-dark-text focus:outline-none {omniDir && !omniValid ? 'border-red-500' : 'border-dark-border focus:border-anaconda-green'}"
            placeholder="/Users/username/Github (optional)"
            bind:value={omniDir}
            on:blur={handleOmniDirChange}
          />
          <button
            class="btn btn-secondary text-sm px-3"
            on:click={() => browseDirectory('omni')}
            disabled={isBrowsing}
          >
            Browse
          </button>
        </div>
        {#if omniDir && !omniValid}
          <div class="flex items-center gap-2 mt-2">
            <span class="text-xs text-red-500">Directory does not exist</span>
            <button
              class="text-xs text-anaconda-green hover:underline"
              on:click={() => handleCreateDir('omni')}
            >
              Create it
            </button>
          </div>
        {/if}
      </div>

      <div class="p-3 rounded bg-dark-border/30 text-sm text-dark-text-secondary">
        <span class="text-yellow-500">Tip:</span> You can change these later in Settings.
      </div>
    </div>

    <div class="flex justify-end mt-6">
      <button
        class="btn btn-primary"
        on:click={handleSave}
        disabled={isValidating || !terminalDir || !docDir || isBrowsing}
      >
        {isValidating ? 'Validating...' : 'Continue'}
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

  :global(.light) .bg-dark-border\/30 {
    background-color: rgba(225, 228, 232, 0.3);
  }

  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }
</style>
