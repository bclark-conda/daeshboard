<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { Terminal } from '@xterm/xterm';
  import { FitAddon } from '@xterm/addon-fit';
  import { WebLinksAddon } from '@xterm/addon-web-links';
  import { getSocket, sendInput, resizeTerminal as resizePty, killTerminal, detachTerminal } from '../lib/socket';
  import { settings, getEffectiveTheme } from '../stores/settings';
  import KillSessionDialog from './KillSessionDialog.svelte';
  import WorktreeDialog from './WorktreeDialog.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import '@xterm/xterm/css/xterm.css';

  export let ticketKey: string;
  export let autoStartClaude: boolean = true; // Auto-start claude when no command selected

  let terminalContainer: HTMLDivElement;
  let terminal: Terminal | null = null;
  let fitAddon: FitAddon | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let currentTicketKey: string | null = null;
  let outputHandler: ((data: { ticketKey: string; output: string }) => void) | null = null;
  let showKillDialog = false;
  let showDetachDialog = false;
  let showWorktreeDialog = false;
  let worktreeInfo: { worktreePath: string | null; omniFolderPath: string | null } | null = null;

  // tmux session persistence state
  let isRecoveredSession = false;
  let tmuxSessionName: string | null = null;
  let recoveredHandler: ((data: { ticketKey: string; buffer: string }) => void) | null = null;

  // State machine for auto-claude startup
  type AutoClaudeState = 'idle' | 'waiting_for_prompt' | 'sending_claude' | 'waiting_for_claude' | 'checking_worktree' | 'done';
  let autoClaudeState: AutoClaudeState = 'idle';
  let promptDetectionTimeout: ReturnType<typeof setTimeout> | null = null;

  // Track if we've already processed auto-start for this ticket
  const processedAutoStart: Set<string> = new Set();

  // Store terminal data (buffer only - terminals are recreated per view)
  const terminalBuffers: Map<string, string> = new Map();

  $: isDarkMode = getEffectiveTheme($settings.appearance.theme) === 'dark';

  $: if (terminal) {
    updateTerminalTheme(isDarkMode);
  }

  // Helper to detect shell prompt (after CD completes)
  function detectShellPrompt(buffer: string): boolean {
    // Clean ANSI codes for easier parsing
    const clean = buffer.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '').trim();
    // Look for typical shell prompt endings: $, %, #, >
    // After a CD command, we should see a new prompt
    const lines = clean.split('\n');
    const lastLine = lines[lines.length - 1] || '';
    return /[$%#>]\s*$/.test(lastLine);
  }

  // Helper to detect if Claude has loaded
  function detectClaudeLoaded(buffer: string): boolean {
    const clean = buffer.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
    // Look for Claude Code indicators
    return clean.includes('Claude Code') ||
           clean.includes('claude>') ||
           clean.includes('What would you like to do?') ||
           clean.includes('How can I help') ||
           />\s*$/.test(clean.slice(-50)); // Claude prompt ends with >
  }

  // Check for worktree and omni folder
  async function checkWorktreeAndOmni(): Promise<void> {
    try {
      const response = await fetch('/api/worktree/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketKey })
      });
      const data = await response.json();

      if (data.hasWorktree || data.hasOmniFolder) {
        worktreeInfo = {
          worktreePath: data.worktreePath,
          omniFolderPath: data.omniFolderPath
        };
        showWorktreeDialog = true;
      }
    } catch (error) {
      console.error('Failed to check worktree:', error);
    }
  }

  // Process output for auto-claude state machine
  function processAutoClaudeOutput(output: string) {
    if (!autoStartClaude || processedAutoStart.has(ticketKey)) return;

    const buffer = terminalBuffers.get(ticketKey) || '';

    switch (autoClaudeState) {
      case 'waiting_for_prompt':
        // Wait for shell prompt after CD
        if (detectShellPrompt(buffer)) {
          autoClaudeState = 'sending_claude';
          // Clear any existing timeout
          if (promptDetectionTimeout) {
            clearTimeout(promptDetectionTimeout);
            promptDetectionTimeout = null;
          }
          // Small delay then send claude command
          setTimeout(() => {
            sendInput(ticketKey, 'claude\r');
            autoClaudeState = 'waiting_for_claude';
          }, 300);
        }
        break;

      case 'waiting_for_claude':
        // Wait for Claude to load
        if (detectClaudeLoaded(buffer)) {
          autoClaudeState = 'checking_worktree';
          processedAutoStart.add(ticketKey);
          // Check for worktree and omni
          setTimeout(() => {
            checkWorktreeAndOmni();
            autoClaudeState = 'done';
          }, 500);
        }
        break;
    }
  }

  // Handle worktree dialog actions
  function handleWorktreeCancel() {
    showWorktreeDialog = false;
    worktreeInfo = null;
  }

  function handleSwitchWorktree(event: CustomEvent<{ path: string }>) {
    showWorktreeDialog = false;
    // Send CD command to switch to worktree
    sendInput(ticketKey, `cd "${event.detail.path}"\r`);
    worktreeInfo = null;
  }

  function handleUseOmni(event: CustomEvent<{ path: string }>) {
    showWorktreeDialog = false;
    // Send /omni command
    sendInput(ticketKey, `/omni ${ticketKey}\r`);
    worktreeInfo = null;
  }

  function handleDoSomethingElse() {
    showWorktreeDialog = false;
    worktreeInfo = null;
    // Just continue, user will type their own command
  }

  function updateTerminalTheme(dark: boolean) {
    if (!terminal) return;
    terminal.options.theme = dark
      ? { background: '#000000', foreground: '#FFFFFF', cursor: '#FFFFFF' }
      : { background: '#FFFFFF', foreground: '#000000', cursor: '#000000' };
  }

  function createTerminalInstance(): { terminal: Terminal; fitAddon: FitAddon } {
    const term = new Terminal({
      cursorBlink: true,
      fontSize: 14,
      fontFamily: 'Menlo, Monaco, "Courier New", monospace',
      theme: isDarkMode
        ? { background: '#000000', foreground: '#FFFFFF', cursor: '#FFFFFF' }
        : { background: '#FFFFFF', foreground: '#000000', cursor: '#000000' },
      allowTransparency: false,
      scrollback: 10000,
      smoothScrollDuration: 100,
      fastScrollModifier: 'shift',
      scrollSensitivity: 3,
      // Enable mouse support for tmux scrolling
      allowProposedApi: true
    });

    const fit = new FitAddon();
    const webLinks = new WebLinksAddon();

    term.loadAddon(fit);
    term.loadAddon(webLinks);

    return { terminal: term, fitAddon: fit };
  }

  function cleanupTerminal() {
    const socket = getSocket();

    // Remove the output handler
    if (outputHandler) {
      socket.off('terminal:output', outputHandler);
      outputHandler = null;
    }

    // Remove the recovered handler
    if (recoveredHandler) {
      socket.off('terminal:recovered', recoveredHandler);
      recoveredHandler = null;
    }

    // Dispose current terminal instance
    if (terminal) {
      terminal.dispose();
      terminal = null;
      fitAddon = null;
    }

    // Reset session state
    isRecoveredSession = false;
    tmuxSessionName = null;
  }

  function setupTerminal() {
    if (!terminalContainer || !ticketKey) return;

    // Skip if already set up for this ticket
    if (currentTicketKey === ticketKey && terminal) return;

    // Clean up previous terminal
    cleanupTerminal();

    currentTicketKey = ticketKey;

    // Create new terminal instance
    const instance = createTerminalInstance();
    terminal = instance.terminal;
    fitAddon = instance.fitAddon;

    // Set up input handler
    terminal.onData((data) => {
      sendInput(ticketKey, data);
    });

    // Clear container and open terminal
    terminalContainer.innerHTML = '';
    terminal.open(terminalContainer);

    // Add wheel event handler to send scroll events to tmux
    // Uses SGR extended mouse mode escape sequences
    const wheelHandler = (e: WheelEvent) => {
      e.preventDefault();

      // Get position relative to terminal
      const rect = terminalContainer.getBoundingClientRect();
      const x = Math.floor((e.clientX - rect.left) / 9) + 1; // ~9px per char
      const y = Math.floor((e.clientY - rect.top) / 17) + 1; // ~17px per row

      // SGR extended mouse mode: \x1b[<button;x;yM (press) or m (release)
      // Button 64 = scroll up, Button 65 = scroll down
      const button = e.deltaY < 0 ? 64 : 65;

      // Send scroll event
      const scrollTicks = Math.max(1, Math.ceil(Math.abs(e.deltaY) / 50));
      for (let i = 0; i < scrollTicks; i++) {
        sendInput(ticketKey, `\x1b[<${button};${x};${y}M`);
      }
    };
    terminalContainer.addEventListener('wheel', wheelHandler, { passive: false });
    (terminalContainer as any)._wheelHandler = wheelHandler;

    // Fit after a brief delay for DOM to settle
    setTimeout(() => {
      if (fitAddon && terminal) {
        fitAddon.fit();
        const dims = fitAddon.proposeDimensions();
        if (dims) {
          resizePty(ticketKey, dims.cols, dims.rows);
        }
      }
    }, 50);

    // Restore buffer if we have one
    const existingBuffer = terminalBuffers.get(ticketKey);
    if (existingBuffer) {
      terminal.write(existingBuffer);
    }

    // Set up output handler
    const socket = getSocket();
    outputHandler = ({ ticketKey: key, output }: { ticketKey: string; output: string }) => {
      if (key === ticketKey && terminal) {
        // Store in buffer
        const currentBuffer = terminalBuffers.get(key) || '';
        terminalBuffers.set(key, currentBuffer + output);
        // Write to terminal
        terminal.write(output);
        // Process for auto-claude state machine (skip if recovered)
        if (!isRecoveredSession) {
          processAutoClaudeOutput(output);
        }
      }
    };
    socket.on('terminal:output', outputHandler);

    // Handle recovered session buffer
    recoveredHandler = ({ ticketKey: key, buffer }: { ticketKey: string; buffer: string }) => {
      if (key === ticketKey && terminal) {
        isRecoveredSession = true;
        // Store recovered buffer
        terminalBuffers.set(key, buffer);
        // Write recovered buffer to terminal
        terminal.write(buffer);
        // Show recovery indicator
        terminal.write('\r\n\x1b[33m[dAEshboard]\x1b[0m Session recovered from tmux\r\n');
        // Skip auto-start for recovered sessions
        processedAutoStart.add(ticketKey);
        autoClaudeState = 'done';
      }
    };
    socket.on('terminal:recovered', recoveredHandler);

    // Listen for session creation info (to know if it was recovered)
    const createdHandler = (data: { ticketKey: string; isRecovered: boolean; tmuxSession: string | null }) => {
      if (data.ticketKey === ticketKey) {
        isRecoveredSession = data.isRecovered;
        tmuxSessionName = data.tmuxSession;
        // If recovered, skip auto-claude
        if (data.isRecovered) {
          processedAutoStart.add(ticketKey);
          autoClaudeState = 'done';
        }
        socket.off('terminal:created', createdHandler);
      }
    };
    socket.on('terminal:created', createdHandler);

    // Start auto-claude detection if enabled and not already processed
    if (autoStartClaude && !processedAutoStart.has(ticketKey)) {
      autoClaudeState = 'waiting_for_prompt';
      // Set a timeout in case prompt detection fails
      promptDetectionTimeout = setTimeout(() => {
        if (autoClaudeState === 'waiting_for_prompt' && !isRecoveredSession) {
          // Fallback: assume we're at a prompt and send claude
          autoClaudeState = 'sending_claude';
          sendInput(ticketKey, 'claude\r');
          autoClaudeState = 'waiting_for_claude';
        }
      }, 3000); // 3 second fallback
    }
  }

  onMount(() => {
    setupTerminal();

    resizeObserver = new ResizeObserver(() => {
      if (fitAddon && terminal) {
        fitAddon.fit();
        const dims = fitAddon.proposeDimensions();
        if (dims && currentTicketKey) {
          resizePty(currentTicketKey, dims.cols, dims.rows);
        }
      }
    });

    if (terminalContainer) {
      resizeObserver.observe(terminalContainer);
    }
  });

  onDestroy(() => {
    resizeObserver?.disconnect();
    cleanupTerminal();
    if (promptDetectionTimeout) {
      clearTimeout(promptDetectionTimeout);
      promptDetectionTimeout = null;
    }
  });

  // React to ticket changes
  $: if (ticketKey && terminalContainer && ticketKey !== currentTicketKey) {
    setupTerminal();
  }

  // Get the current buffer for the dialog
  $: currentBuffer = terminalBuffers.get(ticketKey) || '';

  // Generate documentation file path
  $: docDirectory = $settings.directories?.documentationDefault || '';
  function getDocFilePath(): string {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `${ticketKey}_session_${timestamp}.md`;
    return docDirectory ? `${docDirectory}/${fileName}` : fileName;
  }

  function handleKillClick() {
    // Always show the dialog for confirmation
    // The dialog will have documentation pre-checked based on the setting
    showKillDialog = true;
  }

  function handleKillCancel() {
    showKillDialog = false;
  }

  function handleKillConfirm(event: CustomEvent<{ document: boolean }>) {
    showKillDialog = false;
    if (event.detail.document) {
      doDocumentAndKill();
    } else {
      doKill();
    }
  }

  function doDocumentAndKill() {
    const docPath = getDocFilePath();

    // Write message to terminal showing where documentation will be saved
    if (terminal) {
      terminal.write(`\r\n\x1b[33m[dAEshboard]\x1b[0m Documenting session to: \x1b[36m${docPath}\x1b[0m\r\n`);
    }

    // Send /doc command to Claude Code if it's running
    // The /doc skill will handle the actual documentation
    const socket = getSocket();
    socket.emit('terminal:runPrompt', {
      ticketKey,
      prompt: `/doc ${ticketKey}`,
      startClaude: false // Don't start claude, assume it's running or send to shell
    });

    // Wait a bit for the command to be sent, then kill
    // In practice, we might want to wait for the doc to complete
    // For now, give it 2 seconds
    setTimeout(() => {
      if (terminal) {
        terminal.write(`\r\n\x1b[33m[dAEshboard]\x1b[0m Session terminated.\r\n`);
      }
      doKill();
    }, 2000);
  }

  function doKill() {
    killTerminal(ticketKey);
    terminalBuffers.delete(ticketKey);
    cleanupTerminal();
    currentTicketKey = null;
  }

  function handleDetachClick() {
    showDetachDialog = true;
  }

  function handleDetachConfirm() {
    showDetachDialog = false;
    // Detach from terminal (tmux session continues in background)
    if (terminal) {
      terminal.write('\r\n\x1b[33m[dAEshboard]\x1b[0m Detaching from session (tmux continues in background)...\r\n');
    }
    detachTerminal(ticketKey);
    cleanupTerminal();
    currentTicketKey = null;
  }
</script>

<div class="terminal-wrapper">
  <div class="terminal-header">
    <div class="flex items-center gap-3">
      <span class="font-mono text-anaconda-green">{ticketKey}</span>
      <span class="text-dark-text-secondary text-sm">Terminal Session</span>
      {#if tmuxSessionName}
        <span class="text-xs px-2 py-0.5 rounded bg-blue-600/30 text-blue-300 border border-blue-500/50" title="Session persists even when you close the browser">
          tmux
        </span>
        {#if isRecoveredSession}
          <span class="text-xs px-2 py-0.5 rounded bg-green-600/30 text-green-300 border border-green-500/50" title="Session was recovered from a previous connection">
            recovered
          </span>
        {/if}
      {/if}
    </div>
    <div class="flex items-center gap-2">
      {#if tmuxSessionName}
        <button
          class="text-xs px-2 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white transition-colors flex items-center gap-1"
          on:click={handleDetachClick}
          title="Detach from session (tmux continues running in background)"
        >
          <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
          </svg>
          Detach
        </button>
      {/if}
      <button
        class="text-xs px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white transition-colors flex items-center gap-1"
        on:click={handleKillClick}
      >
        <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
        Kill
      </button>
    </div>
  </div>
  <div
    bind:this={terminalContainer}
    class="terminal-container"
    class:bg-black={isDarkMode}
    class:bg-white={!isDarkMode}
  ></div>
</div>

{#if showKillDialog}
  <KillSessionDialog
    {ticketKey}
    terminalBuffer={currentBuffer}
    on:cancel={handleKillCancel}
    on:confirm={handleKillConfirm}
  />
{/if}

{#if showWorktreeDialog && worktreeInfo}
  <WorktreeDialog
    {ticketKey}
    worktreePath={worktreeInfo.worktreePath}
    omniFolderPath={worktreeInfo.omniFolderPath}
    on:cancel={handleWorktreeCancel}
    on:switchWorktree={handleSwitchWorktree}
    on:useOmni={handleUseOmni}
    on:doSomethingElse={handleDoSomethingElse}
  />
{/if}

{#if showDetachDialog}
  <ConfirmDialog
    title="Detach Session"
    message="This will detach from the terminal session. The tmux session will continue running in the background and can be reattached later."
    confirmText="Detach"
    confirmClass="bg-blue-600 hover:bg-blue-700"
    on:confirm={handleDetachConfirm}
    on:cancel={() => showDetachDialog = false}
  />
{/if}

<style>
  .terminal-wrapper {
    display: flex;
    flex-direction: column;
    height: 100%;
    width: 100%;
    overflow: hidden;
  }

  .terminal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0.5rem 1rem;
    border-bottom: 1px solid var(--color-dark-border, #30363D);
    background: var(--color-dark-surface, #161B22);
    flex-shrink: 0;
  }

  .terminal-container {
    flex: 1;
    min-height: 0;
    padding: 4px;
    overflow: hidden;
    position: relative;
  }

  :global(.xterm) {
    height: 100%;
    width: 100%;
  }

  :global(.xterm-viewport) {
    overflow-y: auto !important;
  }

  :global(.xterm-screen) {
    height: 100% !important;
  }

  :global(.light) .terminal-header {
    border-color: var(--color-light-border, #E1E4E8);
    background: var(--color-light-surface, #F6F8FA);
  }

  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }
</style>
