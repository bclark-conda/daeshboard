<script lang="ts">
  import { nonSprintTickets, selectedNonSprintTicket, isLoadingNonSprint, loadNonSprintTickets, updateNonSprintTicketSession, addManualTicket, removeManualTicket, refreshNonSprintTicket, type NonSprintTicketState } from '../stores/nonSprintTickets';
  import { settings, availableSkills, loadAvailableSkills } from '../stores/settings';
  import { createTerminal, runSkillsWithPrompt, runPrompt, getSocket, killTerminal, detachTerminal, getPersistentSessions, checkSessionStatus } from '../lib/socket';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import KillSessionDialog from './KillSessionDialog.svelte';
  import TmuxStatusIndicator from './TmuxStatusIndicator.svelte';
  import { onMount } from 'svelte';
  import { autoStartClaude, getPRStatus, getStatusOrder, type PullRequest } from '../stores/tickets';

  let selectedSkills: Record<string, string[]> = {};
  let prompts: Record<string, string> = {};
  let collapsedParents: Set<string> = new Set();
  let showFilterDropdown = false;
  let showSortDropdown = false;
  let manualTicketInput = '';

  // Per-ticket session management
  let persistentSessions: Set<string> = new Set();
  let abandonedSessions: Set<string> = new Set();
  let confirmKillTicket: string | null = null;
  let confirmKillBuffer: string = '';
  let confirmDetachTicket: string | null = null;
  let recoveringSession: string | null = null;
  let hoveringAbandonedIcon: string | null = null;

  // Load persistent sessions on mount and listen for changes
  async function loadPersistentSessions() {
    try {
      const sessions = await getPersistentSessions();
      persistentSessions = new Set(sessions.map(s => s.ticketKey));
    } catch (error) {
      console.error('Failed to load persistent sessions:', error);
    }
  }

  // Load abandoned sessions for current Jira tickets (only ones not already in persistent sessions)
  async function loadAbandonedSessions() {
    try {
      const response = await fetch('http://localhost:3001/api/sessions/orphaned/jira');
      if (!response.ok) return;

      const orphaned = await response.json();
      // Get current ticket keys
      const currentTicketKeys = new Set($nonSprintTickets.map(t => t.ticket.key));

      // Filter orphaned to only include tickets that are in current view
      // AND not already marked as recovered in persistentSessions
      abandonedSessions = new Set(
        orphaned
          .filter((s: any) => currentTicketKeys.has(s.ticketKey) && !persistentSessions.has(s.ticketKey))
          .map((s: any) => s.ticketKey)
      );
    } catch (error) {
      console.error('Failed to load abandoned sessions:', error);
    }
  }

  // Auto-recover sessions for non-sprint tickets (silent recovery on app load/wake)
  async function autoRecoverJiraSessions() {
    try {
      const response = await fetch('http://localhost:3001/api/sessions/orphaned/jira');
      if (!response.ok) return;

      const orphaned = await response.json();
      // Get current ticket keys
      const currentTicketKeys = new Set($nonSprintTickets.map(t => t.ticket.key));

      let recoveredCount = 0;
      // Silently mark sessions as recovered in the store
      for (const session of orphaned) {
        if (currentTicketKeys.has(session.ticketKey)) {
          // Mark as having persistent session so it shows in UI correctly
          persistentSessions.add(session.ticketKey);
          // Update ticket state to show it has a session
          updateNonSprintTicketSession(session.ticketKey, false); // false = not actively attached, but exists
          // Remove from abandoned list since we've recovered it
          abandonedSessions.delete(session.ticketKey);
          recoveredCount++;
        }
      }
      persistentSessions = persistentSessions;
      abandonedSessions = abandonedSessions;

      if (recoveredCount > 0) {
        console.log(`[Non-Sprint] Auto-recovered ${recoveredCount} sessions`);
      }
    } catch (error) {
      console.error('Failed to auto-recover Jira sessions:', error);
    }
  }

  // Recover an abandoned session
  async function recoverAbandonedSession(ticketKey: string) {
    recoveringSession = ticketKey;
    try {
      // Select ticket and reattach
      selectedNonSprintTicket.set(ticketKey);
      autoStartClaude.set(false);
      createTerminal(ticketKey, undefined, 'jira');

      // Remove from abandoned list
      abandonedSessions.delete(ticketKey);
      abandonedSessions = abandonedSessions;
    } catch (error) {
      console.error('Failed to recover session:', error);
    } finally {
      recoveringSession = null;
      hoveringAbandonedIcon = null;
    }
  }

  // Kill an abandoned session
  async function killAbandonedSession(ticketKey: string) {
    try {
      const response = await fetch(`http://localhost:3001/api/sessions/${ticketKey}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        // Remove from abandoned list
        abandonedSessions.delete(ticketKey);
        abandonedSessions = abandonedSessions;
      }
    } catch (error) {
      console.error('Failed to kill abandoned session:', error);
    } finally {
      hoveringAbandonedIcon = null;
    }
  }

  async function showKillDialog(ticketKey: string) {
    // Fetch the terminal buffer for the kill dialog
    try {
      const status = await checkSessionStatus(ticketKey);
      confirmKillBuffer = status.buffer || '';
    } catch (error) {
      console.error('Failed to fetch session status:', error);
      confirmKillBuffer = '';
    }
    confirmKillTicket = ticketKey;
  }

  function handleKillTicket(ticketKey: string, shouldDocument: boolean = false) {
    if (shouldDocument) {
      // Send /doc command before killing
      const socket = getSocket();
      socket.emit('terminal:runPrompt', {
        ticketKey,
        prompt: `/doc ${ticketKey}`,
        startClaude: false
      });
      // Wait a bit for the command to be processed
      setTimeout(() => {
        doKillTicket(ticketKey);
      }, 2000);
    } else {
      doKillTicket(ticketKey);
    }
  }

  function doKillTicket(ticketKey: string) {
    killTerminal(ticketKey);
    persistentSessions.delete(ticketKey);
    persistentSessions = persistentSessions; // Trigger reactivity
    confirmKillTicket = null;
    confirmKillBuffer = '';
    // If this was the selected ticket, clear selection
    if ($selectedNonSprintTicket === ticketKey) {
      selectedNonSprintTicket.set(null);
    }
  }

  function handleDetachTicket(ticketKey: string) {
    detachTerminal(ticketKey);
    confirmDetachTicket = null;
  }

  function hasSession(ticketKey: string): boolean {
    const ticketState = $nonSprintTickets.find(t => t.ticket.key === ticketKey);
    return ticketState?.hasActiveSession || persistentSessions.has(ticketKey);
  }

  // Filter state
  type SortOption = 'ticket' | 'status';
  let sortOption: SortOption = 'ticket';
  const PR_STATUSES = ['No PR', 'Open', 'Approved', 'Changes Requested', 'Merged'] as const;
  let selectedPRStatuses: string[] = [...PR_STATUSES];
  let selectedTicketStatuses: string[] = [];
  let lastKnownStatuses: string[] = [];

  // Derive unique ticket statuses from current tickets
  $: uniqueTicketStatuses = [...new Set($nonSprintTickets.map(t => t.ticket.status))].sort();

  // Initialize/update ticket status filter when new statuses appear
  $: {
    if (lastKnownStatuses.length === 0 && uniqueTicketStatuses.length > 0) {
      selectedTicketStatuses = [...uniqueTicketStatuses];
      lastKnownStatuses = [...uniqueTicketStatuses];
    } else {
      const newStatuses = uniqueTicketStatuses.filter(s => !lastKnownStatuses.includes(s));
      if (newStatuses.length > 0) {
        selectedTicketStatuses = [...selectedTicketStatuses, ...newStatuses];
        lastKnownStatuses = [...uniqueTicketStatuses];
      }
    }
  }

  // Auto-recover when tickets change
  $: if ($nonSprintTickets.length > 0) {
    autoRecoverJiraSessions();
    loadAbandonedSessions();
  }

  // Check if any filter is active
  $: isFilterActive = selectedPRStatuses.length < PR_STATUSES.length ||
    selectedTicketStatuses.length < uniqueTicketStatuses.length;

  // Get sort option label for display
  $: sortLabel = (() => {
    switch (sortOption) {
      case 'ticket': return 'Ticket #';
      case 'status': return 'Status';
      default: return 'Sort';
    }
  })();

  // Get active filter count
  $: activeFilterCount = (() => {
    let count = 0;
    if (selectedPRStatuses.length < PR_STATUSES.length) count++;
    if (selectedTicketStatuses.length < uniqueTicketStatuses.length) count++;
    return count;
  })();

  function getTicketPRStatus(ticketState: NonSprintTicketState): string {
    const prs = ticketState.ticket.pullRequests || [];
    if (prs.length === 0) return 'No PR';
    // Get the "best" PR status
    const statuses = prs.map(pr => getPRStatus(pr as PullRequest));
    if (statuses.includes('merged')) return 'Merged';
    if (statuses.includes('approved')) return 'Approved';
    if (statuses.includes('changes_requested')) return 'Changes Requested';
    if (statuses.includes('open')) return 'Open';
    if (statuses.includes('closed')) return 'Closed';
    return 'Open';
  }

  function togglePRStatus(status: string) {
    if (selectedPRStatuses.includes(status)) {
      selectedPRStatuses = selectedPRStatuses.filter(s => s !== status);
    } else {
      selectedPRStatuses = [...selectedPRStatuses, status];
    }
  }

  function toggleTicketStatus(status: string) {
    if (selectedTicketStatuses.includes(status)) {
      selectedTicketStatuses = selectedTicketStatuses.filter(s => s !== status);
    } else {
      selectedTicketStatuses = [...selectedTicketStatuses, status];
    }
  }

  function selectAllPRStatuses() {
    selectedPRStatuses = [...PR_STATUSES];
  }

  function deselectAllPRStatuses() {
    selectedPRStatuses = [];
  }

  function selectAllTicketStatuses() {
    selectedTicketStatuses = [...uniqueTicketStatuses];
  }

  function deselectAllTicketStatuses() {
    selectedTicketStatuses = [];
  }

  function resetFilters() {
    selectedPRStatuses = [...PR_STATUSES];
    selectedTicketStatuses = [...uniqueTicketStatuses];
  }

  $: enabledSkills = $availableSkills.filter(s => $settings.skills?.enabledSkills?.includes(s.name));

  // Group enabled skills by directory for display (only show groups if multiple directories)
  $: hasMultipleSkillDirs = (() => {
    const dirs = new Set(enabledSkills.map(s => s.directory));
    return dirs.size > 1;
  })();

  $: enabledSkillsByDirectory = (() => {
    if (!hasMultipleSkillDirs) {
      return [{ directory: '', skills: enabledSkills }];
    }
    const grouped = new Map<string, typeof enabledSkills>();
    for (const skill of enabledSkills) {
      const dir = skill.directory || 'Unknown';
      if (!grouped.has(dir)) {
        grouped.set(dir, []);
      }
      grouped.get(dir)!.push(skill);
    }
    return Array.from(grouped.entries()).map(([directory, skills]) => ({ directory, skills }));
  })();

  function getTicketNumber(key: string): number {
    const match = key.match(/\d+$/);
    return match ? parseInt(match[0], 10) : 0;
  }

  // Sort and filter tickets
  $: filteredAndSortedTickets = (() => {
    const passesFilter = (ticketState: NonSprintTicketState): boolean => {
      // Check PR status filter
      const prStatus = getTicketPRStatus(ticketState);
      if (!selectedPRStatuses.includes(prStatus)) return false;

      // Check ticket status filter
      if (!selectedTicketStatuses.includes(ticketState.ticket.status)) return false;

      return true;
    };

    const filtered = $nonSprintTickets.filter(t => passesFilter(t));

    return [...filtered].sort((a, b) => {
      const aNum = getTicketNumber(a.ticket.key);
      const bNum = getTicketNumber(b.ticket.key);

      if (sortOption === 'ticket') {
        return aNum - bNum;
      }

      if (sortOption === 'status') {
        const statusDiff = getStatusOrder(a.ticket.status) - getStatusOrder(b.ticket.status);
        if (statusDiff !== 0) return statusDiff;
        return aNum - bNum;
      }

      return 0;
    });
  })();

  function handleClickOutside(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (!target.closest('.filter-dropdown-container')) {
      showFilterDropdown = false;
    }
    if (!target.closest('.sort-dropdown-container')) {
      showSortDropdown = false;
    }
  }

  async function handleAddManual() {
    const input = manualTicketInput.trim();
    console.log('[NonSprintBoard] handleAddManual - input:', input);
    if (!input) return;

    // Extract ticket key from input (supports both raw key and various Jira URL formats)
    let ticketKey = '';

    // Try to extract ticket key from URL or raw input
    // Match pattern: PROJECT-123 or AS2-360 (letters/numbers, hyphen, digits)
    // Look for all matches and pick the most likely candidate
    const matches = input.match(/[A-Z0-9]+-\d+/gi);
    console.log('[NonSprintBoard] matches:', matches);

    if (matches && matches.length > 0) {
      // If multiple matches, take the last one (often the actual ticket at the end of URL)
      // e.g., in /PROJECTS/AS2/QUEUES/.../AS2-360, we want AS2-360 not just AS2
      ticketKey = matches[matches.length - 1].toUpperCase();
      console.log('[NonSprintBoard] extracted ticketKey:', ticketKey);
    } else {
      // No match found, alert user
      alert('Could not find a valid ticket key (e.g., AS2-360, DATA-1234)\n\nPlease enter a ticket key or Jira URL.');
      return;
    }

    // Check if already exists in list
    if ($nonSprintTickets.find(t => t.ticket.key === ticketKey)) {
      console.log('[NonSprintBoard] ticket already exists:', ticketKey);
      alert(`${ticketKey} is already in the list`);
      manualTicketInput = '';
      return;
    }

    // Validate ticket exists by fetching from Jira
    try {
      console.log('[NonSprintBoard] fetching ticket from API:', ticketKey);
      const response = await fetch(`http://localhost:3001/api/tickets/${ticketKey}`);
      console.log('[NonSprintBoard] fetch response status:', response.status);

      if (!response.ok) {
        if (response.status === 404) {
          alert(`Ticket ${ticketKey} not found in Jira`);
        } else {
          alert(`Failed to fetch ticket ${ticketKey}. Please check the ticket key and try again.`);
        }
        return;
      }

      // Ticket exists, add it
      console.log('[NonSprintBoard] adding manual ticket:', ticketKey);
      addManualTicket(ticketKey);
      manualTicketInput = '';
      // Reload to fetch the new ticket
      console.log('[NonSprintBoard] reloading tickets...');
      await loadNonSprintTickets();
      console.log('[NonSprintBoard] tickets reloaded, count:', $nonSprintTickets.length);
    } catch (error) {
      console.error('[NonSprintBoard] Failed to add ticket:', error);
      alert(`Error adding ticket ${ticketKey}. Please try again.`);
    }
  }

  function handleRemoveManual(ticketKey: string) {
    if (confirm(`Remove ${ticketKey} from manual tickets?`)) {
      removeManualTicket(ticketKey);
      // Reload tickets to reflect change
      loadNonSprintTickets();
    }
  }

  onMount(async () => {
    loadAvailableSkills();
    await loadPersistentSessions();
    await loadNonSprintTickets();

    // Auto-recover sessions after tickets are loaded
    setTimeout(() => {
      autoRecoverJiraSessions();
      loadAbandonedSessions();
    }, 1000);

    const socket = getSocket();

    socket.on('terminal:created', ({ ticketKey }) => {
      updateNonSprintTicketSession(ticketKey, true);
      persistentSessions.add(ticketKey);
      persistentSessions = persistentSessions;
    });

    socket.on('terminal:exit', ({ ticketKey }) => {
      updateNonSprintTicketSession(ticketKey, false);
    });

    socket.on('terminal:killed', ({ ticketKey }) => {
      updateNonSprintTicketSession(ticketKey, false);
      persistentSessions.delete(ticketKey);
      persistentSessions = persistentSessions;
    });

    socket.on('terminal:sessionKilled', ({ ticketKey }) => {
      updateNonSprintTicketSession(ticketKey, false);
      persistentSessions.delete(ticketKey);
      persistentSessions = persistentSessions;
    });

    socket.on('terminal:sessionsChanged', ({ killed, detached }) => {
      for (const key of killed) {
        persistentSessions.delete(key);
        updateNonSprintTicketSession(key, false);
      }
      for (const key of detached) {
        updateNonSprintTicketSession(key, false);
      }
      persistentSessions = persistentSessions;
    });

    // Listen for settings updates to reload tickets with new user filter
    socket.on('settings:updated', (updatedSettings) => {
      console.log('[NonSprintBoard] Settings updated, reloading tickets for new user:', updatedSettings.user?.email);
      // Reload non-sprint tickets with new user filter (auto-discovery)
      loadNonSprintTickets();
    });

    // Close filter dropdown when clicking outside
    document.addEventListener('click', handleClickOutside);
    return () => {
      document.removeEventListener('click', handleClickOutside);
    };
  });

  function selectTicketForSummary(ticketKey: string) {
    selectedNonSprintTicket.set(ticketKey);
    autoStartClaude.set(false); // Don't auto-start Claude when just viewing summary

    // Check if there's an existing tmux session (active or detached) - reattach to it
    const ticketState = $nonSprintTickets.find(t => t.ticket.key === ticketKey);
    if (ticketState?.hasActiveSession || persistentSessions.has(ticketKey)) {
      // Reattach to existing session - don't start claude
      createTerminal(ticketKey, undefined, 'jira');
    }
  }

  function runCommand(ticketKey: string, hasActiveSession: boolean) {
    const skills = selectedSkills[ticketKey] || [];
    const prompt = prompts[ticketKey] || '';
    const hasSkillsOrPrompt = skills.length > 0 || prompt.trim();
    const hasPersistentSession = persistentSessions.has(ticketKey);
    const hasExistingSession = hasActiveSession || hasPersistentSession;

    selectedNonSprintTicket.set(ticketKey);

    // Case 1: Existing session + no skills/prompt = just reattach, don't send any commands
    if (hasExistingSession && !hasSkillsOrPrompt) {
      autoStartClaude.set(false);
      createTerminal(ticketKey, undefined, 'jira');
      return;
    }

    // Case 2: No existing session + no skills/prompt = start terminal + Claude
    if (!hasExistingSession && !hasSkillsOrPrompt) {
      autoStartClaude.set(true);
      createTerminal(ticketKey, undefined, 'jira');
      return;
    }

    // Case 3 & 4: Has skills/prompt - run the command
    autoStartClaude.set(false); // Don't auto-start Claude, we're running a command
    createTerminal(ticketKey, undefined, 'jira');

    if (!hasExistingSession) {
      // New session - wait for terminal to be ready, then start claude and run command
      setTimeout(() => {
        if (skills.length > 0) {
          runSkillsWithPrompt(ticketKey, skills, prompt, true);
        } else if (prompt) {
          runPrompt(ticketKey, prompt, true);
        }
      }, 500);
    } else {
      // Existing session - just run the command directly (claude should already be running)
      setTimeout(() => {
        if (skills.length > 0) {
          runSkillsWithPrompt(ticketKey, skills, prompt, false);
        } else if (prompt) {
          runPrompt(ticketKey, prompt, false);
        }
      }, 300); // Small delay to ensure reattachment completes
    }

    selectedSkills[ticketKey] = [];
    prompts[ticketKey] = '';
    selectedSkills = { ...selectedSkills };
    prompts = { ...prompts };
  }

  function toggleSkill(ticketKey: string, skillName: string) {
    const current = selectedSkills[ticketKey] || [];
    if (current.includes(skillName)) {
      selectedSkills[ticketKey] = current.filter(s => s !== skillName);
    } else {
      selectedSkills[ticketKey] = [...current, skillName];
    }
    selectedSkills = { ...selectedSkills };
  }

  function refreshTickets() {
    loadNonSprintTickets();
  }

  function getStatusColor(status: string): string {
    const s = status.toLowerCase();
    if (s === 'done' || s.includes('complete') || s.includes('closed')) return 'bg-anaconda-green';
    if (s === 'build' || s === 'in progress' || s.includes('progress')) return 'bg-yellow-500';
    if (s === 'review' || s.includes('review')) return 'bg-blue-500';
    if (s.includes('blocked') || s.includes('impediment')) return 'bg-red-500';
    if (s === 'to do' || s === 'open' || s === 'backlog' || s === 'new') return 'bg-dark-text-secondary';
    return 'bg-dark-text-secondary';
  }

  function getPRTagClasses(pr: any): string {
    const status = getPRStatus(pr as PullRequest);
    switch (status) {
      case 'merged':
        return 'bg-anaconda-green text-white';
      case 'approved':
        return 'bg-transparent border-2 border-anaconda-green text-anaconda-green';
      case 'changes_requested':
        return 'bg-red-500 text-white';
      case 'open':
        return 'bg-blue-500 text-white';
      default:
        return 'bg-dark-text-secondary text-white';
    }
  }

  function openPR(event: MouseEvent, url: string) {
    event.stopPropagation();
    window.open(url, '_blank');
  }

  const JIRA_BASE_URL = 'https://anaconda.atlassian.net/browse';

  function getJiraUrl(ticketKey: string): string {
    return `${JIRA_BASE_URL}/${ticketKey}`;
  }

  function openJiraTicket(event: MouseEvent, ticketKey: string) {
    event.stopPropagation();
    window.open(getJiraUrl(ticketKey), '_blank');
  }

  function getTypeIcon(type: string): string {
    const t = type.toLowerCase();
    if (t === 'sub-task' || t === 'subtask') return 'subtask';
    if (t === 'story') return 'story';
    if (t === 'bug') return 'bug';
    if (t === 'epic') return 'epic';
    return 'task';
  }
</script>

<div class="p-4">
  <div class="flex items-center justify-between mb-2">
    <h2 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary">Non-Sprint Tickets</h2>
    <button
      class="p-1.5 rounded hover:bg-dark-border transition-colors"
      on:click={refreshTickets}
      title="Refresh tickets"
    >
      <svg class="w-4 h-4 {$isLoadingNonSprint ? 'animate-spin' : ''}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
    </button>
  </div>

  <!-- Manual Add Input -->
  <div class="mb-4">
    <div class="flex gap-2">
      <input
        type="text"
        class="flex-1 text-sm bg-dark-bg border border-dark-border rounded px-3 py-2 text-dark-text placeholder-dark-text-secondary focus:border-anaconda-green focus:outline-none"
        placeholder="Add ticket by key or URL (e.g., AS2-360 or https://anaconda.atlassian.net/browse/AS2-360)"
        bind:value={manualTicketInput}
        on:keypress={(e) => e.key === 'Enter' && handleAddManual()}
      />
      <button
        class="btn btn-primary text-sm px-4 py-2"
        on:click={handleAddManual}
        title="Add manual ticket"
      >
        + Add
      </button>
    </div>
  </div>

  <!-- Sort and Filter buttons -->
  <div class="mb-2 flex gap-2">
    <!-- Sort button -->
    <div class="relative sort-dropdown-container flex-1">
      <button
        class="w-full text-sm bg-dark-bg border border-dark-border rounded px-2 py-1.5 text-dark-text flex items-center justify-center gap-1.5 hover:border-anaconda-green transition-colors"
        on:click={() => { showSortDropdown = !showSortDropdown; showFilterDropdown = false; }}
        title="Sort by: {sortLabel}"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4h13M3 8h9m-9 4h6m4 0l4-4m0 0l4 4m-4-4v12" />
        </svg>
        <span class="text-xs truncate">{sortLabel}</span>
      </button>

      {#if showSortDropdown}
        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
        <div
          class="absolute z-20 top-full left-0 right-0 mt-1 bg-dark-surface border border-dark-border rounded shadow-lg"
          on:click|stopPropagation
        >
          <button
            class="w-full text-left text-xs px-3 py-2 hover:bg-dark-border transition-colors {sortOption === 'ticket' ? 'text-anaconda-green' : 'text-dark-text'}"
            on:click={() => { sortOption = 'ticket'; showSortDropdown = false; }}
          >
            Ticket Number
          </button>
          <button
            class="w-full text-left text-xs px-3 py-2 hover:bg-dark-border transition-colors {sortOption === 'status' ? 'text-anaconda-green' : 'text-dark-text'}"
            on:click={() => { sortOption = 'status'; showSortDropdown = false; }}
          >
            Status
          </button>
        </div>
      {/if}
    </div>

    <!-- Filter button -->
    <div class="relative filter-dropdown-container flex-1">
      <button
        class="w-full text-sm bg-dark-bg border rounded px-2 py-1.5 text-dark-text flex items-center justify-center gap-1.5 transition-colors {isFilterActive ? 'border-anaconda-green' : 'border-dark-border hover:border-anaconda-green'}"
        on:click={() => { showFilterDropdown = !showFilterDropdown; showSortDropdown = false; }}
        title={isFilterActive ? `${activeFilterCount} filter(s) active` : 'Filter tickets'}
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
        </svg>
        {#if isFilterActive}
          <span class="text-xs bg-anaconda-green text-white rounded-full w-4 h-4 flex items-center justify-center">{activeFilterCount}</span>
        {:else}
          <span class="text-xs">Filter</span>
        {/if}
      </button>

      {#if showFilterDropdown}
        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
        <div
          class="absolute z-20 top-full left-0 mt-1 bg-dark-surface border border-dark-border rounded shadow-lg max-h-96 overflow-y-auto"
          style="min-width: 220px; right: 0;"
          on:click|stopPropagation
        >
          <!-- PR Status section -->
          <div class="p-3 border-b border-dark-border">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-semibold uppercase tracking-wider text-dark-text-secondary">PR Status</span>
              <div class="flex gap-2">
                <button
                  class="text-xs text-anaconda-green hover:underline"
                  on:click={selectAllPRStatuses}
                >All</button>
                <button
                  class="text-xs text-dark-text-secondary hover:underline"
                  on:click={deselectAllPRStatuses}
                >None</button>
              </div>
            </div>
            <div class="flex flex-wrap gap-1">
              {#each PR_STATUSES as status}
                <button
                  class="text-xs px-2 py-1 rounded transition-colors {selectedPRStatuses.includes(status) ? 'bg-anaconda-green text-white' : 'bg-dark-border text-dark-text-secondary'}"
                  on:click={() => togglePRStatus(status)}
                >
                  {status}
                </button>
              {/each}
            </div>
          </div>

          <!-- Ticket Status section -->
          <div class="p-3 border-b border-dark-border">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs font-semibold uppercase tracking-wider text-dark-text-secondary">Ticket Status</span>
              <div class="flex gap-2">
                <button
                  class="text-xs text-anaconda-green hover:underline"
                  on:click={selectAllTicketStatuses}
                >All</button>
                <button
                  class="text-xs text-dark-text-secondary hover:underline"
                  on:click={deselectAllTicketStatuses}
                >None</button>
              </div>
            </div>
            <div class="flex flex-wrap gap-1">
              {#each uniqueTicketStatuses as status}
                <button
                  class="text-xs px-2 py-1 rounded transition-colors {selectedTicketStatuses.includes(status) ? 'bg-anaconda-green text-white' : 'bg-dark-border text-dark-text-secondary'}"
                  on:click={() => toggleTicketStatus(status)}
                >
                  {status}
                </button>
              {/each}
            </div>
          </div>

          <!-- Live results count and actions -->
          <div class="p-3 bg-dark-bg flex items-center justify-between gap-2">
            <span class="text-xs">
              <span class="font-semibold text-anaconda-green">{filteredAndSortedTickets.length}</span>/{$nonSprintTickets.length}
            </span>
            <div class="flex gap-2">
              {#if isFilterActive}
                <button
                  class="text-xs px-2 py-1 rounded bg-dark-border text-dark-text-secondary hover:bg-red-600 hover:text-white transition-colors"
                  on:click={resetFilters}
                  title="Reset all filters"
                >
                  Reset
                </button>
              {/if}
              <button
                class="text-xs px-2 py-1 rounded bg-anaconda-green text-white hover:bg-anaconda-green-dark transition-colors"
                on:click={() => showFilterDropdown = false}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      {/if}
    </div>
  </div>

  {#if $isLoadingNonSprint}
    <div class="flex items-center justify-center py-8">
      <svg class="w-6 h-6 animate-spin text-anaconda-green" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
      </svg>
    </div>
  {:else if $nonSprintTickets.length === 0}
    <p class="text-dark-text-secondary text-sm py-4">No non-sprint tickets found. Add tickets manually above.</p>
  {:else if filteredAndSortedTickets.length === 0}
    <div class="text-center py-4">
      <p class="text-dark-text-secondary text-sm">No tickets match current filters</p>
      <button
        class="text-xs text-anaconda-green hover:underline mt-2"
        on:click={resetFilters}
      >Reset filters</button>
    </div>
  {:else}
    <div class="space-y-2">
      {#each filteredAndSortedTickets as ticketState}
        {@const ticket = ticketState.ticket}
        {@const hasActiveSession = ticketState.hasActiveSession}
        {@const prs = ticket.pullRequests || []}
        {@const typeIcon = getTypeIcon(ticket.type)}
        {@const isManual = ticketState.isManual}

        <div
          class="card p-3 cursor-pointer transition-all {$selectedNonSprintTicket === ticket.key ? 'border-anaconda-green ring-1 ring-anaconda-green' : ''} hover:border-anaconda-green relative"
          on:click={() => selectTicketForSummary(ticket.key)}
          on:keypress={(e) => e.key === 'Enter' && selectTicketForSummary(ticket.key)}
          role="button"
          tabindex="0"
        >
          {#if isManual}
            <button
              class="absolute top-2 right-2 w-5 h-5 flex items-center justify-center rounded-full bg-red-600 hover:bg-red-700 text-white transition-colors z-10"
              on:click|stopPropagation={() => handleRemoveManual(ticket.key)}
              title="Remove manual ticket"
            >
              <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          {/if}

          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-2 flex-1 min-w-0">
              <span class="w-2 h-2 rounded-full flex-shrink-0 {getStatusColor(ticket.status)}" title={ticket.status}></span>

              <!-- Type icon -->
              <span class="flex-shrink-0" title={ticket.type}>
                {#if typeIcon === 'subtask'}
                  <svg class="w-4 h-4 text-blue-400" viewBox="0 0 16 16" fill="currentColor">
                    <path d="M5.75 1a.75.75 0 00-.75.75v3c0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75v-3a.75.75 0 00-.75-.75h-4.5zm.25 3V2.5h4V4h-4zm-4 6.75a.75.75 0 01.75-.75h4.5a.75.75 0 01.75.75v3a.75.75 0 01-.75.75h-4.5a.75.75 0 01-.75-.75v-3zm1.5.75v1.5h3v-1.5h-3z"/>
                    <path d="M8 6.5a.75.75 0 01.75.75V9h1.5a.75.75 0 010 1.5h-1.5v1.75a.75.75 0 01-1.5 0V10.5H5.75a.75.75 0 010-1.5h1.5V7.25A.75.75 0 018 6.5z"/>
                  </svg>
                {:else if typeIcon === 'story'}
                  <svg class="w-4 h-4 text-green-400" viewBox="0 0 16 16" fill="currentColor">
                    <path d="M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v12.5A1.75 1.75 0 0114.25 16H1.75A1.75 1.75 0 010 14.25V1.75zm1.75-.25a.25.25 0 00-.25.25v12.5c0 .138.112.25.25.25h12.5a.25.25 0 00.25-.25V1.75a.25.25 0 00-.25-.25H1.75z"/>
                  </svg>
                {:else if typeIcon === 'bug'}
                  <svg class="w-4 h-4 text-red-400" viewBox="0 0 16 16" fill="currentColor">
                    <path d="M4.72.22a.75.75 0 011.06 0l1 .999a3.492 3.492 0 012.441 0l.999-1a.75.75 0 111.06 1.061l-.775.776c.616.63.995 1.493.995 2.444v.327c0 .206-.029.41-.084.604l1.96 1.308a.75.75 0 01-.832 1.248l-1.87-1.247a3.471 3.471 0 01-1.062.634l-.004 1.704 1.935 1.29a.75.75 0 01-.832 1.248l-1.103-.735v.97a.75.75 0 01-1.5 0v-.97l-1.103.736a.75.75 0 11-.832-1.248l1.935-1.29-.004-1.705a3.471 3.471 0 01-1.062-.634L2.26 7.966a.75.75 0 01-.832-1.248l1.96-1.308a2.034 2.034 0 01-.084-.604v-.327c0-.951.38-1.814.995-2.444L3.72 1.28a.75.75 0 010-1.06z"/>
                  </svg>
                {:else if typeIcon === 'epic'}
                  <svg class="w-4 h-4 text-purple-400" viewBox="0 0 16 16" fill="currentColor">
                    <path d="M7.998.003a.75.75 0 01.7.476l2.274 5.705 5.726.055a.75.75 0 01.443 1.347l-4.573 3.513 1.668 5.593a.75.75 0 01-1.152.833L8 14.113l-5.084 3.412a.75.75 0 01-1.152-.833l1.668-5.593-4.573-3.513a.75.75 0 01.443-1.347l5.726-.055L7.298.48A.75.75 0 017.998.003z"/>
                  </svg>
                {:else}
                  <!-- Task (checkbox) -->
                  <svg class="w-4 h-4 text-blue-500" viewBox="0 0 16 16" fill="currentColor">
                    <path d="M6.75 0h2.5a.75.75 0 010 1.5h-2.5a.75.75 0 010-1.5zM3.5 3.75a.75.75 0 01.75-.75h7.5a.75.75 0 01.75.75v8.5a.75.75 0 01-.75.75h-7.5a.75.75 0 01-.75-.75v-8.5zm1.5.75v7h6v-7h-6z"/>
                    <path d="M7.47 8.78a.75.75 0 001.06 0l2-2a.75.75 0 00-1.06-1.06L8 7.19l-.47-.47a.75.75 0 00-1.06 1.06l1 1z"/>
                  </svg>
                {/if}
              </span>

              <button
                class="font-mono text-sm text-anaconda-green hover:underline truncate"
                title={getJiraUrl(ticket.key)}
                on:click={(e) => openJiraTicket(e, ticket.key)}
              >
                {ticket.key}
              </button>

              <!-- Refresh button for ticket -->
              <button
                class="p-0.5 rounded hover:bg-dark-border transition-colors flex-shrink-0"
                title="Refresh ticket data"
                on:click|stopPropagation={() => refreshNonSprintTicket(ticket.key)}
              >
                <svg class="w-3 h-3 text-dark-text-secondary hover:text-anaconda-green" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </button>

              {#if isManual}
                <span class="text-xs px-1.5 py-0.5 rounded bg-blue-600 text-white flex-shrink-0" title="Manually added ticket">Manual</span>
              {/if}
            </div>
            <!-- Session controls -->
            <div class="flex items-center gap-1 flex-shrink-0 {isManual ? 'mr-8' : ''}">
              <!-- Abandoned session indicator -->
              {#if abandonedSessions.has(ticket.key)}
                <div
                  class="relative"
                  on:mouseenter={() => hoveringAbandonedIcon = ticket.key}
                  on:mouseleave={() => hoveringAbandonedIcon = null}
                >
                  <button
                    class="text-xs px-1.5 py-0.5 rounded transition-colors bg-yellow-600 hover:bg-yellow-700 text-white relative"
                    on:click|stopPropagation={() => recoverAbandonedSession(ticket.key)}
                    title="Abandoned session - Click to recover"
                    disabled={recoveringSession === ticket.key}
                  >
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <span class="absolute -top-0.5 -right-0.5 w-2 h-2 bg-orange-500 rounded-full border border-dark-bg"></span>
                  </button>

                  <!-- Kill button overlay on hover -->
                  {#if hoveringAbandonedIcon === ticket.key}
                    <button
                      class="absolute top-0 right-0 w-full h-full flex items-center justify-center bg-red-600 hover:bg-red-700 rounded transition-colors"
                      on:click|stopPropagation={() => {
                        if (confirm(`Kill abandoned session for ${ticket.key}?\n\nThis will terminate the tmux session and free memory, but any unsaved work will be lost.`)) {
                          killAbandonedSession(ticket.key);
                        }
                      }}
                      title="Kill session"
                    >
                      <svg class="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  {/if}
                </div>
              {/if}

              <!-- Detach button (blue, only if actively attached) -->
              {#if hasActiveSession}
                <button
                  class="text-xs px-1.5 py-0.5 rounded transition-colors bg-blue-600 hover:bg-blue-700 text-white"
                  on:click|stopPropagation={() => confirmDetachTicket = ticket.key}
                  title="Detach from session (tmux continues)"
                >
                  <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
                  </svg>
                </button>
              {/if}

              <!-- Kill button (red if session, gray if not) -->
              <button
                class="text-xs px-1.5 py-0.5 rounded transition-colors {hasActiveSession || persistentSessions.has(ticket.key) ? 'bg-red-600 hover:bg-red-700 text-white' : 'bg-dark-border text-dark-text-secondary opacity-50 cursor-not-allowed'}"
                on:click|stopPropagation={() => (hasActiveSession || persistentSessions.has(ticket.key)) && showKillDialog(ticket.key)}
                title={hasActiveSession || persistentSessions.has(ticket.key) ? 'Kill session' : 'No active session'}
                disabled={!hasActiveSession && !persistentSessions.has(ticket.key)}
              >
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
          <p class="text-sm mt-1 line-clamp-2 text-dark-text">{ticket.summary}</p>

          <div class="flex items-center gap-2 mt-2 flex-wrap">
            {#if prs.length === 0}
              <span class="text-xs px-2 py-0.5 rounded bg-dark-text-secondary text-white">No PR</span>
            {:else}
              {#each prs as pr}
                <button
                  class="text-xs px-2 py-0.5 rounded cursor-pointer transition-opacity hover:opacity-80 {getPRTagClasses(pr)}"
                  title={pr.url}
                  on:click={(e) => openPR(e, pr.url)}
                >
                  PR #{pr.number}
                </button>
              {/each}
            {/if}
          </div>

          <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
          <div class="mt-3 space-y-2" on:click|stopPropagation>
            <!-- Skills selection with horizontal scroll -->
            <div class="space-y-1">
              {#each enabledSkillsByDirectory as { directory, skills }}
                {#if hasMultipleSkillDirs && directory}
                  <p class="text-xs font-mono text-dark-text-secondary truncate opacity-60 mt-1" title={directory}>{directory}</p>
                {/if}
                <div class="skills-container">
                  <div class="flex gap-1 flex-nowrap">
                    {#each skills as skill}
                      <button
                        class="text-xs px-2 py-0.5 rounded transition-colors whitespace-nowrap flex-shrink-0 {(selectedSkills[ticket.key] || []).includes(skill.name) ? 'bg-anaconda-green text-white' : 'bg-dark-border text-dark-text-secondary hover:bg-dark-text-secondary hover:text-white'}"
                        on:click={() => toggleSkill(ticket.key, skill.name)}
                      >
                        /{skill.name}
                      </button>
                    {/each}
                  </div>
                </div>
              {/each}
            </div>

            <!-- Prompt input -->
            <div class="flex items-center gap-2">
              <input
                type="text"
                class="flex-1 text-xs bg-dark-bg border border-dark-border rounded px-2 py-1 text-dark-text placeholder-dark-text-secondary focus:border-anaconda-green focus:outline-none"
                placeholder="Enter prompt (optional)"
                bind:value={prompts[ticket.key]}
                on:keypress={(e) => e.key === 'Enter' && runCommand(ticket.key, hasActiveSession)}
              />
            </div>

            <!-- Run button and status indicator (right-aligned) -->
            <div class="flex items-center justify-end gap-2">
              <button
                class="btn btn-primary text-xs py-1 px-3"
                on:click={() => runCommand(ticket.key, hasActiveSession)}
                title={selectedSkills[ticket.key]?.length > 0 || prompts[ticket.key]?.trim() ? 'Run skills/prompt' : 'Start terminal with Claude'}
              >
                Run
              </button>
              <TmuxStatusIndicator ticketKey={ticket.key} {hasActiveSession} />
            </div>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>

{#if confirmKillTicket}
  {@const ticketToKill = confirmKillTicket}
  <KillSessionDialog
    ticketKey={ticketToKill}
    terminalBuffer={confirmKillBuffer}
    on:confirm={(e) => handleKillTicket(ticketToKill, e.detail.document)}
    on:cancel={() => { confirmKillTicket = null; confirmKillBuffer = ''; }}
  />
{/if}

{#if confirmDetachTicket}
  {@const ticketToDetach = confirmDetachTicket}
  <ConfirmDialog
    title="Detach from Session"
    message="This will detach from the terminal session for {ticketToDetach}. The tmux session will continue running in the background."
    confirmText="Detach"
    confirmClass="bg-blue-600 hover:bg-blue-700"
    on:confirm={() => handleDetachTicket(ticketToDetach)}
    on:cancel={() => confirmDetachTicket = null}
  />
{/if}

<style>
  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }

  :global(.light) .text-dark-text {
    @apply text-light-text;
  }

  :global(.light) .bg-dark-border {
    @apply bg-light-border;
  }

  :global(.light) .bg-dark-bg {
    @apply bg-light-bg;
  }

  :global(.light) .border-dark-border {
    @apply border-light-border;
  }

  :global(.light) .border-l-dark-border {
    @apply border-l-light-border;
  }

  :global(.light) .hover\:bg-dark-border:hover {
    @apply bg-light-border;
  }

  :global(.light) .placeholder-dark-text-secondary::placeholder {
    @apply text-light-text-secondary;
  }

  :global(.light) .bg-dark-surface {
    @apply bg-light-surface;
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

  /* Skills horizontal scroll container */
  .skills-container {
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
    scrollbar-color: rgba(139, 148, 158, 0.3) transparent;
  }

  .skills-container::-webkit-scrollbar {
    height: 4px;
  }

  .skills-container::-webkit-scrollbar-track {
    background: transparent;
  }

  .skills-container::-webkit-scrollbar-thumb {
    background-color: rgba(139, 148, 158, 0.3);
    border-radius: 2px;
  }

  .skills-container::-webkit-scrollbar-thumb:hover {
    background-color: rgba(139, 148, 158, 0.5);
  }

  :global(.light) .skills-container {
    scrollbar-color: rgba(87, 96, 106, 0.3) transparent;
  }

  :global(.light) .skills-container::-webkit-scrollbar-thumb {
    background-color: rgba(87, 96, 106, 0.3);
  }

  :global(.light) .skills-container::-webkit-scrollbar-thumb:hover {
    background-color: rgba(87, 96, 106, 0.5);
  }
</style>
