import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';

function secret(){const v=process.env.JWT_SECRET;if((process.env.NODE_ENV==='production'||process.env.VERCEL)&&(!v||v.length<32))throw new Error('JWT_SECRET must have at least 32 characters');return v||'local-development-only-secret';}

export function signToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      userId: user.userId,
    },
    secret(),
    { expiresIn: '7d' }
  );
}

export async function authRequired(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const token = authHeader.split(' ')[1];
    const payload = jwt.verify(token, secret());

    const user = await User.findById(payload.sub);
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    req.user = user;
    next();
  } catch (err) {
    console.error(err);
    return res.status(401).json({ message: 'Invalid token' });
  }
}
