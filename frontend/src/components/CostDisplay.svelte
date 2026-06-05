<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { settings } from '../stores/settings';

  // Prop to trigger refresh from parent
  export let refreshTrigger: number = 0;

  interface DailyCost {
    date: string;
    inputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedUSD: number;
    actualUSD: number | null;
    requestCount: number;
    identity: string;
    lastUpdated: string;
  }

  interface CostComparison {
    today: DailyCost | null;
    yesterday: DailyCost | null;
    lastWeek: DailyCost | null;
    dodChange: number | null;
    wowChange: number | null;
  }

  let costs: CostComparison | null = null;
  let loading = false;
  let error: string | null = null;
  let showInfoPopup = false;
  let autoRefreshInterval: ReturnType<typeof setInterval> | null = null;

  $: autoRefreshEnabled = $settings.autoRefresh?.costs ?? false;
  $: autoRefreshMinutes = $settings.autoRefresh?.costsIntervalMinutes ?? 10;

  // Manage auto-refresh based on settings
  $: {
    if (autoRefreshInterval) {
      clearInterval(autoRefreshInterval);
      autoRefreshInterval = null;
    }
    if (autoRefreshEnabled && autoRefreshMinutes > 0) {
      autoRefreshInterval = setInterval(() => {
        fetchCosts(true);
      }, autoRefreshMinutes * 60 * 1000);
    }
  }

  onMount(() => {
    fetchCosts(false);
  });

  // React to refresh trigger from parent
  $: if (refreshTrigger > 0) {
    fetchCosts(true);
  }

  onDestroy(() => {
    if (autoRefreshInterval) {
      clearInterval(autoRefreshInterval);
    }
  });

  async function fetchCosts(forceRefresh: boolean) {
    loading = true;
    error = null;

    try {
      console.log(`[CostDisplay] Fetching costs (forceRefresh=${forceRefresh})...`);
      const response = await fetch(`/api/costs?refresh=${forceRefresh}`);
      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[CostDisplay] API error: ${response.status} ${errorText}`);
        throw new Error(`Failed to fetch costs: ${response.status}`);
      }
      costs = await response.json();
      console.log(`[CostDisplay] Costs loaded:`, costs);
    } catch (e) {
      error = e instanceof Error ? e.message : 'Unknown error';
      console.error(`[CostDisplay] Error:`, e);
    } finally {
      loading = false;
    }
  }

  function formatTokens(tokens: number): string {
    if (tokens >= 1_000_000) {
      return `${(tokens / 1_000_000).toFixed(1)}M`;
    }
    if (tokens >= 1_000) {
      return `${(tokens / 1_000).toFixed(0)}K`;
    }
    return tokens.toString();
  }

  function formatUSD(amount: number): string {
    return `$${amount.toFixed(2)}`;
  }

  function getChangeIndicator(change: number | null): { symbol: string; class: string } {
    if (change === null) return { symbol: '-', class: 'text-dark-text-secondary' };

    const absChange = Math.abs(change);

    // Within 10% is considered "around the same" - use neutral-change class for better light mode visibility
    if (absChange <= 10) {
      return { symbol: `${change > 0 ? '+' : ''}${change}%`, class: 'neutral-change' };
    }

    if (change > 0) {
      return { symbol: `↑${absChange}%`, class: 'text-red-400' };
    }

    return { symbol: `↓${absChange}%`, class: 'text-green-400' };
  }

  $: todayTokens = costs?.today?.totalTokens ?? 0;
  $: todayUSD = costs?.today?.estimatedUSD ?? 0;
  $: actualUSD = costs?.today?.actualUSD;
  $: dodIndicator = getChangeIndicator(costs?.dodChange ?? null);
  $: wowIndicator = getChangeIndicator(costs?.wowChange ?? null);
  $: identity = costs?.today?.identity ?? 'unknown';
  $: lastUpdated = costs?.today?.lastUpdated ? new Date(costs.today.lastUpdated).toLocaleTimeString() : '-';
</script>

<div class="flex items-center gap-2 text-sm">
  <span class="text-dark-text-secondary">My Usage:</span>

  {#if loading && !costs}
    <span class="text-dark-text-secondary animate-pulse">Loading...</span>
  {:else if error}
    <span class="text-red-400" title={error}>Error</span>
  {:else if costs?.today}
    <!-- USD with tooltip -->
    <span
      class="font-mono text-anaconda-green cursor-help"
      title={`Estimated cost breakdown:\n\n• Base Input: ${costs.today.inputTokens.toLocaleString()} tokens (full price)\n• Cache Reads: ${costs.today.cacheReadTokens.toLocaleString()} tokens (10% price - CHEAP!)\n• Cache Writes: ${costs.today.cacheWriteTokens.toLocaleString()} tokens (25% markup)\n• Output: ${costs.today.outputTokens.toLocaleString()} tokens\n\nCache reads save 90% vs. regular input!\n\nNote: Pricing varies by model (Opus/Sonnet/Haiku)`}
    >
      {formatUSD(todayUSD)}
    </span>

    <span class="text-dark-text-secondary">/</span>

    <!-- Tokens -->
    <span
      class="font-mono cursor-help"
      title={`Token breakdown (${todayTokens.toLocaleString()} total):\n\n• Base Input: ${costs.today.inputTokens.toLocaleString()} (new tokens)\n• Cache Reads: ${costs.today.cacheReadTokens.toLocaleString()} (10% cost)\n• Cache Writes: ${costs.today.cacheWriteTokens.toLocaleString()} (125% cost)\n• Output: ${costs.today.outputTokens.toLocaleString()}\n\nRequests: ${costs.today.requestCount.toLocaleString()}\n\n💡 Most of your tokens are cheap cache reads!`}
    >
      {formatTokens(todayTokens)}
    </span>

    <span class="text-dark-text-secondary">/</span>

    <!-- DoD change -->
    <span
      class="{dodIndicator.class} cursor-help font-mono"
      title={`Day-over-Day Change\nToday: ${todayTokens.toLocaleString()} tokens\nYesterday: ${costs.yesterday?.totalTokens?.toLocaleString() ?? 'N/A'} tokens\nBased on total token usage`}
    >
      {dodIndicator.symbol}
    </span>

    <span class="text-dark-text-secondary">/</span>

    <!-- WoW change -->
    <span
      class="{wowIndicator.class} cursor-help font-mono"
      title={`Week-over-Week Change\nToday: ${todayTokens.toLocaleString()} tokens\nSame day last week: ${costs.lastWeek?.totalTokens?.toLocaleString() ?? 'N/A'} tokens\nBased on total token usage`}
    >
      {wowIndicator.symbol}
    </span>

    <!-- Info button -->
    <div class="relative">
      <button
        class="info-button"
        on:click={() => showInfoPopup = !showInfoPopup}
        on:mouseenter={() => showInfoPopup = true}
        on:mouseleave={() => showInfoPopup = false}
        title="Click for details about usage tracking"
      >
        <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
          <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd" />
        </svg>
      </button>

      {#if showInfoPopup}
        <div class="absolute right-0 top-7 w-72 p-3 bg-dark-surface border border-dark-border rounded shadow-lg z-50 text-xs">
          <h4 class="font-semibold mb-2 flex items-center gap-2">
            <svg class="w-4 h-4 text-anaconda-green" fill="currentColor" viewBox="0 0 20 20">
              <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd" />
            </svg>
            Usage Tracking Info
          </h4>
          <ul class="space-y-1.5 text-dark-text-secondary">
            <li><strong>Source:</strong> AWS CloudWatch Logs (Bedrock)</li>
            <li><strong>User:</strong> {identity}</li>
            <li><strong>Includes:</strong> All Bedrock Claude activity (Claude Code CLI, API calls, etc.)</li>
            <li><strong>USD:</strong> Estimated from Bedrock pricing; actuals available next day</li>
            <li><strong>Last Updated:</strong> {lastUpdated}</li>
          </ul>
        </div>
      {/if}
    </div>

    <!-- Refresh button -->
    <button
      class="p-1 rounded hover:bg-dark-border transition-colors {loading ? 'animate-spin' : ''}"
      on:click={() => fetchCosts(true)}
      disabled={loading}
      title="Refresh usage data"
    >
      <svg class="w-3.5 h-3.5 text-dark-text-secondary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
      </svg>
    </button>
  {:else}
    <span class="text-dark-text-secondary">No data</span>
  {/if}
</div>

<style>
  .info-button {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 1px solid #30363D;
    background: #161B22;
    color: #8B949E;
    transition: all 0.15s ease;
    cursor: pointer;
  }

  .info-button:hover {
    border-color: #43B02A;
    background: #43B02A;
    color: white;
  }

  :global(.light) .info-button {
    border-color: #E1E4E8;
    background: #F6F8FA;
    color: #656D76;
  }

  :global(.light) .info-button:hover {
    border-color: #43B02A;
    background: #43B02A;
    color: white;
  }

  :global(.light) .text-dark-text-secondary {
    @apply text-light-text-secondary;
  }

  :global(.light) .bg-dark-surface {
    @apply bg-light-surface;
  }

  :global(.light) .border-dark-border {
    @apply border-light-border;
  }

  :global(.light) .hover\:bg-dark-border:hover {
    @apply bg-light-border;
  }

  :global(.light) .font-mono:not(.text-anaconda-green):not(.neutral-change):not(.text-red-400):not(.text-green-400) {
    @apply text-light-text;
  }

  /* Neutral change indicator - slightly muted but visible */
  .neutral-change {
    color: #8B949E; /* Same as dark-text-secondary */
  }

  :global(.light) .neutral-change {
    color: #656D76; /* Darker gray for light mode visibility */
  }
</style>
