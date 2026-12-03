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
import { initJobs, createJob, getJob, listJobs, queuePosition, jobDir } from './jobs.js';
import { homePage, newAuditPage, progressPage, failedPage, resultPage, progressOf, stepsHtml } from './ui.js';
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

async function readForm(req: IncomingMessage): Promise<URLSearchParams> {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 10_000) throw new Error('Request too large');
  }
  return new URLSearchParams(body);
}

function sendFile(res: ServerResponse, path: string, type: string, extra: Record<string, string> = {}) {
  if (!existsSync(path)) return send(res, 404, 'Not found', 'text/plain');
  res.writeHead(200, { 'content-type': type, 'cache-control': 'private, max-age=300', ...extra });
  createReadStream(path).pipe(res);
}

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
    if (req.method === 'GET' && p === '/') return send(res, 200, homePage(listJobs(), { logo }));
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
