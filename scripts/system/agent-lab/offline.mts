// Loaded only by isolated tests. No client or production worker imports this.
import net from "node:net";
import dgram from "node:dgram";
import dns from "node:dns";

export const outbound: string[] = [];
function refuse(channel: string) {
  return (): never => {
    outbound.push(channel);
    throw new Error("Unexpected network access: " + channel);
  };
}
globalThis.fetch = refuse("fetch");
net.Socket.prototype.connect = refuse("socket");
dgram.createSocket = refuse("udp");
Object.defineProperty(dns, "lookup", { value: refuse("dns") });
dns.promises.lookup = refuse("dns.promises");
process.on("exit", () => {
  if (outbound.length) process.exitCode = 97;
});
