import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { env } from '../config/env.js';

const SALT_ROUNDS = 10;

function createHttpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export function signToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

function formatUserResponse(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

export async function signupUser({ name, email, password }) {
  const existing = await User.findOne({ email });
  if (existing) {
    throw createHttpError('An account with this email already exists', 409);
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  // Public signup must ALWAYS create a fan; never accept role from client input
  const user = await User.create({
    name,
    email,
    passwordHash,
    role: 'fan',
  });

  const token = signToken(user);

  return {
    token,
    user: formatUserResponse(user),
  };
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw createHttpError('Invalid email or password', 401);
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw createHttpError('Invalid email or password', 401);
  }

  const token = signToken(user);

  return {
    token,
    user: formatUserResponse(user),
  };
}
