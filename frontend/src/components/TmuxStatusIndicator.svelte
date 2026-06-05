<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { checkSessionStatus } from '../lib/socket';

  export let ticketKey: string;
  export let hasActiveSession: boolean;

  type Status = 'no-session' | 'idle' | 'running' | 'waiting' | 'done' | 'error';

  let status: Status = 'no-session';
  let pollInterval: ReturnType<typeof setInterval> | null = null;
  let lastBuffer: string = '';
  let lastBufferChangeTime: number = Date.now();

  // Poll for status every 2 seconds when there's an active session
  async function updateStatus() {
    if (!hasActiveSession) {
      status = 'no-session';
      return;
    }

    try {
      const sessionStatus = await checkSessionStatus(ticketKey);

      if (!sessionStatus.hasPersisted) {
        status = 'no-session';
        return;
      }

      // Parse the buffer to determine Claude's state
      const buffer = sessionStatus.buffer || '';

      // Get last 50 lines for analysis
      const lines = buffer.split('\n');
      const lastLines = lines.slice(-50).join('\n');
      const lastLinesLower = lastLines.toLowerCase();

      // Get the very last few lines (most recent output)
      const veryLastLines = lines.slice(-10).join('\n').toLowerCase();

      // Track buffer changes to detect activity
      const bufferChanged = buffer !== lastBuffer;
      if (bufferChanged) {
        lastBuffer = buffer;
        lastBufferChangeTime = Date.now();
      }

      const timeSinceLastChange = Date.now() - lastBufferChangeTime;
      const bufferChangedRecently = timeSinceLastChange < 4000; // 4 seconds

      // Debug logging
      if (bufferChanged) {
        console.log(`[${ticketKey}] Buffer changed, last 3 lines:`, lines.slice(-3));
      }

      // Check for error states first
      if (lastLinesLower.includes('authentication failed') ||
          lastLinesLower.includes('api key') ||
          lastLinesLower.includes('token expired') ||
          lastLinesLower.includes('unauthorized') ||
          lastLinesLower.includes('error:') ||
          lastLinesLower.includes('fatal:')) {
        console.log(`[${ticketKey}] Status: ERROR`);
        status = 'error';
      }
      // Check if waiting for input - Claude's specific waiting patterns
      else if (veryLastLines.includes('reply, or ') ||
               veryLastLines.includes('reply or ') ||
               veryLastLines.includes('your response:') ||
               veryLastLines.includes('what would you like') ||
               veryLastLines.includes('how can i help') ||
               veryLastLines.includes('continue? (y/n)') ||
               /reply[,\s]+or\s+/i.test(veryLastLines) ||
               /\?\s*$/m.test(veryLastLines.trim())) {
        console.log(`[${ticketKey}] Status: WAITING`);
        status = 'waiting';
      }
      // Check if Claude exited
      else if (lastLinesLower.includes('goodbye') ||
               lastLinesLower.includes('session ended') ||
               lastLinesLower.includes('exited successfully')) {
        console.log(`[${ticketKey}] Status: DONE`);
        status = 'done';
      }
      // Active processing - buffer is changing
      else if (bufferChangedRecently) {
        console.log(`[${ticketKey}] Status: RUNNING (buffer changed ${timeSinceLastChange}ms ago)`);
        status = 'running';
      }
      // Idle - session exists but not actively processing
      else {
        console.log(`[${ticketKey}] Status: IDLE (last change ${timeSinceLastChange}ms ago)`);
        status = 'idle';
      }
    } catch (error) {
      console.error('Failed to check session status:', error);
      // Don't change status on fetch error, keep previous state
    }
  }

  onMount(() => {
    updateStatus();
    // Poll every 2 seconds for more responsive updates
    pollInterval = setInterval(updateStatus, 2000);
  });

  onDestroy(() => {
    if (pollInterval) {
      clearInterval(pollInterval);
    }
  });

  // Update when hasActiveSession changes
  $: if (hasActiveSession !== undefined) {
    updateStatus();
  }

  function getStatusTitle(s: Status): string {
    switch (s) {
      case 'idle':
        return 'Session active (idle)';
      case 'running':
        return 'Claude is processing';
      case 'waiting':
        return 'Waiting for your input';
      case 'done':
        return 'Session complete';
      case 'error':
        return 'Error detected';
      case 'no-session':
        return 'No active session';
    }
  }
</script>

<div class="flex items-center" title={getStatusTitle(status)}>
  {#if status === 'idle'}
    <!-- Solid green dot for idle/resting state -->
    <div class="w-3 h-3 bg-anaconda-green rounded-full"></div>
  {:else if status === 'running'}
    <!-- Pulsing green dot for active processing -->
    <div class="relative w-3 h-3">
      <div class="absolute inset-0 bg-anaconda-green rounded-full animate-ping opacity-75"></div>
      <div class="relative bg-anaconda-green rounded-full w-3 h-3"></div>
    </div>
  {:else if status === 'waiting'}
    <!-- Yellow exclamation -->
    <svg class="w-4 h-4 text-yellow-500" fill="currentColor" viewBox="0 0 20 20">
      <path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
    </svg>
  {:else if status === 'done'}
    <!-- Green check -->
    <svg class="w-4 h-4 text-anaconda-green" fill="currentColor" viewBox="0 0 20 20">
      <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
    </svg>
  {:else if status === 'error'}
    <!-- Red X -->
    <svg class="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20">
      <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
    </svg>
  {:else}
    <!-- Gray X for no session -->
    <svg class="w-4 h-4 text-gray-500 opacity-40" fill="currentColor" viewBox="0 0 20 20">
      <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
    </svg>
  {/if}
</div>

<style>
  @keyframes ping {
    75%, 100% {
      transform: scale(2);
      opacity: 0;
    }
  }

  .animate-ping {
    animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;
  }
</style>
