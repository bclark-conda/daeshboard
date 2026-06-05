#!/usr/bin/env node

/**
 * Migration script to populate session mappings for existing BUSI- tmux sessions
 * Run this once to map old BUSI-747 sessions to their ticket numbers
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const MAPPING_FILE = path.join(os.homedir(), '.daeshboard', 'session-mappings.json');

function ensureMappingFile() {
  const dir = path.dirname(MAPPING_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true});
  }
  if (!fs.existsSync(MAPPING_FILE)) {
    fs.writeFileSync(MAPPING_FILE, JSON.stringify({ mappings: {} }, null, 2));
  }
}

function loadMappings() {
  ensureMappingFile();
  try {
    const content = fs.readFileSync(MAPPING_FILE, 'utf-8');
    return JSON.parse(content);
  } catch (error) {
    console.error('Error loading session mappings:', error);
    return { mappings: {} };
  }
}

function saveMappings(store) {
  ensureMappingFile();
  try {
    fs.writeFileSync(MAPPING_FILE, JSON.stringify(store, null, 2));
  } catch (error) {
    console.error('Error saving session mappings:', error);
  }
}

function extractTicketNumber(ticketKey) {
  const match = ticketKey.match(/^[A-Z]+-(\d+)$/);
  return match ? match[1] : null;
}

function main() {
  console.log('🔍 Scanning for existing tmux sessions...\n');

  try {
    // Get all daeshboard tmux sessions
    const output = execSync('tmux ls 2>/dev/null || true', { encoding: 'utf-8' });
    const lines = output.trim().split('\n').filter(l => l);

    const store = loadMappings();
    let created = 0;
    let skipped = 0;

    for (const line of lines) {
      const match = line.match(/^(daeshboard-([A-Z]+-\d+)):/);
      if (!match) continue;

      const sessionName = match[1];
      const ticketKey = match[2];
      const ticketNumber = extractTicketNumber(ticketKey);

      if (!ticketNumber) {
        console.log(`⚠️  Skipping invalid ticket: ${ticketKey}`);
        skipped++;
        continue;
      }

      // Check if already mapped
      if (store.mappings[ticketNumber]) {
        console.log(`ℹ️  Already mapped: ${ticketKey} (${ticketNumber})`);
        skipped++;
        continue;
      }

      // Create mapping
      const now = new Date().toISOString();
      store.mappings[ticketNumber] = {
        ticketNumber,
        currentTicketKey: ticketKey,
        tmuxSessionName: sessionName,
        createdAt: now,
        lastAccessedAt: now
      };

      console.log(`✅ Created mapping: ${ticketKey} -> ${sessionName}`);
      created++;
    }

    // Save mappings
    if (created > 0) {
      saveMappings(store);
      console.log(`\n✨ Successfully created ${created} session mappings!`);
    } else {
      console.log(`\n👍 No new sessions to map.`);
    }

    if (skipped > 0) {
      console.log(`📋 Skipped ${skipped} sessions (already mapped or invalid).`);
    }

    console.log(`\n📁 Mappings saved to: ${MAPPING_FILE}`);

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

main();
