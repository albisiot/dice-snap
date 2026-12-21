// Il Web Worker del bot: pensa qui, fuori dalla pagina, così mentre sceglie le sue carte lo schermo resta libero.
// Il lavoro vero è in src/engine/botJob.ts; chi lo chiama dalla pagina è botClient.ts.
import { botRunner, type BotReply, type BotRequest } from '../engine/botJob';

const run = botRunner(__ALEA_BUILD__);
const scope = self as unknown as {
  onmessage: ((e: MessageEvent<BotRequest>) => void) | null;
  postMessage: (reply: BotReply) => void;
};

scope.onmessage = (e) => {
  const reply = run(e.data);
  if (reply) scope.postMessage(reply);
};
