const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', 'dist');
const html = fs.readFileSync(path.join(root, 'bajaj-go.html'));

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.endsWith('/manifest.js')) {
    res.writeHead(200, { 'Content-Type': 'application/javascript' });
    res.end('window.AdManager={};');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}).listen(5176, '127.0.0.1', () => console.log('dist server on 5176'));
