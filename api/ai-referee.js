async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function fallbackReferee(fighterA, fighterB, safetyA, safetyB, combat) {
  const domA = typeof combat?.dominanceA === 'number' ? combat.dominanceA : null;
  const scoreA = fighterA.stats.power + (safetyA?.score ?? 65) * 0.28 + fighterA.change5m * 1.4;
  const scoreB = fighterB.stats.power + (safetyB?.score ?? 65) * 0.28 + fighterB.change5m * 1.4;
  const edge = domA !== null ? (domA >= 50 ? 'A' : 'B') : scoreA >= scoreB ? 'A' : 'B';
  const leader = edge === 'A' ? fighterA : fighterB;
  const trailer = edge === 'A' ? fighterB : fighterA;
  const leaderSafe = edge === 'A' ? safetyA : safetyB;
  const riskNote =
    (safetyA?.grade === 'HIGH_RISK' && `${fighterA.symbol} carries a Rug-Guard warning`) ||
    (safetyB?.grade === 'HIGH_RISK' && `${fighterB.symbol} carries a Rug-Guard warning`) ||
    `Both pools show active Solana DEX flow`;

  const reason = combat?.winningReason
    ? `${combat.winningReason}.`
    : `${leader.symbol} leads on CoinGecko Onchain flow (${leader.buyPressurePct}% buys, ${leader.change1h >= 0 ? '+' : ''}${leader.change1h.toFixed(1)}% 1h, $${Math.round(leader.reserveUsd).toLocaleString()} liq${leaderSafe?.mintAuthorityRevoked ? ', mint revoked' : ''}).`;

  return {
    edge,
    headline: `${leader.symbol} holds the combat edge over ${trailer.symbol}`,
    verdict: `${reason} ${riskNote}.`,
    model: 'Feras Tactical Engine',
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  try {
    const { fighterA, fighterB, safetyA, safetyB, combat } = await readJson(req);
    if (!fighterA || !fighterB) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'fighterA and fighterB are required' }));
      return;
    }

    const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
    const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
    const prompt = `You are the Feras Arena Fight Referee for Solana long-tail micro-cap token duels.
Compare two live tokens using CoinGecko Onchain DEX metrics, the 4-Pillar Combat Breakdown (Momentum 35%, Buy Flow 30%, Rug-Guard Armor 20%, Velocity 15%), and Solana RPC safety checks.
Return STRICT JSON: {"edge":"A"|"B","headline":"max 68 chars punchy arcade fight callout","verdict":"max 210 chars crisp tactical analysis explaining which pillar gives the leader the win and any rug risk"}.

Corner A ($${fighterA.symbol}): price=$${fighterA.priceUsd}, 5m=${fighterA.change5m}%, 1h=${fighterA.change1h}%, 1hVol=$${Math.round(fighterA.vol1h)}, liq=$${Math.round(fighterA.reserveUsd)}, buyPressure=${fighterA.buyPressurePct}%, safety=${safetyA?.score ?? 'scanning'}/100, flags=${(safetyA?.flags || []).join('; ') || 'clean'}.
Corner B ($${fighterB.symbol}): price=$${fighterB.priceUsd}, 5m=${fighterB.change5m}%, 1h=${fighterB.change1h}%, 1hVol=$${Math.round(fighterB.vol1h)}, liq=$${Math.round(fighterB.reserveUsd)}, buyPressure=${fighterB.buyPressurePct}%, safety=${safetyB?.score ?? 'scanning'}/100, flags=${(safetyB?.flags || []).join('; ') || 'clean'}.
Live Score: ${combat ? `${fighterA.symbol} ${Math.round(combat.dominanceA)}% vs ${fighterB.symbol} ${100 - Math.round(combat.dominanceA)}% (${combat.winningReason})` : 'even'}.`;

    let result = null;

    if (geminiKey) {
      try {
        const geminiModel = (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
        const isGemini3 = /^gemini-3/i.test(geminiModel);
        const genConfig = {
          responseMimeType: 'application/json',
          maxOutputTokens: isGemini3 ? 1024 : 320,
          ...(isGemini3 ? { temperature: 1.0, thinkingConfig: { thinkingLevel: 'low' } } : {}),
        };

        const r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: genConfig,
            }),
            signal: AbortSignal.timeout(9000),
          },
        );
        if (r.ok) {
          const data = await r.json();
          const parts = data?.candidates?.[0]?.content?.parts || [];
          const txt = parts
            .filter((p) => !p.thought && typeof p.text === 'string')
            .map((p) => p.text)
            .join('')
            .trim();
          const parsed = JSON.parse(txt);
          if (parsed?.headline && parsed?.verdict) {
            result = {
              edge: parsed.edge === 'B' ? 'B' : 'A',
              headline: String(parsed.headline).slice(0, 90),
              verdict: String(parsed.verdict).slice(0, 260),
              model: `Gemini ${geminiModel.replace(/^gemini-/, '')} Referee`,
            };
          }
        }
      } catch {
        // Fall through cleanly
      }
    } else if (openaiKey) {
      try {
        const openaiModel = (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
        const isReasoning = /^(gpt-[56]|o[1-9])/i.test(openaiModel);
        const body = isReasoning
          ? {
              model: openaiModel,
              response_format: { type: 'json_object' },
              max_completion_tokens: 1024,
              reasoning_effort: 'low',
              messages: [{ role: 'user', content: prompt }],
            }
          : {
              model: openaiModel,
              response_format: { type: 'json_object' },
              max_tokens: 240,
              messages: [{ role: 'user', content: prompt }],
            };

        const r = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openaiKey}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(9000),
        });
        if (r.ok) {
          const data = await r.json();
          const parsed = JSON.parse(data?.choices?.[0]?.message?.content || '{}');
          if (parsed?.headline && parsed?.verdict) {
            result = {
              edge: parsed.edge === 'B' ? 'B' : 'A',
              headline: String(parsed.headline).slice(0, 90),
              verdict: String(parsed.verdict).slice(0, 260),
              model: `OpenAI ${openaiModel} Referee`,
            };
          }
        }
      } catch {
        // Fall through cleanly
      }
    }

    if (!result) result = fallbackReferee(fighterA, fighterB, safetyA, safetyB, combat);

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'Referee error' }));
  }
}
