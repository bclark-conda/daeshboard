import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

const COSTS_DIR = path.join(process.env.HOME || '~', '.daeshboard', 'costs');
const LOG_GROUP = '/aws/bedrock/model-invocation-logs';
const REGION = 'us-east-1';

// Bedrock pricing per 1M tokens (as of 2026)
// Cache pricing: cache reads = 10% of input price, cache writes = 125% of input price
const BEDROCK_PRICING: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  'claude-opus-4': { input: 15.0, output: 75.0, cacheRead: 1.5, cacheWrite: 18.75 },
  'claude-opus-4-5': { input: 15.0, output: 75.0, cacheRead: 1.5, cacheWrite: 18.75 },
  'claude-opus-4-6': { input: 15.0, output: 75.0, cacheRead: 1.5, cacheWrite: 18.75 },
  'claude-sonnet-4': { input: 3.0, output: 15.0, cacheRead: 0.30, cacheWrite: 3.75 },
  'claude-sonnet-4-5': { input: 3.0, output: 15.0, cacheRead: 0.30, cacheWrite: 3.75 },
  'claude-haiku-4-5': { input: 0.80, output: 4.0, cacheRead: 0.08, cacheWrite: 1.0 },
  'default': { input: 15.0, output: 75.0, cacheRead: 1.5, cacheWrite: 18.75 }
};

export interface DailyCost {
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

export interface CostComparison {
  today: DailyCost | null;
  yesterday: DailyCost | null;
  lastWeek: DailyCost | null;
  dodChange: number | null; // percentage
  wowChange: number | null; // percentage
}

function ensureCostsDir(): void {
  if (!fs.existsSync(COSTS_DIR)) {
    fs.mkdirSync(COSTS_DIR, { recursive: true });
  }
}

function getCostFilePath(date: string): string {
  return path.join(COSTS_DIR, `${date}.json`);
}

function loadDailyCost(date: string): DailyCost | null {
  const filePath = getCostFilePath(date);
  if (!fs.existsSync(filePath)) return null;

  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return null;
  }
}

function saveDailyCost(cost: DailyCost): void {
  ensureCostsDir();
  const filePath = getCostFilePath(cost.date);
  fs.writeFileSync(filePath, JSON.stringify(cost, null, 2));
}

function calculateEstimatedUSD(
  baseInputTokens: number,
  cacheReadTokens: number,
  cacheWriteTokens: number,
  outputTokens: number,
  modelHint?: string
): number {
  // Use weighted average pricing since we don't know exact model distribution
  // Assume 70% Sonnet, 20% Opus, 10% Haiku based on typical usage
  const avgPricing = {
    input: 0.7 * 3.0 + 0.2 * 15.0 + 0.1 * 0.80,      // = 3.18
    cacheRead: 0.7 * 0.30 + 0.2 * 1.5 + 0.1 * 0.08,   // = 0.318
    cacheWrite: 0.7 * 3.75 + 0.2 * 18.75 + 0.1 * 1.0, // = 6.525
    output: 0.7 * 15.0 + 0.2 * 75.0 + 0.1 * 4.0       // = 26.4
  };

  const baseInputCost = (baseInputTokens / 1_000_000) * avgPricing.input;
  const cacheReadCost = (cacheReadTokens / 1_000_000) * avgPricing.cacheRead;
  const cacheWriteCost = (cacheWriteTokens / 1_000_000) * avgPricing.cacheWrite;
  const outputCost = (outputTokens / 1_000_000) * avgPricing.output;

  return Math.round((baseInputCost + cacheReadCost + cacheWriteCost + outputCost) * 100) / 100;
}

async function getUserIdentity(): Promise<string> {
  try {
    const { stdout } = await execAsync('aws sts get-caller-identity --query "Arn" --output text');
    const arn = stdout.trim();
    // Extract email from ARN like: arn:aws:sts::...:assumed-role/.../bclark@anaconda.com
    const match = arn.match(/\/([^\/]+@[^\/]+)$/);
    return match ? match[1] : arn;
  } catch {
    return 'unknown';
  }
}

async function queryCloudWatchLogs(
  startDate: string,
  endDate: string,
  identityFilter: string
): Promise<{ inputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; outputTokens: number; requestCount: number }> {
  // Convert dates to Unix timestamps
  const startTime = Math.floor(new Date(startDate + 'T00:00:00Z').getTime() / 1000);
  const endTime = Math.floor(new Date(endDate + 'T23:59:59Z').getTime() / 1000);

  // Start the query
  // Include cache tokens in the total: inputTokenCount + cacheReadInputTokenCount + cacheWriteInputTokenCount
  const query = `filter identity.arn like /${identityFilter}/ | stats sum(coalesce(input.inputTokenCount, 0)) as inputTokens, sum(coalesce(input.cacheReadInputTokenCount, 0)) as cacheReadTokens, sum(coalesce(input.cacheWriteInputTokenCount, 0)) as cacheWriteTokens, sum(coalesce(output.outputTokenCount, 0)) as outputTokens, count(*) as requestCount`;

  console.log(`[Costs] Querying CloudWatch logs for ${startDate} to ${endDate}, identity filter: ${identityFilter}`);

  try {
    const startCmd = `aws logs start-query --log-group-name "${LOG_GROUP}" --start-time ${startTime} --end-time ${endTime} --query-string '${query}' --region ${REGION} --output json`;
    console.log(`[Costs] Starting query: ${startCmd}`);
    const { stdout: startResult } = await execAsync(startCmd);
    const { queryId } = JSON.parse(startResult);
    console.log(`[Costs] Query started with ID: ${queryId}`);

    // Poll for results (max 30 seconds)
    for (let i = 0; i < 15; i++) {
      await new Promise(resolve => setTimeout(resolve, 2000));

      const resultCmd = `aws logs get-query-results --query-id "${queryId}" --region ${REGION} --output json`;
      const { stdout: resultOutput } = await execAsync(resultCmd);
      const result = JSON.parse(resultOutput);

      console.log(`[Costs] Poll ${i + 1}/15: Status = ${result.status}`);

      if (result.status === 'Complete') {
        if (result.results && result.results.length > 0) {
          const row = result.results[0];
          const baseInputTokens = parseInt(row.find((r: any) => r.field === 'inputTokens')?.value || '0', 10);
          const cacheReadTokens = parseInt(row.find((r: any) => r.field === 'cacheReadTokens')?.value || '0', 10);
          const cacheWriteTokens = parseInt(row.find((r: any) => r.field === 'cacheWriteTokens')?.value || '0', 10);
          const outputTokens = parseInt(row.find((r: any) => r.field === 'outputTokens')?.value || '0', 10);
          const requestCount = parseInt(row.find((r: any) => r.field === 'requestCount')?.value || '0', 10);

          console.log(`[Costs] Query complete: ${baseInputTokens} base input, ${cacheReadTokens} cache read, ${cacheWriteTokens} cache write, ${outputTokens} output, ${requestCount} requests`);
          return { inputTokens: baseInputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, requestCount };
        }
        console.log(`[Costs] Query complete but no results found`);
        return { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, requestCount: 0 };
      }

      if (result.status === 'Failed' || result.status === 'Cancelled') {
        console.error(`[Costs] Query ${result.status}`);
        throw new Error(`Query ${result.status}`);
      }
    }

    console.error(`[Costs] Query timeout after 30 seconds`);
    throw new Error('Query timeout');
  } catch (error) {
    console.error('[Costs] CloudWatch query error:', error);
    return { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, requestCount: 0 };
  }
}

async function fetchActualCostFromCostExplorer(date: string): Promise<number | null> {
  try {
    // Cost Explorer needs next day's date as end
    const startDate = date;
    const endDate = new Date(new Date(date).getTime() + 86400000).toISOString().slice(0, 10);

    const cmd = `aws ce get-cost-and-usage --time-period Start=${startDate},End=${endDate} --granularity DAILY --metrics "UnblendedCost" --filter '{"Dimensions": {"Key": "SERVICE", "Values": ["Amazon Bedrock"]}}' --region ${REGION} --output json`;

    const { stdout } = await execAsync(cmd);
    const result = JSON.parse(stdout);

    if (result.ResultsByTime && result.ResultsByTime.length > 0) {
      const cost = parseFloat(result.ResultsByTime[0].Total?.UnblendedCost?.Amount || '0');
      // Note: This is account-wide Bedrock cost, not user-specific
      // We return it as reference but tooltip should explain this limitation
      return Math.round(cost * 100) / 100;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchDailyCost(date: string, forceRefresh: boolean = false): Promise<DailyCost | null> {
  // Check cache first
  const cached = loadDailyCost(date);
  const now = new Date();
  const targetDate = new Date(date);
  const isToday = date === now.toISOString().slice(0, 10);
  const isPast = targetDate < new Date(now.toISOString().slice(0, 10));

  // Use cache if:
  // - Not forcing refresh
  // - Cache exists
  // - For past dates with actual USD, or cache is less than 10 minutes old for today
  if (!forceRefresh && cached) {
    if (isPast && cached.actualUSD !== null) {
      return cached;
    }
    const cacheAge = now.getTime() - new Date(cached.lastUpdated).getTime();
    if (cacheAge < 10 * 60 * 1000) { // 10 minutes
      return cached;
    }
  }

  // Fetch fresh data
  const identity = await getUserIdentity();
  const identityFilter = identity.includes('@') ? identity.split('@')[0] : identity;

  const { inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens, requestCount } = await queryCloudWatchLogs(date, date, identityFilter);

  // Get actual cost from Cost Explorer for past days
  let actualUSD: number | null = null;
  if (isPast) {
    actualUSD = await fetchActualCostFromCostExplorer(date);
  }

  const cost: DailyCost = {
    date,
    inputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    outputTokens,
    totalTokens: inputTokens + cacheReadTokens + cacheWriteTokens + outputTokens,
    estimatedUSD: calculateEstimatedUSD(inputTokens, cacheReadTokens, cacheWriteTokens, outputTokens),
    actualUSD,
    requestCount,
    identity,
    lastUpdated: now.toISOString()
  };

  saveDailyCost(cost);
  return cost;
}

function calculatePercentChange(current: number, previous: number): number | null {
  if (previous === 0) {
    return current > 0 ? 100 : null;
  }
  return Math.round(((current - previous) / previous) * 100);
}

export async function getCostComparison(forceRefresh: boolean = false): Promise<CostComparison> {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  // Yesterday
  const yesterdayDate = new Date(now.getTime() - 86400000);
  const yesterday = yesterdayDate.toISOString().slice(0, 10);

  // Same day last week
  const lastWeekDate = new Date(now.getTime() - 7 * 86400000);
  const lastWeek = lastWeekDate.toISOString().slice(0, 10);

  // Fetch all three days
  const [todayCost, yesterdayCost, lastWeekCost] = await Promise.all([
    fetchDailyCost(today, forceRefresh),
    fetchDailyCost(yesterday, forceRefresh),
    fetchDailyCost(lastWeek, forceRefresh)
  ]);

  // Calculate percentage changes based on total tokens
  const dodChange = todayCost && yesterdayCost
    ? calculatePercentChange(todayCost.totalTokens, yesterdayCost.totalTokens)
    : null;

  const wowChange = todayCost && lastWeekCost
    ? calculatePercentChange(todayCost.totalTokens, lastWeekCost.totalTokens)
    : null;

  return {
    today: todayCost,
    yesterday: yesterdayCost,
    lastWeek: lastWeekCost,
    dodChange,
    wowChange
  };
}

export function purgeOldCosts(): void {
  ensureCostsDir();

  // Calculate cutoff date (3 full months ago, 1st of that month)
  const now = new Date();
  const cutoffDate = new Date(now.getFullYear(), now.getMonth() - 3, 1);

  try {
    const files = fs.readdirSync(COSTS_DIR);
    for (const file of files) {
      if (!file.endsWith('.json')) continue;

      const dateStr = file.replace('.json', '');
      const fileDate = new Date(dateStr);

      if (fileDate < cutoffDate) {
        fs.unlinkSync(path.join(COSTS_DIR, file));
        console.log(`Purged old cost file: ${file}`);
      }
    }
  } catch (error) {
    console.error('Error purging old costs:', error);
  }
}

// Run purge on module load
purgeOldCosts();
