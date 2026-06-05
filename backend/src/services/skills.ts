import * as fs from 'fs';
import * as path from 'path';

export interface Skill {
  name: string;
  path: string;
  directory: string;
}

/**
 * Expand tilde (~) in path to home directory
 */
function expandTilde(filePath: string): string {
  if (filePath.startsWith('~/') || filePath === '~') {
    const home = process.env.HOME || `/Users/${process.env.USER || 'user'}`;
    return filePath.replace(/^~/, home);
  }
  return filePath;
}

/**
 * Get available skills from multiple directories
 * @param directories Array of directories to search for skills
 */
export function getAvailableSkills(directories?: string[]): Skill[] {
  const username = process.env.USER || process.env.USERNAME || 'user';
  const defaultDir = path.join(process.env.HOME || `/Users/${username}`, '.claude', 'skills');

  // Use provided directories or fall back to default
  // Expand tilde in all directory paths
  const skillDirs = directories && directories.length > 0
    ? directories.map(expandTilde)
    : [defaultDir];

  const skills: Skill[] = [];
  const seenNames = new Set<string>();

  for (const skillDir of skillDirs) {
    try {
      if (!skillDir || !fs.existsSync(skillDir)) {
        continue;
      }

      const entries = fs.readdirSync(skillDir, { withFileTypes: true });

      for (const entry of entries) {
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          // Skip if we've already seen this skill name (first directory wins)
          if (seenNames.has(entry.name)) {
            continue;
          }

          const skillPath = path.join(skillDir, entry.name, 'SKILL.md');
          if (fs.existsSync(skillPath)) {
            skills.push({
              name: entry.name,
              path: skillPath,
              directory: skillDir
            });
            seenNames.add(entry.name);
          }
        }
      }
    } catch (error) {
      console.error(`Error reading skills directory ${skillDir}:`, error);
    }
  }

  return skills.sort((a, b) => a.name.localeCompare(b.name));
}
