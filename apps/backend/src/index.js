const { seed } = require('../database/seeds/apps-and-modules');
const rbac = require('./constants/rbac-app-matrix');
const {
  resolveOrganizationRoleId,
  assignMembershipRole,
  ORG_ROLE_UID,
  ORG_MEMBERSHIP_UID,
} = require('./utils/organization-role');
const redis = require('./utils/redis');
const { platformMode, isSaas } = require('./utils/platform');
const { ensureSaasCatalog } = require('./utils/saas-catalog');

module.exports = {
  /**
   * An asynchronous register function that runs before
   * your application is initialized.
   *
   * This gives you an opportunity to extend code.
   */
  register(/*{ strapi }*/) {},

  /**
   * An asynchronous bootstrap function that runs before
   * your application gets started.
   *
   * This gives you an opportunity to set up your data model,
   * run jobs, or perform some special logic.
   */
  async bootstrap({ strapi }) {
    console.log(`🚀 Strapi is bootstrapping (PLATFORM_MODE=${platformMode()})...`);

    // Tests only (`node --test` sets NODE_TEST_CONTEXT): Strapi's upload plugin schedules a weekly-metrics
    // job 15s after boot on a fresh DB; it throws "strapi is not defined" and kills the test process.
    if (process.env.NODE_TEST_CONTEXT) {
      try {
        strapi.cron.remove('uploadWeekly');
      } catch (_) {
        /* job not registered */
      }
    }

    // G10: AI auto-capture on new CRM comments / meeting notes (SaaS only, debounced).
    try {
      require('./utils/ai/auto-capture').registerCaptureHooks(strapi);
    } catch (e) {
      console.warn('ai auto-capture hooks not registered:', e?.message || e);
    }

    // G18: AI call coach runs when a recorded call completes (SaaS + AI_ENABLED only; failures are stored on the call).
    try {
      require('./utils/call-coach/service').registerCallHook(strapi);
    } catch (e) {
      console.warn('call coach hook not registered:', e?.message || e);
    }

    // W14: retainer usage alerts (80% / 100%) every 15 minutes.
    try {
      strapi.cron.add({
        retainerAlerts: {
          task: async ({ strapi: s }) => {
            try {
              const n = await require('./utils/retainers').checkRetainerAlerts(s);
              if (n) s.log.info(`[cron] retainer alerts sent: ${n}`);
            } catch (e) {
              s.log.error(`[cron] retainer alerts failed: ${e?.message || e}`);
            }
          },
          options: { rule: '*/15 * * * *' },
        },
      });
    } catch (e) {
      console.warn('retainer cron not registered:', e?.message || e);
    }

    // W22: project margin below target alerts (Business plan), hourly; once per project per month.
    try {
      strapi.cron.add({
        marginAlerts: {
          task: async ({ strapi: s }) => {
            try {
              const n = await require('./utils/profitability').checkMarginAlerts(s);
              if (n) s.log.info(`[cron] margin alerts sent: ${n}`);
            } catch (e) {
              s.log.error(`[cron] margin alerts failed: ${e?.message || e}`);
            }
          },
          options: { rule: '5 * * * *' },
        },
      });
    } catch (e) {
      console.warn('margin alert cron not registered:', e?.message || e);
    }

    if (redis.isRedisConfigured()) {
      const hostHint = (redis.resolveRedisUrl() || '').replace(/:[^:@]+@/, ':****@');
      try {
        const ok = await redis.ping();
        console.log(ok ? `✅ Redis connected (${hostHint})` : '⚠️ Redis configured but ping failed');
      } catch (e) {
        console.warn('⚠️ Redis unavailable — API will run without cache:', e?.message || e);
      }
    } else {
      console.log('ℹ️ Redis not configured (optional). Set REDIS_URL to enable caching.');
    }

    const forceSeed = process.env.SEED_DATA === 'true';
    let runSeed = forceSeed;
    if (!runSeed) {
      const anyApp = await strapi.entityService.findMany('api::app.app', { limit: 1 });
      runSeed = !anyApp?.length;
    }

    if (runSeed) {
      console.log(
        forceSeed
          ? '🌱 Running database seeds (SEED_DATA=true)...'
          : '🌱 No apps in database — running default app/module seeds...'
      );
      try {
        await seed(strapi);
      } catch (error) {
        console.error('❌ Seeding failed:', error);
      }
    }

    if (isSaas()) {
      try {
        await ensureSaasCatalog(strapi);
      } catch (error) {
        console.error('❌ Could not prepare the SaaS app catalogue:', error);
      }
    }

    // Seed default organization roles for membership templates
    try {
      const defaultOrgRoles = [
        {
          name: 'Admin',
          code: 'admin',
          accessLevel: 'high',
          description: 'Full organization administration access.',
          isSystem: true,
        },
        {
          name: 'Manager',
          code: 'manager',
          accessLevel: 'medium',
          description: 'Operational management access with limited administration.',
          isSystem: true,
        },
        {
          name: 'Member',
          code: 'member',
          accessLevel: 'basic',
          description: 'Standard member access to assigned workspace features.',
          isSystem: true,
        },
      ];

      for (const role of defaultOrgRoles) {
        const perms = rbac.defaultPermissionsForSystemCode(role.code);
        const existing = await strapi.entityService.findMany(ORG_ROLE_UID, {
          filters: {
            $and: [{ name: role.name }, { organization: { $null: true } }],
          },
          limit: 1,
        });
        if (existing.length === 0) {
          await strapi.entityService.create(ORG_ROLE_UID, {
            data: { ...role, permissions: perms },
          });
        } else {
          /** @type {any} */
          const row = existing[0];
          const empty =
            !row.permissions ||
            (typeof row.permissions === 'object' && Object.keys(row.permissions).length === 0);
          if (empty) {
            await strapi.entityService.update(ORG_ROLE_UID, row.id, {
              data: { permissions: perms },
            });
          }
        }
      }

      const memberRoleId = await resolveOrganizationRoleId(strapi, 'Member');
      const memberships = await strapi.entityService.findMany(ORG_MEMBERSHIP_UID, {
        populate: {
          role: true,
          user: { fields: ['id'] },
          organization: { populate: { owner: { fields: ['id'] } } },
        },
        limit: 1000,
      });

      for (const membership of memberships) {
        /** @type {any} */
        const row = membership;
        const userId = typeof row.user === 'object' ? row.user?.id : row.user;
        const org = row.organization;
        const ownerId = typeof org?.owner === 'object' ? org.owner?.id : org?.owner;
        const isOwner = userId && ownerId && String(userId) === String(ownerId);
        const roleCode = String(row.role?.code || '').toLowerCase();
        const hasRole = Boolean(row.role?.id || row.role);

        if (isOwner) {
          if (!hasRole || roleCode === 'member') {
            await assignMembershipRole(strapi, row.id, 'Admin');
          }
          continue;
        }

        if (!hasRole) {
          await assignMembershipRole(strapi, row.id, memberRoleId);
        }
      }
    } catch (e) {
      console.warn('⚠️ Could not seed organization roles:', e?.message || e);
    }

    // Allow REST access to direct-messages (custom JWT in middleware; Strapi sees unauthenticated)
    try {
      const roleTypes = ['public', 'authenticated'];
      const actions = [
        'api::direct-message.direct-message.find',
        'api::direct-message.direct-message.findOne',
        'api::direct-message.direct-message.create',
      ];
      for (const type of roleTypes) {
        const role = await strapi.db.query('plugin::users-permissions.role').findOne({
          where: { type },
        });
        if (!role) continue;
        for (const action of actions) {
          const existing = await strapi.db.query('plugin::users-permissions.permission').findOne({
            where: { action, role: role.id },
          });
          if (existing) continue;
          await strapi.db.query('plugin::users-permissions.permission').create({
            data: { action, role: role.id, enabled: true },
          });
        }
      }
    } catch (e) {
      console.warn('⚠️ Could not auto-grant direct-message permissions:', e?.message || e);
    }

    // Auto-grant public/authenticated access to org-scoped content actions (org + RBAC enforced in controllers)
    try {
      const orgContentActions = [
        'api::invoice.invoice.find', 'api::invoice.invoice.findOne', 'api::invoice.invoice.create', 'api::invoice.invoice.update', 'api::invoice.invoice.delete',
        'api::document.document.find', 'api::document.document.findOne', 'api::document.document.create', 'api::document.document.update', 'api::document.document.delete',
        'api::project.project.find', 'api::project.project.findOne', 'api::project.project.create', 'api::project.project.update', 'api::project.project.delete',
        'api::task.task.find', 'api::task.task.findOne', 'api::task.task.create', 'api::task.task.update', 'api::task.task.delete', 'api::task.task.timerStart', 'api::task.task.timerStop',
      ];

      const roleTypes = ['public', 'authenticated'];
      for (const type of roleTypes) {
        const role = await strapi.db.query('plugin::users-permissions.role').findOne({ where: { type } });
        if (!role) continue;
        for (const action of orgContentActions) {
          const existing = await strapi.db.query('plugin::users-permissions.permission').findOne({ where: { action, role: role.id } });
          if (existing) continue;
          await strapi.db.query('plugin::users-permissions.permission').create({ data: { action, role: role.id, enabled: true } });
        }
      }
      console.log('✅ Org content permissions granted');
    } catch (e) {
      console.warn('⚠️ Could not auto-grant org content permissions:', e?.message || e);
    }

    // SaaS: permanent staff accounts + the "Webfudge Systems" org for every PLATFORM_ADMIN_EMAILS entry.
    try {
      const result = await require('./utils/platform-admin-bootstrap').bootstrapPlatformAdmins(strapi);
      if (result) {
        console.log(
          `✅ Platform admins ready (emails=${result.emails}, org=${result.organization}, subscriptions touched=${result.subscriptionsChanged})`
        );
      }
    } catch (e) {
      console.error('❌ Platform admin bootstrap failed (existing data untouched):', e?.message || e);
    }

    // W1: Workspace → Project → Task list hierarchy. Idempotent; only fills empty relations.
    try {
      const stats = await require('./utils/workspaces').bootstrapWorkspaceHierarchy(strapi);
      console.log(
        `✅ Workspaces ready (orgs=${stats.orgs}, new workspaces=${stats.workspacesCreated}, projects attached=${stats.projectsAttached}, new lists=${stats.listsCreated}, tasks attached=${stats.tasksAttached})`
      );
    } catch (e) {
      console.error('❌ Workspace bootstrap failed (existing data untouched):', e?.message || e);
    }

    // Items from Fudge Invoice join the one product list that Grow and Invoice share. Idempotent.
    try {
      const { mergeInvoiceItems, repairZeroTotals } = require('./utils/invoice-items-merge');
      const fixed = await repairZeroTotals(strapi);
      if (fixed) console.log(`✅ Invoice totals worked out again for ${fixed} invoices stored with zero`);
      const moved = await mergeInvoiceItems(strapi);
      if (moved) console.log(`✅ Invoice items joined the product list (${moved} moved)`);
    } catch (e) {
      console.error('❌ Invoice items could not join the product list (existing data untouched):', e?.message || e);
    }

    console.log('✅ Bootstrap complete!');
  },

  async destroy() {
    await redis.disconnect();
  },
};
