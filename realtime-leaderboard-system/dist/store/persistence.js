"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadState = loadState;
exports.scheduleSave = scheduleSave;
exports.saveNow = saveNow;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
// DATA_DIR_OVERRIDE lets the smoke test point this at a scratch
// directory so test runs never touch your real data/db.json.
const DATA_DIR = process.env.DATA_DIR_OVERRIDE || path_1.default.join(__dirname, '..', '..', 'data');
const DATA_FILE = path_1.default.join(DATA_DIR, 'db.json');
function loadState() {
    try {
        if (!fs_1.default.existsSync(DATA_FILE))
            return null;
        const raw = fs_1.default.readFileSync(DATA_FILE, 'utf-8');
        return JSON.parse(raw);
    }
    catch (err) {
        console.error('[persistence] failed to load saved state, starting fresh:', err.message);
        return null;
    }
}
let saveTimer = null;
/** Debounced save: call this on every mutation; the actual disk write
 *  happens 200ms after the last call so a burst of requests only
 *  triggers one write. */
function scheduleSave(getState) {
    if (saveTimer)
        clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        saveTimer = null;
        saveNow(getState());
    }, 200);
    saveTimer.unref?.();
}
function saveNow(state) {
    try {
        if (!fs_1.default.existsSync(DATA_DIR))
            fs_1.default.mkdirSync(DATA_DIR, { recursive: true });
        fs_1.default.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf-8');
    }
    catch (err) {
        console.error('[persistence] failed to save state:', err.message);
    }
}
