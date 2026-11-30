interface CdpMessage {
  id?: number;
  method?: string;
  sessionId?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { message: string };
}

interface PendingCommand {
  method: string;
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
}

export class CdpConnection {
  #nextId = 0;
  #commands = new Map<number, PendingCommand>();
  #closed = false;
  onEvent?: (message: CdpMessage) => void;
  onClose?: () => void;

  private constructor(
    private readonly write: (text: string) => void,
    private readonly disconnect: () => void,
  ) {}

  static async fromWebSocket(url: string): Promise<CdpConnection> {
    const socket = new WebSocket(url);
    const connection = new CdpConnection((text) => socket.send(text), () => socket.close());
    socket.addEventListener('message', (event) => {
      if (typeof event.data === 'string') connection.#receive(event.data);
    });
    socket.addEventListener('close', () => connection.close());
    socket.addEventListener('error', () => connection.close());
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        connection.close();
        reject(new Error('无法连接正在运行的 Antigravity。'));
      }, 2_000);
      socket.addEventListener('open', () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
      socket.addEventListener('error', () => {
        clearTimeout(timeout);
        reject(new Error('无法连接正在运行的 Antigravity。'));
      }, { once: true });
    });
    return connection;
  }

  get closed(): boolean {
    return this.#closed;
  }

  send<Result = void>(method: string, params?: object, sessionId?: string): Promise<Result> {
    return new Promise((resolve, reject) => {
      if (this.#closed) {
        reject(new Error('Antigravity 的主题连接已关闭。'));
        return;
      }
      const id = ++this.#nextId;
      const timeout = setTimeout(() => {
        this.#commands.delete(id);
        reject(new Error(`Antigravity 未响应 ${method}。`));
      }, 7_000);
      this.#commands.set(id, { method, resolve: (value) => resolve(value as Result), reject, timeout });
      try {
        this.write(JSON.stringify({ id, method, params, sessionId }));
      } catch {
        this.close();
      }
    });
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    for (const command of this.#commands.values()) {
      clearTimeout(command.timeout);
      command.reject(new Error('Antigravity 的主题连接已关闭。'));
    }
    this.#commands.clear();
    this.disconnect();
    this.onClose?.();
  }

  #receive(text: string): void {
    if (!text || this.#closed) return;
    let message: CdpMessage;
    try {
      message = JSON.parse(text) as CdpMessage;
    } catch {
      this.close();
      return;
    }
    if (message.id === undefined) {
      this.onEvent?.(message);
      return;
    }
    const command = this.#commands.get(message.id);
    if (!command) return;
    this.#commands.delete(message.id);
    clearTimeout(command.timeout);
    if (message.error) command.reject(new Error(`Antigravity 拒绝了 ${command.method}。`));
    else command.resolve(message.result);
  }
}
