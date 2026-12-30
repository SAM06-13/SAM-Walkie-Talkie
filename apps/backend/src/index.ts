import { loadConfig } from './config';
import { SignalingServer } from './ws/SignalingServer';

async function main(): Promise<void> {
  const config = loadConfig();
  const server = new SignalingServer(config);
  const { host, port } = await server.start();

  console.log(`[SAM-PTT-SIGNALING] Listening on ${host}:${port} (WSS/HTTPS ready)`);

  const shutdown = async () => {
    await server.stop();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[SAM-PTT-SIGNALING] Fatal boot error:', err);
  process.exit(1);
});
