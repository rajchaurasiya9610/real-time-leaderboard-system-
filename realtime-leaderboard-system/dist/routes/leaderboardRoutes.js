"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerLeaderboardRoutes = registerLeaderboardRoutes;
const respond_1 = require("../http/respond");
const leaderboardService_1 = require("../services/leaderboardService");
const middleware_1 = require("../auth/middleware");
const types_1 = require("../types");
function parsePeriod(raw, fallback = 'alltime') {
    const value = raw ?? fallback;
    if (!(0, leaderboardService_1.isValidPeriod)(value)) {
        throw new types_1.HttpError(400, 'period must be one of: daily, weekly, monthly, alltime');
    }
    return value;
}
function parseLimit(raw, fallback = 10, max = 100) {
    const n = Number(raw ?? fallback);
    if (!Number.isFinite(n) || n < 1)
        return fallback;
    return Math.min(Math.floor(n), max);
}
function registerLeaderboardRoutes(router, leaderboard) {
    // scope is a game id (e.g. "reaction_time") or the literal "global"
    router.get('/api/leaderboard/:scope', async (req, res) => {
        const period = parsePeriod(req.query.get('period'));
        const limit = parseLimit(req.query.get('limit'));
        (0, respond_1.sendJson)(res, 200, leaderboard.getLeaderboard(req.params.scope, period, limit));
    });
    router.get('/api/rank/:scope', (0, middleware_1.requireAuth)(async (req, res) => {
        const period = parsePeriod(req.query.get('period'));
        (0, respond_1.sendJson)(res, 200, leaderboard.getRank(req.params.scope, period, req.user.sub));
    }));
}
