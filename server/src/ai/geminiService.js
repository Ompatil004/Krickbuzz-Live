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

export function isGeminiConfigured() {
  return Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0);
}

function withTimeout(promise, timeoutMs) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Gemini request timed out')), timeoutMs)
    ),
  ]);
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Reusable Gemini text generation with bounded concurrency, timeout, and exponential backoff.
 * Never exposes API keys or raw SDK errors to callers/users.
 */
export const geminiService = {
  async generateText({ systemPrompt, userPrompt, timeoutMs = DEFAULT_TIMEOUT_MS }) {
    if (!isGeminiConfigured()) {
      throw new Error('Gemini API key is not configured');
    }

    await acquireSlot();
    try {
      const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({
        model: env.GEMINI_MODEL,
        ...(systemPrompt ? { systemInstruction: systemPrompt } : {}),
      });

      let lastError;
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        try {
          const result = await withTimeout(
            model.generateContent(userPrompt),
            timeoutMs
          );
          const text = result?.response?.text?.()?.trim();
          if (!text) {
            throw new Error('Empty response from Gemini');
          }
          return text;
        } catch (err) {
          lastError = err;
          if (attempt < MAX_RETRIES) {
            const backoffMs = 250 * Math.pow(2, attempt);
            await sleep(backoffMs);
          }
        }
      }

      throw lastError || new Error('Gemini generation failed');
    } finally {
      releaseSlot();
    }
  },
};
