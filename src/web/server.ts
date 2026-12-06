import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { profileById } from '../profiles.js';
import { viewResult } from '../score.js';
import { renderReport } from '../report/html.js';
import { writePdf } from '../report/pdf.js';
import type { View } from './ui.js';
import { searchDataAvailable, SEARCH_DBS } from '../seo/search.js';
import type { ModuleId } from '../types.js';
import { join } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { initJobs, createJob, getJob, listJobs, queuePosition, jobDir, createBatch, getBatch, listBatches, batchJobs, retryFailed, MAX_BATCH } from './jobs.js';
import JSZip from 'jszip';
import { homePage, newAuditPage, bulkPage, batchPage, batchRowsHtml, batchSummaryHtml, progressPage, failedPage, resultPage, progressOf, stepsHtml } from './ui.js';
import { validateTarget } from './safety.js';
import { logoDataUri } from '../report/assets.js';

const PORT = Number(process.env.PORT) || 3000;
const PASSWORD = process.env.APP_PASSWORD ?? '';
const ID = /^\d{8}-[0-9a-f]{8}$/;

if (!PASSWORD) console.warn('WARNING: APP_PASSWORD is not set. Anyone with the URL can run audits.');

function authorised(req: IncomingMessage): boolean {
  if (!PASSWORD) return true;
  const h = req.headers.authorization ?? '';
  if (!h.startsWith('Basic ')) return false;
  const pass = Buffer.from(h.slice(6), 'base64').toString().split(':').slice(1).join(':');
  const a = Buffer.from(pass);
  const b = Buffer.from(PASSWORD);
  return a.length === b.length && timingSafeEqual(a, b);
}

function send(res: ServerResponse, status: number, body: string, type = 'text/html; charset=utf-8', extra: Record<string, string> = {}) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...extra });
  res.end(body);
}

async function readForm(req: IncomingMessage, max = 10_000): Promise<URLSearchParams> {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > max) throw new Error('Request too large');
  }
  return new URLSearchParams(body);
}

function sendFile(res: ServerResponse, path: string, type: string, extra: Record<string, string> = {}) {
  if (!existsSync(path)) return send(res, 404, 'Not found', 'text/plain');
  res.writeHead(200, { 'content-type': type, 'cache-control': 'private, max-age=300', ...extra });
  createReadStream(path).pipe(res);
}

const hostOf = (u: string) => new URL(u).hostname.replace(/^www\./, '');
const safeName = (s: string) => s.replace(/[^\w\s.-]/g, '').trim().replace(/\s+/g, '-') || 'report';

let logo: string | undefined;

const server = createServer(async (req, res) => {
  res.setHeader('x-frame-options', 'SAMEORIGIN');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'same-origin');
  const url = new URL(req.url ?? '/', 'http://x');
  const p = url.pathname;

  if (p === '/healthz') return send(res, 200, 'ok', 'text/plain');
  if (!authorised(req)) {
    return send(res, 401, 'Password required', 'text/plain', { 'www-authenticate': 'Basic realm="Signal AI", charset="UTF-8"' });
  }

  try {
    if (req.method === 'GET' && p === '/') {
      const recentBatches = listBatches(5).map((b) => {
        const js = batchJobs(b);
        return { id: b.id, title: b.name ?? `Batch of ${js.length} sites`, createdAt: b.createdAt, total: js.length, done: js.filter((j) => j.status === 'done').length, failed: js.filter((j) => j.status === 'failed').length };
      });
      return send(res, 200, homePage(listJobs(), { logo, batches: recentBatches }));
    }
    if (req.method === 'GET' && p === '/bulk') return send(res, 200, bulkPage({ logo, searchAvailable: searchDataAvailable() }));

    if (req.method === 'POST' && p === '/batches') {
      const form = await readForm(req, 20_000);
      const text = (form.get('sites') ?? '').slice(0, 5000);
      const name = (form.get('name') ?? '').slice(0, 80);
      const bt = form.get('business_type') ?? 'auto';
      const businessType = bt === 'auto' || profileById(bt) ? bt : 'auto';
      const modules = [...new Set(form.getAll('audits'))].filter((m): m is ModuleId => m === 'ai' || m === 'seo');
      const pages = Number(form.get('pages'));
      const crawlLimit = [50, 150, 300, 500].includes(pages) ? pages : 150;
      const searchData = modules.includes('seo') && form.get('search') === 'on' && searchDataAvailable();
      const dbIn = form.get('db') ?? 'sg';
      const searchDb = SEARCH_DBS.some((d) => d.id === dbIn) ? dbIn : 'sg';
      const back = { text, name, businessType, modules, crawlLimit, searchData, searchDb, logo, searchAvailable: searchDataAvailable() };
      if (!modules.length) return send(res, 400, bulkPage({ ...back, error: 'Choose at least one audit: AI visibility, SEO or both.' }));
      // One site per line: "url" or "url, Client name" (tab also works). Blank lines and # comments are ignored.
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
      const seen = new Set<string>();
      const sites: { url: string; client?: string }[] = [];
      const lineErrors: string[] = [];
      for (const line of lines) {
        const [u, ...rest] = line.split(/[,\t]/);
        const v = await validateTarget(u);
        if (!v.ok) { lineErrors.push(`"${u.trim()}": ${v.error}`); continue; }
        const key = new URL(v.url).host.replace(/^www\./, '') + new URL(v.url).pathname.replace(/\/$/, '');
        if (seen.has(key)) continue;
        seen.add(key);
        sites.push({ url: v.url, client: rest.join(',').trim().slice(0, 120) || undefined });
      }
      if (!sites.length && !lineErrors.length) return send(res, 400, bulkPage({ ...back, error: 'Enter at least one website.' }));
      if (lineErrors.length) return send(res, 400, bulkPage({ ...back, error: `${lineErrors.length} line${lineErrors.length > 1 ? 's' : ''} could not be used. Fix or remove ${lineErrors.length > 1 ? 'them' : 'it'} and try again:`, lineErrors }));
      if (sites.length > MAX_BATCH) return send(res, 400, bulkPage({ ...back, error: `A batch can have up to ${MAX_BATCH} sites; you entered ${sites.length}. Split them into two batches.` }));
      const b = await createBatch(sites, { businessType, modules, crawlLimit: modules.includes('seo') ? crawlLimit : undefined, searchData, searchDb }, name);
      res.writeHead(303, { location: `/batches/${b.id}` });
      return res.end();
    }

    const bm = p.match(/^\/(api\/)?batches\/(b\d{8}-[0-9a-f]{8})(\/(retry|results\.csv|reports\.zip))?$/);
    if (bm) {
      const [, api, bid, , action] = bm;
      const b = getBatch(bid);
      if (!b) return send(res, 404, homePage(listJobs(), { logo }));
      const js = batchJobs(b);
      if (api && req.method === 'GET') {
        const active = js.filter((j) => j.status === 'running' || j.status === 'queued').length;
        const progress = js.length ? Math.round(js.reduce((s, j) => s + (j.status === 'done' || j.status === 'failed' ? 100 : progressOf(j)), 0) / js.length) : 0;
        return send(res, 200, JSON.stringify({ finished: active === 0, total: js.length, done: js.filter((j) => j.status === 'done').length, failed: js.filter((j) => j.status === 'failed').length, progress, rows: batchRowsHtml(b, js), kpis: batchSummaryHtml(b, js) }), 'application/json');
      }
      if (action === 'retry' && req.method === 'POST') {
        await retryFailed(b);
        res.writeHead(303, { location: `/batches/${b.id}` });
        return res.end();
      }
      if (action === 'results.csv' && req.method === 'GET') {
        const q = (x: unknown) => `"${String(x ?? '').replace(/"/g, '""')}"`;
        const rows = [['Client', 'Website', 'Business type', 'Status', 'AI readiness', 'SEO score', 'Rating', 'Issues to fix', 'To improve', 'Biggest issue', 'Audit link'].map(q).join(',')];
        const host = req.headers.host ? `https://${req.headers.host}` : '';
        for (const j of js)
          rows.push([j.clientName ?? j.client ?? '', j.url, j.businessLabel ?? '', j.status, j.scores?.ai ?? '', j.scores?.seo ?? '', j.grade ?? '', j.fixCount ?? '', j.improveCount ?? '', j.status === 'failed' ? j.error ?? '' : j.topIssue ?? '', `${host}/audits/${j.id}`].map(q).join(','));
        return send(res, 200, '\ufeff' + rows.join('\n'), 'text/csv; charset=utf-8', { 'content-disposition': `attachment; filename="${safeName(b.name ?? 'batch')}-${b.createdAt.slice(0, 10)}.csv"` });
      }
      if (action === 'reports.zip' && req.method === 'GET') {
        const zip = new JSZip();
        const used = new Set<string>();
        for (const j of js.filter((x) => x.status === 'done')) {
          const f = join(jobDir(j.id), 'report.pdf');
          if (!existsSync(f)) continue;
          let n = `${safeName(j.clientName ?? hostOf(j.url))}.pdf`;
          for (let k = 2; used.has(n); k++) n = `${safeName(j.clientName ?? hostOf(j.url))}-${k}.pdf`;
          used.add(n);
          zip.file(n, await readFile(f));
        }
        const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
        res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${safeName(b.name ?? 'batch')}-reports-${b.createdAt.slice(0, 10)}.zip"`, 'content-length': buf.length });
        return res.end(buf);
      }
      if (!action && req.method === 'GET') return send(res, 200, batchPage(b, js, logo));
    }
    if (req.method === 'GET' && p === '/new') return send(res, 200, newAuditPage({ logo, searchAvailable: searchDataAvailable() }));

    if (req.method === 'POST' && p === '/audits') {
      const form = await readForm(req);
      const input = form.get('url') ?? '';
      const client = (form.get('client') ?? '').slice(0, 120);
      const bt = form.get('business_type') ?? 'auto';
      const businessType = bt === 'auto' || profileById(bt) ? bt : 'auto';
      const modules = [...new Set(form.getAll('audits'))].filter((m): m is ModuleId => m === 'ai' || m === 'seo');
      const pages = Number(form.get('pages'));
      const crawlLimit = [50, 150, 300, 500].includes(pages) ? pages : 150;
      const searchData = modules.includes('seo') && form.get('search') === 'on' && searchDataAvailable();
      const dbIn = form.get('db') ?? 'sg';
      const searchDb = SEARCH_DBS.some((d) => d.id === dbIn) ? dbIn : 'sg';
      const back = { url: input, client, businessType, modules, crawlLimit, searchData, searchDb, logo, searchAvailable: searchDataAvailable() };
      if (!modules.length) return send(res, 400, newAuditPage({ ...back, error: 'Choose at least one audit: AI visibility, SEO or both.' }));
      const v = await validateTarget(input);
      if (!v.ok) return send(res, 400, newAuditPage({ ...back, error: v.error }));
      const compIn = form.getAll('competitor').map((c) => c.trim()).filter(Boolean).slice(0, 2);
      const competitors: string[] = [];
      for (const c of compIn) {
        const cv = await validateTarget(c);
        if (!cv.ok) return send(res, 400, newAuditPage({ ...back, competitors: compIn, error: `Competitor "${c}": ${cv.error}` }));
        if (new URL(cv.url).host.replace(/^www\./, '') === new URL(v.url).host.replace(/^www\./, '')) continue;
        competitors.push(cv.url);
      }
      const job = await createJob(v.url, { client, businessType, modules, crawlLimit: modules.includes('seo') ? crawlLimit : undefined, searchData, searchDb, competitors: [...new Set(competitors)] });
      res.writeHead(303, { location: `/audits/${job.id}` });
      return res.end();
    }

    const m = p.match(/^\/(api\/)?audits\/([^/]+)(\/(report\.(html|pdf|json)))?$/);
    if (req.method === 'GET' && m && ID.test(m[2])) {
      const [, api, id, , file, ext] = m;
      const job = getJob(id);
      if (!job) return send(res, 404, homePage(listJobs(), { error: 'That audit could not be found.', logo }));

      if (api) {
        return send(res, 200, JSON.stringify({ status: job.status, position: queuePosition(id), progress: progressOf(job), steps: stepsHtml(job), log: job.log, error: job.error }), 'application/json');
      }
      if (file) {
        if (job.status !== 'done') return send(res, 409, 'Report not ready', 'text/plain');
        const types: Record<string, string> = { html: 'text/html; charset=utf-8', pdf: 'application/pdf', json: 'application/json' };
        const view = (['ai', 'seo'] as const).find((v) => v === url.searchParams.get('view'));
        const mods = job.modules ?? ['ai'];
        const kind = view ?? (mods.length > 1 ? 'all' : mods[0]);
        const title = kind === 'all' ? 'Website Audit' : kind === 'seo' ? 'SEO Audit' : 'AI Visibility Audit';
        const name = `${title.replace(/ /g, '-')}-${safeName(job.clientName ?? 'report')}-${job.createdAt.slice(0, 10)}.${ext}`;
        // A single-audit version of a combined audit is built on first request, then cached.
        if (view && mods.length > 1 && mods.includes(view) && ext !== 'json') {
          const out = join(jobDir(id), `report-${view}.${ext}`);
          if (!existsSync(out)) {
            const full = JSON.parse(await readFile(join(jobDir(id), 'report.json'), 'utf8'));
            const html = await renderReport(viewResult(full, view));
            if (ext === 'html') await writeFile(out, html);
            else await writePdf(html, out, job.clientName ?? '', title);
          }
          return sendFile(res, out, types[ext], ext === 'pdf' ? { 'content-disposition': `attachment; filename="${name}"` } : {});
        }
        return sendFile(res, join(jobDir(id), file), types[ext], ext === 'pdf' ? { 'content-disposition': `attachment; filename="${name}"` } : {});
      }
      if (job.status === 'done') {
        try {
          const result = JSON.parse(await readFile(join(jobDir(id), 'report.json'), 'utf8'));
          const v = url.searchParams.get('view');
          return send(res, 200, resultPage(job, result, logo, v === 'ai' || v === 'seo' ? v : 'all'));
        } catch {
          return send(res, 200, failedPage({ ...job, error: 'The saved results for this audit could not be read. Please run it again.' }, logo));
        }
      }
      if (job.status === 'failed') return send(res, 200, failedPage(job, logo));
      return send(res, 200, progressPage(job, queuePosition(id), logo));
    }

    return send(res, 404, homePage(listJobs(), { error: 'Page not found.', logo }));
  } catch (e: any) {
    console.error(e);
    return send(res, 500, 'Something went wrong', 'text/plain');
  }
});

await initJobs();
logo = await logoDataUri('light');
server.listen(PORT, () => console.log(`Signal AI running on http://localhost:${PORT}`));
