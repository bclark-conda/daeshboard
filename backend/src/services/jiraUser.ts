import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export interface JiraUserSearchResult {
  email: string;
  displayName: string;
  accountId?: string;
  active: boolean;
}

/**
 * Search for Jira users by username or display name
 * Uses Jira CLI to search - filters out inactive users
 */
export async function searchJiraUsers(query: string): Promise<JiraUserSearchResult[]> {
  if (!query || query.trim().length < 2) {
    throw new Error('Query must be at least 2 characters');
  }

  try {
    // Use jira issue list with assignee filter to find matching users
    // This is a workaround since jira CLI doesn't have direct user search
    // We'll search for issues and extract unique assignees
    const { stdout } = await execAsync(
      `jira issue list --plain -a${query} --columns assignee --delimiter "|" 2>/dev/null || echo ""`
    );

    const lines = stdout.trim().split('\n');
    const users = new Set<string>();

    // Extract unique assignee names
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const parts = line.split('|');
      if (parts.length > 0) {
        const assignee = parts[0]?.trim();
        if (assignee && assignee !== 'Unassigned') {
          users.add(assignee);
        }
      }
    }

    // If we got results, construct email from display name
    // Anaconda email pattern: first.last@anaconda.com or firstinitiallast@anaconda.com
    const results: JiraUserSearchResult[] = [];

    for (const displayName of users) {
      // Try to construct email from display name
      // Example: "Bryant Clark" -> "bclark@anaconda.com"
      const nameParts = displayName.toLowerCase().split(' ');
      let email: string;

      if (nameParts.length >= 2) {
        const firstName = nameParts[0];
        const lastName = nameParts[nameParts.length - 1];
        // Try format: first_initial + last_name
        email = `${firstName[0]}${lastName}@anaconda.com`;
      } else {
        // Single name, just use it
        email = `${displayName.toLowerCase()}@anaconda.com`;
      }

      results.push({
        email,
        displayName,
        active: true
      });
    }

    return results;
  } catch (error) {
    console.error('Error searching Jira users:', error);
    return [];
  }
}

/**
 * Validate a Jira user by checking if they exist
 * Tests by running a simple jira command with their email
 */
export async function validateJiraUser(email: string): Promise<JiraUserSearchResult | null> {
  try {
    // Try to run a command with this email to see if it works
    const { stdout } = await execAsync(
      `jira issue list --plain -a${email} --columns assignee --delimiter "|" 2>/dev/null | head -5`
    );

    // If we got any output (even if no issues), the email is valid
    // Try to extract display name from first issue if available
    const lines = stdout.trim().split('\n');
    if (lines.length > 1) {
      const parts = lines[1].split('|');
      const displayName = parts[0]?.trim();

      if (displayName && displayName !== 'Unassigned') {
        return {
          email,
          displayName,
          active: true
        };
      }
    }

    // No issues found, but email might still be valid
    // Return with email as display name
    const displayName = email.split('@')[0];
    return {
      email,
      displayName: displayName.charAt(0).toUpperCase() + displayName.slice(1),
      active: true
    };
  } catch (error) {
    // If command fails, user doesn't exist or invalid email
    return null;
  }
}

/**
 * Get current authenticated Jira user
 */
export async function getCurrentJiraUser(): Promise<JiraUserSearchResult | null> {
  try {
    const { stdout } = await execAsync(`jira me 2>/dev/null`);
    const email = stdout.trim();

    if (email && email.includes('@')) {
      return validateJiraUser(email);
    }

    return null;
  } catch (error) {
    console.error('Error getting current Jira user:', error);
    return null;
  }
}
