import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../config/env.js';

const DEFAULT_TIMEOUT_MS = 8000;
const MAX_CONCURRENT_REQUESTS = 1; // Serialized queue to prevent concurrent bursts
const MAX_QUEUE_SIZE = 10; // Bounded queue so interactive calls don't pile up behind stale balls
const MAX_RETRIES = 1;
const GROQ_RPM_LIMIT = 28; // Groq free tier allows ~30 RPM
const GEMINI_RPM_LIMIT = 10;
const RESERVED_INTERACTIVE_SLOTS = 4; // Keep quota available for Ask the Match & Fan Chat moderation
const RPM_WINDOW_MS = 60_000;
const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_MS = 60_000;

let activeRequests = 0;
const waitQueue = [];
const requestTimestamps = [];
const modelCooldownUntil = new Map();
let geminiCooldownUntil = 0;
let consecutiveFailures = 0;
let circuitOpenUntil = 0;

function getGroqCandidateModels() {
  const now = Date.now();
  const candidates = [
    env.GROQ_MODEL,
    'allam-2-7b',
    'openai/gpt-oss-120b',
    'openai/gpt-oss-safeguard-20b',
    'qwen/qwen3.8-27b',
  ].filter(Boolean);
  const unique = [...new Set(candidates)];
  return unique.filter((m) => (modelCooldownUntil.get(m) || 0) <= now);
}

function acquireSlot() {
  if (activeRequests < MAX_CONCURRENT_REQUESTS) {
    activeRequests += 1;
    return Promise.resolve();
  }
  if (waitQueue.length >= MAX_QUEUE_SIZE) {
    return Promise.reject(new Error('AI request queue full; dropping outdated request'));
  }
  return new Promise((resolve) => {
    waitQueue.push(resolve);
  });
}

function releaseSlot() {
  activeRequests = Math.max(0, activeRequests - 1);
  if (waitQueue.length > 0 && activeRequests < MAX_CONCURRENT_REQUESTS) {
    activeRequests += 1;
    const next = waitQueue.shift();
    next();
  }
}

export function isGroqConfigured() {
  return Boolean(env.GROQ_API_KEY && env.GROQ_API_KEY.trim().length > 0);
}

export function isGeminiConfigured() {
  return Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0);
}

function checkGlobalRateLimit(rpmLimit, priority = 'high', now = Date.now()) {
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] >= RPM_WINDOW_MS) {
    requestTimestamps.shift();
  }
  const effectiveLimit =
    priority === 'normal'
      ? Math.max(1, rpmLimit - RESERVED_INTERACTIVE_SLOTS)
      : rpmLimit;
  if (requestTimestamps.length >= effectiveLimit) {
    return false;
  }
  requestTimestamps.push(now);
  return true;
}

function withTimeout(promise, timeoutMs) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('AI request timed out')), timeoutMs)
    ),
  ]);
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseGroqResponse(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.choices) || data.choices.length === 0) {
    throw new Error('Malformed response from Groq: missing choices');
  }

  const choice = data.choices[0];
  const message = choice?.message;
  if (!message || typeof message !== 'object') {
    throw new Error('Malformed response from Groq: missing message');
  }

  if (message.refusal) {
    throw new Error('Groq refused to generate content');
  }

  const text = typeof message.content === 'string' ? message.content.trim() : '';
  if (!text) {
    const reason = choice.finish_reason || 'unknown';
    throw new Error(`Empty response from Groq (finish_reason=${reason})`);
  }

  return text;
}

async function callGroq({ systemPrompt, userPrompt, timeoutMs, model = env.GROQ_MODEL }) {
  const messages = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: userPrompt });

  const response = await withTimeout(
    fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.4,
        max_tokens: 400,
      }),
    }),
    timeoutMs
  );

  if (!response.ok) {
    const retryAfterRaw = response.headers.get('retry-after');
    const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : 0;
    const errText = await response.text().catch(() => response.statusText);
    const err = new Error(`Groq API error (${response.status}): ${errText}`);
    err.status = response.status;
    err.retryAfterMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec * 1000 : 0;
    throw err;
  }

  const data = await response.json();
  return parseGroqResponse(data);
}

async function callGemini({ systemPrompt, userPrompt, timeoutMs }) {
  const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({
    model: env.GEMINI_MODEL,
    ...(systemPrompt ? { systemInstruction: systemPrompt } : {}),
  });

  const result = await withTimeout(model.generateContent(userPrompt), Math.min(timeoutMs, 5000));
  const text = result?.response?.text?.()?.trim();
  if (!text) {
    throw new Error('Empty response from Gemini');
  }
  return text;
}

/**
 * Reusable AI text generation (Groq primary with multi-model fallback, Gemini fallback) with:
 * - Priority-aware RPM rate limiter
 * - Serialized queue (no concurrent bursts)
 * - Per-model 429 cooldowns & circuit breaker
 */
export const geminiService = {
  async generateText({
    systemPrompt,
    userPrompt,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    priority = 'high',
  }) {
    const useGroq = isGroqConfigured();
    const hasGemini = isGeminiConfigured();
    if (!useGroq && !hasGemini) {
      throw new Error('No AI API key configured');
    }

    if (Date.now() < circuitOpenUntil) {
      throw new Error('AI circuit breaker is open');
    }

    await acquireSlot();
    try {
      const rpmLimit = useGroq ? GROQ_RPM_LIMIT : GEMINI_RPM_LIMIT;
      if (!checkGlobalRateLimit(rpmLimit, priority)) {
        throw new Error(`Global AI rate limit (${rpmLimit} RPM) reached`);
      }

      let lastError;

      if (useGroq) {
        const models = getGroqCandidateModels();
        for (const modelName of models) {
          try {
            const text = await callGroq({ systemPrompt, userPrompt, timeoutMs, model: modelName });
            consecutiveFailures = 0;
            return text;
          } catch (err) {
            lastError = err;
            if (err.status === 429 || err.status === 404 || err.message?.includes('Empty response')) {
              const cooldownMs = Math.max(60_000, Math.min(err.retryAfterMs || 0, 15 * 60_000));
              modelCooldownUntil.set(modelName, Date.now() + cooldownMs);
              continue;
            }
          }
        }
      }

      if (hasGemini && Date.now() >= geminiCooldownUntil) {
        for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
          try {
            const text = await callGemini({ systemPrompt, userPrompt, timeoutMs });
            consecutiveFailures = 0;
            return text;
          } catch (err) {
            lastError = err;
            if (
              err.status === 429 ||
              err.message?.includes('429') ||
              err.message?.includes('Quota exceeded')
            ) {
              geminiCooldownUntil = Date.now() + 10 * 60_000;
              break;
            }
            if (attempt < MAX_RETRIES) {
              await sleep(500 * Math.pow(2, attempt));
            }
          }
        }
      }

      consecutiveFailures += 1;
      if (
        priority === 'high' &&
        (lastError?.status === 429 || consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD)
      ) {
        const openMs = Math.min(Math.max(CIRCUIT_OPEN_MS, lastError?.retryAfterMs || 0), 120_000);
        circuitOpenUntil = Date.now() + openMs;
        console.warn(
          `[AI] Circuit breaker opened for ${Math.round(openMs / 1000)}s (status=${lastError?.status || 'error'})`
        );
      }

      throw lastError || new Error('AI generation failed');
    } finally {
      releaseSlot();
    }
  },
};
