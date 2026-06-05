<script lang="ts">
  import { onMount } from 'svelte';

  export let onConfigured: (() => void) | null = null;

  let searchQuery = '';
  let searchResults: any[] = [];
  let selectedUser: any = null;
  let isSearching = false;
  let searchError = '';

  async function searchUsers() {
    if (!searchQuery.trim() || searchQuery.trim().length < 2) {
      searchError = 'Please enter at least 2 characters';
      return;
    }

    searchError = '';
    isSearching = true;

    try {
      const response = await fetch(`http://localhost:3001/api/users/search?query=${encodeURIComponent(searchQuery)}`);
      if (!response.ok) {
        throw new Error('Search failed');
      }

      searchResults = await response.json();

      // If only one result, auto-select
      if (searchResults.length === 1) {
        await selectUser(searchResults[0]);
      } else if (searchResults.length === 0) {
        searchError = 'No users found. Try searching by last name or username.';
      }
    } catch (error) {
      console.error('Error searching users:', error);
      searchError = 'Failed to search users. Please try again.';
      searchResults = [];
    } finally {
      isSearching = false;
    }
  }

  async function selectUser(user: any) {
    selectedUser = user;
    searchResults = []; // Clear search results
    searchError = '';

    // Save to backend
    try {
      const settings = await fetch('http://localhost:3001/api/settings').then(r => r.json());
      settings.user = {
        email: user.email,
        displayName: user.displayName,
        accountId: user.accountId
      };

      await fetch('http://localhost:3001/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings)
      });

      // Also save to localStorage for quick access
      localStorage.setItem('daeshboard:user', JSON.stringify(settings.user));

      // Notify parent if callback provided
      if (onConfigured) {
        onConfigured();
      }
    } catch (error) {
      console.error('Error saving user:', error);
      searchError = 'Failed to save user configuration.';
    }
  }

  async function loadCurrentUser() {
    try {
      // Try localStorage first
      const cached = localStorage.getItem('daeshboard:user');
      if (cached) {
        selectedUser = JSON.parse(cached);
        searchQuery = selectedUser.email.split('@')[0]; // Show username
        return;
      }

      // Fall back to backend
      const settings = await fetch('http://localhost:3001/api/settings').then(r => r.json());
      if (settings.user) {
        selectedUser = settings.user;
        searchQuery = selectedUser.email.split('@')[0];
        localStorage.setItem('daeshboard:user', JSON.stringify(selectedUser));
      }
    } catch (error) {
      console.error('Error loading user:', error);
    }
  }

  onMount(loadCurrentUser);
</script>

<div class="user-config">
  <h3 class="text-lg font-semibold mb-4 flex items-center gap-2">
    <span class="text-2xl">👤</span>
    User Configuration
  </h3>

  <div class="space-y-4">
    <div>
      <label class="block text-sm font-medium mb-2">
        Search Jira User:
      </label>
      <div class="flex gap-2">
        <input
          type="text"
          bind:value={searchQuery}
          on:keydown={(e) => e.key === 'Enter' && searchUsers()}
          placeholder="username or last name (e.g., bclark, clark)"
          class="flex-1 px-3 py-2 bg-dark-surface border border-dark-border rounded-md focus:outline-none focus:ring-2 focus:ring-anaconda-green"
          disabled={isSearching}
        />
        <button
          on:click={searchUsers}
          disabled={isSearching}
          class="px-4 py-2 bg-anaconda-green text-white rounded-md hover:bg-green-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isSearching ? '⏳' : '🔍'} Search
        </button>
      </div>
      {#if searchError}
        <p class="text-red-500 text-sm mt-2">{searchError}</p>
      {/if}
    </div>

    {#if searchResults.length > 1}
      <div class="space-y-2">
        <label class="block text-sm font-medium">
          Select User ({searchResults.length} matches):
        </label>
        <div class="space-y-2">
          {#each searchResults as user}
            <label class="flex items-center gap-3 p-3 bg-dark-surface border border-dark-border rounded-md hover:border-anaconda-green cursor-pointer transition-colors">
              <input
                type="radio"
                name="user"
                on:change={() => selectUser(user)}
                class="text-anaconda-green focus:ring-anaconda-green"
              />
              <div>
                <div class="font-medium">{user.displayName}</div>
                <div class="text-sm text-dark-text-secondary">{user.email}</div>
              </div>
            </label>
          {/each}
        </div>
      </div>
    {/if}

    {#if selectedUser}
      <div class="space-y-2">
        <label class="block text-sm font-medium text-green-500">
          ✓ Confirmed User:
        </label>
        <div class="p-4 bg-dark-surface border-2 border-anaconda-green rounded-md">
          <div class="font-medium">{selectedUser.displayName}</div>
          <div class="text-sm text-dark-text-secondary">{selectedUser.email}</div>
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .user-config {
    padding: 1rem;
  }
</style>
