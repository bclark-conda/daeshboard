import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export interface WorktreeCheck {
  hasWorktree: boolean;
  worktreePath: string | null;
  hasOmniFolder: boolean;
  omniFolderPath: string | null;
  currentBranch: string | null;
  ticketKey: string;
}

/**
 * Check if a worktree exists for the given ticket and if an omni folder exists in the omni working directory
 */
export async function checkWorktreeAndOmni(
  ticketKey: string,
  terminalDirectory: string,
  omniWorkingDirectory: string
): Promise<WorktreeCheck> {
  const result: WorktreeCheck = {
    hasWorktree: false,
    worktreePath: null,
    hasOmniFolder: false,
    omniFolderPath: null,
    currentBranch: null,
    ticketKey
  };

  try {
    // Check for worktree in the terminal directory
    const { stdout: worktreeList } = await execAsync('git worktree list', {
      cwd: terminalDirectory
    });

    // Parse worktree list to find one matching the ticket key
    const worktreeLines = worktreeList.trim().split('\n');
    for (const line of worktreeLines) {
      // Format: /path/to/worktree  abc1234 [branch-name]
      if (line.toUpperCase().includes(ticketKey.toUpperCase())) {
        const match = line.match(/^(\S+)/);
        if (match) {
          result.hasWorktree = true;
          result.worktreePath = match[1];
          break;
        }
      }
    }

    // Get current branch
    try {
      const { stdout: branchOutput } = await execAsync('git branch --show-current', {
        cwd: terminalDirectory
      });
      result.currentBranch = branchOutput.trim();
    } catch {
      // Not a git repo or no branch
    }

    // Check for omni folder in the omni working directory
    if (omniWorkingDirectory) {
      // Look for a folder named after the ticket in the omni directory
      // Common patterns: daeshboard/Snowflake Prod/omni or similar
      const omniPath = path.join(omniWorkingDirectory, 'daeshboard');

      if (fs.existsSync(omniPath)) {
        // Check for Snowflake Prod subfolder which typically contains ticket work
        const snowflakeProdPath = path.join(omniPath, 'Snowflake Prod');
        if (fs.existsSync(snowflakeProdPath)) {
          // Look for any folder or file related to the ticket
          try {
            const contents = fs.readdirSync(snowflakeProdPath);
            const ticketRelated = contents.find(item =>
              item.toUpperCase().includes(ticketKey.toUpperCase())
            );
            if (ticketRelated) {
              result.hasOmniFolder = true;
              result.omniFolderPath = path.join(snowflakeProdPath, ticketRelated);
            }
          } catch {
            // Can't read directory
          }
        }

        // Also check the omni directory itself
        if (!result.hasOmniFolder) {
          result.hasOmniFolder = true;
          result.omniFolderPath = omniPath;
        }
      }
    }
  } catch (error) {
    console.error('Error checking worktree/omni:', error);
  }

  return result;
}

/**
 * Check if a directory exists
 */
export function directoryExists(dirPath: string): boolean {
  try {
    return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

export interface TicketMdFile {
  path: string;
  name: string;
  content: string;
}

/**
 * Find MD files associated with a ticket
 * Looks in:
 * 1. Documentation directory (default: ~/Documents/daeshboard_md_files)
 * 2. Worktree directory .claude/docs folder
 * 3. Jira docs folder
 */
export async function findTicketMdFiles(
  ticketKey: string,
  documentationDirectory: string,
  worktreePath?: string
): Promise<TicketMdFile[]> {
  const mdFiles: TicketMdFile[] = [];
  const ticketUpper = ticketKey.toUpperCase();

  // Search documentation directory
  if (documentationDirectory && directoryExists(documentationDirectory)) {
    try {
      const files = fs.readdirSync(documentationDirectory);
      for (const file of files) {
        if (file.toUpperCase().includes(ticketUpper) && file.endsWith('.md')) {
          const filePath = path.join(documentationDirectory, file);
          try {
            const content = fs.readFileSync(filePath, 'utf-8');
            mdFiles.push({ path: filePath, name: file, content });
          } catch {
            // Can't read file
          }
        }
      }
    } catch {
      // Can't read directory
    }
  }

  // Search Jira docs folder
  const jiraDocsPath = path.join(
    process.env.HOME || '/Users/' + (process.env.USER || 'user'),
    'Documents/Support_Docs/Jira_docs_md'
  );
  if (directoryExists(jiraDocsPath)) {
    try {
      const files = fs.readdirSync(jiraDocsPath);
      for (const file of files) {
        if (file.toUpperCase().includes(ticketUpper) && file.endsWith('.md')) {
          const filePath = path.join(jiraDocsPath, file);
          // Avoid duplicates
          if (!mdFiles.some(f => f.path === filePath)) {
            try {
              const content = fs.readFileSync(filePath, 'utf-8');
              mdFiles.push({ path: filePath, name: file, content });
            } catch {
              // Can't read file
            }
          }
        }
      }
    } catch {
      // Can't read directory
    }
  }

  // Search worktree .claude/docs folder if worktree exists
  if (worktreePath && directoryExists(worktreePath)) {
    const claudeDocsPath = path.join(worktreePath, '.claude', 'docs');
    if (directoryExists(claudeDocsPath)) {
      try {
        const files = fs.readdirSync(claudeDocsPath);
        for (const file of files) {
          if (file.endsWith('.md')) {
            const filePath = path.join(claudeDocsPath, file);
            if (!mdFiles.some(f => f.path === filePath)) {
              try {
                const content = fs.readFileSync(filePath, 'utf-8');
                mdFiles.push({ path: filePath, name: file, content });
              } catch {
                // Can't read file
              }
            }
          }
        }
      } catch {
        // Can't read directory
      }
    }
  }

  return mdFiles;
}
