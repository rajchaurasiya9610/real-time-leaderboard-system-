"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GAMES = void 0;
exports.listGames = listGames;
exports.getGame = getGame;
const types_1 = require("../types");
/**
 * The three test games. Each one's raw score means something different
 * (milliseconds, click count, correct answers) and "better" points in
 * different directions, so `toPoints` normalizes every game onto the
 * same higher-is-better scale. That's what makes a single global
 * leaderboard across different games meaningful — see the README
 * section "How scoring across different games works" for the reasoning.
 */
exports.GAMES = {
    reaction_time: {
        id: 'reaction_time',
        label: 'Reaction Time',
        unit: 'ms',
        rawIsBetterWhen: 'lower',
        toPoints: (ms) => Math.max(0, Math.round(1000 - ms)),
        formatRaw: (ms) => `${Math.round(ms)} ms`,
    },
    click_speed: {
        id: 'click_speed',
        label: 'Click Speed',
        unit: 'clicks / 5s',
        rawIsBetterWhen: 'higher',
        toPoints: (clicks) => Math.round(clicks * 10),
        formatRaw: (clicks) => `${Math.round(clicks)} clicks`,
    },
    quick_math: {
        id: 'quick_math',
        label: 'Quick Math Sprint',
        unit: 'correct / 30s',
        rawIsBetterWhen: 'higher',
        toPoints: (correct) => Math.round(correct * 20),
        formatRaw: (correct) => `${Math.round(correct)} correct`,
    },
};
function listGames() {
    return Object.values(exports.GAMES);
}
function getGame(id) {
    const game = exports.GAMES[id];
    if (!game) {
        throw new types_1.HttpError(400, `Unknown game "${id}". Valid games: ${Object.keys(exports.GAMES).join(', ')}`);
    }
    return game;
}
