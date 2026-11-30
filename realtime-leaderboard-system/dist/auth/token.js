"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.issueToken = issueToken;
exports.verifyToken = verifyToken;
const crypto_1 = __importDefault(require("crypto"));
/**
 * A small, dependency-free stand-in for a signed JWT (HS256). It
 * produces the same three-part, base64url, HMAC-signed shape as the
 * `jsonwebtoken` package would, so swapping to that library later is a
 * drop-in change. See the README section "On the hand-rolled auth
 * token" for why this project doesn't use `jsonwebtoken` directly.
 */
const SECRET = process.env.AUTH_SECRET || 'dev-secret-change-me-in-production';
const DEFAULT_TTL_SECONDS = 60 * 60 * 24; // 24h
function base64url(input) {
    return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function base64urlDecode(input) {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(padded, 'base64');
}
function sign(headerAndPayload) {
    return crypto_1.default
        .createHmac('sha256', SECRET)
        .update(headerAndPayload)
        .digest('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}
function issueToken(userId, username, ttlSeconds = DEFAULT_TTL_SECONDS) {
    const header = { alg: 'HS256', typ: 'JWT' };
    const now = Math.floor(Date.now() / 1000);
    const payload = { sub: userId, username, iat: now, exp: now + ttlSeconds };
    const headerPart = base64url(JSON.stringify(header));
    const payloadPart = base64url(JSON.stringify(payload));
    const signature = sign(`${headerPart}.${payloadPart}`);
    return `${headerPart}.${payloadPart}.${signature}`;
}
function verifyToken(token) {
    const parts = token.split('.');
    if (parts.length !== 3)
        return null;
    const [headerPart, payloadPart, signature] = parts;
    const expected = sign(`${headerPart}.${payloadPart}`);
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto_1.default.timingSafeEqual(sigBuf, expBuf)) {
        return null;
    }
    try {
        const payload = JSON.parse(base64urlDecode(payloadPart).toString('utf-8'));
        if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp)
            return null;
        return payload;
    }
    catch {
        return null;
    }
}
