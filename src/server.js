const express = require('express');
const config = require('./config');
const store = require('./store');
const sse = require('./sse');
const { createApiRouter } = require('./routes/api');

function createApp() {
  const app = express();

  app.use(express.json());
  app.use(express.static(config.publicDir));
  app.use('/uploads', express.static(config.uploadDir));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      connectedDisplays: sse.getClientCount(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      maxFileSizeMb: config.maxFileSizeMb,
      maxFilesPerUpload: config.maxFilesPerUpload,
      slideDurationMs: config.slideDurationMs,
    });
  });

  app.use('/api', createApiRouter());

  app.get('/api/slideshow/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    sse.addClient(res);

    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
    });
  });

  return app;
}

async function startServer() {
  await store.ensureStorageReady();
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`Visitor Photo Slideshow running at http://localhost:${config.port}`);
  });
  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { createApp, startServer };
