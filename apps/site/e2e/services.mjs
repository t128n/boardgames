// The built site, and the services phones meet through: a PeerJS server and an MQTT broker.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { Aedes } from 'aedes';
import { PeerServer } from 'peer';
import { createWebSocketStream, WebSocketServer } from 'ws';

PeerServer({ port: 9123, host: '127.0.0.1', path: '/' });

const broker = await Aedes.createBroker();
const http = createServer((_, response) => response.end('ok'));
new WebSocketServer({ server: http }).on('connection', (socket, request) => {
  broker.handle(createWebSocketStream(socket), request);
});
http.listen(9124, '127.0.0.1');

// The built site, served the way GitHub Pages does.
const BASE = '/boardgames/';
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' };
createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const name = pathname.startsWith(BASE) ? pathname.slice(BASE.length) : null;
  const file = name === null || name.includes('..') ? null : `${name}${/(^|\/)$/.test(name) ? 'index.html' : ''}`;
  try {
    const body = await readFile(new URL(`../dist/${file}`, import.meta.url));
    response.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] ?? 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(4173, '127.0.0.1');
