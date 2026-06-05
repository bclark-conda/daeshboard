<script lang="ts">
  import { createEventDispatcher, onMount } from 'svelte';
  import { settings, saveSettings, availableSkills, loadAvailableSkills, validateDirectories, createDirectory, BEDROCK_MODELS, type Settings, type BedrockModelKey } from '../stores/settings';
  import UserConfig from './UserConfig.svelte';

  const dispatch = createEventDispatcher();

  let localSettings: Settings = JSON.parse(JSON.stringify($settings));
  let terminalDirValid = true;
  let docDirValid = true;
  let omniDirValid = true;
  let isValidating = false;
  let isBrowsing = false;
  let isBrowsingSkillDir = false;

  // Get username for default skill directory
  const username = typeof window !== 'undefined' ? (window as any).__username || 'user' : 'user';

  onMount(() => {
    loadAvailableSkills();
    // Ensure jira property exists
    if (!localSettings.jira) {
      localSettings.jira = {
        projects: [
          {
            projectKey: 'BUSI',
            boardId: '424',
            enabled: true,
            pastSprintsCount: 0,
            futureSprintsCount: 5
          },
          {
            projectKey: 'DATA',
            boardId: '394',
            enabled: true,
            pastSprintsCount: 0,
            futureSprintsCount: 0
          }
        ]
      };
    }
    // Ensure skills property exists
    if (!localSettings.skills) {
      localSettings.skills = { enabledSkills: [], skillDirectories: [] };
    }
    // Ensure skillDirectories exists
    if (!localSettings.skills.skillDirectories || localSettings.skills.skillDirectories.length === 0) {
      localSettings.skills.skillDirectories = [`~/.claude/skills`];
    }
    // Ensure directories property exists
    if (!localSettings.directories) {
      localSettings.directories = { terminalDefault: '', documentationDefault: '', omniWorkingDirectory: '' };
    }
    if (!localSettings.directories.omniWorkingDirectory) {
      localSettings.directories.omniWorkingDirectory = '';
    }
    // Ensure killSession property exists
    if (!localSettings.killSession) {
      localSettings.killSession = { documentationBehavior: 'always_ask' };
    }
    // Ensure autoRefresh property exists
    if (!localSettings.autoRefresh) {
      localSettings.autoRefresh = {
        refreshAll: false,
        refreshAllIntervalMinutes: 10,
        documentation: false,
        documentationIntervalMinutes: 3,
        summary: false,
        summaryIntervalMinutes: 5,
        costs: false,
        costsIntervalMinutes: 10
      };
    }
    // Ensure models property exists
    if (!localSettings.models) {
      localSettings.models = {
        terminal: 'opus-4.8',  // Default to latest Opus
        summary: 'haiku-4.5'
      };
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

  async function handleCreateDir(type: 'terminal' | 'doc' | 'omni') {
    let path = '';
    if (type === 'terminal') path = localSettings.directories.terminalDefault;
    else if (type === 'doc') path = localSettings.directories.documentationDefault;
    else if (type === 'omni') path = localSettings.directories.omniWorkingDirectory;

    if (!path) return;

    const success = await createDirectory(path);
    if (success) {
      if (type === 'terminal') terminalDirValid = true;
      else if (type === 'doc') docDirValid = true;
      else if (type === 'omni') omniDirValid = true;
    }
  }

  async function handleDirBlur(type: 'terminal' | 'doc' | 'omni') {
    let path = '';
    if (type === 'terminal') path = localSettings.directories.terminalDefault;
    else if (type === 'doc') path = localSettings.directories.documentationDefault;
    else if (type === 'omni') path = localSettings.directories.omniWorkingDirectory;

    if (path) {
      const valid = await validatePath(path);
      if (type === 'terminal') terminalDirValid = valid;
      else if (type === 'doc') docDirValid = valid;
      else if (type === 'omni') omniDirValid = valid;
    } else {
      // Empty path is valid (optional for omni)
      if (type === 'terminal') terminalDirValid = true;
      else if (type === 'doc') docDirValid = true;
      else if (type === 'omni') omniDirValid = true;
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
          localSettings.directories.terminalDefault = data.path;
          terminalDirValid = true;
        } else if (type === 'doc') {
          localSettings.directories.documentationDefault = data.path;
          docDirValid = true;
        } else if (type === 'omni') {
          localSettings.directories.omniWorkingDirectory = data.path;
          omniDirValid = true;
        }
        localSettings = { ...localSettings };
      }
    } catch (error) {
      console.error('Browse failed:', error);
    }
    isBrowsing = false;
  }

  async function handleSave() {
    isValidating = true;

    // Validate directories if they're set
    if (localSettings.directories?.terminalDefault) {
      terminalDirValid = await validatePath(localSettings.directories.terminalDefault);
      if (!terminalDirValid) {
        isValidating = false;
        return;
      }
    }

    if (localSettings.directories?.documentationDefault) {
      docDirValid = await validatePath(localSettings.directories.documentationDefault);
      if (!docDirValid) {
        isValidating = false;
        return;
      }
    }

    await saveSettings(localSettings);
    await validateDirectories();
    isValidating = false;
    dispatch('close');
  }

  function handleCancel() {
    dispatch('close');
  }

  function handleBackdropClick(event: MouseEvent) {
    if (event.target === event.currentTarget) {
      dispatch('close');
    }
  }

  function toggleSkill(skillName: string) {
    if (!localSettings.skills) {
      localSettings.skills = { enabledSkills: [], skillDirectories: [] };
    }
    const enabled = localSettings.skills.enabledSkills;
    if (enabled.includes(skillName)) {
      localSettings.skills.enabledSkills = enabled.filter(s => s !== skillName);
    } else {
      localSettings.skills.enabledSkills = [...enabled, skillName];
    }
    // Trigger reactivity
    localSettings = { ...localSettings };
  }

  function selectAllSkills() {
    localSettings.skills = {
      ...localSettings.skills,
      enabledSkills: $availableSkills.map(s => s.name)
    };
    localSettings = { ...localSettings };
  }

  function unselectAllSkills() {
    localSettings.skills = {
      ...localSettings.skills,
      enabledSkills: []
    };
    localSettings = { ...localSettings };
  }

  async function browseSkillDirectory() {
    isBrowsingSkillDir = true;
    try {
      const res = await fetch('/api/directories/browse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await res.json();
      if (data.success && data.path) {
        // Add the new directory if not already in the list
        if (!localSettings.skills.skillDirectories.includes(data.path)) {
          localSettings.skills.skillDirectories = [...localSettings.skills.skillDirectories, data.path];
          localSettings = { ...localSettings };
          // Reload skills to pick up new directory
          await saveSettings(localSettings);
          await loadAvailableSkills();
        }
      }
    } catch (error) {
      console.error('Browse failed:', error);
    }
    isBrowsingSkillDir = false;
  }

  async function removeSkillDirectory(index: number) {
    localSettings.skills.skillDirectories = localSettings.skills.skillDirectories.filter((_, i) => i !== index);
    localSettings = { ...localSettings };
    // Save and reload skills
    await saveSettings(localSettings);
    await loadAvailableSkills();
  }

  $: enabledSkillsSet = new Set(localSettings.skills?.enabledSkills || []);

  // Group skills by directory for display
  $: skillsByDirectory = (() => {
    const grouped = new Map<string, typeof $availableSkills>();
    for (const skill of $availableSkills) {
      const dir = skill.directory || 'Unknown';
      if (!grouped.has(dir)) {
        grouped.set(dir, []);
      }
      grouped.get(dir)!.push(skill);
    }
    return Array.from(grouped.entries()).map(([directory, skills]) => ({ directory, skills }));
  })();
</script>

<!-- svelte-ignore a11y-no-noninteractive-element-interactions -->
<div
  class="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
  on:click={handleBackdropClick}
  on:keypress={(e) => e.key === 'Escape' && dispatch('close')}
  role="dialog"
  aria-modal="true"
  tabindex="-1"
>
  <div class="card w-full max-w-md mx-4 p-6 bg-dark-surface max-h-[90vh] overflow-y-auto">
    <div class="flex items-center justify-between mb-6">
      <h2 class="text-xl font-semibold">Settings</h2>
      <button
        class="p-1 rounded hover:bg-dark-border transition-colors"
        on:click={handleCancel}
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>

    <div class="space-y-6">
      <!-- User Configuration Section -->
      <section>
        <h3 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary mb-3">Ticket Display Filter</h3>
        <div class="card p-4">
          <p class="text-sm text-dark-text-secondary mb-3">
            Configure which user's tickets to display in sprint and non-sprint views. This filters the tickets shown but does not affect authentication (authentication is handled separately via browser/Okta for Jira CLI, GitHub CLI, etc.).
          </p>
          <UserConfig />
        </div>
      </section>

      <!-- Divider -->
      <div class="border-t border-dark-border"></div>

      <section>
        <h3 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary mb-3">Appearance</h3>
        <div class="card p-4">
          <label class="flex items-center justify-between">
            <span class="text-sm">Theme</span>
            <select
              class="bg-dark-bg border border-dark-border rounded px-3 py-1.5 text-sm settings-select"
              bind:value={localSettings.appearance.theme}
            >
              <option value="system">System Default</option>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </label>
        </div>
      </section>

      <section>
        <h3 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary mb-3">Claude Models</h3>
        <div class="card p-4 space-y-4">
          <div>
            <label class="flex items-center justify-between">
              <div>
                <span class="text-sm">Terminal Sessions</span>
                <p class="text-xs text-dark-text-secondary">Model used when launching Claude Code</p>
              </div>
              <select
                class="bg-dark-bg border border-dark-border rounded px-3 py-1.5 text-sm settings-select"
                bind:value={localSettings.models.terminal}
              >
                {#each Object.entries(BEDROCK_MODELS) as [key, model]}
                  <option value={key}>{model.label}</option>
                {/each}
              </select>
            </label>
          </div>
          <div>
            <label class="flex items-center justify-between">
              <div>
                <span class="text-sm">Summary Generation</span>
                <p class="text-xs text-dark-text-secondary">Model used for ticket summaries (Haiku recommended for cost)</p>
              </div>
              <select
                class="bg-dark-bg border border-dark-border rounded px-3 py-1.5 text-sm settings-select"
                bind:value={localSettings.models.summary}
              >
                {#each Object.entries(BEDROCK_MODELS) as [key, model]}
                  <option value={key}>{model.label}</option>
                {/each}
              </select>
            </label>
          </div>
        </div>
      </section>

      <section>
        <h3 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary mb-3">Jira Projects</h3>
        <div class="card p-4 space-y-3">
          <p class="text-xs text-dark-text-secondary mb-2">Configure which Jira projects and sprints to display</p>

          {#each localSettings.jira.projects as project, index}
            <div class="border border-dark-border rounded p-3 space-y-3">
              <div class="flex items-center justify-between">
                <div class="flex items-center gap-2">
                  <input
                    type="checkbox"
                    class="w-4 h-4 text-anaconda-green"
                    bind:checked={project.enabled}
                  />
                  <label class="text-sm font-medium">{project.projectKey}</label>
                </div>
                <button
                  class="text-xs px-2 py-1 rounded bg-red-600 hover:bg-red-700 text-white"
                  on:click={() => {
                    localSettings.jira.projects = localSettings.jira.projects.filter((_, i) => i !== index);
                  }}
                  title="Remove project"
                >
                  Remove
                </button>
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="text-xs font-medium block mb-1">Project Key</label>
                  <input
                    type="text"
                    class="w-full bg-dark-bg border border-dark-border rounded px-2 py-1 text-sm"
                    placeholder="BUSI"
                    bind:value={project.projectKey}
                  />
                </div>
                <div>
                  <label class="text-xs font-medium block mb-1">Board ID</label>
                  <input
                    type="text"
                    class="w-full bg-dark-bg border border-dark-border rounded px-2 py-1 text-sm"
                    placeholder="424"
                    bind:value={project.boardId}
                  />
                </div>
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="text-xs font-medium block mb-1">Past Sprints</label>
                  <select
                    class="w-full bg-dark-bg border border-dark-border rounded px-2 py-1 text-sm"
                    bind:value={project.pastSprintsCount}
                  >
                    <option value={0}>None</option>
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={-1}>All</option>
                  </select>
                </div>
                <div>
                  <label class="text-xs font-medium block mb-1">Future Sprints</label>
                  <select
                    class="w-full bg-dark-bg border border-dark-border rounded px-2 py-1 text-sm"
                    bind:value={project.futureSprintsCount}
                  >
                    <option value={0}>None</option>
                    <option value={1}>1</option>
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={-1}>All</option>
                  </select>
                </div>
              </div>
            </div>
          {/each}

          <button
            class="btn btn-secondary text-sm w-full"
            on:click={() => {
              localSettings.jira.projects = [...localSettings.jira.projects, {
                projectKey: '',
                boardId: '',
                enabled: true,
                pastSprintsCount: 0,
                futureSprintsCount: 5
              }];
            }}
          >
            + Add Project
          </button>
        </div>
      </section>

      <section>
        <h3 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary mb-3">Directories</h3>
        <div class="card p-4 space-y-4">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <label class="text-sm font-medium">Default Terminal Directory</label>
              {#if localSettings.directories?.terminalDefault && !terminalDirValid}
                <svg class="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                  <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
                </svg>
              {/if}
            </div>
            <p class="text-xs text-dark-text-secondary mb-2">Where new terminal sessions start</p>
            <div class="flex gap-2">
              <input
                type="text"
                class="flex-1 bg-dark-bg border rounded px-3 py-1.5 text-sm {localSettings.directories?.terminalDefault && !terminalDirValid ? 'border-red-500' : 'border-dark-border'}"
                placeholder="/Users/username/Github/data-build"
                bind:value={localSettings.directories.terminalDefault}
                on:blur={() => handleDirBlur('terminal')}
              />
              <button
                class="btn btn-secondary text-sm px-3"
                on:click={() => browseDirectory('terminal')}
                disabled={isBrowsing}
              >
                Browse
              </button>
            </div>
            {#if localSettings.directories?.terminalDefault && !terminalDirValid}
              <div class="flex items-center gap-2 mt-1">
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
          <div>
            <div class="flex items-center gap-2 mb-1">
              <label class="text-sm font-medium">Default Documentation Directory</label>
              {#if localSettings.directories?.documentationDefault && !docDirValid}
                <svg class="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                  <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
                </svg>
              {/if}
            </div>
            <p class="text-xs text-dark-text-secondary mb-2">Where conversation documentation is saved</p>
            <div class="flex gap-2">
              <input
                type="text"
                class="flex-1 bg-dark-bg border rounded px-3 py-1.5 text-sm {localSettings.directories?.documentationDefault && !docDirValid ? 'border-red-500' : 'border-dark-border'}"
                placeholder="/Users/username/Documents/daeshboard_md_files"
                bind:value={localSettings.directories.documentationDefault}
                on:blur={() => handleDirBlur('doc')}
              />
              <button
                class="btn btn-secondary text-sm px-3"
                on:click={() => browseDirectory('doc')}
                disabled={isBrowsing}
              >
                Browse
              </button>
            </div>
            {#if localSettings.directories?.documentationDefault && !docDirValid}
              <div class="flex items-center gap-2 mt-1">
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
          <div>
            <div class="flex items-center gap-2 mb-1">
              <label class="text-sm font-medium">Omni Working Directory</label>
              <span class="text-xs text-dark-text-secondary">(optional)</span>
              {#if localSettings.directories?.omniWorkingDirectory && !omniDirValid}
                <svg class="w-4 h-4 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                  <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
                </svg>
              {/if}
            </div>
            <p class="text-xs text-dark-text-secondary mb-2">Where Omni worktrees are stored (for auto-detection)</p>
            <div class="flex gap-2">
              <input
                type="text"
                class="flex-1 bg-dark-bg border rounded px-3 py-1.5 text-sm {localSettings.directories?.omniWorkingDirectory && !omniDirValid ? 'border-red-500' : 'border-dark-border'}"
                placeholder="/Users/username/Github"
                bind:value={localSettings.directories.omniWorkingDirectory}
                on:blur={() => handleDirBlur('omni')}
              />
              <button
                class="btn btn-secondary text-sm px-3"
                on:click={() => browseDirectory('omni')}
                disabled={isBrowsing}
              >
                Browse
              </button>
            </div>
            {#if localSettings.directories?.omniWorkingDirectory && !omniDirValid}
              <div class="flex items-center gap-2 mt-1">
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
        </div>
      </section>

      <section>
        <h3 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary mb-3">Skills</h3>
        <div class="card p-4 space-y-4">
          <!-- Skill Directories -->
          <div>
            <div class="flex items-center justify-between mb-2">
              <label class="text-sm font-medium">Skill Directories</label>
              <button
                class="text-xs px-2 py-1 rounded bg-anaconda-green text-white hover:bg-anaconda-green-dark transition-colors flex items-center gap-1"
                on:click={browseSkillDirectory}
                disabled={isBrowsingSkillDir}
              >
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                </svg>
                Add Directory
              </button>
            </div>
            <p class="text-xs text-dark-text-secondary mb-2">Directories to search for skills</p>
            <div class="space-y-2">
              {#each localSettings.skills?.skillDirectories || [] as dir, index}
                <div class="flex items-center gap-2 p-2 rounded bg-dark-bg border border-dark-border">
                  <span class="flex-1 text-xs font-mono truncate" title={dir}>{dir}</span>
                  <button
                    class="p-1 rounded hover:bg-red-600/20 text-dark-text-secondary hover:text-red-500 transition-colors"
                    on:click={() => removeSkillDirectory(index)}
                    title="Remove directory"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              {/each}
              {#if !localSettings.skills?.skillDirectories || localSettings.skills.skillDirectories.length === 0}
                <p class="text-xs text-dark-text-secondary italic p-2">No skill directories configured</p>
              {/if}
            </div>
          </div>

          <hr class="border-dark-border" />

          <!-- Enabled Skills -->
          <div>
            <div class="flex items-center justify-between mb-2">
              <label class="text-sm font-medium">Enabled Skills</label>
              <div class="flex gap-2">
                <button
                  class="text-xs px-2 py-1 rounded bg-dark-border text-dark-text-secondary hover:bg-anaconda-green hover:text-white transition-colors"
                  on:click={selectAllSkills}
                >
                  Select All
                </button>
                <button
                  class="text-xs px-2 py-1 rounded bg-dark-border text-dark-text-secondary hover:bg-dark-text-secondary hover:text-white transition-colors"
                  on:click={unselectAllSkills}
                >
                  Unselect All
                </button>
              </div>
            </div>
            <p class="text-xs text-dark-text-secondary mb-2">Select which skills appear in the Run dropdown</p>
            {#each skillsByDirectory as { directory, skills }}
              <div class="mb-3">
                <p class="text-xs font-mono text-dark-text-secondary mb-1.5 truncate opacity-70" title={directory}>{directory}</p>
                <div class="flex flex-wrap gap-2">
                  {#each skills as skill}
                    <button
                      class="text-xs px-3 py-1.5 rounded transition-colors {enabledSkillsSet.has(skill.name) ? 'bg-anaconda-green text-white' : 'bg-dark-border text-dark-text-secondary hover:bg-dark-text-secondary hover:text-white'}"
                      on:click={() => toggleSkill(skill.name)}
                    >
                      /{skill.name}
                    </button>
                  {/each}
                </div>
              </div>
            {/each}
            {#if $availableSkills.length === 0}
              <p class="text-xs text-dark-text-secondary italic">No skills found in configured directories</p>
            {/if}
          </div>
        </div>
      </section>

      <section>
        <h3 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary mb-3">Kill Session</h3>
        <div class="card p-4">
          <label class="flex items-center justify-between">
            <div>
              <span class="text-sm">Documentation on Kill</span>
              <p class="text-xs text-dark-text-secondary mt-1">What to do when killing a terminal session</p>
            </div>
            <select
              class="bg-dark-bg border border-dark-border rounded px-3 py-1.5 text-sm"
              bind:value={localSettings.killSession.documentationBehavior}
            >
              <option value="never">Never Document</option>
              <option value="always_ask">Always Ask</option>
              <option value="auto_document">Auto Document</option>
            </select>
          </label>
        </div>
      </section>

      <section>
        <h3 class="text-sm font-semibold uppercase tracking-wider text-dark-text-secondary mb-3">Auto-refresh</h3>
        <div class="card p-4">
          <p class="text-xs text-dark-text-secondary mb-4">Automatically refresh data at set intervals. Uses Claude API credits when enabled.</p>

          <div class="space-y-3">
            <!-- Refresh All -->
            <div class="flex items-center justify-between py-2 border-b border-dark-border">
              <div class="flex-1 mr-4">
                <span class="text-sm font-medium">Refresh All</span>
                <p class="text-xs text-dark-text-secondary">Sprints, tickets, PRs, summaries, and costs</p>
              </div>
              <div class="flex items-center gap-3">
                <input
                  type="number"
                  min="1"
                  max="60"
                  class="w-16 bg-dark-bg border border-dark-border rounded px-2 py-1 text-sm text-center disabled:opacity-50 disabled:cursor-not-allowed"
                  bind:value={localSettings.autoRefresh.refreshAllIntervalMinutes}
                  disabled={!localSettings.autoRefresh.refreshAll}
                />
                <span class="text-xs text-dark-text-secondary w-8">min</span>
                <button
                  class="relative w-10 h-5 rounded-full transition-colors {localSettings.autoRefresh.refreshAll ? 'bg-anaconda-green' : 'bg-dark-border'}"
                  on:click={() => { localSettings.autoRefresh.refreshAll = !localSettings.autoRefresh.refreshAll; localSettings = { ...localSettings }; }}
                >
                  <span class="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform {localSettings.autoRefresh.refreshAll ? 'left-5' : 'left-0.5'}"></span>
                </button>
              </div>
            </div>

            <!-- Documentation -->
            <div class="flex items-center justify-between py-2 border-b border-dark-border">
              <div class="flex-1 mr-4">
                <span class="text-sm font-medium">Documentation</span>
                <p class="text-xs text-dark-text-secondary">Auto-save session notes</p>
              </div>
              <div class="flex items-center gap-3">
                <input
                  type="number"
                  min="1"
                  max="30"
                  class="w-16 bg-dark-bg border border-dark-border rounded px-2 py-1 text-sm text-center disabled:opacity-50 disabled:cursor-not-allowed"
                  bind:value={localSettings.autoRefresh.documentationIntervalMinutes}
                  disabled={!localSettings.autoRefresh.documentation}
                />
                <span class="text-xs text-dark-text-secondary w-8">min</span>
                <button
                  class="relative w-10 h-5 rounded-full transition-colors {localSettings.autoRefresh.documentation ? 'bg-anaconda-green' : 'bg-dark-border'}"
                  on:click={() => { localSettings.autoRefresh.documentation = !localSettings.autoRefresh.documentation; localSettings = { ...localSettings }; }}
                >
                  <span class="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform {localSettings.autoRefresh.documentation ? 'left-5' : 'left-0.5'}"></span>
                </button>
              </div>
            </div>

            <!-- Summary -->
            <div class="flex items-center justify-between py-2 border-b border-dark-border">
              <div class="flex-1 mr-4">
                <span class="text-sm font-medium">Summary Panel</span>
                <p class="text-xs text-dark-text-secondary">AI-generated ticket summaries</p>
              </div>
              <div class="flex items-center gap-3">
                <input
                  type="number"
                  min="1"
                  max="30"
                  class="w-16 bg-dark-bg border border-dark-border rounded px-2 py-1 text-sm text-center disabled:opacity-50 disabled:cursor-not-allowed"
                  bind:value={localSettings.autoRefresh.summaryIntervalMinutes}
                  disabled={!localSettings.autoRefresh.summary}
                />
                <span class="text-xs text-dark-text-secondary w-8">min</span>
                <button
                  class="relative w-10 h-5 rounded-full transition-colors {localSettings.autoRefresh.summary ? 'bg-anaconda-green' : 'bg-dark-border'}"
                  on:click={() => { localSettings.autoRefresh.summary = !localSettings.autoRefresh.summary; localSettings = { ...localSettings }; }}
                >
                  <span class="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform {localSettings.autoRefresh.summary ? 'left-5' : 'left-0.5'}"></span>
                </button>
              </div>
            </div>

            <!-- Costs -->
            <div class="flex items-center justify-between py-2">
              <div class="flex-1 mr-4">
                <span class="text-sm font-medium">Usage Tracking</span>
                <p class="text-xs text-dark-text-secondary">Token usage and cost estimates</p>
              </div>
              <div class="flex items-center gap-3">
                <input
                  type="number"
                  min="1"
                  max="60"
                  class="w-16 bg-dark-bg border border-dark-border rounded px-2 py-1 text-sm text-center disabled:opacity-50 disabled:cursor-not-allowed"
                  bind:value={localSettings.autoRefresh.costsIntervalMinutes}
                  disabled={!localSettings.autoRefresh.costs}
                />
                <span class="text-xs text-dark-text-secondary w-8">min</span>
                <button
                  class="relative w-10 h-5 rounded-full transition-colors {localSettings.autoRefresh.costs ? 'bg-anaconda-green' : 'bg-dark-border'}"
                  on:click={() => { localSettings.autoRefresh.costs = !localSettings.autoRefresh.costs; localSettings = { ...localSettings }; }}
                >
                  <span class="absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform {localSettings.autoRefresh.costs ? 'left-5' : 'left-0.5'}"></span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>

    <div class="flex justify-end gap-3 mt-6">
      <button class="btn btn-secondary" on:click={handleCancel} disabled={isValidating}>Cancel</button>
      <button class="btn btn-primary" on:click={handleSave} disabled={isValidating}>
        {isValidating ? 'Validating...' : 'Save'}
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

  :global(.light) .hover\:bg-dark-border:hover {
    @apply bg-light-border;
  }

  /* Fix select dropdown text and arrow color in light mode */
  :global(.light) select.settings-select,
  :global(.light) .card select {
    @apply text-light-text;
    background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%2357606A' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e");
    background-position: right 0.5rem center;
    background-repeat: no-repeat;
    background-size: 1.5em 1.5em;
    padding-right: 2.5rem;
    -webkit-appearance: none;
    -moz-appearance: none;
    appearance: none;
  }

  /* Ensure dark mode select has proper dropdown arrow */
  select.settings-select,
  .card select {
    background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%238B949E' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e");
    background-position: right 0.5rem center;
    background-repeat: no-repeat;
    background-size: 1.5em 1.5em;
    padding-right: 2.5rem;
    -webkit-appearance: none;
    -moz-appearance: none;
    appearance: none;
  }

  :global(.light) hr.border-dark-border {
    @apply border-light-border;
  }
</style>
