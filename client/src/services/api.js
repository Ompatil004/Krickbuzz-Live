import axios from 'axios';
import { getApiBaseUrl } from '../config/env';

const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';

const api = axios.create({
  baseURL: getApiBaseUrl(),
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getStoredAuth() {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const rawUser = localStorage.getItem(USER_KEY);
    const user = rawUser ? JSON.parse(rawUser) : null;
    return { token, user };
  } catch {
    return { token: null, user: null };
  }
}

export function setStoredAuth(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStoredAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

// Health
export const checkHealth = () => api.get('/health').then((r) => r.data);

// Auth
export const signupApi = (payload) => api.post('/auth/signup', payload).then((r) => r.data);
export const loginApi = (payload) => api.post('/auth/login', payload).then((r) => r.data);

// Matches & Balls
export const getMatchesApi = () => api.get('/matches').then((r) => r.data);

export const getMatchApi = (matchId = 'demo') =>
  api.get(`/matches/${matchId}`).then((r) => r.data);

export const getMatchBallsApi = (matchId = 'demo', since = 0) =>
  api.get(`/matches/${matchId}/balls`, { params: { since } }).then((r) => r.data);

// Predictions & Leaderboard
export const submitPredictionApi = (matchId, payload) =>
  api.post(`/matches/${matchId}/predictions`, payload).then((r) => r.data);

export const getMyPredictionsApi = (matchId = 'demo') =>
  api.get(`/matches/${matchId}/predictions/me`).then((r) => r.data);

export const getLeaderboardApi = (matchId = 'demo') =>
  api.get(`/matches/${matchId}/leaderboard`).then((r) => r.data);

// Ask the Match
export const askMatchApi = (matchId, question) =>
  api.post(`/matches/${matchId}/ask`, { question }).then((r) => r.data);

// Fan Chat
export const getChatMessagesApi = (matchId = 'demo', limit = 50) =>
  api.get(`/matches/${matchId}/chat`, { params: { limit } }).then((r) => r.data);

export const sendChatMessageApi = (matchId, text) =>
  api.post(`/matches/${matchId}/chat`, { text }).then((r) => r.data);

export default api;
