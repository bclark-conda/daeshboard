import { execSync } from 'child_process';
import * as os from 'os';

export interface HealthMetrics {
  timestamp: Date;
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

const MEMORY_WARNING_THRESHOLD_MB = 4096; // 4GB
const PROCESS_WARNING_THRESHOLD = 10; // More than 10 node processes
const SESSION_WARNING_THRESHOLD = 20; // More than 20 tmux sessions

export function getHealthMetrics(): HealthMetrics {
  const warnings: string[] = [];

  // Get node processes with categorization
  let nodeProcesses: Array<{ pid: number; memoryMB: number; command: string; category: string }> = [];
  let daeshboardCount = 0, daeshboardMB = 0;
  let vscodeCount = 0, vscodeMB = 0;
  let otherCount = 0, otherMB = 0;

  try {
    const nodePs = execSync(
      "ps aux | grep -E '[n]ode' | awk '{print $2,$6,$11,$12,$13,$14,$15}'",
      { encoding: 'utf-8' }
    ).trim();

    if (nodePs) {
      nodeProcesses = nodePs.split('\n').map(line => {
        const parts = line.split(/\s+/);
        const pid = parseInt(parts[0]);
        const memoryKB = parseInt(parts[1]);
        const command = parts.slice(2).join(' ').substring(0, 100);
        const memoryMB = Math.round(memoryKB / 1024);

        // Categorize the process
        let category = 'other';
        if (command.includes('daeshboard')) {
          category = 'daeshboard';
          daeshboardCount++;
          daeshboardMB += memoryMB;
        } else if (command.includes('Visual Studio Code') || command.includes('Code Helper')) {
          category = 'vscode';
          vscodeCount++;
          vscodeMB += memoryMB;
        } else {
          otherCount++;
          otherMB += memoryMB;
        }

        return { pid, memoryMB, command, category };
      });
    }
  } catch (error) {
    // No node processes
  }

  const nodeTotalMB = nodeProcesses.reduce((sum, p) => sum + p.memoryMB, 0);
  const nodeCount = nodeProcesses.length;

  // Get tmux sessions
  let tmuxSessions: string[] = [];
  let tmuxTotalMB = 0;
  let tmuxCount = 0;

  try {
    const sessions = execSync('tmux ls 2>/dev/null || true', { encoding: 'utf-8' }).trim();
    if (sessions) {
      tmuxSessions = sessions.split('\n').map(s => s.split(':')[0]);
    }
  } catch (error) {
    // No tmux sessions
  }

  try {
    const tmuxPs = execSync(
      "ps aux | grep -E '[t]mux' | awk '{print $6}'",
      { encoding: 'utf-8' }
    ).trim();

    if (tmuxPs) {
      const memValues = tmuxPs.split('\n').map(v => parseInt(v) / 1024);
      tmuxTotalMB = Math.round(memValues.reduce((sum, m) => sum + m, 0));
      tmuxCount = memValues.length;
    }
  } catch (error) {
    // No tmux processes
  }

  // Get Claude processes
  let claudeProcesses: Array<{ pid: number; memoryMB: number }> = [];
  try {
    const claudePs = execSync(
      "ps aux | grep -E '[c]laude' | awk '{print $2,$6}'",
      { encoding: 'utf-8' }
    ).trim();

    if (claudePs) {
      claudeProcesses = claudePs.split('\n').map(line => {
        const [pid, memoryKB] = line.split(/\s+/).map(v => parseInt(v));
        return { pid, memoryMB: Math.round(memoryKB / 1024) };
      });
    }
  } catch (error) {
    // No Claude processes
  }

  const claudeTotalMB = claudeProcesses.reduce((sum, p) => sum + p.memoryMB, 0);
  const claudeCount = claudeProcesses.length;

  // System memory
  const totalMemBytes = os.totalmem();
  const freeMemBytes = os.freemem();
  const usedMemBytes = totalMemBytes - freeMemBytes;

  const totalGB = Math.round((totalMemBytes / 1073741824) * 10) / 10;
  const usedGB = Math.round((usedMemBytes / 1073741824) * 10) / 10;
  const freeGB = Math.round((freeMemBytes / 1073741824) * 10) / 10;
  const percentUsed = Math.round((usedMemBytes / totalMemBytes) * 100);

  // Generate warnings
  const totalAppMemory = nodeTotalMB + tmuxTotalMB + claudeTotalMB;

  if (totalAppMemory > MEMORY_WARNING_THRESHOLD_MB) {
    warnings.push(`High memory usage: ${totalAppMemory}MB (threshold: ${MEMORY_WARNING_THRESHOLD_MB}MB)`);
  }

  if (nodeCount > PROCESS_WARNING_THRESHOLD) {
    warnings.push(`Many node processes: ${nodeCount} (threshold: ${PROCESS_WARNING_THRESHOLD})`);
  }

  if (tmuxSessions.length > SESSION_WARNING_THRESHOLD) {
    warnings.push(`Many tmux sessions: ${tmuxSessions.length} (threshold: ${SESSION_WARNING_THRESHOLD})`);
  }

  if (percentUsed > 90) {
    warnings.push(`System memory critical: ${percentUsed}% used (${freeGB}GB free)`);
  } else if (percentUsed > 80) {
    warnings.push(`System memory high: ${percentUsed}% used (${freeGB}GB free)`);
  }

  return {
    timestamp: new Date(),
    memory: {
      nodeProcesses: {
        count: nodeCount,
        totalMB: nodeTotalMB,
        processes: nodeProcesses,
        breakdown: {
          daeshboard: { count: daeshboardCount, memoryMB: daeshboardMB },
          vscode: { count: vscodeCount, memoryMB: vscodeMB },
          other: { count: otherCount, memoryMB: otherMB }
        }
      },
      tmuxProcesses: {
        count: tmuxCount,
        totalMB: tmuxTotalMB,
        sessions: tmuxSessions
      },
      claudeProcesses: {
        count: claudeCount,
        totalMB: claudeTotalMB,
        processes: claudeProcesses
      },
      system: {
        totalGB,
        usedGB,
        freeGB,
        percentUsed
      }
    },
    processes: {
      totalNodeProcesses: nodeCount,
      totalTmuxSessions: tmuxSessions.length,
      totalClaudeInstances: claudeCount
    },
    warnings
  };
}
