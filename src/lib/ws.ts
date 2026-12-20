import { getAuthToken } from './api.ts';

type WsListener = (data: unknown) => void;

class HarborSocket {
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<WsListener>>();
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private shouldRun = false;

  connect(): void {
    this.shouldRun = true;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    this.ws = ws;

    ws.onopen = () => {
      const token = getAuthToken();
      if (token) {
        ws.send(JSON.stringify({ event: 'auth', data: { token } }));
      }
      if (this.pingTimer) window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: 'ping', data: {} }));
        }
      }, 25000);
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data));
        const handlers = this.listeners.get(msg.event);
        if (handlers) {
          for (const h of handlers) h(msg.data);
        }
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onclose = () => {
      if (this.pingTimer) window.clearInterval(this.pingTimer);
      this.ws = null;
      if (this.shouldRun && !this.reconnectTimer) {
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, 2000);
      }
    };
  }

  disconnect(): void {
    this.shouldRun = false;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }

  send(event: string, data: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ event, data }));
    }
  }

  on(event: string, listener: WsListener): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }
}

export const harborSocket = new HarborSocket();
