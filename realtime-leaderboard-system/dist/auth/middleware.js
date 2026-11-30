"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAuth = requireAuth;
const token_1 = require("./token");
const types_1 = require("../types");
function requireAuth(handler) {
    return async (req, res) => {
        const header = req.headers['authorization'];
        const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : null;
        if (!token)
            throw new types_1.HttpError(401, 'Missing Authorization: Bearer <token> header');
        const payload = (0, token_1.verifyToken)(token);
        if (!payload)
            throw new types_1.HttpError(401, 'Invalid or expired token');
        req.user = payload;
        await handler(req, res);
    };
}
