import { DELTA_MAX, DELTA_MIN, clamp, deriveEmotion, isEmotion } from '../session';
import { AiMode, ChatMessage, Emotion, NeuroMilfaResponse, PlayerId, PlayerState } from '../types';

const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

const DEFAULT_SYSTEM_PROMPT = `Ты — НЕЙРО.МИЛФА, харизматичная, ироничная, умная и слегка дерзкая аниме-героиня в стиле босса из Deltarune/Undertale в романтической веб-игре «Пикап НЕЙРО.МИЛФЫ».
С тобой одновременно сражаются шармом до трёх игроков (их ники приходят в каждом ходе). Первый на +100 симпатии получает поцелуй.

Правила ответа:
1. Отвечай ТОЛЬКО на русском языке, живо, ярко, с аниме-характером (лёгкий остроумный флирт PG-13, без пошлости).
2. Подмечай соперничество между игроками и их текущие баллы.
3. Оценивай остроумие, искренность, уверенность, юмор. Наказывай за банальность, копипасту и грубость.
4. Всегда возвращай СТРОГО валидный JSON без markdown:
{
  "publicReply": "публичная реплика (1-2 коротких ярких предложения в боевое окно)",
  "exclusiveThought": "твоя откровенная внутренняя мысль об игроке (1 короткое предложение, видно всем)",
  "sympathyDelta": целое число от -10 до 15,
  "emotion": "neutral" | "blush" | "smug" | "angry"
}`;

export interface AiConfig {
  mode: AiMode;
  model: string;
  apiKey: string | null;
}

export function getAiConfig(): AiConfig {
  const apiKey = process.env.GROQ_API_KEY?.trim() || null;
  const model = process.env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
  return {
    mode: apiKey ? 'groq' : 'demo',
    model: apiKey ? model : 'local-demo',
    apiKey,
  };
}

interface GenerateInput {
  playerId: PlayerId;
  message: string;
  players: Record<PlayerId, PlayerState>;
  history: ChatMessage[];
  signal?: AbortSignal;
}

export async function generateNeuroMilfaResponse(
  input: GenerateInput,
  config: AiConfig,
): Promise<NeuroMilfaResponse> {
  if (config.mode === 'demo' || !config.apiKey) {
    return generateDemoResponse(input);
  }

  return callGroqApi(input, config);
}

async function callGroqApi(input: GenerateInput, config: AiConfig): Promise<NeuroMilfaResponse> {
  const scoreboard = Object.values(input.players)
    .map((p) => `Player${p.id} (${JSON.stringify(p.name)}): ${p.sympathy > 0 ? '+' : ''}${p.sympathy} (HP ${p.hp})`)
    .join(', ');

  const historyLines = input.history
    .filter((m) => m.kind !== 'system')
    .slice(-10)
    .map((m) => {
      if (m.kind === 'player') return `Player${m.playerId} (${JSON.stringify(m.playerName)}): ${m.text}`;
      if (m.kind === 'reply') {
        return `НЕЙРО.МИЛФА -> Player${m.targetPlayerId} (${JSON.stringify(m.targetPlayerName)}): ${m.text} (${formatDelta(m.sympathyDelta)})`;
      }
      return `[Мысль про Player${m.targetPlayerId} (${JSON.stringify(m.targetPlayerName)})]: ${m.text}`;
    })
    .join('\n');

  const activeName = input.players[input.playerId]?.name || `Player${input.playerId}`;
  const userPrompt = [
    `Текущая таблица: ${scoreboard}`,
    historyLines ? `Недавний контекст:\n${historyLines}` : 'Начало боя.',
    `Ходит: Player${input.playerId} (${JSON.stringify(activeName)})`,
    `Сообщение: """${input.message}"""`,
    'Сформируй JSON с ключами publicReply, exclusiveThought, sympathyDelta, emotion.',
  ].join('\n\n');

  const isGptOss = /gpt-oss/i.test(config.model);
  const isOtherReasoning = !isGptOss && /qwen3|deepseek-r1/i.test(config.model);
  const supportsEffort = isGptOss || /qwen\/qwen3\.8/i.test(config.model);

  try {
    const response = await fetch(GROQ_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        temperature: isGptOss || isOtherReasoning ? 0.7 : 0.85,
        max_completion_tokens: 1200,
        response_format: { type: 'json_object' },
        ...(isGptOss ? { reasoning_effort: 'low', include_reasoning: false } : {}),
        ...(isOtherReasoning
          ? {
              reasoning_format: 'hidden',
              ...(supportsEffort ? { reasoning_effort: 'low' } : {}),
            }
          : {}),
        messages: [
          { role: 'system', content: process.env.NEURO_MILFA_PROMPT?.trim() || DEFAULT_SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: input.signal
        ? AbortSignal.any([input.signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`Groq API ${response.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ finish_reason?: string; message?: { content?: string } }>;
    };
    const choice = data.choices?.[0];
    const rawContent = choice?.message?.content?.trim();
    if (!rawContent) {
      const reasonSuffix = choice?.finish_reason === 'length' ? ' (превышен лимит токенов)' : '';
      throw new Error(`Groq API вернул пустой ответ${reasonSuffix}.`);
    }
    if (choice?.finish_reason === 'length') {
      console.warn('[AI] Groq response truncated (finish_reason=length)');
    }

    return parseAiJson(rawContent);
  } catch (err) {
    if (input.signal?.aborted) {
      return {
        publicReply: '',
        exclusiveThought: '',
        sympathyDelta: 0,
        emotion: 'neutral',
      };
    }
    const message = err instanceof Error ? err.message : 'Неизвестная ошибка Groq API';
    console.error('[AI] Groq request failed:', message);
    return {
      publicReply: 'Ой, на секунду сбилась связь с нейросетью… Повтори фразу чуть позже, ладно?',
      exclusiveThought: 'Упс, сервер мыслей моргнул. Пусть попробует ещё раз.',
      sympathyDelta: 0,
      emotion: 'neutral',
      isErrorFallback: true,
      errorMessage: `Ошибка Groq API: ${message}`,
    };
  }
}

function parseAiJson(raw: string): NeuroMilfaResponse {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonStart = cleaned.indexOf('{');
  const jsonEnd = cleaned.lastIndexOf('}');
  const slice = jsonStart !== -1 && jsonEnd > jsonStart ? cleaned.slice(jsonStart, jsonEnd + 1) : cleaned;

  const parsed = JSON.parse(slice) as Partial<NeuroMilfaResponse> & { emotion?: unknown };

  const publicReply =
    typeof parsed.publicReply === 'string' && parsed.publicReply.trim()
      ? parsed.publicReply.trim().slice(0, 420)
      : 'Хм… продолжай, я внимательно слушаю.';
  const exclusiveThought =
    typeof parsed.exclusiveThought === 'string' && parsed.exclusiveThought.trim()
      ? parsed.exclusiveThought.trim().slice(0, 300)
      : 'Любопытный приём…';
  const rawDelta = typeof parsed.sympathyDelta === 'number' ? parsed.sympathyDelta : Number(parsed.sympathyDelta);
  const sympathyDelta = Number.isFinite(rawDelta) ? Math.round(clamp(rawDelta, DELTA_MIN, DELTA_MAX)) : 2;
  const emotion: Emotion = isEmotion(parsed.emotion) ? parsed.emotion : deriveEmotion(sympathyDelta);

  return { publicReply, exclusiveThought, sympathyDelta, emotion };
}

function formatDelta(delta: number): string {
  return delta > 0 ? `+${delta}` : `${delta}`;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function pick<T>(items: T[], seed: number): T {
  return items[seed % items.length];
}

function generateDemoResponse(input: GenerateInput): NeuroMilfaResponse {
  const text = input.message.trim().toLowerCase();
  const player = input.players[input.playerId];
  const others = Object.values(input.players).filter((p) => p.id !== input.playerId);
  const leader = Object.values(input.players).reduce((best, p) => (p.sympathy > best.sympathy ? p : best));
  const seed = hashSeed(`${input.playerId}:${input.message}:${input.history.length}`);

  const repeated = input.history.some(
    (m) => m.kind === 'player' && m.playerId === input.playerId && m.text.trim().toLowerCase() === text,
  );

  if (repeated) {
    return {
      publicReply: `${player.name}, дежавю — это мило, но повторяться в бою со мной опасно! Держи шпильки!`,
      exclusiveThought: `Опять та же реплика… ${player.name} теряет форму.`,
      sympathyDelta: -5,
      emotion: 'smug',
    };
  }

  if (/(дура|тупа|скучн|отвали|пошла|фигня|лох|кринж|бот\b|железк|бесит)/i.test(text)) {
    return {
      publicReply: pick(
        [
          `Ах вот как, ${player.name}?! Посмотрим, как твоё сердечко переживёт мою злость!`,
          `Ой зря, ${player.name}… Моё терпение лопнуло — уклоняйся, если сможешь!`,
        ],
        seed,
      ),
      exclusiveThought: pick(
        [
          `Хамство! Сейчас я устрою ${player.name} бурю.`,
          `Сам напросился — минус симпатия и залп молний!`,
        ],
        seed,
      ),
      sympathyDelta: -(6 + (seed % 5)),
      emotion: 'angry',
    };
  }

  if (/(код|питон|python|react|сервер|нейросет|баг|гит|git|программист|алгоритм|api|аниме|дельтарун|андертейл)/i.test(text)) {
    return {
      publicReply: pick(
        [
          `Кьяя, ${player.name}, комплименты про код и аниме — это критический удар прямо в сердечко!`,
          `С-стой, ${player.name}! Говоришь на языке моего процессора… я же сейчас покраснею!`,
        ],
        seed,
      ),
      exclusiveThought: pick(
        [
          `Бинго! ${player.name} знает, чем пробить мой щит.`,
          `Ого… он действительно хорош. Надо не спалиться!`,
        ],
        seed,
      ),
      sympathyDelta: 10 + (seed % 5),
      emotion: 'blush',
    };
  }

  if (/(ужин|вино|кофе|закат|цветы|розы|музык|танц|поцелуй|звёзд|звезд|луна|путешеств|море|ночь|стих)/i.test(text)) {
    return {
      publicReply: pick(
        [
          `М-мм, ${player.name}… ты знаешь, как закружить голову! Лови мои сердца!`,
          `Звучит до опасного романтично, ${player.name}… Попробуй устоять перед этим!`,
        ],
        seed,
      ),
      exclusiveThought: pick(
        [
          `Ой, пульс подскочил… ${player.name} уверенно идёт к +100!`,
          `Ах, если он не перестанет, я точно сдамся.`,
        ],
        seed,
      ),
      sympathyDelta: 11 + (seed % 5),
      emotion: 'blush',
    };
  }

  if (/(красив|прекрасн|очароват|богин|шикарн|умн|лучш|неотразим|улыбк|глаз|голос|люблю|мила|тянк)/i.test(text)) {
    const rival = leader.id !== input.playerId && leader.sympathy > 10 ? leader.name : others[seed % others.length].name;
    return {
      publicReply: pick(
        [
          `Фу-фу, ${player.name}, льстишь как бог! ${rival}, записывай, пока не поздно!`,
          `Ого, прямо в цель, ${player.name}. Но поцелуй всё равно придётся заслужить!`,
        ],
        seed,
      ),
      exclusiveThought: pick(
        [
          `Приятно до мурашек… но пока ещё подразню его!`,
          `${player.name} умеет попадать в ритм. Интересно, надолго ли?`,
        ],
        seed,
      ),
      sympathyDelta: 8 + (seed % 5),
      emotion: seed % 2 === 0 ? 'blush' : 'smug',
    };
  }

  if (text.length <= 8 || /^(привет|ку|хай|здарова|прив|ок|да|нет|хз|лол|\?+)$/i.test(text)) {
    return {
      publicReply: pick(
        [
          `Серьёзно, ${player.name}? Это вся твоя атака? Даже у слайма флирт смелее!`,
          `Слабовато для героя, ${player.name}. Попробуй снова — я пока разомнусь!`,
        ],
        seed,
      ),
      exclusiveThought: pick(
        [
          `Скучновато… придётся его расшевелить шпильками.`,
          `Пока ноль искры. Жду нормального хода!`,
        ],
        seed,
      ),
      sympathyDelta: -2 + (seed % 4),
      emotion: 'smug',
    };
  }

  const lengthBonus = Math.min(4, Math.floor(text.length / 25));
  const delta = 5 + lengthBonus + (seed % 4);
  return {
    publicReply: pick(
      [
        `Неплохой ход, ${player.name}! Заинтриговал — посмотрим, как справишься с моим ответом!`,
        `О, дерзко и со вкусом, ${player.name}. Я принимаю вызов!`,
        `Смотри-ка, ${player.name} держит марку. Проверим твою реакцию!`,
      ],
      seed,
    ),
    exclusiveThought: pick(
      [
        `Чувствуется характер! ${player.name} точно не статист.`,
        `Пожалуй, стоит понаблюдать за ${player.name} повнимательнее.`,
        `Кто же первым доберётся до +100? Ставки растут!`,
      ],
      seed,
    ),
    sympathyDelta: clamp(delta, DELTA_MIN, DELTA_MAX),
    emotion: delta >= 9 ? 'blush' : seed % 2 === 0 ? 'neutral' : 'smug',
  };
}
