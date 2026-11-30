"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerAuthRoutes = registerAuthRoutes;
const respond_1 = require("../http/respond");
const token_1 = require("../auth/token");
const middleware_1 = require("../auth/middleware");
const types_1 = require("../types");
function registerAuthRoutes(router, users) {
    router.post('/api/auth/register', async (req, res) => {
        const { username, password } = req.body ?? {};
        if (typeof username !== 'string' || typeof password !== 'string') {
            throw new types_1.HttpError(400, 'username and password are required strings');
        }
        const user = users.register(username, password);
        const token = (0, token_1.issueToken)(user.id, user.username);
        (0, respond_1.sendJson)(res, 201, { token, user: { id: user.id, username: user.username } });
    });
    router.post('/api/auth/login', async (req, res) => {
        const { username, password } = req.body ?? {};
        if (typeof username !== 'string' || typeof password !== 'string') {
            throw new types_1.HttpError(400, 'username and password are required strings');
        }
        const user = users.login(username, password);
        const token = (0, token_1.issueToken)(user.id, user.username);
        (0, respond_1.sendJson)(res, 200, { token, user: { id: user.id, username: user.username } });
    });
    router.get('/api/me', (0, middleware_1.requireAuth)(async (req, res) => {
        const user = users.getById(req.user.sub);
        if (!user)
            throw new types_1.HttpError(404, 'User not found');
        (0, respond_1.sendJson)(res, 200, { id: user.id, username: user.username, createdAt: user.createdAt });
    }));
}
