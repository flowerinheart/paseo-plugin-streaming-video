// SSH ProxyCommand over a WebSocket bridge, for networks that block port 22.
// ssh_config: ProxyCommand node /path/to/ssh-ws-proxy.mjs wss://host/ssh
const url = process.argv[2];
if (!url) {
  process.stderr.write("usage: ssh-ws-proxy.mjs wss://host/path\n");
  process.exit(2);
}
const ws = new WebSocket(url);
ws.binaryType = "arraybuffer";
const pending = [];
ws.onopen = () => {
  for (const chunk of pending) ws.send(chunk);
  pending.length = 0;
};
ws.onmessage = (e) =>
  process.stdout.write(
    typeof e.data === "string" ? e.data : Buffer.from(e.data),
  );
ws.onerror = (e) => {
  process.stderr.write(`ssh-ws-proxy: ${e.message || "connection error"}\n`);
  process.exit(1);
};
ws.onclose = () => process.exit(0);
// Pause stdin while the socket buffer is full so a slow uplink cannot grow memory.
const HIGH_WATER = 4 * 1024 * 1024;
const drain = () => {
  if (ws.bufferedAmount < HIGH_WATER / 2) process.stdin.resume();
  else setTimeout(drain, 20);
};
process.stdin.on("data", (chunk) => {
  if (ws.readyState !== WebSocket.OPEN) return void pending.push(chunk);
  ws.send(chunk);
  if (ws.bufferedAmount > HIGH_WATER) {
    process.stdin.pause();
    setTimeout(drain, 20);
  }
});
process.stdin.on("end", () => ws.close());
