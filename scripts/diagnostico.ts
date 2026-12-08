// Diagnóstico: de onde vem o crédito (plano ou API) e se a sessão do Jarvis consegue usar os conectores.
// Rodar: bun run scripts/diagnostico.ts
import { query, type SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { opcoesBase, politica } from '../server/cerebro';

let solta!: () => void;
const pronto = new Promise<void>((r) => (solta = r));
async function* entrada(): AsyncGenerator<SDKUserMessage> {
  await pronto;
  yield { type: 'user', message: { role: 'user', content: 'Use o conector do Microsoft 365 para ler o assunto do e-mail mais recente da minha caixa de entrada do Outlook, e o Gmail para o mais recente do Gmail. Responda só os dois assuntos, um por linha.' }, parent_tool_use_id: null, session_id: '' } as SDKUserMessage;
}

const t0 = Date.now();
const q = query({
  prompt: entrada(),
  options: { ...opcoesBase(), model: 'haiku', settingSources: ['project'], maxTurns: 10, canUseTool: politica(() => null, true) },
});

(async () => {
  for (let i = 0; i < 40; i++) {
    const st = await q.mcpServerStatus();
    const pend = st.filter((s: any) => s.status === 'pending');
    if (!pend.length) { console.log(`conectores após ${((Date.now() - t0) / 1000).toFixed(1)}s:`, st.map((s: any) => `${s.name} [${s.status}]`).join(', ')); break; }
    await Bun.sleep(500);
  }
  solta();
})();

for await (const m of q as AsyncIterable<any>) {
  if (m.type === 'system' && m.subtype === 'init') console.log('crédito:', m.apiKeySource === 'none' ? 'login do plano ✓' : `ATENÇÃO: ${m.apiKeySource}`);
  if (m.type === 'assistant') for (const b of m.message.content) if (b.type === 'tool_use') console.log('  ferramenta:', b.name);
  if (m.type === 'result') { console.log('resposta:', m.result, `| ${((Date.now() - t0) / 1000).toFixed(1)}s | custo estimado: $${m.total_cost_usd?.toFixed(4)}`); break; }
}
