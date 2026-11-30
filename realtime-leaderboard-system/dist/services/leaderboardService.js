"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LeaderboardService = void 0;
exports.bucketFor = bucketFor;
exports.isValidPeriod = isValidPeriod;
const sortedSet_1 = require("../store/sortedSet");
const games_1 = require("../config/games");
const types_1 = require("../types");
const PERIODS = ['daily', 'weekly', 'monthly', 'alltime'];
function pad(n) {
    return String(n).padStart(2, '0');
}
function dayBucket(d) {
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
function monthBucket(d) {
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}
/** ISO-8601 week number (Monday-start weeks, week 1 contains the year's first Thursday). */
function isoWeekBucket(d) {
    const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const dayNum = (date.getUTCDay() + 6) % 7; // Monday = 0 ... Sunday = 6
    date.setUTCDate(date.getUTCDate() - dayNum + 3);
    const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
    const firstDayNum = (firstThursday.getUTCDay() + 6) % 7;
    firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3);
    const week = 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * 86400000));
    return `${date.getUTCFullYear()}-W${pad(week)}`;
}
function bucketFor(period, at = new Date()) {
    switch (period) {
        case 'daily':
            return dayBucket(at);
        case 'weekly':
            return isoWeekBucket(at);
        case 'monthly':
            return monthBucket(at);
        case 'alltime':
            return 'alltime';
        default:
            throw new types_1.HttpError(400, `Unknown period: ${period}`);
    }
}
function isValidPeriod(value) {
    return PERIODS.includes(value);
}
/**
 * Owns every leaderboard: one SortedSet per (scope, period, bucket),
 * where scope is either `game:<id>` or `global`. A score submission
 * updates all four periods for its game in one call, and nudges the
 * matching global bucket by the delta if (and only if) it's a new
 * personal best for that game in that period — see submitScore below
 * and the README section "How periods and the global board work".
 */
class LeaderboardService {
    users;
    sse;
    sets = new Map();
    rawScores = new Map();
    history = [];
    constructor(users, sse) {
        this.users = users;
        this.sse = sse;
    }
    key(scope, period, bucket) {
        return `${scope}|${period}|${bucket}`;
    }
    getOrCreateSet(key) {
        let set = this.sets.get(key);
        if (!set) {
            set = new sortedSet_1.SortedSet();
            this.sets.set(key, set);
        }
        return set;
    }
    rawFor(key) {
        let map = this.rawScores.get(key);
        if (!map) {
            map = new Map();
            this.rawScores.set(key, map);
        }
        return map;
    }
    submitScore(userId, username, gameId, rawScore) {
        const game = (0, games_1.getGame)(gameId);
        if (!Number.isFinite(rawScore)) {
            throw new types_1.HttpError(400, 'score must be a finite number');
        }
        const points = game.toPoints(rawScore);
        const now = new Date();
        let isNewBestAllTime = false;
        for (const period of PERIODS) {
            const bucket = bucketFor(period, now);
            const gameKey = this.key(`game:${gameId}`, period, bucket);
            const gameSet = this.getOrCreateSet(gameKey);
            const previousPoints = gameSet.zscore(userId);
            const isNewBest = previousPoints === null || points > previousPoints;
            if (isNewBest) {
                gameSet.zadd(userId, points);
                this.rawFor(gameKey).set(userId, rawScore);
                const delta = points - (previousPoints ?? 0);
                const globalKey = this.key('global', period, bucket);
                this.getOrCreateSet(globalKey).zincrby(userId, delta);
                if (period === 'alltime')
                    isNewBestAllTime = true;
            }
        }
        this.history.push({ userId, username, game: gameId, raw: rawScore, points, timestamp: now.toISOString() });
        this.sse.broadcast('leaderboard-update', { game: gameId });
        return { points, isNewBestAllTime };
    }
    getLeaderboard(scope, period, limit, at = new Date()) {
        const game = scope === 'global' ? null : (0, games_1.getGame)(scope); // throws HttpError(400) if unknown
        const bucket = bucketFor(period, at);
        const key = this.key(scope === 'global' ? 'global' : `game:${scope}`, period, bucket);
        const set = this.sets.get(key);
        const top = set ? set.zrevrange(0, limit - 1) : [];
        const rawMap = this.rawScores.get(key);
        const entries = top.map(({ member, score }, index) => {
            const user = this.users.getById(member);
            const entry = {
                rank: index + 1,
                userId: member,
                username: user?.username ?? 'unknown',
                points: score,
            };
            if (game && rawMap?.has(member)) {
                const raw = rawMap.get(member);
                entry.raw = raw;
                entry.rawFormatted = game.formatRaw(raw);
            }
            return entry;
        });
        return { scope, period, bucket, generatedAt: new Date().toISOString(), entries };
    }
    getRank(scope, period, userId, at = new Date()) {
        const game = scope === 'global' ? null : (0, games_1.getGame)(scope);
        const bucket = bucketFor(period, at);
        const key = this.key(scope === 'global' ? 'global' : `game:${scope}`, period, bucket);
        const set = this.sets.get(key);
        if (!set)
            return { ranked: false };
        const rank = set.zrevrank(userId);
        if (rank === null)
            return { ranked: false };
        const points = set.zscore(userId);
        const result = { ranked: true, rank: rank + 1, points, totalRanked: set.zcard() };
        if (game) {
            const raw = this.rawScores.get(key)?.get(userId);
            if (raw !== undefined) {
                result.raw = raw;
                result.rawFormatted = game.formatRaw(raw);
            }
        }
        return result;
    }
    getHistory(userId, gameId, limit = 50) {
        const filtered = this.history.filter((h) => h.userId === userId && (!gameId || h.game === gameId));
        return filtered.slice(-limit).reverse();
    }
    // --- persistence ---
    serialize() {
        const leaderboardSets = {};
        for (const [key, set] of this.sets)
            leaderboardSets[key] = set.toEntries();
        const rawScores = {};
        for (const [key, map] of this.rawScores)
            rawScores[key] = Array.from(map.entries());
        return { leaderboardSets, rawScores, history: this.history };
    }
    restore(data) {
        for (const [key, entries] of Object.entries(data.leaderboardSets ?? {})) {
            this.sets.set(key, sortedSet_1.SortedSet.fromEntries(entries));
        }
        for (const [key, entries] of Object.entries(data.rawScores ?? {})) {
            this.rawScores.set(key, new Map(entries));
        }
        this.history = data.history ?? [];
    }
}
exports.LeaderboardService = LeaderboardService;
