<script lang="ts">
  import { onMount } from 'svelte';
  import { adHocSessions, selectedAdHoc, addAdHocSession, removeAdHocSession, updateAdHocSession, renameAdHocSession, type AdHocSession } from '../stores/adHoc';
  import { settings, availableSkills, loadAvailableSkills } from '../stores/settings';
  import { createTerminal, killTerminal, runSkillsWithPrompt, runPrompt, getSocket, detachTerminal, getPersistentSessions } from '../lib/socket';
  import TmuxStatusIndicator from './TmuxStatusIndicator.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import SessionRecovery from './SessionRecovery.svelte';

  let newSessionName: string = '';
  let prompts: Record<string, string> = {};
  let selectedSkills: Record<string, string[]> = {};
  let confirmKillSession: AdHocSession | null = null;
  let confirmDetachSession: AdHocSession | null = null;
  let editingName: string | null = null;
  let editingNameValue: string = '';

  // Per-session management
  let persistentSessions: Set<string> = new Set();

  // Load persistent sessions on mount
  async function loadPersistentSessions() {
    try {
      const sessions = await getPersistentSessions();
      persistentSessions = new Set(sessions.map(s => s.ticketKey));
    } catch (error) {
      console.error('Failed to load persistent sessions:', error);
    }
  }

  function recoverSession(sessionKey: string, userAssignedName?: string) {
    // Use provided name or create a default one
    const name = userAssignedName || `Recovered ${new Date().toLocaleString()}`;

    // Check if already in ad hoc list (from auto-recovery)
    const existingSession = $adHocSessions.find(s => s.sessionKey === sessionKey);
    if (!existingSession) {
      // Add to ad hoc sessions list
      adHocSessions.update(items => [...items, {
        sessionKey,
        name,
        hasActiveSession: false, // Will be updated by socket event
        createdAt: new Date().toISOString()
      }]);
    }

    // Mark as having persistent session
    persistentSessions.add(sessionKey);
    persistentSessions = persistentSessions;

    // Select and reattach
    selectedAdHoc.set(sessionKey);
    createTerminal(sessionKey, undefined, 'adhoc', name);
  }

  // Get known session keys for recovery component
  $: knownSessionKeys = new Set($adHocSessions.map(s => s.sessionKey));

  // Auto-recover ad hoc sessions
  async function autoRecoverAdHocSessions() {
    try {
      const response = await fetch('http://localhost:3001/api/sessions/orphaned/adhoc');
      if (!response.ok) return;

      const orphanedSessions = await response.json();

      let recoveredCount = 0;
      // Add each orphaned ad hoc session to list
      for (const session of orphanedSessions) {
        const sessionKey = session.ticketKey;
        const name = session.userAssignedName || `Recovered ${new Date(session.createdAt || Date.now()).toLocaleString()}`;

        // Check if already in ad hoc list
        if ($adHocSessions.some(s => s.sessionKey === sessionKey)) {
          // Already in list, just mark as having persistent session
          persistentSessions.add(sessionKey);
          continue;
        }

        // Add to ad hoc sessions
        adHocSessions.update(items => [...items, {
          sessionKey,
          name,
          hasActiveSession: false, // Not actively attached, but exists
          createdAt: session.createdAt || new Date().toISOString()
        }]);

        // Mark as having persistent session so clicking works
        persistentSessions.add(sessionKey);
        recoveredCount++;
      }

      persistentSessions = persistentSessions;

      if (recoveredCount > 0) {
        console.log(`[AdHoc] Auto-recovered ${recoveredCount} ad hoc sessions`);
      }
    } catch (error) {
      console.error('Failed to auto-recover ad hoc sessions:', error);
    }
  }

  function createNewSession() {
    const name = newSessionName.trim() || new Date().toLocaleString();

    const sessionKey = addAdHocSession(name);
    selectedAdHoc.set(sessionKey);
    // Don't auto-launch terminal - just select the session
    // User clicks Run to start terminal

    // Clear input
    newSessionName = '';
  }

  function selectSession(session: AdHocSession) {
    selectedAdHoc.set(session.sessionKey);

    // If session exists in tmux (either actively attached or persistent), reattach
    if (session.hasActiveSession || persistentSessions.has(session.sessionKey)) {
      createTerminal(session.sessionKey, undefined, 'adhoc', session.name);
    }
  }

  function handleKillSession(session: AdHocSession) {
    killTerminal(session.sessionKey);
    removeAdHocSession(session.sessionKey);
    confirmKillSession = null;

    // Clear selection if this was selected
    if ($selectedAdHoc === session.sessionKey) {
      selectedAdHoc.set(null);
    }
  }

  function handleDetachSession(session: AdHocSession) {
    detachTerminal(session.sessionKey);
    confirmDetachSession = null;
  }

  function runCommandForSession(session: AdHocSession) {
    const sessionKey = session.sessionKey;
    const prompt = prompts[sessionKey] || '';
    const skills = selectedSkills[sessionKey] || [];

    selectedAdHoc.set(sessionKey);

    if (!session.hasActiveSession) {
      // Start new session
      if (skills.length > 0 || prompt.trim()) {
        createTerminal(sessionKey, undefined, 'adhoc', session.name);
        setTimeout(() => {
          if (skills.length > 0) {
            runSkillsWithPrompt(sessionKey, skills, prompt, true);
          } else {
            runPrompt(sessionKey, prompt, true);
          }
        }, 500);
      } else {
        // Just start Claude
        createTerminal(sessionKey, undefined, 'adhoc', session.name);
      }
    } else {
      // Existing session - run commands
      if (skills.length > 0 || prompt.trim()) {
        if (skills.length > 0) {
          runSkillsWithPrompt(sessionKey, skills, prompt, false);
        } else {
          runPrompt(sessionKey, prompt, false);
        }
      } else {
        // Just reattach
        createTerminal(sessionKey, undefined, 'adhoc', session.name);
      }
    }

    // Clear inputs
    prompts[sessionKey] = '';
    selectedSkills[sessionKey] = [];
    prompts = { ...prompts };
    selectedSkills = { ...selectedSkills };
  }

  function toggleSkill(sessionKey: string, skillName: string) {
    if (!selectedSkills[sessionKey]) {
      selectedSkills[sessionKey] = [];
    }

    const skills = selectedSkills[sessionKey];
    const index = skills.indexOf(skillName);

    if (index > -1) {
      selectedSkills[sessionKey] = skills.filter(s => s !== skillName);
    } else {
      selectedSkills[sessionKey] = [...skills, skillName];
    }

    selectedSkills = { ...selectedSkills };
  }

  function startEditingName(session: AdHocSession) {
    editingName = session.sessionKey;
    editingNameValue = session.name;
  }

  function saveEditedName(sessionKey: string) {
    if (editingNameValue.trim()) {
      renameAdHocSession(sessionKey, editingNameValue.trim());
    }
    editingName = null;
  }

  function cancelEditingName() {
    editingName = null;
  }

  // Group skills by directory if multiple directories
  $: skillsByDirectory = $availableSkills.reduce((acc, skill) => {
    if (!acc[skill.directory]) {
      acc[skill.directory] = [];
    }
    acc[skill.directory].push(skill);
    return acc;
  }, {} as Record<string, typeof $availableSkills>);

  $: hasMultipleSkillDirs = Object.keys(skillsByDirectory).length > 1;

  onMount(async () => {
    loadAvailableSkills();
    loadPersistentSessions();

    // Auto-recover ad hoc sessions
    await autoRecoverAdHocSessions();

    const socket = getSocket();

    socket.on('terminal:created', ({ ticketKey }) => {
      $adHocSessions.forEach(session => {
        if (session.sessionKey === ticketKey) {
          updateAdHocSession(session.sessionKey, true);
        }
      });
    });

    socket.on('terminal:exit', ({ ticketKey }) => {
      $adHocSessions.forEach(session => {
        if (session.sessionKey === ticketKey) {
          updateAdHocSession(session.sessionKey, false);
        }
      });
    });

    socket.on('terminal:killed', ({ ticketKey }) => {
      $adHocSessions.forEach(session => {
        if (session.sessionKey === ticketKey) {
          updateAdHocSession(session.sessionKey, false);
        }
      });
    });

    socket.on('terminal:sessionsChanged', () => {
      loadPersistentSessions();
    });
  });
</script>

<div class="p-4">
  <h2 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary mb-2">Ad Hoc Analysis</h2>

  <!-- Session Recovery -->
  <SessionRecovery
    currentView="adhoc"
    knownSessions={knownSessionKeys}
    onRecover={(sessionKey, userAssignedName) => recoverSession(sessionKey, userAssignedName)}
  />

  <!-- New Session Input -->
  <div class="card p-4 mb-4">
    <label class="block text-sm font-medium text-dark-text mb-2">
      New Session
    </label>
    <div class="flex gap-2">
      <input
        type="text"
        class="flex-1 text-sm bg-dark-bg border border-dark-border rounded px-3 py-2 text-dark-text placeholder-dark-text-secondary focus:border-anaconda-green focus:outline-none"
        placeholder="Session name (optional)"
        bind:value={newSessionName}
        on:keypress={(e) => e.key === 'Enter' && createNewSession()}
      />
      <button
        class="btn btn-primary text-sm py-2 px-4"
        on:click={createNewSession}
      >
        <svg class="w-4 h-4 inline-block mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
        </svg>
        Create
      </button>
    </div>
  </div>

  <!-- Session List -->
  {#if $adHocSessions.length === 0}
    <p class="text-dark-text-secondary text-sm py-4">No sessions. Create one to get started.</p>
  {:else}
    <div class="space-y-2">
      {#each $adHocSessions as session}
        {@const sessionKey = session.sessionKey}
        {@const isSelected = $selectedAdHoc === sessionKey}

        <div
          class="card p-3 cursor-pointer transition-all {isSelected ? 'border-anaconda-green ring-1 ring-anaconda-green' : ''} hover:border-anaconda-green"
          on:click={() => selectSession(session)}
          on:keypress={(e) => e.key === 'Enter' && selectSession(session)}
          role="button"
          tabindex="0"
        >
          <div class="flex items-start justify-between gap-2 mb-2">
            <div class="flex-1 min-w-0">
              {#if editingName === sessionKey}
                <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                <div class="flex gap-2" on:click|stopPropagation>
                  <input
                    type="text"
                    class="flex-1 text-sm bg-dark-bg border border-anaconda-green rounded px-2 py-1"
                    bind:value={editingNameValue}
                    on:keypress={(e) => e.key === 'Enter' && saveEditedName(sessionKey)}
                    on:blur={() => saveEditedName(sessionKey)}
                    autofocus
                  />
                  <button
                    class="text-xs px-2 py-1 rounded bg-anaconda-green hover:bg-anaconda-green-dark text-white"
                    on:click={() => saveEditedName(sessionKey)}
                  >
                    Save
                  </button>
                  <button
                    class="text-xs px-2 py-1 rounded bg-gray-600 hover:bg-gray-700 text-white"
                    on:click={cancelEditingName}
                  >
                    Cancel
                  </button>
                </div>
              {:else}
                <div class="flex items-center gap-2">
                  <span class="font-medium text-sm text-dark-text">{session.name}</span>
                  <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                  <button
                    class="text-dark-text-secondary hover:text-anaconda-green transition-colors"
                    on:click|stopPropagation={() => startEditingName(session)}
                    title="Rename session"
                  >
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  </button>
                </div>
                <p class="text-xs text-dark-text-secondary mt-1">
                  Created {new Date(session.createdAt).toLocaleString()}
                </p>
              {/if}
            </div>

            <!-- Session controls -->
            <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
            <div class="flex gap-1" on:click|stopPropagation>
              {#if session.hasActiveSession}
                <button
                  class="text-xs px-1.5 py-0.5 rounded transition-colors bg-blue-600 hover:bg-blue-700 text-white"
                  on:click={() => confirmDetachSession = session}
                  title="Detach from session"
                >
                  <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
                  </svg>
                </button>
              {/if}
              <button
                class="text-xs px-1.5 py-0.5 rounded transition-colors bg-red-600 hover:bg-red-700 text-white"
                on:click={() => confirmKillSession = session}
                title="Kill session"
              >
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
          <div class="mt-2 space-y-2" on:click|stopPropagation>
            <!-- Skills panel -->
            {#if $settings.skills?.enabledSkills && $settings.skills.enabledSkills.length > 0}
              <div class="skills-container">
                <div class="flex gap-1 flex-nowrap">
                  {#if hasMultipleSkillDirs}
                    {#each Object.entries(skillsByDirectory) as [directory, skills]}
                      <div class="text-xs font-mono opacity-60 px-1 whitespace-nowrap">{directory}:</div>
                      {#each skills.filter(s => $settings.skills.enabledSkills.includes(s.name)) as skill}
                        <button
                          class="whitespace-nowrap flex-shrink-0 text-xs px-2 py-0.5 rounded transition-colors {selectedSkills[sessionKey]?.includes(skill.name) ? 'bg-anaconda-green text-white' : 'bg-dark-border text-dark-text hover:bg-anaconda-green hover:text-white'}"
                          on:click={() => toggleSkill(sessionKey, skill.name)}
                        >
                          /{skill.name}
                        </button>
                      {/each}
                    {/each}
                  {:else}
                    {#each $availableSkills.filter(s => $settings.skills.enabledSkills.includes(s.name)) as skill}
                      <button
                        class="whitespace-nowrap flex-shrink-0 text-xs px-2 py-0.5 rounded transition-colors {selectedSkills[sessionKey]?.includes(skill.name) ? 'bg-anaconda-green text-white' : 'bg-dark-border text-dark-text hover:bg-anaconda-green hover:text-white'}"
                        on:click={() => toggleSkill(sessionKey, skill.name)}
                      >
                        /{skill.name}
                      </button>
                    {/each}
                  {/if}
                </div>
              </div>
            {/if}

            <!-- Prompt input -->
            <div class="flex items-center gap-2">
              <input
                type="text"
                class="flex-1 text-xs bg-dark-bg border border-dark-border rounded px-2 py-1 text-dark-text placeholder-dark-text-secondary focus:border-anaconda-green focus:outline-none"
                placeholder="Enter prompt (optional)"
                bind:value={prompts[sessionKey]}
                on:keypress={(e) => e.key === 'Enter' && runCommandForSession(session)}
              />
            </div>

            <!-- Run button and status indicator -->
            <div class="flex items-center justify-end gap-2">
              <button
                class="btn btn-primary text-xs py-1 px-3"
                on:click={() => runCommandForSession(session)}
                title={prompts[sessionKey]?.trim() || selectedSkills[sessionKey]?.length > 0 ? 'Run commands' : 'Open terminal'}
              >
                Run
              </button>
              <TmuxStatusIndicator ticketKey={sessionKey} hasActiveSession={session.hasActiveSession} />
            </div>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>

{#if confirmKillSession}
  <ConfirmDialog
    title="Kill Session"
    message="This will terminate the terminal session for '{confirmKillSession.name}'. Any unsaved work will be lost."
    confirmText="Kill"
    confirmClass="bg-red-600 hover:bg-red-700"
    on:confirm={() => confirmKillSession && handleKillSession(confirmKillSession)}
    on:cancel={() => confirmKillSession = null}
  />
{/if}

{#if confirmDetachSession}
  <ConfirmDialog
    title="Detach Session"
    message="This will detach from the terminal session for '{confirmDetachSession.name}'. The session will continue running in the background."
    confirmText="Detach"
    confirmClass="bg-blue-600 hover:bg-blue-700"
    on:confirm={() => confirmDetachSession && handleDetachSession(confirmDetachSession)}
    on:cancel={() => confirmDetachSession = null}
  />
{/if}

<style>
  .skills-container {
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
    scrollbar-color: rgba(139, 148, 158, 0.3) transparent;
  }

  .skills-container::-webkit-scrollbar {
    height: 4px;
  }

  .skills-container::-webkit-scrollbar-thumb {
    background-color: rgba(139, 148, 158, 0.3);
    border-radius: 2px;
  }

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

  :global(.light) .placeholder-dark-text-secondary::placeholder {
    @apply text-light-text-secondary;
  }
</style>
