"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.UserService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const types_1 = require("../types");
const password_1 = require("../auth/password");
class UserService {
    usersById = new Map();
    idByUsernameLower = new Map();
    constructor(existing = []) {
        for (const user of existing)
            this.index(user);
    }
    index(user) {
        this.usersById.set(user.id, user);
        this.idByUsernameLower.set(user.username.toLowerCase(), user.id);
    }
    register(username, password) {
        const trimmed = username.trim();
        if (trimmed.length < 3 || trimmed.length > 24) {
            throw new types_1.HttpError(400, 'Username must be 3-24 characters');
        }
        if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
            throw new types_1.HttpError(400, 'Username may only contain letters, numbers, and underscores');
        }
        if (password.length < 4) {
            throw new types_1.HttpError(400, 'Password must be at least 4 characters');
        }
        if (this.idByUsernameLower.has(trimmed.toLowerCase())) {
            throw new types_1.HttpError(409, 'That username is already taken');
        }
        const user = {
            id: crypto_1.default.randomUUID(),
            username: trimmed,
            passwordHash: (0, password_1.hashPassword)(password),
            createdAt: new Date().toISOString(),
        };
        this.index(user);
        return user;
    }
    login(username, password) {
        const id = this.idByUsernameLower.get(username.trim().toLowerCase());
        const user = id ? this.usersById.get(id) : undefined;
        if (!user || !(0, password_1.verifyPassword)(password, user.passwordHash)) {
            throw new types_1.HttpError(401, 'Invalid username or password');
        }
        return user;
    }
    getById(id) {
        return this.usersById.get(id);
    }
    all() {
        return Array.from(this.usersById.values());
    }
}
exports.UserService = UserService;
