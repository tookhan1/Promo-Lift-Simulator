/**
 * ============================================================================
 * OPTIONAL NODE.JS BACKEND: server.ts
 * ============================================================================
 * Excel / Python Analogy:
 *   - Think of Express as the Node.js equivalent of Python's Flask or FastAPI.
 *   - Right now, this simulator runs 100% offline inside the browser using
 *     `src/data/skus.ts` directly — zero API calls and zero API keys required.
 *   - This file shows WHERE a real Node.js backend route fits when you later
 *     replace synthetic mock data with live POS / ERP data from SQL, Snowflake,
 *     or BigQuery.
 *
 * To test this Express server locally later:
 *   npx tsx server.ts
 *   Then open http://localhost:3000/api/skus
 */

import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SAMPLE_SKUS } from './src/data/skus.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());

/**
 * Example API route: GET /api/skus
 * Python FastAPI equivalent:
 *   @app.get("/api/skus")
 *   def get_skus(retailer: str | None = None): ...
 *
 * Optional query param: /api/skus?retailer=Target
 */
app.get('/api/skus', (req, res) => {
  const retailerFilter =
    typeof req.query.retailer === 'string' ? req.query.retailer : null;

  const data = retailerFilter
    ? SAMPLE_SKUS.filter(
        (sku) => sku.retailer.toLowerCase() === retailerFilter.toLowerCase()
      )
    : SAMPLE_SKUS;

  res.json({
    source: 'synthetic-mock-data',
    count: data.length,
    skus: data,
  });
});

// Simple liveness check endpoint
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

async function startServer() {
  const distPath = path.resolve(__dirname, 'dist');

  if (process.env.NODE_ENV === 'production' && fs.existsSync(distPath)) {
    // Serve the compiled React app in production
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    // In development, mount Vite middleware so React hot-reloads on the same port
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Promo Simulator server listening on http://localhost:${PORT}`);
  });
}

startServer();
