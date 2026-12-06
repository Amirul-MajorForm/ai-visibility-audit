import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { runAudit } from '../audit.js';
import type { ModuleId } from '../types.js';

export type JobStatus = 'queued' | 'running' | 'done' | 'failed';

export interface Job {
  id: string;
  url: string;
  client?: string;
  /** Profile id or 'auto' */
  businessType?: string;
  /** Audits requested (missing on old jobs = AI only) */
  modules?: ModuleId[];
  crawlLimit?: number;
  searchData?: boolean;
  searchDb?: string;
  competitors?: string[];
  /** Set when the audit is part of a bulk batch */
  batchId?: string;
  status: JobStatus;
  createdAt: string;
  finishedAt?: string;
  log: string[];
  error?: string;
  // Filled in when done
  clientName?: string;
  host?: string;
  overall?: number;
  grade?: string;
  businessLabel?: string;
  scores?: Partial<Record<ModuleId, number>>;
  /** Filled in when done, for batch summaries */
  topIssue?: string;
  fixCount?: number;
  improveCount?: number;
}

export const MAX_BATCH = 10;

export interface Batch {
  id: string;
  name?: string;
  createdAt: string;
  /** Options shared by every site in the batch */
  options: Omit<JobOptions, 'client' | 'competitors'>;
  /** Job ids in the order the sites were entered (a retried site points at its new job) */
  jobIds: string[];
}

export interface JobOptions {
  client?: string;
  businessType?: string;
  modules: ModuleId[];
  crawlLimit?: number;
  searchData?: boolean;
  searchDb?: string;
  competitors?: string[];
  batchId?: string;
}

export const DATA_DIR = process.env.DATA_DIR || join(process.cwd(), 'data');
const AUDITS = join(DATA_DIR, 'audits');
const BATCHES = join(DATA_DIR, 'batches');
const batches = new Map<string, Batch>();
const saveBatch = (b: Batch) => writeFile(join(BATCHES, `${b.id}.json`), JSON.stringify(b, null, 2));
const MAX_CONCURRENT = Math.max(1, Number(process.env.MAX_CONCURRENT_AUDITS) || 1);

const jobs = new Map<string, Job>();
const queue: string[] = [];
let running = 0;

export const jobDir = (id: string) => join(AUDITS, id);
const save = (j: Job) => writeFile(join(jobDir(j.id), 'job.json'), JSON.stringify(j, null, 2));

/** Load past audits from disk. Anything interrupted by a restart is marked failed. */
export async function initJobs() {
  await mkdir(AUDITS, { recursive: true });
  await mkdir(BATCHES, { recursive: true });
  for (const f of await readdir(BATCHES)) {
    if (!f.endsWith('.json')) continue;
    try {
      const b: Batch = JSON.parse(await readFile(join(BATCHES, f), 'utf8'));
      batches.set(b.id, b);
    } catch {}
  }
  for (const id of await readdir(AUDITS)) {
    const f = join(AUDITS, id, 'job.json');
    if (!existsSync(f)) continue;
    try {
      const j: Job = JSON.parse(await readFile(f, 'utf8'));
      if (j.status === 'queued' || j.status === 'running') {
        j.status = 'failed';
        j.error = 'The server restarted before this audit finished. Please run it again.';
        await save(j);
      }
      jobs.set(j.id, j);
    } catch {}
  }
}

export function getJob(id: string) {
  return jobs.get(id);
}

export function listJobs(limit = 50) {
  return [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

export function queuePosition(id: string) {
  return queue.indexOf(id) + 1;
}

export async function createJob(url: string, o: JobOptions): Promise<Job> {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const id = `${stamp}-${randomBytes(4).toString('hex')}`;
  const job: Job = { id, url, client: o.client?.trim() || undefined, businessType: o.businessType ?? 'auto', modules: o.modules, crawlLimit: o.crawlLimit, searchData: o.searchData, searchDb: o.searchDb, competitors: o.competitors?.length ? o.competitors : undefined, batchId: o.batchId, status: 'queued', createdAt: new Date().toISOString(), log: [] };
  jobs.set(id, job);
  await mkdir(jobDir(id), { recursive: true });
  await save(job);
  queue.push(id);
  pump();
  return job;
}

function pump() {
  while (running < MAX_CONCURRENT && queue.length) {
    const id = queue.shift()!;
    running++;
    run(jobs.get(id)!).finally(() => {
      running--;
      pump();
    });
  }
}

async function run(job: Job) {
  job.status = 'running';
  const t0 = Date.now();
  const log = (s: string) => {
    job.log.push(`${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s  ${s}`);
  };
  await save(job);
  try {
    const { result } = await runAudit(job.url, { client: job.client, businessType: job.businessType, modules: job.modules ?? ['ai'], crawlLimit: job.crawlLimit, searchData: job.searchData, searchDb: job.searchDb, competitors: job.competitors, dir: jobDir(job.id) }, log);
    const scores = Object.fromEntries(result.scorecards.map((s) => [s.module, s.overall]));
    const checks = result.scorecards.flatMap((s) => s.categories.flatMap((c) => c.checks));
    Object.assign(job, {
      status: 'done', clientName: result.clientName, host: result.host, overall: result.scorecards[0].overall, grade: result.scorecards[0].grade, scores, businessLabel: result.business.label,
      topIssue: result.priorities[0]?.title, fixCount: checks.filter((c) => c.status === 'fail').length, improveCount: checks.filter((c) => c.status === 'warn').length,
    });
    log('Done');
  } catch (e: any) {
    job.status = 'failed';
    job.error = e?.message ?? String(e);
    console.error(`[audit ${job.id}]`, e);
  }
  job.finishedAt = new Date().toISOString();
  await save(job);
}

// ---------------------------------------------------------------- Batches

export function getBatch(id: string) {
  return batches.get(id);
}

export function listBatches(limit = 20) {
  return [...batches.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

export function batchJobs(b: Batch): Job[] {
  return b.jobIds.map((id) => jobs.get(id)).filter((j): j is Job => !!j);
}

/** Queue up to MAX_BATCH sites with shared options. */
export async function createBatch(sites: { url: string; client?: string }[], options: Batch['options'], name?: string): Promise<Batch> {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const b: Batch = { id: `b${stamp}-${randomBytes(4).toString('hex')}`, name: name?.trim() || undefined, createdAt: new Date().toISOString(), options, jobIds: [] };
  for (const s of sites.slice(0, MAX_BATCH)) {
    const j = await createJob(s.url, { ...options, client: s.client, batchId: b.id });
    b.jobIds.push(j.id);
  }
  batches.set(b.id, b);
  await saveBatch(b);
  return b;
}

/** Re-queue every failed site in a batch with the same options. */
export async function retryFailed(b: Batch): Promise<number> {
  let n = 0;
  for (const [i, id] of b.jobIds.entries()) {
    const j = jobs.get(id);
    if (!j || j.status !== 'failed') continue;
    const nj = await createJob(j.url, { ...b.options, client: j.client, batchId: b.id });
    b.jobIds[i] = nj.id;
    n++;
  }
  if (n) await saveBatch(b);
  return n;
}
