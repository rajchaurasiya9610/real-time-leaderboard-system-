import { ServerResponse } from 'http';

/**
 * Real-time updates via Server-Sent Events instead of a WebSocket
 * library like socket.io. SSE is a plain HTTP response the browser
 * keeps open (`new EventSource(...)` on the client) and needs no
 * extra dependency on either side — see the README section "How the
 * real-time part works" for the reasoning.
 */
export class SseHub {
  private clients = new Set<ServerResponse>();

  subscribe(res: ServerResponse): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(': connected\n\n');
    this.clients.add(res);
    res.on('close', () => this.clients.delete(res));
  }

  broadcast(event: string, data: unknown): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of this.clients) {
      client.write(payload);
    }
  }

  get clientCount(): number {
    return this.clients.size;
  }
}
