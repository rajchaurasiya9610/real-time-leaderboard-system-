"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerScoreRoutes = registerScoreRoutes;
const respond_1 = require("../http/respond");
const middleware_1 = require("../auth/middleware");
const types_1 = require("../types");
const games_1 = require("../config/games");
function registerScoreRoutes(router, leaderboard) {
    router.post('/api/scores', (0, middleware_1.requireAuth)(async (req, res) => {
        const { game, score } = req.body ?? {};
        if (typeof game !== 'string' || typeof score !== 'number') {
            throw new types_1.HttpError(400, 'game (string) and score (number) are required');
        }
        const result = leaderboard.submitScore(req.user.sub, req.user.username, game, score);
        (0, respond_1.sendJson)(res, 201, result);
    }));
    router.get('/api/history', (0, middleware_1.requireAuth)(async (req, res) => {
        const game = req.query.get('game') ?? undefined;
        const limitRaw = Number(req.query.get('limit') ?? '50');
        const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.floor(limitRaw) : 50;
        (0, respond_1.sendJson)(res, 200, leaderboard.getHistory(req.user.sub, game, limit));
    }));
    router.get('/api/games', async (_req, res) => {
        (0, respond_1.sendJson)(res, 200, (0, games_1.listGames)());
    });
}
