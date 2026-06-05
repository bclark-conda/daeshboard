<script lang="ts">
  import { onMount, onDestroy } from 'svelte';

  interface HealthMetrics {
    timestamp: string;
    memory: {
      nodeProcesses: {
        count: number;
        totalMB: number;
        processes: Array<{ pid: number; memoryMB: number; command: string; category: string }>;
        breakdown: {
          daeshboard: { count: number; memoryMB: number };
          vscode: { count: number; memoryMB: number };
          other: { count: number; memoryMB: number };
        };
      };
      tmuxProcesses: {
        count: number;
        totalMB: number;
        sessions: string[];
      };
      claudeProcesses: {
        count: number;
        totalMB: number;
        processes: Array<{ pid: number; memoryMB: number }>;
      };
      system: {
        totalGB: number;
        usedGB: number;
        freeGB: number;
        percentUsed: number;
      };
    };
    processes: {
      totalNodeProcesses: number;
      totalTmuxSessions: number;
      totalClaudeInstances: number;
    };
    warnings: string[];
  }

  let metrics: HealthMetrics | null = null;
  let isOpen = false;
  let autoRefresh = false;
  let refreshInterval: number | null = null;
  let loading = false;

  async function fetchHealth() {
    loading = true;
    try {
      const response = await fetch('http://localhost:3001/api/health');
      metrics = await response.json();
    } catch (error) {
      console.error('Failed to fetch health metrics:', error);
    } finally {
      loading = false;
    }
  }

  function toggleAutoRefresh() {
    autoRefresh = !autoRefresh;
    if (autoRefresh) {
      refreshInterval = window.setInterval(fetchHealth, 5000); // 5 seconds
      fetchHealth();
    } else {
      if (refreshInterval) {
        clearInterval(refreshInterval);
        refreshInterval = null;
      }
    }
  }

  function toggle() {
    isOpen = !isOpen;
    if (isOpen && !metrics) {
      fetchHealth();
    }
  }

  onMount(() => {
    // Fetch once on mount
    fetchHealth();
  });

  onDestroy(() => {
    if (refreshInterval) {
      clearInterval(refreshInterval);
    }
  });

  $: totalAppMemory = metrics ?
    metrics.memory.nodeProcesses.totalMB +
    metrics.memory.tmuxProcesses.totalMB +
    metrics.memory.claudeProcesses.totalMB : 0;

  $: hasWarnings = metrics && metrics.warnings.length > 0;
  $: criticalWarning = metrics?.warnings.some(w =>
    w.includes('critical') || w.includes('High memory')
  );
</script>

<div class="health-monitor">
  <!-- Compact button in header -->
  <button
    on:click={toggle}
    class="health-button"
    class:has-warnings={hasWarnings}
    class:critical={criticalWarning}
    title="System Health Monitor"
  >
    <svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
        d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
    {#if metrics}
      <span class="metric-text">{totalAppMemory}MB</span>
    {/if}
    {#if hasWarnings}
      <span class="warning-badge">{metrics.warnings.length}</span>
    {/if}
  </button>

  <!-- Expanded panel -->
  {#if isOpen}
    <div class="health-panel">
      <div class="panel-header">
        <h3>System Health Monitor</h3>
        <div class="header-controls">
          <label class="auto-refresh-toggle">
            <input type="checkbox" bind:checked={autoRefresh} on:change={toggleAutoRefresh} />
            <span>Auto-refresh (5s)</span>
          </label>
          <button on:click={fetchHealth} disabled={loading} class="refresh-btn">
            <svg class="icon-sm" class:spin={loading} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>
          <button on:click={toggle} class="close-btn">✕</button>
        </div>
      </div>

      {#if metrics}
        <!-- Warnings -->
        {#if metrics.warnings.length > 0}
          <div class="warnings-section">
            {#each metrics.warnings as warning}
              <div class="warning-item" class:critical={warning.includes('critical')}>
                ⚠️ {warning}
              </div>
            {/each}
          </div>
        {/if}

        <!-- System Memory -->
        <div class="section">
          <h4>System Memory</h4>
          <div class="memory-bar-container">
            <div class="memory-bar">
              <div
                class="memory-bar-fill"
                class:warning={metrics.memory.system.percentUsed > 80}
                class:critical={metrics.memory.system.percentUsed > 90}
                style="width: {metrics.memory.system.percentUsed}%"
              ></div>
            </div>
            <div class="memory-stats">
              <span>{metrics.memory.system.usedGB}GB / {metrics.memory.system.totalGB}GB used</span>
              <span class="percentage">{metrics.memory.system.percentUsed}%</span>
            </div>
          </div>
        </div>

        <!-- Node Process Breakdown -->
        <div class="section">
          <h4>Node Process Breakdown</h4>
          <div class="breakdown-grid">
            <div class="breakdown-item daeshboard">
              <div class="breakdown-icon">🟢</div>
              <div class="breakdown-details">
                <div class="breakdown-label">dAEshboard</div>
                <div class="breakdown-value">{metrics.memory.nodeProcesses.breakdown.daeshboard.memoryMB}MB</div>
                <div class="breakdown-count">{metrics.memory.nodeProcesses.breakdown.daeshboard.count} processes</div>
              </div>
            </div>
            <div class="breakdown-item vscode">
              <div class="breakdown-icon">💻</div>
              <div class="breakdown-details">
                <div class="breakdown-label">VS Code</div>
                <div class="breakdown-value">{metrics.memory.nodeProcesses.breakdown.vscode.memoryMB}MB</div>
                <div class="breakdown-count">{metrics.memory.nodeProcesses.breakdown.vscode.count} processes</div>
              </div>
            </div>
            <div class="breakdown-item other">
              <div class="breakdown-icon">❓</div>
              <div class="breakdown-details">
                <div class="breakdown-label">Other</div>
                <div class="breakdown-value">{metrics.memory.nodeProcesses.breakdown.other.memoryMB}MB</div>
                <div class="breakdown-count">{metrics.memory.nodeProcesses.breakdown.other.count} processes</div>
              </div>
            </div>
          </div>
          <div class="breakdown-help">
            <svg class="icon-sm" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>Many node processes? VS Code typically uses 5-8. Use the CLI tool to manage them.</span>
          </div>
        </div>

        <!-- App Memory -->
        <div class="section">
          <h4>dAEshboard Memory Usage</h4>
          <div class="app-memory-grid">
            <div class="mem-item">
              <div class="mem-label">tmux Sessions</div>
              <div class="mem-value">{metrics.memory.tmuxProcesses.totalMB}MB</div>
              <div class="mem-count">({metrics.processes.totalTmuxSessions} sessions)</div>
            </div>
            <div class="mem-item">
              <div class="mem-label">Claude Instances</div>
              <div class="mem-value">{metrics.memory.claudeProcesses.totalMB}MB</div>
              <div class="mem-count">({metrics.memory.claudeProcesses.count} processes)</div>
            </div>
            <div class="mem-item total">
              <div class="mem-label">Total App Memory</div>
              <div class="mem-value">{totalAppMemory}MB</div>
            </div>
          </div>
        </div>

        <!-- tmux Sessions -->
        {#if metrics.memory.tmuxProcesses.sessions.length > 0}
          <div class="section">
            <h4>Active tmux Sessions ({metrics.memory.tmuxProcesses.sessions.length})</h4>
            <div class="session-list">
              {#each metrics.memory.tmuxProcesses.sessions as session}
                <div class="session-item">{session}</div>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Node Processes (top 5 by memory) -->
        {#if metrics.memory.nodeProcesses.processes.length > 0}
          <div class="section">
            <h4>Top Node Processes</h4>
            <div class="process-list">
              {#each metrics.memory.nodeProcesses.processes.slice(0, 5) as proc}
                <div class="process-item">
                  <div class="proc-pid">PID {proc.pid}</div>
                  <div class="proc-mem">{proc.memoryMB}MB</div>
                  <div class="proc-cmd">{proc.command}</div>
                </div>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Manage Processes Button -->
        <div class="section">
          <button class="manage-btn" on:click={() => {
            alert('To manage processes, open a terminal and run:\n\ncd ~/Github/daeshboard\n./manage-processes.sh\n\nThis will give you an interactive menu to kill specific processes.');
          }}>
            <svg class="icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
            </svg>
            Manage Node Processes (CLI)
          </button>
        </div>

        <div class="timestamp">
          Last updated: {new Date(metrics.timestamp).toLocaleTimeString()}
        </div>
      {:else if loading}
        <div class="loading">Loading metrics...</div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .health-monitor {
    position: relative;
  }

  .health-button {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface);
    color: var(--text-secondary);
    cursor: pointer;
    font-size: 13px;
    transition: all 0.2s;
    position: relative;
  }

  .health-button:hover {
    background: var(--bg);
    border-color: var(--anaconda-green);
  }

  .health-button.has-warnings {
    border-color: #f59e0b;
    color: #f59e0b;
  }

  .health-button.critical {
    border-color: #ef4444;
    color: #ef4444;
    animation: pulse 2s infinite;
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.7; }
  }

  .icon {
    width: 16px;
    height: 16px;
  }

  .icon-sm {
    width: 14px;
    height: 14px;
  }

  .spin {
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }

  .metric-text {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .warning-badge {
    background: #ef4444;
    color: white;
    border-radius: 10px;
    padding: 1px 6px;
    font-size: 11px;
    font-weight: 700;
  }

  .health-panel {
    position: absolute;
    top: 100%;
    right: 0;
    margin-top: 8px;
    width: 500px;
    max-height: 600px;
    overflow-y: auto;
    background: #0D1117;
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
    z-index: 1000;
    padding: 16px;
  }

  :global(.light) .health-panel {
    background: #FFFFFF;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  }

  .panel-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 16px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--border);
  }

  .panel-header h3 {
    margin: 0;
    font-size: 16px;
    color: var(--text);
  }

  .header-controls {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .auto-refresh-toggle {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .auto-refresh-toggle input {
    cursor: pointer;
  }

  .refresh-btn, .close-btn {
    background: none;
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 4px 8px;
    color: var(--text-secondary);
    cursor: pointer;
    transition: all 0.2s;
  }

  .refresh-btn:hover:not(:disabled), .close-btn:hover {
    border-color: var(--anaconda-green);
    color: var(--anaconda-green);
  }

  .refresh-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .warnings-section {
    background: rgba(239, 68, 68, 0.1);
    border: 1px solid #ef4444;
    border-radius: 6px;
    padding: 12px;
    margin-bottom: 16px;
  }

  .warning-item {
    color: #f59e0b;
    font-size: 13px;
    margin-bottom: 4px;
  }

  .warning-item:last-child {
    margin-bottom: 0;
  }

  .warning-item.critical {
    color: #ef4444;
    font-weight: 600;
  }

  .section {
    margin-bottom: 16px;
  }

  .section h4 {
    margin: 0 0 8px 0;
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }

  .memory-bar-container {
    margin-top: 8px;
  }

  .memory-bar {
    width: 100%;
    height: 24px;
    background: var(--bg);
    border-radius: 4px;
    overflow: hidden;
    border: 1px solid var(--border);
  }

  .memory-bar-fill {
    height: 100%;
    background: var(--anaconda-green);
    transition: width 0.3s, background 0.3s;
  }

  .memory-bar-fill.warning {
    background: #f59e0b;
  }

  .memory-bar-fill.critical {
    background: #ef4444;
  }

  .memory-stats {
    display: flex;
    justify-content: space-between;
    margin-top: 4px;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .percentage {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .app-memory-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .mem-item {
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 8px;
  }

  .mem-item.total {
    grid-column: 1 / -1;
    background: rgba(67, 176, 42, 0.1);
    border-color: var(--anaconda-green);
  }

  .mem-label {
    font-size: 11px;
    color: var(--text-secondary);
    margin-bottom: 4px;
  }

  .mem-value {
    font-size: 16px;
    font-weight: 700;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }

  .mem-count {
    font-size: 11px;
    color: var(--text-secondary);
    margin-top: 2px;
  }

  .session-list, .process-list {
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 8px;
    max-height: 150px;
    overflow-y: auto;
  }

  .session-item, .process-item {
    font-size: 12px;
    font-family: 'SF Mono', 'Monaco', 'Courier New', monospace;
    color: var(--text-secondary);
    padding: 4px 0;
    border-bottom: 1px solid var(--border);
  }

  .session-item:last-child, .process-item:last-child {
    border-bottom: none;
  }

  .process-item {
    display: grid;
    grid-template-columns: 80px 70px 1fr;
    gap: 8px;
    align-items: center;
  }

  .proc-pid {
    color: var(--anaconda-green);
  }

  .proc-mem {
    font-weight: 600;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .proc-cmd {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .timestamp {
    text-align: center;
    font-size: 11px;
    color: var(--text-secondary);
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
  }

  .loading {
    text-align: center;
    padding: 40px;
    color: var(--text-secondary);
  }

  .breakdown-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 8px;
    margin-bottom: 8px;
  }

  .breakdown-item {
    display: flex;
    align-items: center;
    gap: 12px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 10px;
  }

  .breakdown-icon {
    font-size: 20px;
    line-height: 1;
  }

  .breakdown-details {
    flex: 1;
  }

  .breakdown-label {
    font-size: 11px;
    color: var(--text-secondary);
    margin-bottom: 2px;
  }

  .breakdown-value {
    font-size: 16px;
    font-weight: 700;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }

  .breakdown-count {
    font-size: 11px;
    color: var(--text-secondary);
    margin-top: 2px;
  }

  .breakdown-help {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    padding: 8px;
    background: rgba(67, 176, 42, 0.05);
    border: 1px solid rgba(67, 176, 42, 0.2);
    border-radius: 4px;
    font-size: 11px;
    color: var(--text-secondary);
    line-height: 1.4;
  }

  .breakdown-help .icon-sm {
    flex-shrink: 0;
    margin-top: 1px;
  }

  .manage-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 10px;
    background: var(--anaconda-green);
    color: white;
    border: none;
    border-radius: 6px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s;
  }

  .manage-btn:hover {
    background: var(--anaconda-green-dark, #3A9A24);
  }

  .manage-btn .icon {
    width: 16px;
    height: 16px;
  }
</style>
