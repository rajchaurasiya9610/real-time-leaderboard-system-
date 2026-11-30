"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerReportRoutes = registerReportRoutes;
const respond_1 = require("../http/respond");
const leaderboardService_1 = require("../services/leaderboardService");
const types_1 = require("../types");
function parsePeriod(raw) {
    const value = raw ?? 'daily';
    if (!(0, leaderboardService_1.isValidPeriod)(value)) {
        throw new types_1.HttpError(400, 'period must be one of: daily, weekly, monthly, alltime');
    }
    return value;
}
function registerReportRoutes(router, leaderboard, scheduler) {
    // On-demand: "the top players report for a specific period" from the requirements.
    router.get('/api/reports/top-players', async (req, res) => {
        const scope = req.query.get('scope') ?? 'global';
        const period = parsePeriod(req.query.get('period'));
        const limitRaw = Number(req.query.get('limit') ?? 10);
        const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 100) : 10;
        (0, respond_1.sendJson)(res, 200, leaderboard.getLeaderboard(scope, period, limit));
    });
    // The scheduler's archive of past auto-generated (and manually triggered) snapshots.
    router.get('/api/reports/history', async (req, res) => {
        const limitRaw = Number(req.query.get('limit') ?? 20);
        const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(Math.floor(limitRaw), 100) : 20;
        (0, respond_1.sendJson)(res, 200, scheduler.history(limit));
    });
    router.post('/api/reports/generate', async (_req, res) => {
        (0, respond_1.sendJson)(res, 201, scheduler.generate('manual'));
    });
}
