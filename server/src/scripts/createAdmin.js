import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { connectDatabase } from '../config/db.js';
import User from '../models/User.js';

async function bootstrapAdmin() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || 'Admin';

  if (!email || !password) {
    console.error('ADMIN_EMAIL and ADMIN_PASSWORD environment variables are required.');
    process.exit(1);
  }

  if (password.length < 8) {
    console.error('ADMIN_PASSWORD must be at least 8 characters.');
    process.exit(1);
  }

  await connectDatabase(env.MONGODB_URI);

  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role === 'admin') {
      console.log(`[Admin Bootstrap] Admin account already exists for ${email}`);
    } else {
      console.log(`[Admin Bootstrap] Account exists for ${email} with role "${existing.role}". Promoting to admin.`);
      existing.role = 'admin';
      await existing.save();
    }
  } else {
    const passwordHash = await bcrypt.hash(password, 10);
    await User.create({
      name,
      email,
      passwordHash,
      role: 'admin',
    });
    console.log(`[Admin Bootstrap] Created admin account for ${email}`);
  }

  await mongoose.disconnect();
}

bootstrapAdmin().catch((err) => {
  console.error('[Admin Bootstrap] Error:', err.message);
  process.exit(1);
});
