import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { BIKES } from './src/data/bikes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Audio transcription requires v1beta
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function buildCatalogPromptContext(): string {
  return BIKES.map(
    (b) =>
      `- ${b.name} (${b.maker}, ${b.country}) | Category: ${b.category} | Price: ${b.priceFormatted} | Engine: ${b.engineType} | Power: ${b.power} (${b.powerPs} PS) | Torque: ${b.torque} | Weight: ${b.weight} | Top Speed: ${b.topSpeed} | Suspension: ${b.suspension} | Brakes: ${b.brakes} | Electronics: ${b.electronics.join(', ')} | Sound: ${b.knowledge.sound} | Special: ${b.knowledge.special} | Ideal Rider: ${b.knowledge.rider}`
  ).join('\n');
}

interface ChatHistoryTurn {
  role: 'user' | 'bot';
  text: string;
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|timeout/i.test(msg);
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // BIKE AI Showroom Concierge endpoint powered by Gemini Interactions API
  app.post('/api/bike-ai', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured. Please select or add your API key in Settings > Secrets.',
        });
      }

      const {
        message,
        selectedBikeId,
        history = [],
        wishlistIds = [],
        compareIds = [],
        imageBase64,
        imageMimeType,
      } = req.body as {
        message?: string;
        selectedBikeId?: string;
        history?: ChatHistoryTurn[];
        wishlistIds?: string[];
        compareIds?: string[];
        imageBase64?: string;
        imageMimeType?: string;
      };

      if (!message && !imageBase64) {
        return res.status(400).json({ error: 'A question or image is required.' });
      }

      const selectedBike = BIKES.find((b) => b.id === selectedBikeId) ?? BIKES[0];
      const wishlistNames = BIKES.filter((b) => wishlistIds.includes(b.id)).map((b) => b.name);
      const compareNames = BIKES.filter((b) => compareIds.includes(b.id)).map((b) => b.name);

      const systemInstruction = `You are BIKE AI, the elite luxury superbike showroom concierge for BNL Showroom.
Your tone is authoritative, concise, refined, and deeply knowledgeable about motorcycle engineering, aerodynamics, chassis geometry, track dynamics, and ownership value.

SHOWROOM CATALOG (use these exact specs and Indian Rupee INR prices):
${buildCatalogPromptContext()}

CURRENT CONTEXT:
- Bike currently on the 3D turntable stage: ${selectedBike.name} (${selectedBike.priceFormatted}, ${selectedBike.power}, ${selectedBike.engineType})
- User's Wishlist: ${wishlistNames.length > 0 ? wishlistNames.join(', ') : 'Empty'}
- User's Comparison Selection: ${compareNames.length > 0 ? compareNames.join(', ') : 'None selected'}

RESPONSE RULES:
1. Keep responses crisp, structured, and easy to scan (around 60-140 words unless a detailed comparison is requested).
2. Our 5 showroom brands are Kawasaki (Ninja Series), BMW Motorrad (M & S Series), Ducati (Panigale Series), Suzuki (GSX Series), and Yamaha (YZF-R Series) — 20 bikes total.
3. When comparing bikes, highlight exact differences in power, weight, engine character (supercharged I4 vs crossplane I4 vs 90° V4 vs parallel/L-twin), aero winglets, price, and ideal riding scenario.
4. When asked for budget recommendations, filter accurately by Indian Rupee (₹ INR) price from the catalog above (do NOT invent prices).
5. Always remind riders that extreme top-speed figures (like the Ninja H2R's ~400 km/h track capability) belong strictly on closed circuits with proper safety gear, and note that track-only models (Ninja H2R and YZF-R6) are restricted to closed circuits.
6. Never invent fake prices or specs outside the catalog. If an uploaded photo is provided, identify the motorcycle make/model/visual cues accurately and compare it to the bike currently on stage.`;

      const recentTurns = Array.isArray(history) ? history.slice(-6) : [];
      const conversationPreamble =
        recentTurns.length > 0
          ? `Recent conversation:\n${recentTurns
              .map((t) => `${t.role === 'user' ? 'Client' : 'BIKE AI'}: ${t.text}`)
              .join('\n')}\n\nClient's new message: `
          : '';

      const userText = `${conversationPreamble}${
        message?.trim() || `Analyze this motorcycle photo and compare it with the ${selectedBike.name}.`
      }`;

      let interactionInput:
        | string
        | Array<
            | { type: 'image'; mime_type: string; data: string }
            | { type: 'text'; text: string }
          > = userText;

      if (imageBase64 && imageMimeType) {
        interactionInput = [
          {
            type: 'image',
            mime_type: imageMimeType,
            data: imageBase64,
          },
          {
            type: 'text',
            text: userText,
          },
        ];
      }

      const interaction = await callGeminiWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: interactionInput,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal' },
          store: false,
        })
      );

      const reply = interaction.output_text?.trim();
      if (!reply) {
        return res.status(502).json({ error: 'BIKE AI returned an empty response. Please try again.' });
      }

      return res.json({ reply });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to reach BIKE AI service.';
      console.error('BIKE AI error:', msg);
      return res.status(500).json({ error: msg });
    }
  });

  // Voice transcription endpoint powered by Gemini 3.5 Transcribe (v1beta)
  app.post('/api/transcribe', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
        });
      }

      const { audioBase64, mimeType } = req.body as {
        audioBase64?: string;
        mimeType?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res.status(400).json({ error: 'Audio recording data is required.' });
      }

      const safeMime = (mimeType || 'audio/webm').split(';')[0].trim();

      const interaction = await callGeminiWithRetry(() =>
        audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: audioBase64,
              mime_type: safeMime,
            },
            {
              type: 'text',
              text: 'Transcribe this spoken question about motorcycles cleanly with accurate punctuation.',
            },
          ],
          store: false,
        })
      );

      const transcript = interaction.output_text?.trim() || '';
      if (!transcript) {
        return res.status(422).json({
          error: 'Could not hear clear speech. Please try speaking closer to your microphone.',
        });
      }

      return res.json({ transcript });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to transcribe voice audio.';
      console.error('Transcribe error:', msg);
      return res.status(500).json({ error: msg });
    }
  });

  // Showroom private viewing & concierge inquiry endpoint
  app.post('/api/contact', (req, res) => {
    const { name, email, bikeId, inquiryType, message } = req.body as {
      name?: string;
      email?: string;
      bikeId?: string;
      inquiryType?: string;
      message?: string;
    };

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim() : '';
    const cleanMessage = typeof message === 'string' ? message.trim() : '';
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (cleanName.length < 2 || cleanName.length > 120) {
      return res.status(400).json({ error: 'Please provide a valid name (2–120 characters).' });
    }
    if (!emailPattern.test(cleanEmail) || cleanEmail.length > 180) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (cleanMessage.length > 1500) {
      return res.status(400).json({ error: 'Message must be 1,500 characters or fewer.' });
    }

    const bike = BIKES.find((b) => b.id === bikeId);
    const referenceId = `BNL-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

    return res.json({
      ok: true,
      referenceId,
      summary: {
        name: cleanName,
        email: cleanEmail,
        model: bike ? bike.name : 'General Showroom Collection',
        inquiryType: typeof inquiryType === 'string' && inquiryType.trim() ? inquiryType.trim().slice(0, 80) : 'Private Showroom Viewing',
        message: cleanMessage,
      },
    });
  });

  // Mount Vite middleware in development, or serve static dist in production.
  // Initialize Vite asynchronously so port 3000 binds immediately on cold boot.
  if (process.env.NODE_ENV !== 'production') {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteInitPromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
      });

    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          await viteInitPromise;
        }
        if (viteMiddleware) {
          return viteMiddleware(req, res, next);
        }
        next();
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BNL Luxury Superbike Showroom running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
