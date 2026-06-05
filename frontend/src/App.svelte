<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import SprintBoard from './components/SprintBoard.svelte';
  import NonSprintBoard from './components/NonSprintBoard.svelte';
  import PRBoard from './components/PRBoard.svelte';
  import AdHocBoard from './components/AdHocBoard.svelte';
  import TopNav from './components/TopNav.svelte';
  import TerminalView from './components/TerminalView.svelte';
  import SummaryPanel from './components/SummaryPanel.svelte';
  import SettingsModal from './components/SettingsModal.svelte';
  import DirectorySetup from './components/DirectorySetup.svelte';
  import CostDisplay from './components/CostDisplay.svelte';
  import HealthMonitor from './components/HealthMonitor.svelte';
  import { settings, loadSettings, validateDirectories, showDirectorySetup, directoriesValid } from './stores/settings';
  import { selectedTicket, tickets, selectedSprint, autoStartClaude, loadTickets, loadSprints, loadPRsForTickets } from './stores/tickets';
  import { selectedNonSprintTicket, nonSprintTickets } from './stores/nonSprintTickets';
  import { selectedPR, prAnalyses } from './stores/prs';
  import { selectedAdHoc, adHocSessions } from './stores/adHoc';
  import { getSocket, killAllTerminals, detachAllTerminals, getPersistentSessions, createTerminal } from './lib/socket';
  import { writable } from 'svelte/store';

  // Store to trigger cost refresh from parent
  export const triggerCostRefresh = writable(0);
  import ConfirmDialog from './components/ConfirmDialog.svelte';

  let currentView: 'jira-sprint' | 'jira-nonsprint' | 'pr' | 'adhoc' = 'jira-sprint';
  let showSettings = false;
  let isRefreshingAll = false;
  let isInitializing = true;

  // Session management confirmation dialogs
  let showKillAllDialog = false;
  let showDetachAllDialog = false;

  // Track persistent sessions (including detached) for Kill All button and terminal display
  let persistentSessionCount = 0;
  let persistentSessionKeys: Set<string> = new Set();

  // Auto-refresh for Refresh All
  let refreshAllInterval: ReturnType<typeof setInterval> | null = null;

  $: refreshAllEnabled = $settings.autoRefresh?.refreshAll ?? false;
  $: refreshAllMinutes = $settings.autoRefresh?.refreshAllIntervalMinutes ?? 10;

  // Manage Refresh All auto-refresh based on settings
  $: {
    if (refreshAllInterval) {
      clearInterval(refreshAllInterval);
      refreshAllInterval = null;
    }
    if (refreshAllEnabled && refreshAllMinutes > 0 && $directoriesValid) {
      refreshAllInterval = setInterval(() => {
        refreshAll();
      }, refreshAllMinutes * 60 * 1000);
    }
  }

  // Resizable panel state
  let sidebarWidth = parseInt(localStorage.getItem('daeshboard:sidebarWidth') || '288');
  let summaryHeight = parseInt(localStorage.getItem('daeshboard:summaryHeight') || '192');
  let isResizingSidebar = false;
  let isResizingSummary = false;

  const MIN_SIDEBAR_WIDTH = 200;
  const MAX_SIDEBAR_WIDTH = 600;
  const MIN_SUMMARY_HEIGHT = 100;
  const MAX_SUMMARY_HEIGHT = 500;

  function startSidebarResize(e: MouseEvent) {
    isResizingSidebar = true;
    e.preventDefault();
  }

  function startSummaryResize(e: MouseEvent) {
    isResizingSummary = true;
    e.preventDefault();
  }

  function handleMouseMove(e: MouseEvent) {
    if (isResizingSidebar) {
      const newWidth = Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, e.clientX));
      sidebarWidth = newWidth;
    }
    if (isResizingSummary) {
      const windowHeight = window.innerHeight;
      const headerHeight = 56; // h-14 = 3.5rem = 56px
      const maxY = windowHeight - MIN_SUMMARY_HEIGHT;
      const minY = headerHeight + 100;
      const newHeight = Math.min(MAX_SUMMARY_HEIGHT, Math.max(MIN_SUMMARY_HEIGHT, windowHeight - e.clientY));
      summaryHeight = newHeight;
    }
  }

  function handleMouseUp() {
    if (isResizingSidebar) {
      isResizingSidebar = false;
      localStorage.setItem('daeshboard:sidebarWidth', sidebarWidth.toString());
    }
    if (isResizingSummary) {
      isResizingSummary = false;
      localStorage.setItem('daeshboard:summaryHeight', summaryHeight.toString());
    }
  }

  async function loadPersistentSessionCount() {
    try {
      const sessions = await getPersistentSessions();
      persistentSessionCount = sessions.length;
      persistentSessionKeys = new Set(sessions.map(s => s.ticketKey));
    } catch (error) {
      console.error('Failed to load persistent sessions:', error);
    }
  }

  onMount(async () => {
    await loadSettings();
    await validateDirectories();
    isInitializing = false;

    // Only connect socket if directories are valid
    if ($directoriesValid) {
      const socket = getSocket();

      // Load initial persistent session count
      loadPersistentSessionCount();

      // Listen for session changes to update counts and keys
      socket.on('terminal:sessionsChanged', ({ killed, detached }) => {
        // Remove killed sessions from tracking
        for (const key of killed) {
          persistentSessionKeys.delete(key);
        }
        persistentSessionKeys = persistentSessionKeys; // Trigger reactivity
        persistentSessionCount = Math.max(0, persistentSessionCount - killed.length);
      });

      socket.on('terminal:created', ({ ticketKey }) => {
        // New session created, add to tracking
        if (ticketKey) {
          persistentSessionKeys.add(ticketKey);
          persistentSessionKeys = persistentSessionKeys; // Trigger reactivity
        }
        persistentSessionCount++;
      });
    }

    // Add global mouse listeners for resize
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  });

  onDestroy(() => {
    if (refreshAllInterval) {
      clearInterval(refreshAllInterval);
    }
  });

  function handleDirectorySetupComplete() {
    showDirectorySetup.set(false);
    directoriesValid.set(true);
    getSocket();
  }

  async function refreshAll() {
    isRefreshingAll = true;
    try {
      if (currentView === 'jira-sprint') {
        // Refresh Jira-specific data sources in parallel
        const refreshPromises: Promise<any>[] = [];

        // 1. Refresh sprints
        refreshPromises.push(loadSprints());

        // 2. Refresh tickets for current sprint
        if ($selectedSprint) {
          refreshPromises.push(loadTickets($selectedSprint.id));
        }

        // 3. Refresh summaries
        refreshPromises.push(fetch('/api/summary/refresh-all', { method: 'POST' }));

        // 4. Trigger cost refresh
        triggerCostRefresh.update(n => n + 1);

        // Wait for all refreshes to complete
        await Promise.all(refreshPromises);

        // 5. Refresh PRs for all tickets (after tickets are loaded)
        const ticketKeys = $tickets.map(t => t.ticket.key);
        if (ticketKeys.length > 0) {
          await loadPRsForTickets(ticketKeys);
        }
      } else if (currentView === 'jira-nonsprint') {
        // Refresh non-sprint tickets and cost
        const { loadNonSprintTickets } = await import('./stores/nonSprintTickets');
        await loadNonSprintTickets();
        triggerCostRefresh.update(n => n + 1);
      } else {
        // For PR view, refresh PR statuses and cost only
        const { updatePRStatus, updatePRTitle } = await import('./stores/prs');
        const refreshPromises: Promise<any>[] = [];

        // Refresh PR statuses for all PRs in the list
        for (const pr of $prAnalyses) {
          const prUrl = `${pr.owner}/${pr.repo}`;
          refreshPromises.push(
            fetch(`/api/prs/single?owner=${pr.owner}&repo=${pr.repo}&prNumber=${pr.prNumber}`)
              .then(res => res.json())
              .then(data => {
                updatePRTitle(pr.owner, pr.repo, pr.prNumber, data.title || '');
                updatePRStatus(pr.owner, pr.repo, pr.prNumber, data.status || 'none', data.reviewDecision);
              })
              .catch(err => console.error(`Failed to refresh PR ${prUrl}#${pr.prNumber}:`, err))
          );
        }

        // Trigger cost refresh
        triggerCostRefresh.update(n => n + 1);

        await Promise.all(refreshPromises);
      }
    } catch (error) {
      console.error('Failed to refresh:', error);
    } finally {
      isRefreshingAll = false;
    }
  }

  function handleKillAllConfirm() {
    showKillAllDialog = false;

    // Kill only sessions for current view
    if (currentView === 'jira-sprint') {
      const jiraKeys = Array.from(persistentSessionKeys).filter(key => key.startsWith('DATA-') || key.startsWith('BUSI-'));
      jiraKeys.forEach(key => getSocket().emit('terminal:kill', { ticketKey: key }));
      selectedTicket.set(null);
    } else if (currentView === 'jira-nonsprint') {
      // Non-sprint tickets are any non-sprint projects (AS2, etc.)
      const nonSprintKeys = Array.from(persistentSessionKeys).filter(key =>
        !key.startsWith('DATA-') &&
        !key.startsWith('BUSI-') &&
        !key.startsWith('DATAN-') &&
        !key.startsWith('adhoc-') &&
        !key.includes('-') // PR keys have repo name in them
      );
      nonSprintKeys.forEach(key => getSocket().emit('terminal:kill', { ticketKey: key }));
      selectedNonSprintTicket.set(null);
    } else if (currentView === 'pr') {
      const prKeys = Array.from(persistentSessionKeys).filter(key => key.includes('-') && !key.startsWith('DATA-') && !key.startsWith('BUSI-') && !key.startsWith('adhoc-'));
      prKeys.forEach(key => getSocket().emit('terminal:kill', { ticketKey: key }));
      selectedPR.set(null);
    } else {
      const adHocKeys = Array.from(persistentSessionKeys).filter(key => key.startsWith('adhoc-'));
      adHocKeys.forEach(key => getSocket().emit('terminal:kill', { ticketKey: key }));
      selectedAdHoc.set(null);
    }

    loadPersistentSessionCount();
  }

  function handleDetachAllConfirm() {
    showDetachAllDialog = false;

    // Detach only sessions for current view
    if (currentView === 'jira-sprint') {
      const jiraKeys = Array.from(persistentSessionKeys).filter(key => key.startsWith('DATA-') || key.startsWith('BUSI-'));
      jiraKeys.forEach(key => getSocket().emit('terminal:detach', { ticketKey: key }));
    } else if (currentView === 'jira-nonsprint') {
      const nonSprintKeys = Array.from(persistentSessionKeys).filter(key =>
        !key.startsWith('DATA-') &&
        !key.startsWith('BUSI-') &&
        !key.startsWith('DATAN-') &&
        !key.startsWith('adhoc-') &&
        !key.includes('-')
      );
      nonSprintKeys.forEach(key => getSocket().emit('terminal:detach', { ticketKey: key }));
    } else if (currentView === 'pr') {
      const prKeys = Array.from(persistentSessionKeys).filter(key => key.includes('-') && !key.startsWith('DATA-') && !key.startsWith('BUSI-') && !key.startsWith('adhoc-'));
      prKeys.forEach(key => getSocket().emit('terminal:detach', { ticketKey: key }));
    } else {
      const adHocKeys = Array.from(persistentSessionKeys).filter(key => key.startsWith('adhoc-'));
      adHocKeys.forEach(key => getSocket().emit('terminal:detach', { ticketKey: key }));
    }
  }

  $: currentTicket = $tickets.find(t => t.ticket.key === $selectedTicket);
  $: currentNonSprintTicket = $nonSprintTickets.find(t => t.ticket.key === $selectedNonSprintTicket);

  function startTerminalFromPlaceholder() {
    if (currentView === 'jira-sprint' && $selectedTicket) {
      const hasExisting = currentTicket?.hasActiveSession || persistentSessionKeys.has($selectedTicket);
      autoStartClaude.set(!hasExisting);
      createTerminal($selectedTicket);
    } else if (currentView === 'jira-nonsprint' && $selectedNonSprintTicket) {
      const hasExisting = currentNonSprintTicket?.hasActiveSession || persistentSessionKeys.has($selectedNonSprintTicket);
      createTerminal($selectedNonSprintTicket, undefined, 'jira');
    }
  }

  // Session counts for Detach All / Kill All button states - filtered by view
  $: viewSessionKeys = currentView === 'jira-sprint'
    ? Array.from(persistentSessionKeys).filter(key => key.startsWith('DATA-') || key.startsWith('BUSI-'))
    : currentView === 'jira-nonsprint'
    ? Array.from(persistentSessionKeys).filter(key => !key.startsWith('DATA-') && !key.startsWith('BUSI-') && !key.startsWith('DATAN-') && !key.startsWith('adhoc-') && key.match(/^[A-Z]+-\d+$/))
    : currentView === 'pr'
    ? Array.from(persistentSessionKeys).filter(key => key.includes('-') && !key.startsWith('DATA-') && !key.startsWith('BUSI-') && !key.startsWith('adhoc-'))
    : Array.from(persistentSessionKeys).filter(key => key.startsWith('adhoc-'));
  $: viewActiveSessionCount = currentView === 'jira-sprint'
    ? $tickets.filter(t => t.hasActiveSession).length
    : currentView === 'jira-nonsprint'
    ? $nonSprintTickets.filter(t => t.hasActiveSession).length
    : currentView === 'pr'
    ? $prAnalyses.filter(pr => pr.hasActiveSession).length
    : $adHocSessions.filter(s => s.hasActiveSession).length;
  $: viewPersistentSessionCount = viewSessionKeys.length;
  $: hasAnySessions = viewActiveSessionCount > 0;

  // Sprint progress calculation - excludes hidden tickets
  $: visibleTickets = $tickets.filter(t => !t.isHidden);
  $: totalTickets = visibleTickets.length;
  $: completedTickets = visibleTickets.filter(t => {
    const status = t.ticket.status.toLowerCase();
    return status === 'done' || status.includes('complete') || status.includes('closed');
  }).length;
  $: progressPercent = totalTickets > 0 ? Math.round((completedTickets / totalTickets) * 100) : 0;
</script>

<div class="h-screen flex flex-col">
  <!-- Top Navigation -->
  <TopNav bind:currentView />

  <header class="h-14 border-b border-dark-border flex items-center justify-between px-6 bg-dark-surface">
    <!-- Sprint Progress Bar & Cost Display (Jira Sprint view only) -->
    <div class="flex items-center gap-6">
      {#if currentView === 'jira-sprint' && $selectedSprint}
        <div class="flex items-center gap-3">
          <span class="text-xs text-dark-text-secondary">{$selectedSprint.name}</span>
          <div class="w-48 h-2 bg-dark-border rounded-full overflow-hidden">
            <div
              class="h-full bg-anaconda-green transition-all duration-300"
              style="width: {progressPercent}%"
            ></div>
          </div>
          <span class="text-xs text-dark-text-secondary whitespace-nowrap">
            {completedTickets}/{totalTickets} ({progressPercent}%)
          </span>
        </div>
      {/if}

      {#if $directoriesValid}
        <div class="{currentView === 'jira-sprint' && $selectedSprint ? 'border-l border-dark-border pl-6' : ''}">
          <CostDisplay refreshTrigger={$triggerCostRefresh} />
        </div>
      {/if}
    </div>

    <div class="flex items-center gap-3">
      <HealthMonitor />
      <button
        class="btn btn-secondary text-sm flex items-center gap-2"
        on:click={refreshAll}
        disabled={isRefreshingAll}
      >
        <svg class="w-4 h-4 {isRefreshingAll ? 'animate-spin' : ''}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
        </svg>
        {isRefreshingAll ? 'Refreshing...' : 'Refresh All'}
      </button>
      <button
        class="text-xs px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 {hasAnySessions ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-dark-border text-dark-text-secondary opacity-50 cursor-not-allowed'}"
        on:click={() => hasAnySessions && (showDetachAllDialog = true)}
        disabled={!hasAnySessions}
        title={hasAnySessions ? 'Detach from all sessions (tmux continues running)' : 'No active sessions to detach'}
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
        </svg>
        Detach All
      </button>
      <button
        class="text-xs px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 {viewPersistentSessionCount > 0 ? 'bg-red-600 hover:bg-red-700 text-white' : 'bg-dark-border text-dark-text-secondary opacity-50 cursor-not-allowed'}"
        on:click={() => viewPersistentSessionCount > 0 && (showKillAllDialog = true)}
        disabled={viewPersistentSessionCount === 0}
        title={viewPersistentSessionCount > 0 ? `Kill all ${currentView === 'jira' ? 'Jira' : 'PR'} sessions (${viewPersistentSessionCount})` : 'No sessions to kill'}
      >
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
        Kill All
      </button>
      <button
        class="btn btn-secondary text-sm flex items-center gap-2"
        on:click={() => showSettings = true}
        title="Settings"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      </button>
    </div>
  </header>

  <div class="flex-1 flex overflow-hidden {isResizingSidebar || isResizingSummary ? 'select-none' : ''}">
    <aside
      class="border-r border-dark-border overflow-y-auto flex-shrink-0"
      style="width: {sidebarWidth}px"
    >
      {#if currentView === 'jira-sprint'}
        <SprintBoard />
      {:else if currentView === 'jira-nonsprint'}
        <NonSprintBoard />
      {:else if currentView === 'pr'}
        <PRBoard />
      {:else}
        <AdHocBoard />
      {/if}
    </aside>

    <!-- Sidebar resize handle -->
    <!-- svelte-ignore a11y-no-static-element-interactions -->
    <div
      class="w-1 hover:w-1.5 bg-transparent hover:bg-anaconda-green/50 cursor-col-resize flex-shrink-0 transition-all {isResizingSidebar ? 'w-1.5 bg-anaconda-green' : ''}"
      on:mousedown={startSidebarResize}
    ></div>

    <main class="flex-1 flex flex-col overflow-hidden min-w-0">
      {#if (currentView === 'jira-sprint' && $selectedTicket) || (currentView === 'jira-nonsprint' && $selectedNonSprintTicket) || (currentView === 'pr' && $selectedPR) || (currentView === 'adhoc' && $selectedAdHoc)}
        {@const activeKey = currentView === 'jira-sprint' ? $selectedTicket : currentView === 'jira-nonsprint' ? $selectedNonSprintTicket : currentView === 'pr' ? $selectedPR : $selectedAdHoc}
        {@const hasTerminal = (currentView === 'jira-sprint' && currentTicket?.hasActiveSession) || (currentView === 'jira-nonsprint' && currentNonSprintTicket?.hasActiveSession) || persistentSessionKeys.has(activeKey)}
        <div class="flex-1 flex flex-col overflow-hidden">
          <div class="flex-1 overflow-hidden min-h-0">
            {#if hasTerminal}
              <TerminalView ticketKey={activeKey} autoStartClaude={(currentView === 'jira-sprint' || currentView === 'jira-nonsprint') ? $autoStartClaude : false} />
            {:else}
              <!-- Terminal placeholder -->
              <div class="h-full flex flex-col">
                <div class="terminal-header-placeholder flex items-center justify-between px-4 py-2 border-b border-dark-border bg-dark-surface">
                  <div class="flex items-center gap-3">
                    <span class="font-mono text-anaconda-green">{activeKey}</span>
                    <span class="text-dark-text-secondary text-sm">Terminal Session</span>
                  </div>
                </div>
                <div class="flex-1 flex items-center justify-center bg-dark-bg">
                  <div class="text-center">
                    <svg class="w-16 h-16 mx-auto mb-4 text-dark-border" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1" d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <p class="text-lg font-mono text-anaconda-green mb-2">{activeKey}</p>
                    <p class="text-dark-text-secondary">Click <button class="text-anaconda-green font-semibold hover:underline cursor-pointer" on:click={startTerminalFromPlaceholder}>Run</button> in the {currentView.startsWith('jira') ? 'ticket card' : currentView === 'pr' ? 'PR card' : 'session card'} to start a terminal session</p>
                    {#if currentView.startsWith('jira')}
                      <p class="text-dark-text-secondary text-sm mt-2">Or select skills/prompt in the ticket card first</p>
                    {/if}
                  </div>
                </div>
              </div>
            {/if}
          </div>

          {#if currentView === 'jira-sprint' && currentTicket}
            <!-- Summary panel only for Jira sprint tickets -->
            <!-- Summary resize handle -->
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <div
              class="h-1 hover:h-1.5 bg-transparent hover:bg-anaconda-green/50 cursor-row-resize flex-shrink-0 transition-all border-t border-dark-border {isResizingSummary ? 'h-1.5 bg-anaconda-green' : ''}"
              on:mousedown={startSummaryResize}
            ></div>

            <div
              class="flex-shrink-0 overflow-hidden"
              style="height: {summaryHeight}px"
            >
              <SummaryPanel ticketKey={$selectedTicket} summary={currentTicket.summary} ticketStatus={currentTicket.ticket.status} />
            </div>
          {/if}
        </div>
      {:else}
        <div class="flex-1 flex items-center justify-center text-dark-text-secondary">
          <div class="text-center">
            <svg class="w-16 h-16 mx-auto mb-4 text-dark-border" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              {#if currentView.startsWith('jira')}
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              {:else if currentView === 'pr'}
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
              {:else}
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1" d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" />
              {/if}
            </svg>
            <p class="text-lg">Select {currentView.startsWith('jira') ? 'a ticket' : currentView === 'pr' ? 'a PR' : 'a session'} to get started</p>
            <p class="text-sm mt-2">{currentView === 'jira-sprint' ? 'Choose a ticket from the sprint board' : currentView === 'jira-nonsprint' ? 'Choose a ticket from the list or add one manually' : currentView === 'pr' ? 'Paste a GitHub PR URL above' : 'Create a new session above'} to launch a terminal</p>
          </div>
        </div>
      {/if}
    </main>
  </div>
</div>

{#if showSettings}
  <SettingsModal on:close={() => showSettings = false} />
{/if}

{#if $showDirectorySetup && !isInitializing}
  <DirectorySetup on:complete={handleDirectorySetupComplete} />
{/if}

{#if isInitializing}
  <div class="fixed inset-0 bg-dark-bg flex items-center justify-center z-50">
    <div class="text-center">
      <svg class="w-12 h-12 animate-spin text-anaconda-green mx-auto mb-4" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
      </svg>
      <p class="text-dark-text-secondary">Loading dAEshboard...</p>
    </div>
  </div>
{/if}

{#if showKillAllDialog}
  <ConfirmDialog
    title="Kill All {currentView === 'jira-sprint' ? 'Jira Sprint' : currentView === 'jira-nonsprint' ? 'Jira Non-Sprint' : currentView === 'pr' ? 'PR' : 'Ad Hoc'} Sessions"
    message="This will terminate all running {currentView === 'jira-sprint' ? 'Jira sprint ticket' : currentView === 'jira-nonsprint' ? 'Jira non-sprint ticket' : currentView === 'pr' ? 'PR analysis' : 'ad hoc'} terminal sessions and tmux sessions. Any unsaved work will be lost. Are you sure?"
    confirmText="Kill All"
    confirmClass="bg-red-600 hover:bg-red-700"
    on:confirm={handleKillAllConfirm}
    on:cancel={() => showKillAllDialog = false}
  />
{/if}

{#if showDetachAllDialog}
  <ConfirmDialog
    title="Detach All {currentView === 'jira-sprint' ? 'Jira Sprint' : currentView === 'jira-nonsprint' ? 'Jira Non-Sprint' : 'PR'} Sessions"
    message="This will detach from all {currentView === 'jira-sprint' ? 'Jira sprint ticket' : currentView === 'jira-nonsprint' ? 'Jira non-sprint ticket' : 'PR analysis'} terminal sessions. The tmux sessions will continue running in the background and can be reattached later."
    confirmText="Detach All"
    confirmClass="bg-blue-600 hover:bg-blue-700"
    on:confirm={handleDetachAllConfirm}
    on:cancel={() => showDetachAllDialog = false}
  />
{/if}

<style>
  /* Logo text - white in dark mode, dark in light mode */
  .logo-text {
    @apply text-dark-text;
  }

  :global(.light) .logo-text {
    @apply text-light-text;
  }

  :global(.light) header {
    @apply bg-light-surface border-light-border;
  }

  :global(.light) aside {
    @apply border-light-border;
  }

  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }

  :global(.light) .text-dark-border {
    @apply text-light-border;
  }

  :global(.light) .border-dark-border {
    @apply border-light-border;
  }

  :global(.light) .bg-dark-border {
    @apply bg-light-border;
  }

  /* Make select dropdowns have visible arrows in light mode */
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

  .select-none {
    user-select: none;
  }

  .terminal-header-placeholder {
    flex-shrink: 0;
  }

  :global(.light) .terminal-header-placeholder {
    @apply bg-light-surface border-light-border;
  }

  :global(.light) .bg-dark-bg {
    @apply bg-light-bg;
  }
</style>
