/**
 * Manages Server-Sent Events (SSE) clients for real-time Smart TV slideshow updates.
 */
const clients = new Set();

function addClient(res) {
  clients.add(res);
  res.on('close', () => {
    clients.delete(res);
  });
}

function broadcast(eventName, payload) {
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of clients) {
    client.write(data);
  }
}

function getClientCount() {
  return clients.size;
}

module.exports = {
  addClient,
  broadcast,
  getClientCount,
};
