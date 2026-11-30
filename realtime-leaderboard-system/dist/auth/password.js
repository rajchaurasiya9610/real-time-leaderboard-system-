"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.hashPassword = hashPassword;
exports.verifyPassword = verifyPassword;
const crypto_1 = __importDefault(require("crypto"));
const KEY_LENGTH = 64;
/** Hashes a password with scrypt and a random per-password salt.
 *  Returns "salt:hash" (both hex). Node's built-in `crypto.scrypt` is a
 *  well-vetted KDF, so this needs no external library like bcrypt. */
function hashPassword(password) {
    const salt = crypto_1.default.randomBytes(16).toString('hex');
    const hash = crypto_1.default.scryptSync(password, salt, KEY_LENGTH).toString('hex');
    return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
    const [salt, hash] = stored.split(':');
    if (!salt || !hash)
        return false;
    const hashBuffer = Buffer.from(hash, 'hex');
    const candidateBuffer = crypto_1.default.scryptSync(password, salt, KEY_LENGTH);
    return hashBuffer.length === candidateBuffer.length && crypto_1.default.timingSafeEqual(hashBuffer, candidateBuffer);
}
