'use strict';

/**
 * SaaS only. Tenant isolation backstop that runs after jwt-auth and before app-access:
 *  1. Anonymous callers get 401 on every /api route that is not in utils/public-routes.js
 *     (most routes are `auth: false` and rely on the controller to check ctx.state.user).
 *  2. Cross-tenant Strapi plugin routes are closed for app users: content-type-builder, email,
 *     roles, permissions, i18n, upload library listing/deletion, creating or deleting users.
 *  3. /api/users reads and writes only reach the caller or members of the caller's organization;
 *     the global user list is never served (use /api/organizations/:id/users).
 * Internal deployments skip it entirely.
 */

const { isSaas } = require('../utils/platform');
const { findPublicRoute } = require('../utils/public-routes');

const CLOSED_PREFIXES = ['/api/content-type-builder', '/api/email', '/api/roles', '/api/permissions', '/api/i18n', '/api/users-permissions'];

function reject(ctx, status, name, message) {
  ctx.status = status;
  ctx.body = { data: null, error: { status, name, message } };
}

module.exports = (_config, { strapi }) => {
  const saas = isSaas();
  const isMember = async (userId, orgId) =>
    (await strapi.db.query('api::organization-user.organization-user').count({ where: { user: userId, organization: orgId, isActive: true } })) > 0;

  return async (ctx, next) => {
    if (!saas || !ctx.path.startsWith('/api/') || ctx.method === 'OPTIONS') return next();

    if (!ctx.state.user) {
      if (findPublicRoute(ctx.method, ctx.path)) return next();
      return reject(ctx, 401, 'UnauthorizedError', 'Missing or invalid credentials');
    }

    const path = ctx.path.replace(/\/+$/, '');
    if (CLOSED_PREFIXES.some((p) => path === p || path.startsWith(p + '/'))) {
      return reject(ctx, 403, 'ForbiddenError', 'This endpoint is not available');
    }
    if (path === '/api/upload/files' || path.startsWith('/api/upload/files/')) {
      return reject(ctx, 403, 'ForbiddenError', 'The shared media library is not available');
    }
    if (path === '/api/upload' && ctx.method === 'DELETE') return reject(ctx, 403, 'ForbiddenError', 'Not available');

    if (path === '/api/users' || path === '/api/users/count') {
      return reject(ctx, 403, 'ForbiddenError', 'Use /api/organizations/:id/users to list your team');
    }
    const m = path.match(/^\/api\/users\/(\d+)$/);
    if (m) {
      const target = Number(m[1]);
      const self = target === Number(ctx.state.user.id);
      if (ctx.method === 'DELETE' || (!self && !(ctx.state.orgId && (await isMember(target, ctx.state.orgId))))) {
        return reject(ctx, 403, 'ForbiddenError', 'You can only access members of your organization');
      }
    }
    return next();
  };
};
