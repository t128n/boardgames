export interface ServiceEvents {
  up(): void;
  down(): void;
  message(bytes: Uint8Array<ArrayBuffer>): void;
}

export interface Post {
  publish(topic: string, bytes: Uint8Array): void;
  close(): void;
}

/** A free public service that passes messages on. Topics look like game/room/listener. */
export interface Service {
  name: string;
  connect(topic: string, on: ServiceEvents): Post;
}

const BEAT = 6000;

/** Reports one loss, whatever caused it. `beat` has to be answered before the next one is due. */
function watch(
  socket: WebSocket,
  on: { beat(): void; data(data: unknown): void; down(): void },
): { end(): void } {
  let heard = 0;
  let asked = 0;
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    clearInterval(timer);
    socket.close();
    on.down();
  };
  const timer = setInterval(() => {
    if (heard < asked) {
      end();
      return;
    }
    asked = Date.now();
    if (socket.readyState === WebSocket.OPEN) on.beat();
  }, BEAT);
  socket.onclose = end;
  socket.onerror = end;
  socket.onmessage = (event) => {
    if (over) return;
    heard = Date.now();
    on.data(event.data);
  };
  return { end };
}

/** https://ittysockets.com. Everyone in a room hears everything, our own beat included. */
export function itty(url: string): Service {
  return {
    name: url,
    connect(topic, on) {
      const split = topic.lastIndexOf('/');
      const me = topic.slice(split + 1);
      const socket = new WebSocket(`${url}${topic.slice(0, split)}?echo=true&events=message`);
      const say = (message: unknown) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
      };
      socket.onopen = () => on.up();
      const { end } = watch(socket, {
        beat: () => say({ beat: 1 }),
        down: on.down,
        data(data) {
          try {
            const { message } = JSON.parse(String(data));
            if (message?.to === me) on.message(Uint8Array.from(atob(message.data), (c) => c.charCodeAt(0)));
          } catch {
            // Not one of ours.
          }
        },
      });
      return {
        close: end,
        publish(to, bytes) {
          const text = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
          say({ to: to.slice(to.lastIndexOf('/') + 1), data: btoa(text) });
        },
      };
    },
  };
}

/** Just enough MQTT 3.1.1 to subscribe to one topic and publish to others. */
export function mqtt(url: string): Service {
  const CONNECT = 0x10;
  const PUBLISH = 0x30;
  const SUBSCRIBE = 0x82;
  const PING = 0xc0;
  const text = (value: string) => {
    const bytes = new TextEncoder().encode(value);
    return [bytes.length >> 8, bytes.length & 255, ...bytes];
  };
  return {
    name: url,
    connect(topic, on) {
      const socket = new WebSocket(url, 'mqtt');
      socket.binaryType = 'arraybuffer';
      let buffer = new Uint8Array(0);
      const put = (head: number, body: number[]) => {
        if (socket.readyState !== WebSocket.OPEN) return;
        const size: number[] = [];
        let rest = body.length;
        do {
          size.push(rest > 127 ? (rest & 127) | 128 : rest);
          rest >>= 7;
        } while (rest);
        socket.send(Uint8Array.from([head, ...size, ...body]));
      };
      socket.onopen = () =>
        put(CONNECT, [...text('MQTT'), 4, 2, 0, 60, ...text(`bg${crypto.randomUUID().slice(0, 18)}`)]);

      const packet = (type: number, body: Uint8Array<ArrayBuffer>) => {
        if (type === 2) {
          if (body[1]) end();
          else put(SUBSCRIBE, [0, 1, ...text(topic), 0]);
        } else if (type === 9) {
          if (body[2]! > 2) end();
          else on.up();
        } else if (type === 3) {
          on.message(body.slice(2 + ((body[0]! << 8) | body[1]!)));
        }
      };
      const { end } = watch(socket, {
        beat: () => put(PING, []),
        down: on.down,
        data(data) {
          if (!(data instanceof ArrayBuffer)) return;
          const joined = new Uint8Array(buffer.length + data.byteLength);
          joined.set(buffer);
          joined.set(new Uint8Array(data), buffer.length);
          buffer = joined;
          for (;;) {
            // The length is stored seven bits at a time, lowest first.
            let length = 0;
            let at = 1;
            let byte = 128;
            while (byte & 128) {
              if (at > 4) return end();
              if (at >= buffer.length) return;
              byte = buffer[at]!;
              length += (byte & 127) << (7 * (at - 1));
              at++;
            }
            if (buffer.length < at + length) return;
            const type = buffer[0]! >> 4;
            const body = buffer.slice(at, at + length);
            buffer = buffer.slice(at + length);
            packet(type, body);
          }
        },
      });
      return { close: end, publish: (to, bytes) => put(PUBLISH, [...text(to), ...bytes]) };
    },
  };
}

/** One working service is enough. Tests replace the list. */
export let services: Service[] = [
  itty('wss://itty.ws/c/'),
  mqtt('wss://broker.emqx.io:8084/mqtt'),
  mqtt('wss://broker.hivemq.com:8884/mqtt'),
];

export function useServices(list: Service[]) {
  services = list;
}
