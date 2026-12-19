import jwt from 'jsonwebtoken';
import { config } from '../config';

// Same token format as the Spring backend: HS256, subject = username, custom `tenantId` claim,
// 10-hour expiry. With the same JWT_SECRET, tokens issued by either backend work on the other.
export function generateToken(username: string, tenantId: number): string {
  return jwt.sign({ tenantId }, config.jwtKey, {
    algorithm: 'HS256',
    subject: username,
    expiresIn: `${config.jwtValidityHours}h`,
  });
}

/** Returns the username + tenant if the token is valid and unexpired, otherwise null. */
export function verifyToken(token: string): { username: string; tenantId: number } | null {
  try {
    const payload = jwt.verify(token, config.jwtKey, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    if (!payload.sub || typeof payload.tenantId !== 'number') return null;
    return { username: payload.sub, tenantId: payload.tenantId };
  } catch {
    return null; // bad signature, expired, malformed
  }
}
