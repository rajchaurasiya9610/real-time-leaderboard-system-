"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportScheduler = void 0;
const crypto_1 = __importDefault(require("crypto"));
/**
 * The "Scheduling" part of the project: on an interval (daily by
 * default, configurable via REPORT_INTERVAL_MS), snapshot the top 10
 * global players for "today" and append it to a report history. A
 * manual trigger is also exposed via POST /api/reports/generate so you
 * don't have to wait a full day to see the feature work while testing.
 * This project uses a plain `setInterval` instead of the `node-cron`
 * package — see the README section "On the hand-rolled scheduler".
 */
class ReportScheduler {
    leaderboard;
    intervalMs;
    onReportsChanged;
    reports = [];
    timer = null;
    constructor(leaderboard, intervalMs, onReportsChanged) {
        this.leaderboard = leaderboard;
        this.intervalMs = intervalMs;
        this.onReportsChanged = onReportsChanged;
    }
    start() {
        this.generate('scheduled'); // one immediately, so there's always something to look at
        this.timer = setInterval(() => this.generate('scheduled'), this.intervalMs);
        this.timer.unref?.();
    }
    stop() {
        if (this.timer)
            clearInterval(this.timer);
        this.timer = null;
    }
    generate(trigger) {
        const snapshot = this.leaderboard.getLeaderboard('global', 'daily', 10);
        const record = { id: crypto_1.default.randomUUID(), trigger, ...snapshot };
        this.reports.push(record);
        this.onReportsChanged?.(this.reports);
        return record;
    }
    history(limit = 20) {
        return this.reports.slice(-limit).reverse();
    }
    restore(records) {
        this.reports = records ?? [];
    }
    serialize() {
        return this.reports;
    }
}
exports.ReportScheduler = ReportScheduler;
