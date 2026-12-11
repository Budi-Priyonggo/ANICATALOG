const path = require('path');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    app: 'AniCatalog',
    author: 'Budi Priyonggo',
    nim: '2518026',
    timestamp: new Date().toISOString()
  });
});

app.get('/detail', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'detail.html'));
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`AniCatalog server running at http://localhost:${PORT}`);
  console.log('Creator: Budi Priyonggo (NIM: 2518026)');
});
