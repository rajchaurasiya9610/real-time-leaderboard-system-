"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const http_1 = __importDefault(require("http"));
const path_1 = __importDefault(require("path"));
const router_1 = require("./http/router");
const body_1 = require("./http/body");
const static_1 = require("./http/static");
const respond_1 = require("./http/respond");
const sseHub_1 = require("./realtime/sseHub");
const userService_1 = require("./services/userService");
const leaderboardService_1 = require("./services/leaderboardService");
const reportScheduler_1 = require("./services/reportScheduler");
const authRoutes_1 = require("./routes/authRoutes");
const scoreRoutes_1 = require("./routes/scoreRoutes");
const leaderboardRoutes_1 = require("./routes/leaderboardRoutes");
const reportRoutes_1 = require("./routes/reportRoutes");
const persistence_1 = require("./store/persistence");
const types_1 = require("./types");
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path_1.default.join(__dirname, '..', 'public');
const REPORT_INTERVAL_MS = Number(process.env.REPORT_INTERVAL_MS) || 24 * 60 * 60 * 1000; // daily by default
// --- wire up services, restoring any previously saved state ---
const saved = (0, persistence_1.loadState)();
const users = new userService_1.UserService(saved?.users ?? []);
const sse = new sseHub_1.SseHub();
const leaderboard = new leaderboardService_1.LeaderboardService(users, sse);
if (saved)
    leaderboard.restore(saved);
const scheduler = new reportScheduler_1.ReportScheduler(leaderboard, REPORT_INTERVAL_MS, persistAll);
if (saved?.reports)
    scheduler.restore(saved.reports);
function persistAll() {
    const state = {
        users: users.all(),
        ...leaderboard.serialize(),
        reports: scheduler.serialize(),
    };
    (0, persistence_1.scheduleSave)(() => state);
}
// --- routes ---
const router = new router_1.Router();
(0, authRoutes_1.registerAuthRoutes)(router, users);
(0, scoreRoutes_1.registerScoreRoutes)(router, leaderboard);
(0, leaderboardRoutes_1.registerLeaderboardRoutes)(router, leaderboard);
(0, reportRoutes_1.registerReportRoutes)(router, leaderboard, scheduler);
router.get('/api/health', async (_req, res) => {
    (0, respond_1.sendJson)(res, 200, { status: 'ok', time: new Date().toISOString(), liveListeners: sse.clientCount });
});
router.get('/api/stream', async (_req, res) => {
    sse.subscribe(res);
});
function maybePersist(method) {
    // GETs never mutate state, so only bother persisting after everything else.
    if (method !== 'GET')
        persistAll();
}
const server = http_1.default.createServer(async (req, res) => {
    try {
        const url = new URL(req.url || '/', `http://localhost:${PORT}`);
        if (url.pathname.startsWith('/api/')) {
            const method = req.method || 'GET';
            const match = router.match(method, url.pathname);
            if (!match) {
                (0, respond_1.sendJson)(res, 404, { error: `No route for ${method} ${url.pathname}` });
                return;
            }
            const appReq = req;
            appReq.params = match.params;
            appReq.query = url.searchParams;
            const contentType = req.headers['content-type'] || '';
            appReq.body = method !== 'GET' && contentType.includes('application/json') ? await (0, body_1.readJsonBody)(req) : {};
            await match.handler(appReq, res);
            maybePersist(method);
        }
        else {
            (0, static_1.serveStatic)(req, res, PUBLIC_DIR);
        }
    }
    catch (err) {
        const status = err instanceof types_1.HttpError ? err.status : 500;
        const message = err instanceof Error ? err.message : 'Internal server error';
        if (status >= 500)
            console.error('[server] unhandled error:', err);
        (0, respond_1.sendJson)(res, status, { error: message });
    }
});
server.listen(PORT, () => {
    console.log(`Real-time Leaderboard System listening on http://localhost:${PORT}`);
    scheduler.start();
});
function shutdown() {
    console.log('\nShutting down, saving state...');
    scheduler.stop();
    (0, persistence_1.saveNow)({
        users: users.all(),
        ...leaderboard.serialize(),
        reports: scheduler.serialize(),
    });
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
