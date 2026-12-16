import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { createConnection } from "node:net";
import { open as openFs } from "node:fs/promises";
import path from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import {
  openCashDrawer,
  renderReportZ,
  renderTicket,
  type ReportZPayload,
  type TicketPayload,
} from "./escpos.js";
import { startLanHub } from "./lan-hub.js";
import { LanStore } from "./lan-store.js";

const HOST = "127.0.0.1";
const PORT = Number(process.env.PRINT_AGENT_PORT ?? 9123);
const DEVICE_TOKEN = process.env.PRINT_AGENT_TOKEN ?? "";
const PRINTER_HOST = process.env.PRINTER_HOST ?? "127.0.0.1";
const PRINTER_PORT = Number(process.env.PRINTER_PORT ?? 9100);
const TRANSPORT = (process.env.PRINTER_TRANSPORT ?? "tcp").toLowerCase();
const PRINTER_DEVICE = process.env.PRINTER_DEVICE ?? "/dev/usb/lp0";

type PrintMessage =
  | { type: "print"; ticket: TicketPayload; openDrawer?: boolean }
  | { type: "print"; reportZ: ReportZPayload; openDrawer?: boolean }
  | { type: "drawer" }
  | { type: "auth"; token: string };

const queue: Buffer[] = [];
let printerBusy = false;

async function sendToPrinter(data: Buffer): Promise<void> {
  if (TRANSPORT === "usb") {
    const handle = await openFs(PRINTER_DEVICE, "w");
    try {
      await handle.write(data);
    } finally {
      await handle.close();
    }
    return;
  }

  return new Promise((resolve, reject) => {
    const socket = createConnection(
      { host: PRINTER_HOST, port: PRINTER_PORT },
      () => {
        socket.write(data, (err) => {
          socket.end();
          if (err) reject(err);
          else resolve();
        });
      },
    );
    socket.on("error", reject);
  });
}

async function flushQueue(): Promise<void> {
  if (printerBusy) return;
  printerBusy = true;
  try {
    while (queue.length > 0) {
      const job = queue.shift();
      if (!job) break;
      try {
        await sendToPrinter(job);
      } catch {
        queue.unshift(job);
        break;
      }
    }
  } finally {
    printerBusy = false;
  }
}

function enqueue(data: Buffer): void {
  queue.push(data);
  void flushQueue();
}

const httpServer = createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("MyQuickPOS print-agent\n");
});

const wss = new WebSocketServer({ server: httpServer, host: HOST });

wss.on("connection", (socket: WebSocket) => {
  let authed = !DEVICE_TOKEN;

  socket.on("message", (raw) => {
    let msg: PrintMessage;
    try {
      msg = JSON.parse(String(raw)) as PrintMessage;
    } catch {
      socket.send(JSON.stringify({ ok: false, error: "BAD_JSON" }));
      return;
    }

    if (msg.type === "auth") {
      // Empty PRINT_AGENT_TOKEN = open local agent (dev). Otherwise exact match.
      authed = !DEVICE_TOKEN || msg.token === DEVICE_TOKEN;
      socket.send(JSON.stringify({ ok: authed }));
      return;
    }

    if (!authed) {
      socket.send(JSON.stringify({ ok: false, error: "UNAUTHORIZED" }));
      return;
    }

    if (msg.type === "drawer") {
      enqueue(openCashDrawer());
      socket.send(JSON.stringify({ ok: true, queued: true }));
      return;
    }

    if (msg.type === "print") {
      let bytes: Buffer;
      if ("reportZ" in msg && msg.reportZ) {
        bytes = renderReportZ(msg.reportZ);
      } else if ("ticket" in msg && msg.ticket) {
        bytes = renderTicket(msg.ticket);
      } else {
        socket.send(JSON.stringify({ ok: false, error: "NO_PAYLOAD" }));
        return;
      }
      enqueue(bytes);
      if (msg.openDrawer) enqueue(openCashDrawer());
      socket.send(
        JSON.stringify({ ok: true, queued: true, queueSize: queue.length }),
      );
      return;
    }

    socket.send(JSON.stringify({ ok: false, error: "UNKNOWN_TYPE" }));
  });
});

httpServer.listen(PORT, HOST, () => {
  process.stdout.write(
    `print-agent listening on ws://${HOST}:${PORT} (${TRANSPORT} → ${
      TRANSPORT === "usb" ? PRINTER_DEVICE : `${PRINTER_HOST}:${PRINTER_PORT}`
    })\n`,
  );
});

const hubDbPath =
  process.env.LAN_HUB_DB ?? path.join(process.cwd(), "data", "lan-hub.sqlite");
if (hubDbPath !== ":memory:") {
  mkdirSync(path.dirname(hubDbPath), { recursive: true });
}
const hubPort = Number(process.env.LAN_HUB_PORT ?? 9130);
startLanHub({
  host: process.env.LAN_HUB_HOST ?? "0.0.0.0",
  port: hubPort,
  cashierToken: process.env.LAN_HUB_CASHIER_TOKEN ?? "",
  tabletToken: process.env.LAN_HUB_TABLET_TOKEN ?? "",
  store: LanStore.open(hubDbPath),
  printTicket: (ticket) => {
    enqueue(renderTicket(ticket));
    enqueue(openCashDrawer());
  },
}).catch(() => {
  process.stderr.write("lan-hub failed to start\n");
});
