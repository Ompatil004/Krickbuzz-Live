import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../config/env.js';

const DEFAULT_TIMEOUT_MS = 8000;
const MAX_CONCURRENT_REQUESTS = 3;
const MAX_RETRIES = 2;

let activeRequests = 0;
const waitQueue = [];

function acquireSlot() {
  if (activeRequests < MAX_CONCURRENT_REQUESTS) {
    activeRequests += 1;
    return Promise.resolve();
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

async function callGroq({ systemPrompt, userPrompt, timeoutMs }) {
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
        model: env.GROQ_MODEL,
        messages,
        temperature: 0.4,
        max_tokens: 150,
      }),
    }),
    timeoutMs
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => response.statusText);
    throw new Error(`Groq API error (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error('Empty response from Groq');
  }
  return text;
}

async function callGemini({ systemPrompt, userPrompt, timeoutMs }) {
  const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({
    model: env.GEMINI_MODEL,
    ...(systemPrompt ? { systemInstruction: systemPrompt } : {}),
  });

  const result = await withTimeout(model.generateContent(userPrompt), timeoutMs);
  const text = result?.response?.text?.()?.trim();
  if (!text) {
    throw new Error('Empty response from Gemini');
  }
  return text;
}

/**
 * Reusable AI text generation (Groq primary when GROQ_API_KEY is set, Gemini fallback)
 * with bounded concurrency, timeout, and exponential backoff.
 */
export const geminiService = {
  async generateText({ systemPrompt, userPrompt, timeoutMs = DEFAULT_TIMEOUT_MS }) {
    const useGroq = isGroqConfigured();
    if (!useGroq && !isGeminiConfigured()) {
      throw new Error('No AI API key configured');
    }

    await acquireSlot();
    try {
      let lastError;
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
          return useGroq
            ? await callGroq({ systemPrompt, userPrompt, timeoutMs })
            : await callGemini({ systemPrompt, userPrompt, timeoutMs });
        } catch (err) {
          lastError = err;
          if (attempt < MAX_RETRIES) {
            const backoffMs = 250 * Math.pow(2, attempt);
            await sleep(backoffMs);
          }
        }
      }

      throw lastError || new Error('AI generation failed');
    } finally {
      releaseSlot();
    }
  },
};
