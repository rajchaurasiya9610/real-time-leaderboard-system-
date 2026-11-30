"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Router = void 0;
/** A small path-to-regex router. No dependency needed for a handful of
 *  routes — this is the entire routing layer Express would otherwise
 *  provide. */
class Router {
    routes = [];
    add(method, pattern, handler) {
        const paramNames = [];
        const regexStr = pattern
            .split('/')
            .map((segment) => {
            if (segment.startsWith(':')) {
                paramNames.push(segment.slice(1));
                return '([^/]+)';
            }
            return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        })
            .join('/');
        this.routes.push({ method, regex: new RegExp(`^${regexStr}$`), paramNames, handler });
    }
    get(pattern, handler) {
        this.add('GET', pattern, handler);
    }
    post(pattern, handler) {
        this.add('POST', pattern, handler);
    }
    match(method, pathname) {
        for (const route of this.routes) {
            if (route.method !== method)
                continue;
            const m = route.regex.exec(pathname);
            if (m) {
                const params = {};
                route.paramNames.forEach((name, i) => {
                    params[name] = decodeURIComponent(m[i + 1]);
                });
                return { handler: route.handler, params };
            }
        }
        return null;
    }
}
exports.Router = Router;
