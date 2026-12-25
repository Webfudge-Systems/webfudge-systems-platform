import type { Schema, Struct } from '@strapi/strapi'

export interface AdminApiToken extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_api_tokens'
  info: {
    description: ''
    displayName: 'Api Token'
    name: 'Api Token'
    pluralName: 'api-tokens'
    singularName: 'api-token'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    accessKey: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }> &
      Schema.Attribute.DefaultTo<''>
    encryptedKey: Schema.Attribute.Text &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    expiresAt: Schema.Attribute.DateTime
    lastUsedAt: Schema.Attribute.DateTime
    lifespan: Schema.Attribute.BigInteger
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::api-token'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    permissions: Schema.Attribute.Relation<'oneToMany', 'admin::api-token-permission'>
    publishedAt: Schema.Attribute.DateTime
    type: Schema.Attribute.Enumeration<['read-only', 'full-access', 'custom']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'read-only'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface AdminApiTokenPermission extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_api_token_permissions'
  info: {
    description: ''
    displayName: 'API Token Permission'
    name: 'API Token Permission'
    pluralName: 'api-token-permissions'
    singularName: 'api-token-permission'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    action: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::api-token-permission'> &
      Schema.Attribute.Private
    publishedAt: Schema.Attribute.DateTime
    token: Schema.Attribute.Relation<'manyToOne', 'admin::api-token'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface AdminPermission extends Struct.CollectionTypeSchema {
  collectionName: 'admin_permissions'
  info: {
    description: ''
    displayName: 'Permission'
    name: 'Permission'
    pluralName: 'permissions'
    singularName: 'permission'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    action: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    actionParameters: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<{}>
    conditions: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<[]>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::permission'> &
      Schema.Attribute.Private
    properties: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<{}>
    publishedAt: Schema.Attribute.DateTime
    role: Schema.Attribute.Relation<'manyToOne', 'admin::role'>
    subject: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface AdminRole extends Struct.CollectionTypeSchema {
  collectionName: 'admin_roles'
  info: {
    description: ''
    displayName: 'Role'
    name: 'Role'
    pluralName: 'roles'
    singularName: 'role'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    code: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::role'> & Schema.Attribute.Private
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    permissions: Schema.Attribute.Relation<'oneToMany', 'admin::permission'>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    users: Schema.Attribute.Relation<'manyToMany', 'admin::user'>
  }
}

export interface AdminSession extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_sessions'
  info: {
    description: 'Session Manager storage'
    displayName: 'Session'
    name: 'Session'
    pluralName: 'sessions'
    singularName: 'session'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
    i18n: {
      localized: false
    }
  }
  attributes: {
    absoluteExpiresAt: Schema.Attribute.DateTime & Schema.Attribute.Private
    childId: Schema.Attribute.String & Schema.Attribute.Private
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    deviceId: Schema.Attribute.String & Schema.Attribute.Required & Schema.Attribute.Private
    expiresAt: Schema.Attribute.DateTime & Schema.Attribute.Required & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::session'> &
      Schema.Attribute.Private
    origin: Schema.Attribute.String & Schema.Attribute.Required & Schema.Attribute.Private
    publishedAt: Schema.Attribute.DateTime
    sessionId: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.Unique
    status: Schema.Attribute.String & Schema.Attribute.Private
    type: Schema.Attribute.String & Schema.Attribute.Private
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    userId: Schema.Attribute.String & Schema.Attribute.Required & Schema.Attribute.Private
  }
}

export interface AdminTransferToken extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_transfer_tokens'
  info: {
    description: ''
    displayName: 'Transfer Token'
    name: 'Transfer Token'
    pluralName: 'transfer-tokens'
    singularName: 'transfer-token'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    accessKey: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }> &
      Schema.Attribute.DefaultTo<''>
    expiresAt: Schema.Attribute.DateTime
    lastUsedAt: Schema.Attribute.DateTime
    lifespan: Schema.Attribute.BigInteger
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::transfer-token'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    permissions: Schema.Attribute.Relation<'oneToMany', 'admin::transfer-token-permission'>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface AdminTransferTokenPermission extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_transfer_token_permissions'
  info: {
    description: ''
    displayName: 'Transfer Token Permission'
    name: 'Transfer Token Permission'
    pluralName: 'transfer-token-permissions'
    singularName: 'transfer-token-permission'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    action: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::transfer-token-permission'> &
      Schema.Attribute.Private
    publishedAt: Schema.Attribute.DateTime
    token: Schema.Attribute.Relation<'manyToOne', 'admin::transfer-token'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface AdminUser extends Struct.CollectionTypeSchema {
  collectionName: 'admin_users'
  info: {
    description: ''
    displayName: 'User'
    name: 'User'
    pluralName: 'users'
    singularName: 'user'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    blocked: Schema.Attribute.Boolean & Schema.Attribute.Private & Schema.Attribute.DefaultTo<false>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    email: Schema.Attribute.Email &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 6
      }>
    firstname: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    isActive: Schema.Attribute.Boolean &
      Schema.Attribute.Private &
      Schema.Attribute.DefaultTo<false>
    lastname: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'admin::user'> & Schema.Attribute.Private
    password: Schema.Attribute.Password &
      Schema.Attribute.Private &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 6
      }>
    preferedLanguage: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    registrationToken: Schema.Attribute.String & Schema.Attribute.Private
    resetPasswordToken: Schema.Attribute.String & Schema.Attribute.Private
    roles: Schema.Attribute.Relation<'manyToMany', 'admin::role'> & Schema.Attribute.Private
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    username: Schema.Attribute.String
  }
}

export interface ApiAdsAd extends Struct.CollectionTypeSchema {
  collectionName: 'ads_ads'
  info: {
    description: 'One ad: a creative plus copy and a destination'
    displayName: 'Ads Ad'
    pluralName: 'ads'
    singularName: 'ad'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    account: Schema.Attribute.Relation<'manyToOne', 'api::ads.ad-account'>
    adSet: Schema.Attribute.Relation<'manyToOne', 'api::ads.ad-set'>
    callToAction: Schema.Attribute.String & Schema.Attribute.DefaultTo<'LEARN_MORE'>
    campaign: Schema.Attribute.Relation<'manyToOne', 'api::ads.campaign'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    creative: Schema.Attribute.Relation<'manyToOne', 'api::ads.creative'>
    description: Schema.Attribute.String
    destinationUrl: Schema.Attribute.String
    externalId: Schema.Attribute.String
    headline: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ads.ad'> & Schema.Attribute.Private
    metrics: Schema.Attribute.JSON
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    primaryText: Schema.Attribute.Text
    publishedAt: Schema.Attribute.DateTime
    rejectionReason: Schema.Attribute.String
    status: Schema.Attribute.Enumeration<
      ['draft', 'active', 'paused', 'in_review', 'rejected', 'archived']
    > &
      Schema.Attribute.DefaultTo<'draft'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiAdsAdAccount extends Struct.CollectionTypeSchema {
  collectionName: 'ads_accounts'
  info: {
    description: 'A connected ad account (Meta first, Google later). Test mode uses the mock provider.'
    displayName: 'Ads Account'
    pluralName: 'ad-accounts'
    singularName: 'ad-account'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    autoPushLeads: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    connectedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    externalId: Schema.Attribute.String
    lastError: Schema.Attribute.String
    lastSyncedAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ads.ad-account'> &
      Schema.Attribute.Private
    mode: Schema.Attribute.Enumeration<['test', 'live']> & Schema.Attribute.DefaultTo<'test'>
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    pageName: Schema.Attribute.String
    pixelId: Schema.Attribute.String
    provider: Schema.Attribute.Enumeration<['meta', 'google']> & Schema.Attribute.DefaultTo<'meta'>
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['connected', 'needs_reauth', 'disconnected', 'error']> &
      Schema.Attribute.DefaultTo<'connected'>
    timezone: Schema.Attribute.String & Schema.Attribute.DefaultTo<'Asia/Kolkata'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiAdsAdSet extends Struct.CollectionTypeSchema {
  collectionName: 'ads_ad_sets'
  info: {
    description: 'Targeting, placements and budget under a campaign'
    displayName: 'Ads Ad Set'
    pluralName: 'ad-sets'
    singularName: 'ad-set'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    account: Schema.Attribute.Relation<'manyToOne', 'api::ads.ad-account'>
    audience: Schema.Attribute.Relation<'manyToOne', 'api::ads.audience'>
    bidStrategy: Schema.Attribute.String & Schema.Attribute.DefaultTo<'lowest_cost'>
    campaign: Schema.Attribute.Relation<'manyToOne', 'api::ads.campaign'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    dailyBudget: Schema.Attribute.Decimal
    endDate: Schema.Attribute.Date
    externalId: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ads.ad-set'> &
      Schema.Attribute.Private
    metrics: Schema.Attribute.JSON
    name: Schema.Attribute.String & Schema.Attribute.Required
    optimizationGoal: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    placements: Schema.Attribute.JSON
    publishedAt: Schema.Attribute.DateTime
    startDate: Schema.Attribute.Date
    status: Schema.Attribute.Enumeration<
      ['draft', 'active', 'paused', 'completed', 'error', 'archived']
    > &
      Schema.Attribute.DefaultTo<'draft'>
    targeting: Schema.Attribute.JSON
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiAdsAudience extends Struct.CollectionTypeSchema {
  collectionName: 'ads_audiences'
  info: {
    description: 'A saved, custom or lookalike audience'
    displayName: 'Ads Audience'
    pluralName: 'audiences'
    singularName: 'audience'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    account: Schema.Attribute.Relation<'manyToOne', 'api::ads.ad-account'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    definition: Schema.Attribute.JSON
    externalId: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ads.audience'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    size: Schema.Attribute.Integer
    status: Schema.Attribute.Enumeration<['ready', 'populating', 'too_small', 'error']> &
      Schema.Attribute.DefaultTo<'ready'>
    type: Schema.Attribute.Enumeration<['saved', 'custom_list', 'website', 'lookalike']> &
      Schema.Attribute.DefaultTo<'saved'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiAdsCampaign extends Struct.CollectionTypeSchema {
  collectionName: 'ads_campaigns'
  info: {
    description: 'An ad campaign: objective, budget and schedule'
    displayName: 'Ads Campaign'
    pluralName: 'campaigns'
    singularName: 'campaign'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    account: Schema.Attribute.Relation<'manyToOne', 'api::ads.ad-account'>
    budget: Schema.Attribute.Decimal
    budgetType: Schema.Attribute.Enumeration<['daily', 'lifetime']> &
      Schema.Attribute.DefaultTo<'daily'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    endDate: Schema.Attribute.Date
    externalId: Schema.Attribute.String
    lastError: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ads.campaign'> &
      Schema.Attribute.Private
    metrics: Schema.Attribute.JSON
    name: Schema.Attribute.String & Schema.Attribute.Required
    notes: Schema.Attribute.Text
    objective: Schema.Attribute.Enumeration<
      ['leads', 'traffic', 'sales', 'awareness', 'engagement']
    > &
      Schema.Attribute.DefaultTo<'leads'>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    owner: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    publishedAt: Schema.Attribute.DateTime
    startDate: Schema.Attribute.Date
    status: Schema.Attribute.Enumeration<
      ['draft', 'scheduled', 'active', 'paused', 'completed', 'error', 'archived']
    > &
      Schema.Attribute.DefaultTo<'draft'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiAdsCreative extends Struct.CollectionTypeSchema {
  collectionName: 'ads_creatives'
  info: {
    description: 'An image or video asset in the creative library'
    displayName: 'Ads Creative'
    pluralName: 'creatives'
    singularName: 'creative'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    account: Schema.Attribute.Relation<'manyToOne', 'api::ads.ad-account'>
    aspect: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 12
      }>
    assetUrl: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    externalId: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ads.creative'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['ready', 'processing', 'rejected']> &
      Schema.Attribute.DefaultTo<'ready'>
    tags: Schema.Attribute.JSON
    thumbnailUrl: Schema.Attribute.String
    type: Schema.Attribute.Enumeration<['image', 'video', 'carousel']> &
      Schema.Attribute.DefaultTo<'image'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiAdsLead extends Struct.CollectionTypeSchema {
  collectionName: 'ads_leads'
  info: {
    description: 'A lead from an instant form; can be pushed to Grow'
    displayName: 'Ads Lead'
    pluralName: 'leads'
    singularName: 'lead'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    account: Schema.Attribute.Relation<'manyToOne', 'api::ads.ad-account'>
    ad: Schema.Attribute.Relation<'manyToOne', 'api::ads.ad'>
    campaign: Schema.Attribute.Relation<'manyToOne', 'api::ads.campaign'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    email: Schema.Attribute.String
    error: Schema.Attribute.String
    externalId: Schema.Attribute.String
    formName: Schema.Attribute.String
    growLeadId: Schema.Attribute.Integer
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ads.lead'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    phone: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    receivedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['new', 'pushed', 'merged', 'failed']> &
      Schema.Attribute.DefaultTo<'new'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiAdsReportSnapshot extends Struct.CollectionTypeSchema {
  collectionName: 'ads_report_snapshots'
  info: {
    description: 'One day of performance for one campaign, optionally split by a breakdown'
    displayName: 'Ads Report Snapshot'
    pluralName: 'report-snapshots'
    singularName: 'report-snapshot'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    account: Schema.Attribute.Relation<'manyToOne', 'api::ads.ad-account'>
    breakdown: Schema.Attribute.Enumeration<['none', 'age', 'gender', 'placement', 'device']> &
      Schema.Attribute.DefaultTo<'none'>
    breakdownValue: Schema.Attribute.String
    campaign: Schema.Attribute.Relation<'manyToOne', 'api::ads.campaign'>
    campaignName: Schema.Attribute.String
    clicks: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    date: Schema.Attribute.Date & Schema.Attribute.Required
    impressions: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ads.report-snapshot'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    reach: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    results: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    revenue: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    spend: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiAiAiAction extends Struct.CollectionTypeSchema {
  collectionName: 'ai_actions'
  info: {
    description: 'Actions proposed or taken by Fudge AI (P5). Outbound ones wait here with status pending_approval (the approval queue).'
    displayName: 'AI Action'
    pluralName: 'ai-actions'
    singularName: 'ai-action'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    actionKey: Schema.Attribute.String & Schema.Attribute.Required
    actor: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    aiMeta: Schema.Attribute.JSON
    app: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    decidedAt: Schema.Attribute.DateTime
    decidedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    error: Schema.Attribute.Text
    executedAt: Schema.Attribute.DateTime
    feature: Schema.Attribute.String
    input: Schema.Attribute.JSON
    label: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ai.ai-action'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    orgKey: Schema.Attribute.Integer & Schema.Attribute.Required
    outbound: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    publishedAt: Schema.Attribute.DateTime
    result: Schema.Attribute.JSON
    status: Schema.Attribute.Enumeration<
      ['pending_approval', 'executing', 'executed', 'rejected', 'failed', 'undoing', 'undone']
    > &
      Schema.Attribute.Required
    subjectId: Schema.Attribute.String
    subjectType: Schema.Attribute.String
    summary: Schema.Attribute.Text
    undoable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    undoData: Schema.Attribute.JSON
    undoneAt: Schema.Attribute.DateTime
    undoneBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiAiAiConversation extends Struct.CollectionTypeSchema {
  collectionName: 'ai_conversations'
  info: {
    description: 'One Fudge AI assistant chat. Private to its user; kept until the user deletes it.'
    displayName: 'AI Conversation'
    pluralName: 'ai-conversations'
    singularName: 'ai-conversation'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    lastMessageAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ai.ai-conversation'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    orgKey: Schema.Attribute.Integer & Schema.Attribute.Required
    publishedAt: Schema.Attribute.DateTime
    title: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiAiAiMemoryChunk extends Struct.CollectionTypeSchema {
  collectionName: 'ai_memory_chunks'
  info: {
    description: 'Business memory (P5): per-organization text chunks with embeddings for retrieval'
    displayName: 'AI Memory Chunk'
    pluralName: 'ai-memory-chunks'
    singularName: 'ai-memory-chunk'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    chunkIndex: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    contentHash: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    embedding: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ai.ai-memory-chunk'> &
      Schema.Attribute.Private
    metadata: Schema.Attribute.JSON
    model: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    orgKey: Schema.Attribute.Integer & Schema.Attribute.Required
    publishedAt: Schema.Attribute.DateTime
    sourceId: Schema.Attribute.String & Schema.Attribute.Required
    sourceType: Schema.Attribute.String & Schema.Attribute.Required
    text: Schema.Attribute.Text & Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiAiAiMessage extends Struct.CollectionTypeSchema {
  collectionName: 'ai_messages'
  info: {
    description: 'One message of a Fudge AI assistant chat. Tool results are never stored, only which tools were used.'
    displayName: 'AI Message'
    pluralName: 'ai-messages'
    singularName: 'ai-message'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    content: Schema.Attribute.Text & Schema.Attribute.Required
    conversation: Schema.Attribute.Relation<'manyToOne', 'api::ai.ai-conversation'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    language: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ai.ai-message'> &
      Schema.Attribute.Private
    publishedAt: Schema.Attribute.DateTime
    role: Schema.Attribute.Enumeration<['user', 'assistant']> & Schema.Attribute.Required
    sources: Schema.Attribute.JSON
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    usageCredits: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiAiAiToolAudit extends Struct.CollectionTypeSchema {
  collectionName: 'ai_tool_audits'
  info: {
    description: 'One row per assistant tool call: who, which tool, whether it ran, how many rows, how long. No results are stored.'
    displayName: 'AI Tool Audit'
    pluralName: 'ai-tool-audits'
    singularName: 'ai-tool-audit'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    error: Schema.Attribute.String
    inputHash: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ai.ai-tool-audit'> &
      Schema.Attribute.Private
    ms: Schema.Attribute.Integer
    ok: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    orgKey: Schema.Attribute.Integer & Schema.Attribute.Required
    publishedAt: Schema.Attribute.DateTime
    rowCount: Schema.Attribute.Integer
    tool: Schema.Attribute.String & Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiAiAiUsage extends Struct.CollectionTypeSchema {
  collectionName: 'ai_usages'
  info: {
    description: 'One row per AI model call (P5): tokens, model, feature, cost and credits, for per-org metering'
    displayName: 'AI Usage'
    pluralName: 'ai-usages'
    singularName: 'ai-usage'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    app: Schema.Attribute.String
    cacheReadTokens: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    cacheWriteTokens: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    costUsd: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    credits: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    error: Schema.Attribute.String
    feature: Schema.Attribute.String & Schema.Attribute.Required
    inputTokens: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    latencyMs: Schema.Attribute.Integer
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::ai.ai-usage'> &
      Schema.Attribute.Private
    meta: Schema.Attribute.JSON
    model: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    orgKey: Schema.Attribute.Integer & Schema.Attribute.Required
    outputTokens: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    period: Schema.Attribute.String & Schema.Attribute.Required
    provider: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['ok', 'error']> & Schema.Attribute.DefaultTo<'ok'>
    task: Schema.Attribute.String
    tier: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiAppApp extends Struct.CollectionTypeSchema {
  collectionName: 'apps'
  info: {
    description: 'Applications available in the platform'
    displayName: 'App'
    pluralName: 'apps'
    singularName: 'app'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    availability: Schema.Attribute.Enumeration<['available', 'coming_soon']> &
      Schema.Attribute.DefaultTo<'available'>
    basePrice: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    category: Schema.Attribute.String
    color: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.Text
    features: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<[]>
    icon: Schema.Attribute.String
    isActive: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::app.app'> & Schema.Attribute.Private
    modules: Schema.Attribute.Relation<'oneToMany', 'api::module.module'>
    name: Schema.Attribute.String & Schema.Attribute.Required & Schema.Attribute.Unique
    order: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    publishedAt: Schema.Attribute.DateTime
    slug: Schema.Attribute.UID<'name'> & Schema.Attribute.Required
    tagline: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiBillingPaymentBillingPayment extends Struct.CollectionTypeSchema {
  collectionName: 'billing_payments'
  info: {
    displayName: 'Billing Payment'
    pluralName: 'billing-payments'
    singularName: 'billing-payment'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    amountSubtotal: Schema.Attribute.Decimal
    amountTotal: Schema.Attribute.Decimal
    app: Schema.Attribute.Relation<'manyToOne', 'api::app.app'>
    billingCycle: Schema.Attribute.Enumeration<['monthly', 'annual']>
    billingDetails: Schema.Attribute.JSON
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    invoiceNumber: Schema.Attribute.String & Schema.Attribute.Unique
    kind: Schema.Attribute.Enumeration<['new', 'renewal', 'seats', 'wallet_topup']> &
      Schema.Attribute.DefaultTo<'new'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::billing-payment.billing-payment'> &
      Schema.Attribute.Private
    meta: Schema.Attribute.JSON
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    paidAt: Schema.Attribute.DateTime
    periodEnd: Schema.Attribute.DateTime
    periodStart: Schema.Attribute.DateTime
    plan: Schema.Attribute.Relation<'manyToOne', 'api::plan.plan'>
    planCode: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    razorpayOrderId: Schema.Attribute.String & Schema.Attribute.Unique
    razorpayPaymentId: Schema.Attribute.String
    status: Schema.Attribute.Enumeration<['created', 'paid', 'failed']> &
      Schema.Attribute.DefaultTo<'created'>
    subscription: Schema.Attribute.Relation<'manyToOne', 'api::subscription.subscription'>
    taxAmount: Schema.Attribute.Decimal
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    users: Schema.Attribute.Integer
  }
}

export interface ApiClientAccountClientAccount extends Struct.CollectionTypeSchema {
  collectionName: 'client_accounts'
  info: {
    description: 'Converted client companies and business accounts'
    displayName: 'Client Account'
    pluralName: 'client-accounts'
    singularName: 'client-account'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    accountType: Schema.Attribute.String & Schema.Attribute.DefaultTo<'STANDARD'>
    address: Schema.Attribute.String
    assignedTo: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    billingCycle: Schema.Attribute.String & Schema.Attribute.DefaultTo<'MONTHLY'>
    city: Schema.Attribute.String
    companyName: Schema.Attribute.String & Schema.Attribute.Required
    contacts: Schema.Attribute.Relation<'oneToMany', 'api::contact.contact'>
    contractEndDate: Schema.Attribute.DateTime
    contractStartDate: Schema.Attribute.DateTime
    conversionDate: Schema.Attribute.DateTime
    convertedFromLead: Schema.Attribute.Relation<'oneToOne', 'api::lead-company.lead-company'>
    country: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    customFields: Schema.Attribute.JSON
    dealValue: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    description: Schema.Attribute.Text
    email: Schema.Attribute.Email
    employees: Schema.Attribute.String
    founded: Schema.Attribute.String
    healthScore: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<75>
    industry: Schema.Attribute.String
    linkedIn: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::client-account.client-account'> &
      Schema.Attribute.Private
    notes: Schema.Attribute.Text
    onboardingDate: Schema.Attribute.DateTime
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    paymentTerms: Schema.Attribute.String & Schema.Attribute.DefaultTo<'NET_30'>
    phone: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    state: Schema.Attribute.String
    status: Schema.Attribute.String & Schema.Attribute.DefaultTo<'ACTIVE'>
    twitter: Schema.Attribute.String
    type: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    website: Schema.Attribute.String
    zipCode: Schema.Attribute.String
  }
}

export interface ApiConnectAiConnectAiSource extends Struct.CollectionTypeSchema {
  collectionName: 'connect_ai_sources'
  info: {
    description: 'One knowledge source of the Connect AI agent (C14): FAQ entry, document, web page or product catalogue. Chunks live in P5 business memory (sourceType connect_kb).'
    displayName: 'Connect AI Knowledge Source'
    pluralName: 'connect-ai-sources'
    singularName: 'connect-ai-source'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    charCount: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    chunkCount: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    content: Schema.Attribute.Text &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 300000
      }>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    error: Schema.Attribute.String
    indexedAt: Schema.Attribute.DateTime
    kind: Schema.Attribute.Enumeration<['faq', 'text', 'file', 'url', 'products']> &
      Schema.Attribute.Required
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-ai.connect-ai-source'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['pending', 'ready', 'failed']> &
      Schema.Attribute.DefaultTo<'pending'>
    title: Schema.Attribute.String & Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    url: Schema.Attribute.String
  }
}

export interface ApiConnectBillingWallet extends Struct.CollectionTypeSchema {
  collectionName: 'connect_wallets'
  info: {
    description: 'Prepaid WhatsApp wallet, one per organization (C18). Balance is in paise.'
    displayName: 'Connect Wallet'
    pluralName: 'wallets'
    singularName: 'wallet'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    alertsFired: Schema.Attribute.JSON
    alertThresholdsPaise: Schema.Attribute.JSON
    balancePaise: Schema.Attribute.Integer &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<0>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-billing.wallet'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'oneToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    rateOverridesPaise: Schema.Attribute.JSON
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectBillingWalletTransaction extends Struct.CollectionTypeSchema {
  collectionName: 'connect_wallet_transactions'
  info: {
    description: 'Append-only wallet ledger (C18). Never updated or deleted.'
    displayName: 'Connect Wallet Transaction'
    pluralName: 'wallet-transactions'
    singularName: 'wallet-transaction'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    amountPaise: Schema.Attribute.Integer & Schema.Attribute.Required
    balanceAfterPaise: Schema.Attribute.Integer & Schema.Attribute.Required
    category: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::connect-billing.wallet-transaction'
    > &
      Schema.Attribute.Private
    metadata: Schema.Attribute.JSON
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    reason: Schema.Attribute.String
    ref: Schema.Attribute.String & Schema.Attribute.Required
    refKey: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.Unique
    type: Schema.Attribute.Enumeration<['topup', 'charge', 'refund', 'adjustment']> &
      Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    wallet: Schema.Attribute.Relation<'manyToOne', 'api::connect-billing.wallet'>
  }
}

export interface ApiConnectBroadcastBroadcast extends Struct.CollectionTypeSchema {
  collectionName: 'connect_broadcasts'
  info: {
    description: 'A bulk WhatsApp campaign: audience, message, schedule, throttle (C8)'
    displayName: 'Connect Broadcast'
    pluralName: 'broadcasts'
    singularName: 'broadcast'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    audience: Schema.Attribute.JSON
    author: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    channel: Schema.Attribute.Relation<'manyToOne', 'api::connect.channel'>
    completedAt: Schema.Attribute.DateTime
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    lastBatchAt: Schema.Attribute.DateTime & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-broadcast.broadcast'> &
      Schema.Attribute.Private
    message: Schema.Attribute.JSON
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    scheduledAt: Schema.Attribute.DateTime
    startedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<
      ['draft', 'scheduled', 'sending', 'paused', 'completed', 'cancelled']
    > &
      Schema.Attribute.DefaultTo<'draft'>
    throttlePerMinute: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<60>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectBroadcastRecipient extends Struct.CollectionTypeSchema {
  collectionName: 'connect_broadcast_recipients'
  info: {
    description: 'One contact in a broadcast; delivery status is read from the linked message (C8)'
    displayName: 'Connect Broadcast Recipient'
    pluralName: 'recipients'
    singularName: 'recipient'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    broadcast: Schema.Attribute.Relation<'manyToOne', 'api::connect-broadcast.broadcast'>
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    conversation: Schema.Attribute.Relation<'manyToOne', 'api::connect.conversation'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    errorMessage: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-broadcast.recipient'> &
      Schema.Attribute.Private
    message: Schema.Attribute.Relation<'manyToOne', 'api::connect.message'>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    phone: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    skipReason: Schema.Attribute.String
    status: Schema.Attribute.Enumeration<['pending', 'queued', 'failed', 'skipped']> &
      Schema.Attribute.DefaultTo<'pending'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    variables: Schema.Attribute.JSON
  }
}

export interface ApiConnectCommerceCatalogItem extends Struct.CollectionTypeSchema {
  collectionName: 'connect_catalog_items'
  info: {
    description: 'Product shown in WhatsApp chats; linked to a Grow product or created by hand (C16). Prices in paise.'
    displayName: 'Connect Catalog Item'
    pluralName: 'catalog-items'
    singularName: 'catalog-item'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    active: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    description: Schema.Attribute.Text
    growProductId: Schema.Attribute.Integer
    gstRate: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<18>
    imageUrl: Schema.Attribute.String
    lastSyncedAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-commerce.catalog-item'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    pricePaise: Schema.Attribute.Integer & Schema.Attribute.Required & Schema.Attribute.DefaultTo<0>
    providerProductId: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    retailerId: Schema.Attribute.String & Schema.Attribute.Required
    sku: Schema.Attribute.String
    source: Schema.Attribute.Enumeration<['grow', 'manual']> & Schema.Attribute.DefaultTo<'manual'>
    syncError: Schema.Attribute.String
    syncState: Schema.Attribute.Enumeration<['local', 'pending', 'synced', 'error']> &
      Schema.Attribute.DefaultTo<'local'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectCommerceCommerceSetting extends Struct.CollectionTypeSchema {
  collectionName: 'connect_commerce_settings'
  info: {
    description: 'One row per organization: Meta catalog id, payment options (C16)'
    displayName: 'Connect Commerce Settings'
    pluralName: 'commerce-settings'
    singularName: 'commerce-setting'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    autoRequestPayment: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    catalogId: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::connect-commerce.commerce-setting'
    > &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    paymentExpiryMinutes: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<1440>
    paymentProvider: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectCommerceOrder extends Struct.CollectionTypeSchema {
  collectionName: 'connect_orders'
  info: {
    description: 'Cart / order built in a WhatsApp chat, by an agent or placed by the customer (C16). Amounts in paise.'
    displayName: 'Connect Order'
    pluralName: 'orders'
    singularName: 'order'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    conversation: Schema.Attribute.Relation<'manyToOne', 'api::connect.conversation'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    dealId: Schema.Attribute.Integer
    dedupeKey: Schema.Attribute.String & Schema.Attribute.Private & Schema.Attribute.Unique
    growSyncedAt: Schema.Attribute.DateTime
    invoiceId: Schema.Attribute.Integer
    items: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-commerce.order'> &
      Schema.Attribute.Private
    note: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    paidAt: Schema.Attribute.DateTime
    providerOrderRef: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    source: Schema.Attribute.Enumeration<['agent', 'customer']> &
      Schema.Attribute.DefaultTo<'agent'>
    status: Schema.Attribute.Enumeration<
      ['cart', 'placed', 'payment_pending', 'paid', 'failed', 'cancelled']
    > &
      Schema.Attribute.DefaultTo<'cart'>
    subtotalPaise: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    taxPaise: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    totalPaise: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectCommercePaymentRequest extends Struct.CollectionTypeSchema {
  collectionName: 'connect_payment_requests'
  info: {
    description: 'UPI / payment-link request sent in a chat for an order (C16). provider = razorpay | mock.'
    displayName: 'Connect Payment Request'
    pluralName: 'payment-requests'
    singularName: 'payment-request'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    amountPaise: Schema.Attribute.Integer & Schema.Attribute.Required
    conversation: Schema.Attribute.Relation<'manyToOne', 'api::connect.conversation'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    errorMessage: Schema.Attribute.String
    expiresAt: Schema.Attribute.DateTime
    lastEvent: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-commerce.payment-request'> &
      Schema.Attribute.Private
    order: Schema.Attribute.Relation<'manyToOne', 'api::connect-commerce.order'>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    paidAt: Schema.Attribute.DateTime
    paymentUrl: Schema.Attribute.String
    provider: Schema.Attribute.String & Schema.Attribute.Required
    providerPaymentId: Schema.Attribute.String
    providerRef: Schema.Attribute.String & Schema.Attribute.Unique
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<
      ['created', 'sent', 'paid', 'failed', 'expired', 'cancelled']
    > &
      Schema.Attribute.DefaultTo<'created'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    upiIntent: Schema.Attribute.String
  }
}

export interface ApiConnectConsentConsentRecord extends Struct.CollectionTypeSchema {
  collectionName: 'connect_consent_records'
  info: {
    description: 'Opt-in / opt-out state per contact per channel type, with change history (C20)'
    displayName: 'Connect Consent Record'
    pluralName: 'consent-records'
    singularName: 'consent-record'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    changedAt: Schema.Attribute.DateTime
    channelType: Schema.Attribute.String & Schema.Attribute.Required
    consentKey: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.Unique
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    evidence: Schema.Attribute.JSON
    history: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-consent.consent-record'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    source: Schema.Attribute.String
    status: Schema.Attribute.Enumeration<['opted_in', 'opted_out', 'unknown']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'unknown'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectConsentMessagingSetting extends Struct.CollectionTypeSchema {
  collectionName: 'connect_messaging_settings'
  info: {
    description: 'Per-org consent policy and message retention (C20)'
    displayName: 'Connect Messaging Setting'
    pluralName: 'messaging-settings'
    singularName: 'messaging-setting'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    blockNonMarketingOnOptOut: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::connect-consent.messaging-setting'
    > &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'oneToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    requireOptInForMarketing: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    retentionDays: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectFlowFlow extends Struct.CollectionTypeSchema {
  collectionName: 'connect_flows'
  info: {
    description: 'Chatbot flow (C13): draft graph, trigger, publish state'
    displayName: 'Connect Flow'
    pluralName: 'flows'
    singularName: 'flow'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.String
    draftGraph: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-flow.flow'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    publishedVersion: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    settings: Schema.Attribute.JSON
    status: Schema.Attribute.Enumeration<['draft', 'active', 'paused']> &
      Schema.Attribute.DefaultTo<'draft'>
    triggerConfig: Schema.Attribute.JSON
    triggerType: Schema.Attribute.Enumeration<
      ['keyword', 'first_message', 'ad_click', 'outside_hours']
    > &
      Schema.Attribute.DefaultTo<'keyword'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectFlowFlowSession extends Struct.CollectionTypeSchema {
  collectionName: 'connect_flow_sessions'
  info: {
    description: 'A conversation running a flow (C13)'
    displayName: 'Connect Flow Session'
    pluralName: 'flow-sessions'
    singularName: 'flow-session'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    conversation: Schema.Attribute.Relation<'manyToOne', 'api::connect.conversation'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    endedAt: Schema.Attribute.DateTime
    endedReason: Schema.Attribute.String
    flow: Schema.Attribute.Relation<'manyToOne', 'api::connect-flow.flow'>
    lastActivityAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-flow.flow-session'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    resumeAt: Schema.Attribute.DateTime
    state: Schema.Attribute.JSON
    status: Schema.Attribute.Enumeration<
      [
        'active',
        'waiting_input',
        'waiting_delay',
        'completed',
        'handoff',
        'stopped',
        'expired',
        'error',
      ]
    > &
      Schema.Attribute.DefaultTo<'active'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    version: Schema.Attribute.Integer & Schema.Attribute.Required
  }
}

export interface ApiConnectFlowFlowSessionStep extends Struct.CollectionTypeSchema {
  collectionName: 'connect_flow_session_steps'
  info: {
    description: 'One step of a flow session (C13 log)'
    displayName: 'Connect Flow Session Step'
    pluralName: 'flow-session-steps'
    singularName: 'flow-session-step'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    data: Schema.Attribute.JSON
    event: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-flow.flow-session-step'> &
      Schema.Attribute.Private
    nodeId: Schema.Attribute.String
    nodeType: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    session: Schema.Attribute.Relation<'manyToOne', 'api::connect-flow.flow-session'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectFlowFlowVersion extends Struct.CollectionTypeSchema {
  collectionName: 'connect_flow_versions'
  info: {
    description: 'Immutable snapshot of a published flow (C13)'
    displayName: 'Connect Flow Version'
    pluralName: 'flow-versions'
    singularName: 'flow-version'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    flow: Schema.Attribute.Relation<'manyToOne', 'api::connect-flow.flow'>
    graph: Schema.Attribute.JSON & Schema.Attribute.Required
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect-flow.flow-version'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    settings: Schema.Attribute.JSON
    triggerConfig: Schema.Attribute.JSON
    triggerType: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    version: Schema.Attribute.Integer & Schema.Attribute.Required
  }
}

export interface ApiConnectCannedReply extends Struct.CollectionTypeSchema {
  collectionName: 'connect_canned_replies'
  info: {
    description: 'Org-level quick reply with /shortcut and {{variables}} (C6)'
    displayName: 'Connect Canned Reply'
    pluralName: 'canned-replies'
    singularName: 'canned-reply'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    body: Schema.Attribute.Text & Schema.Attribute.Required
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect.canned-reply'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    shortcut: Schema.Attribute.String & Schema.Attribute.Required
    title: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectChannel extends Struct.CollectionTypeSchema {
  collectionName: 'connect_channels'
  info: {
    description: 'A connected messaging channel (WhatsApp, Instagram, ...). Credentials are AES-256-GCM encrypted (C2)'
    displayName: 'Connect Channel'
    pluralName: 'channels'
    singularName: 'channel'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    config: Schema.Attribute.JSON
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    credentialsEncrypted: Schema.Attribute.Text & Schema.Attribute.Private
    credentialsMeta: Schema.Attribute.JSON
    externalId: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect.channel'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    provider: Schema.Attribute.Enumeration<
      ['gupshup', 'meta_cloud', 'meta_graph', 'google', 'microsoft', 'forwarding', 'none']
    > &
      Schema.Attribute.DefaultTo<'none'>
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['active', 'disabled', 'error']> &
      Schema.Attribute.DefaultTo<'active'>
    type: Schema.Attribute.Enumeration<
      ['whatsapp', 'instagram', 'messenger', 'webchat', 'email', 'sms']
    > &
      Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectContactIdentity extends Struct.CollectionTypeSchema {
  collectionName: 'connect_contact_identities'
  info: {
    description: 'Maps a phone / email / IG / PSID to the one Grow contact; unique per org (C2)'
    displayName: 'Connect Contact Identity'
    pluralName: 'contact-identities'
    singularName: 'contact-identity'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    identityKey: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.Unique
    kind: Schema.Attribute.String & Schema.Attribute.Required
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect.contact-identity'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    value: Schema.Attribute.String & Schema.Attribute.Required
  }
}

export interface ApiConnectConversation extends Struct.CollectionTypeSchema {
  collectionName: 'connect_conversations'
  info: {
    description: 'A thread with one Grow contact on one channel (C2)'
    displayName: 'Connect Conversation'
    pluralName: 'conversations'
    singularName: 'conversation'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    assignee: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    channel: Schema.Attribute.Relation<'manyToOne', 'api::connect.channel'>
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    externalContactId: Schema.Attribute.String
    firstRespondedAt: Schema.Attribute.DateTime
    firstResponseDueAt: Schema.Attribute.DateTime
    lastInboundAt: Schema.Attribute.DateTime
    lastMessageAt: Schema.Attribute.DateTime
    lastMessagePreview: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect.conversation'> &
      Schema.Attribute.Private
    metadata: Schema.Attribute.JSON
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    resolutionDueAt: Schema.Attribute.DateTime
    resolvedAt: Schema.Attribute.DateTime
    slaDueAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['open', 'pending', 'resolved']> &
      Schema.Attribute.DefaultTo<'open'>
    tags: Schema.Attribute.JSON
    unreadCount: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectMessage extends Struct.CollectionTypeSchema {
  collectionName: 'connect_messages'
  info: {
    description: 'One message in a conversation; idempotent by (channel, providerMessageId) (C2)'
    displayName: 'Connect Message'
    pluralName: 'messages'
    singularName: 'message'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    aiMeta: Schema.Attribute.JSON
    attempts: Schema.Attribute.Integer & Schema.Attribute.Private & Schema.Attribute.DefaultTo<0>
    body: Schema.Attribute.Text
    channel: Schema.Attribute.Relation<'manyToOne', 'api::connect.channel'>
    conversation: Schema.Attribute.Relation<'manyToOne', 'api::connect.conversation'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    dedupeKey: Schema.Attribute.String & Schema.Attribute.Private & Schema.Attribute.Unique
    direction: Schema.Attribute.Enumeration<['inbound', 'outbound']> & Schema.Attribute.Required
    email: Schema.Attribute.JSON
    errorMessage: Schema.Attribute.String
    interactive: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect.message'> &
      Schema.Attribute.Private
    media: Schema.Attribute.JSON
    nextRetryAt: Schema.Attribute.DateTime & Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    providerMessageId: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    sender: Schema.Attribute.Enumeration<['agent', 'ai', 'system']>
    sentAt: Schema.Attribute.DateTime
    sentBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    status: Schema.Attribute.Enumeration<['queued', 'sent', 'delivered', 'read', 'failed']> &
      Schema.Attribute.DefaultTo<'sent'>
    template: Schema.Attribute.JSON
    type: Schema.Attribute.Enumeration<['text', 'media', 'template', 'interactive']> &
      Schema.Attribute.DefaultTo<'text'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectNote extends Struct.CollectionTypeSchema {
  collectionName: 'connect_notes'
  info: {
    description: 'Internal team note on a conversation, never sent to the customer (C6)'
    displayName: 'Connect Internal Note'
    pluralName: 'notes'
    singularName: 'note'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    author: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    body: Schema.Attribute.Text & Schema.Attribute.Required
    conversation: Schema.Attribute.Relation<'manyToOne', 'api::connect.conversation'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect.note'> &
      Schema.Attribute.Private
    mentions: Schema.Attribute.JSON
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiConnectWaTemplate extends Struct.CollectionTypeSchema {
  collectionName: 'connect_wa_templates'
  info: {
    description: 'WhatsApp message template, submitted through the channel provider and synced for approval status (C7)'
    displayName: 'Connect WhatsApp Template'
    pluralName: 'wa-templates'
    singularName: 'wa-template'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    body: Schema.Attribute.Text & Schema.Attribute.Required
    buttons: Schema.Attribute.JSON
    category: Schema.Attribute.Enumeration<['marketing', 'utility', 'authentication']> &
      Schema.Attribute.Required
    channel: Schema.Attribute.Relation<'manyToOne', 'api::connect.channel'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Integer
    examples: Schema.Attribute.JSON
    footer: Schema.Attribute.String
    header: Schema.Attribute.JSON
    language: Schema.Attribute.String & Schema.Attribute.Required & Schema.Attribute.DefaultTo<'en'>
    lastSyncedAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::connect.wa-template'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    provider: Schema.Attribute.Enumeration<['gupshup', 'meta_cloud']> &
      Schema.Attribute.DefaultTo<'gupshup'>
    providerTemplateId: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    rejectionReason: Schema.Attribute.Text
    status: Schema.Attribute.Enumeration<
      ['draft', 'pending', 'approved', 'rejected', 'paused', 'disabled']
    > &
      Schema.Attribute.DefaultTo<'draft'>
    submittedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    variableMapping: Schema.Attribute.JSON
  }
}

export interface ApiContactContact extends Struct.CollectionTypeSchema {
  collectionName: 'contacts'
  info: {
    description: 'CRM contacts (people)'
    displayName: 'Contact'
    pluralName: 'contacts'
    singularName: 'contact'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    address: Schema.Attribute.String
    assignedTo: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    billingAddress: Schema.Attribute.JSON
    birthDate: Schema.Attribute.Date
    city: Schema.Attribute.String
    clientAccount: Schema.Attribute.Relation<'manyToOne', 'api::client-account.client-account'>
    clientType: Schema.Attribute.Enumeration<
      ['agency_client', 'direct_client', 'partner', 'individual']
    > &
      Schema.Attribute.DefaultTo<'agency_client'>
    companyName: Schema.Attribute.String
    companyWebsite: Schema.Attribute.String
    contactRole: Schema.Attribute.String
    country: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    creditLimit: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    ctwa: Schema.Attribute.JSON
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    customFields: Schema.Attribute.JSON
    department: Schema.Attribute.String
    doNotCall: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    email: Schema.Attribute.Email
    firstName: Schema.Attribute.String & Schema.Attribute.Required
    isCustomer: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    isPrimaryContact: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    isVendor: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    jobTitle: Schema.Attribute.String
    lastName: Schema.Attribute.String & Schema.Attribute.Required
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    linkedIn: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::contact.contact'> &
      Schema.Attribute.Private
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    paymentTerms: Schema.Attribute.Enumeration<
      ['net_15', 'net_30', 'net_45', 'net_60', 'due_on_receipt']
    > &
      Schema.Attribute.DefaultTo<'net_30'>
    phone: Schema.Attribute.String
    portalAccess: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    preferredContactMethod: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    shippingAddress: Schema.Attribute.JSON
    source: Schema.Attribute.String & Schema.Attribute.DefaultTo<'OTHER'>
    state: Schema.Attribute.String
    status: Schema.Attribute.String & Schema.Attribute.DefaultTo<'ACTIVE'>
    taxNumber: Schema.Attribute.String
    timezone: Schema.Attribute.String
    twitter: Schema.Attribute.String
    unusedCredits: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    zipCode: Schema.Attribute.String
  }
}

export interface ApiCrmActivityCrmActivity extends Struct.CollectionTypeSchema {
  collectionName: 'crm_activities'
  info: {
    description: 'Audit timeline entries for CRM entities (contacts, lead companies, etc.)'
    displayName: 'CRM Activity'
    pluralName: 'crm-activities'
    singularName: 'crm-activity'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    action: Schema.Attribute.Enumeration<
      ['create', 'update', 'delete', 'comment', 'email', 'call']
    > &
      Schema.Attribute.Required
    actor: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-activity.crm-activity'> &
      Schema.Attribute.Private
    meta: Schema.Attribute.JSON
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    subjectId: Schema.Attribute.Integer & Schema.Attribute.Required
    subjectType: Schema.Attribute.String & Schema.Attribute.Required
    summary: Schema.Attribute.Text & Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmAdAttributionCrmAdSpend extends Struct.CollectionTypeSchema {
  collectionName: 'crm_ad_spends'
  info: {
    description: 'Daily ad spend per campaign / ad, entered by hand, imported from CSV or pulled by an adapter (G24)'
    displayName: 'CRM Ad Spend'
    pluralName: 'crm-ad-spends'
    singularName: 'crm-ad-spend'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    adId: Schema.Attribute.String
    adName: Schema.Attribute.String
    campaignId: Schema.Attribute.String
    campaignName: Schema.Attribute.String
    clicks: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    date: Schema.Attribute.Date & Schema.Attribute.Required
    externalKey: Schema.Attribute.String & Schema.Attribute.Required
    impressions: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-ad-attribution.crm-ad-spend'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    platform: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'meta'>
    publishedAt: Schema.Attribute.DateTime
    source: Schema.Attribute.String & Schema.Attribute.DefaultTo<'manual'>
    spend: Schema.Attribute.Decimal & Schema.Attribute.Required & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmAssignmentRuleCrmAssignmentRule extends Struct.CollectionTypeSchema {
  collectionName: 'crm_assignment_rules'
  info: {
    description: 'Per-organization lead assignment rules (round robin / load based) with match criteria'
    displayName: 'CRM Assignment Rule'
    pluralName: 'crm-assignment-rules'
    singularName: 'crm-assignment-rule'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    assigneeIds: Schema.Attribute.JSON
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    enabled: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    lastAssignedIndex: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<-1>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-assignment-rule.crm-assignment-rule'
    > &
      Schema.Attribute.Private
    match: Schema.Attribute.JSON
    maxOpenLeads: Schema.Attribute.Integer
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    sortOrder: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    strategy: Schema.Attribute.Enumeration<['round_robin', 'load_based']> &
      Schema.Attribute.DefaultTo<'round_robin'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmCadenceCrmBookingPage extends Struct.CollectionTypeSchema {
  collectionName: 'crm_booking_pages'
  info: {
    description: 'Public meeting booking page for one rep (G14)'
    displayName: 'CRM Booking Page'
    pluralName: 'crm-booking-pages'
    singularName: 'crm-booking-page'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    addVideoLink: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    availability: Schema.Attribute.JSON
    bufferMinutes: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    daysAhead: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<14>
    description: Schema.Attribute.Text
    durationMinutes: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<30>
    enabled: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-cadence.crm-booking-page'> &
      Schema.Attribute.Private
    location: Schema.Attribute.String
    meetingType: Schema.Attribute.String & Schema.Attribute.DefaultTo<'discovery'>
    minNoticeMinutes: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<240>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    slug: Schema.Attribute.String & Schema.Attribute.Required & Schema.Attribute.Unique
    timezone: Schema.Attribute.String & Schema.Attribute.DefaultTo<'Asia/Kolkata'>
    title: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiCrmCadenceCrmCadence extends Struct.CollectionTypeSchema {
  collectionName: 'crm_cadences'
  info: {
    description: 'Multi-step outreach sequence (call / task / email / WhatsApp by day) that stops on reply (G14)'
    displayName: 'CRM Cadence'
    pluralName: 'crm-cadences'
    singularName: 'crm-cadence'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    description: Schema.Attribute.Text
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-cadence.crm-cadence'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['active', 'paused', 'archived']> &
      Schema.Attribute.DefaultTo<'active'>
    steps: Schema.Attribute.JSON
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmCadenceCrmCadenceEnrollment extends Struct.CollectionTypeSchema {
  collectionName: 'crm_cadence_enrollments'
  info: {
    description: 'A lead running through a cadence; steps run from the cron until done or the lead replies (G14)'
    displayName: 'CRM Cadence Enrollment'
    pluralName: 'crm-cadence-enrollments'
    singularName: 'crm-cadence-enrollment'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    cadence: Schema.Attribute.Relation<'manyToOne', 'api::crm-cadence.crm-cadence'>
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    enrolledAt: Schema.Attribute.DateTime
    enrolledBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    history: Schema.Attribute.JSON
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-cadence.crm-cadence-enrollment'
    > &
      Schema.Attribute.Private
    nextRunAt: Schema.Attribute.DateTime
    nextStepIndex: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    owner: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['active', 'completed', 'stopped']> &
      Schema.Attribute.DefaultTo<'active'>
    stoppedAt: Schema.Attribute.DateTime
    stopReason: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmCalendarCrmCalendarAccount extends Struct.CollectionTypeSchema {
  collectionName: 'crm_calendar_accounts'
  info: {
    description: "A user's connected Google or Outlook calendar (G9). OAuth tokens are AES-256-GCM encrypted and never leave the server."
    displayName: 'CRM Calendar Account'
    pluralName: 'crm-calendar-accounts'
    singularName: 'crm-calendar-account'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    checkBusy: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    credentialsEnc: Schema.Attribute.Text & Schema.Attribute.Private
    email: Schema.Attribute.String
    eventsPulled: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    eventsPushed: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    lastError: Schema.Attribute.Text
    lastErrorAt: Schema.Attribute.DateTime
    lastSyncAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-calendar.crm-calendar-account'
    > &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    provider: Schema.Attribute.Enumeration<['google', 'microsoft']> & Schema.Attribute.Required
    publishedAt: Schema.Attribute.DateTime
    pushMeetings: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    status: Schema.Attribute.String & Schema.Attribute.DefaultTo<'active'>
    syncCursor: Schema.Attribute.String
    tokenExpiresAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiCrmCalendarCrmCalendarEvent extends Struct.CollectionTypeSchema {
  collectionName: 'crm_calendar_events'
  info: {
    description: 'Links a Grow meeting to the event in a connected calendar (G9). syncHash is the last content both sides agreed on.'
    displayName: 'CRM Calendar Event'
    pluralName: 'crm-calendar-events'
    singularName: 'crm-calendar-event'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    account: Schema.Attribute.Relation<'manyToOne', 'api::crm-calendar.crm-calendar-account'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    externalId: Schema.Attribute.String & Schema.Attribute.Required
    joinUrl: Schema.Attribute.String
    lastSyncedAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-calendar.crm-calendar-event'> &
      Schema.Attribute.Private
    meeting: Schema.Attribute.Relation<'manyToOne', 'api::meeting.meeting'>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    origin: Schema.Attribute.String & Schema.Attribute.DefaultTo<'crm'>
    publishedAt: Schema.Attribute.DateTime
    remoteGone: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    syncHash: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmCallListCrmCallList extends Struct.CollectionTypeSchema {
  collectionName: 'crm_call_lists'
  info: {
    description: "G19: daily prioritised 'who to call and what to say' list per sales rep, built each morning"
    displayName: 'CRM Call List'
    pluralName: 'crm-call-lists'
    singularName: 'crm-call-list'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    aiUsed: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    date: Schema.Attribute.Date & Schema.Attribute.Required
    generatedAt: Schema.Attribute.DateTime
    items: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-call-list.crm-call-list'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiCrmCallCrmCall extends Struct.CollectionTypeSchema {
  collectionName: 'crm_calls'
  info: {
    description: 'A phone call made or received through Grow telephony (G17).'
    displayName: 'CRM Call'
    pluralName: 'crm-calls'
    singularName: 'crm-call'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    activityIds: Schema.Attribute.JSON
    agent: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    aiCoach: Schema.Attribute.JSON
    answeredAt: Schema.Attribute.DateTime
    coachStatus: Schema.Attribute.Enumeration<['processing', 'done', 'failed']>
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    deal: Schema.Attribute.Relation<'manyToOne', 'api::deal.deal'>
    direction: Schema.Attribute.Enumeration<['outbound', 'inbound']> & Schema.Attribute.Required
    durationSec: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    endedAt: Schema.Attribute.DateTime
    error: Schema.Attribute.Text
    fromNumber: Schema.Attribute.String
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-call.crm-call'> &
      Schema.Attribute.Private
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    outcome: Schema.Attribute.String
    provider: Schema.Attribute.String
    providerCallId: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    recordingUrl: Schema.Attribute.Text
    startedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<
      [
        'initiated',
        'ringing',
        'in_progress',
        'completed',
        'no_answer',
        'busy',
        'failed',
        'canceled',
        'missed',
      ]
    > &
      Schema.Attribute.DefaultTo<'initiated'>
    summary: Schema.Attribute.Text
    toNumber: Schema.Attribute.String
    transcript: Schema.Attribute.Text
    transcriptLanguage: Schema.Attribute.String
    transcriptSegments: Schema.Attribute.JSON
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmCallingAgentCrmCallingAgent extends Struct.CollectionTypeSchema {
  collectionName: 'crm_calling_agents'
  info: {
    description: 'Maps a team member to the phone that rings first on click-to-call (G17).'
    displayName: 'CRM Calling Agent'
    pluralName: 'crm-calling-agents'
    singularName: 'crm-calling-agent'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-calling-agent.crm-calling-agent'
    > &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    phone: Schema.Attribute.String & Schema.Attribute.Required
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiCrmCallingConfigCrmCallingConfig extends Struct.CollectionTypeSchema {
  collectionName: 'crm_calling_configs'
  info: {
    description: 'Org telephony provider settings (G17). Credentials are AES-256-GCM encrypted and never leave the server.'
    displayName: 'CRM Calling Config'
    pluralName: 'crm-calling-configs'
    singularName: 'crm-calling-config'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    credentialsEnc: Schema.Attribute.Text & Schema.Attribute.Private
    enabled: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-calling-config.crm-calling-config'
    > &
      Schema.Attribute.Private
    missedCallToLead: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    provider: Schema.Attribute.Enumeration<['exotel', 'knowlarity']> & Schema.Attribute.Required
    publishedAt: Schema.Attribute.DateTime
    recordCalls: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    virtualNumber: Schema.Attribute.String
    webhookToken: Schema.Attribute.String & Schema.Attribute.Private
  }
}

export interface ApiCrmCapiEventCrmCapiEvent extends Struct.CollectionTypeSchema {
  collectionName: 'crm_capi_events'
  info: {
    description: 'G21: log of lead-quality events sent to the Meta Conversions API. One row per (org, lead, trigger). Hashed payload is private.'
    displayName: 'CRM Meta CAPI Event'
    pluralName: 'crm-capi-events'
    singularName: 'crm-capi-event'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    attempts: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currency: Schema.Attribute.String
    dealId: Schema.Attribute.Integer
    error: Schema.Attribute.Text
    eventId: Schema.Attribute.String
    eventName: Schema.Attribute.String
    fbtraceId: Schema.Attribute.String
    leadCompanyId: Schema.Attribute.Integer
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-capi-event.crm-capi-event'> &
      Schema.Attribute.Private
    matchKeys: Schema.Attribute.JSON
    metaLeadId: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    payload: Schema.Attribute.JSON & Schema.Attribute.Private
    publishedAt: Schema.Attribute.DateTime
    sentAt: Schema.Attribute.DateTime
    status: Schema.Attribute.String & Schema.Attribute.DefaultTo<'pending'>
    testMode: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    trigger: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    value: Schema.Attribute.Decimal
  }
}

export interface ApiCrmCustomFieldCrmCustomField extends Struct.CollectionTypeSchema {
  collectionName: 'crm_custom_fields'
  info: {
    description: 'Per-organization custom field definitions for leads, contacts, client accounts and deals'
    displayName: 'CRM Custom Field'
    pluralName: 'crm-custom-fields'
    singularName: 'crm-custom-field'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    entity: Schema.Attribute.Enumeration<['lead', 'contact', 'account', 'deal']> &
      Schema.Attribute.Required
    key: Schema.Attribute.String & Schema.Attribute.Required
    label: Schema.Attribute.String & Schema.Attribute.Required
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-custom-field.crm-custom-field'
    > &
      Schema.Attribute.Private
    options: Schema.Attribute.JSON
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    required: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    showInTable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    sortOrder: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    type: Schema.Attribute.Enumeration<
      [
        'text',
        'number',
        'currency',
        'date',
        'select',
        'multiselect',
        'user',
        'phone',
        'url',
        'checkbox',
      ]
    > &
      Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmDedupeReportCrmDedupeReport extends Struct.CollectionTypeSchema {
  collectionName: 'crm_dedupe_reports'
  info: {
    description: "G25: nightly scan of an organization's companies for probable duplicates, with merge suggestions"
    displayName: 'CRM Duplicate Report'
    pluralName: 'crm-dedupe-reports'
    singularName: 'crm-dedupe-report'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    groupCount: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    groups: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-dedupe-report.crm-dedupe-report'
    > &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    runDate: Schema.Attribute.Date & Schema.Attribute.Required
    scanned: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    trigger: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmEmailAccountCrmEmailAccount extends Struct.CollectionTypeSchema {
  collectionName: 'crm_email_accounts'
  info: {
    description: "A user's connected Gmail or Outlook mailbox (G9). OAuth tokens are AES-256-GCM encrypted and never leave the server."
    displayName: 'CRM Email Account'
    pluralName: 'crm-email-accounts'
    singularName: 'crm-email-account'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    credentialsEnc: Schema.Attribute.Text & Schema.Attribute.Private
    email: Schema.Attribute.String
    lastError: Schema.Attribute.Text
    lastErrorAt: Schema.Attribute.DateTime
    lastSyncAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-email-account.crm-email-account'
    > &
      Schema.Attribute.Private
    messagesSynced: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    provider: Schema.Attribute.Enumeration<['google', 'microsoft']> & Schema.Attribute.Required
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.String & Schema.Attribute.DefaultTo<'active'>
    syncCursor: Schema.Attribute.String
    tokenExpiresAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiCrmEmailMessageCrmEmailMessage extends Struct.CollectionTypeSchema {
  collectionName: 'crm_email_messages'
  info: {
    description: 'An email sent from or synced into Grow and matched to a lead or contact (G9). Only emails to or from a CRM record are stored.'
    displayName: 'CRM Email Message'
    pluralName: 'crm-email-messages'
    singularName: 'crm-email-message'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    account: Schema.Attribute.Relation<'manyToOne', 'api::crm-email-account.crm-email-account'>
    bodyHtml: Schema.Attribute.Text & Schema.Attribute.Private
    ccAddresses: Schema.Attribute.JSON
    clicks: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    direction: Schema.Attribute.Enumeration<['inbound', 'outbound']> & Schema.Attribute.Required
    events: Schema.Attribute.JSON
    firstOpenedAt: Schema.Attribute.DateTime
    fromAddress: Schema.Attribute.String
    lastOpenedAt: Schema.Attribute.DateTime
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-email-message.crm-email-message'
    > &
      Schema.Attribute.Private
    opens: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    providerMessageId: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    rfcMessageId: Schema.Attribute.String
    sentAt: Schema.Attribute.DateTime
    snippet: Schema.Attribute.Text
    source: Schema.Attribute.String & Schema.Attribute.DefaultTo<'sync'>
    subject: Schema.Attribute.String
    threadId: Schema.Attribute.String
    toAddresses: Schema.Attribute.JSON
    tracked: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    trackingId: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiCrmEmailTemplateCrmEmailTemplate extends Struct.CollectionTypeSchema {
  collectionName: 'crm_email_templates'
  info: {
    description: 'Reusable email with merge fields such as {{contact.firstName|there}} (G9). Shared with the whole organization.'
    displayName: 'CRM Email Template'
    pluralName: 'crm-email-templates'
    singularName: 'crm-email-template'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    author: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    body: Schema.Attribute.Text
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-email-template.crm-email-template'
    > &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    subject: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    uses: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
  }
}

export interface ApiCrmImportCrmImport extends Struct.CollectionTypeSchema {
  collectionName: 'crm_imports'
  info: {
    description: 'Background CSV/Excel import jobs for leads and contacts (progress, counts, errors, duplicates)'
    displayName: 'CRM Import'
    pluralName: 'crm-imports'
    singularName: 'crm-import'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    created: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    duplicateMode: Schema.Attribute.Enumeration<['skip', 'create']> &
      Schema.Attribute.DefaultTo<'skip'>
    duplicateRows: Schema.Attribute.JSON
    duplicates: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    entity: Schema.Attribute.Enumeration<['lead', 'contact']> & Schema.Attribute.Required
    errorRows: Schema.Attribute.JSON
    failed: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    fileName: Schema.Attribute.String
    finishedAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-import.crm-import'> &
      Schema.Attribute.Private
    message: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    processed: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['queued', 'running', 'done', 'failed']> &
      Schema.Attribute.DefaultTo<'queued'>
    total: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmMetaConnectionCrmMetaConnection extends Struct.CollectionTypeSchema {
  collectionName: 'crm_meta_connections'
  info: {
    description: 'Per-organization Meta Lead Ads connection (G6): Facebook Page, chosen lead forms and field mappings. Tokens are encrypted and never leave the server.'
    displayName: 'CRM Meta Connection'
    pluralName: 'crm-meta-connections'
    singularName: 'crm-meta-connection'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    capiCurrency: Schema.Attribute.String
    capiEnabled: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    capiMapping: Schema.Attribute.JSON
    capiPixelId: Schema.Attribute.String
    capiTestEventCode: Schema.Attribute.String
    capiTokenEnc: Schema.Attribute.Text & Schema.Attribute.Private
    connectedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    forms: Schema.Attribute.JSON
    lastError: Schema.Attribute.Text
    lastErrorAt: Schema.Attribute.DateTime
    lastLeadAt: Schema.Attribute.DateTime
    leadsCaptured: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::crm-meta-connection.crm-meta-connection'
    > &
      Schema.Attribute.Private
    metaUserId: Schema.Attribute.String
    metaUserName: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    pageId: Schema.Attribute.String
    pageName: Schema.Attribute.String
    pageTokenEnc: Schema.Attribute.Text & Schema.Attribute.Private
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.String & Schema.Attribute.DefaultTo<'pending_page'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    userTokenEnc: Schema.Attribute.Text & Schema.Attribute.Private
    userTokenExpiresAt: Schema.Attribute.DateTime
  }
}

export interface ApiCrmOrgSettingCrmOrgSetting extends Struct.CollectionTypeSchema {
  collectionName: 'crm_org_settings'
  info: {
    description: 'Per-organization CRM settings stored as key + JSON value (lead SLA, picklists, notification preferences)'
    displayName: 'CRM Org Setting'
    pluralName: 'crm-org-settings'
    singularName: 'crm-org-setting'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    key: Schema.Attribute.String & Schema.Attribute.Required
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-org-setting.crm-org-setting'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    value: Schema.Attribute.JSON
  }
}

export interface ApiCrmPipelineCrmPipeline extends Struct.CollectionTypeSchema {
  collectionName: 'crm_pipelines'
  info: {
    description: 'Per-organization deal pipelines (stages) and the lead status list (entity = lead)'
    displayName: 'CRM Pipeline'
    pluralName: 'crm-pipelines'
    singularName: 'crm-pipeline'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    entity: Schema.Attribute.Enumeration<['deal', 'lead']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'deal'>
    isDefault: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-pipeline.crm-pipeline'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    sortOrder: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    stages: Schema.Attribute.JSON
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmProductCrmPriceBook extends Struct.CollectionTypeSchema {
  collectionName: 'crm_price_books'
  info: {
    description: 'Named price list per organization: product id -> price override (G13)'
    displayName: 'CRM Price Book'
    pluralName: 'crm-price-books'
    singularName: 'crm-price-book'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.String
    isDefault: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-product.crm-price-book'> &
      Schema.Attribute.Private
    maxDiscountPct: Schema.Attribute.Decimal
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    prices: Schema.Attribute.JSON
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmProductCrmProduct extends Struct.CollectionTypeSchema {
  collectionName: 'crm_products'
  info: {
    description: 'Per-organization product / service catalogue with HSN/SAC and GST rate (G13)'
    displayName: 'CRM Product'
    pluralName: 'crm-products'
    singularName: 'crm-product'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    active: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    bundleItems: Schema.Attribute.JSON
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.Text
    gstRate: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<18>
    hsnSac: Schema.Attribute.String
    kind: Schema.Attribute.Enumeration<['product', 'service']> &
      Schema.Attribute.DefaultTo<'service'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-product.crm-product'> &
      Schema.Attribute.Private
    maxDiscountPct: Schema.Attribute.Decimal
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    sku: Schema.Attribute.String
    unit: Schema.Attribute.String & Schema.Attribute.DefaultTo<'Nos'>
    unitPrice: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmProductCrmQuotePolicy extends Struct.CollectionTypeSchema {
  collectionName: 'crm_quote_policies'
  info: {
    description: 'One row per organization: max quote discount % before manager approval (G27)'
    displayName: 'CRM Quote Policy'
    pluralName: 'crm-quote-policies'
    singularName: 'crm-quote-policy'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-product.crm-quote-policy'> &
      Schema.Attribute.Private
    maxDiscountPct: Schema.Attribute.Decimal
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiCrmSdrCrmSdrRun extends Struct.CollectionTypeSchema {
  collectionName: 'crm_sdr_runs'
  info: {
    description: 'One AI SDR conversation with one new lead on WhatsApp: state, answers, booking, handoff (G12)'
    displayName: 'CRM SDR Run'
    pluralName: 'crm-sdr-runs'
    singularName: 'crm-sdr-run'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    conversation: Schema.Attribute.Relation<'manyToOne', 'api::connect.conversation'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    dueAt: Schema.Attribute.DateTime
    firstReplyMs: Schema.Attribute.Integer
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::crm-sdr.crm-sdr-run'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    reason: Schema.Attribute.String
    startedAt: Schema.Attribute.DateTime
    state: Schema.Attribute.JSON
    status: Schema.Attribute.Enumeration<
      [
        'scheduled',
        'waiting_approval',
        'awaiting_reply',
        'qualifying',
        'booking',
        'handed_off',
        'booked',
        'stopped',
        'skipped',
        'failed',
      ]
    > &
      Schema.Attribute.DefaultTo<'scheduled'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiDealDeal extends Struct.CollectionTypeSchema {
  collectionName: 'deals'
  info: {
    description: 'CRM sales opportunities / pipeline deals'
    displayName: 'Deal'
    pluralName: 'deals'
    singularName: 'deal'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    aiCapture: Schema.Attribute.JSON
    aiHealth: Schema.Attribute.JSON
    assignedTo: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    clientAccount: Schema.Attribute.Relation<'manyToOne', 'api::client-account.client-account'>
    closedAt: Schema.Attribute.DateTime
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    customFields: Schema.Attribute.JSON
    dealGroup: Schema.Attribute.String
    deliveryProject: Schema.Attribute.Relation<'oneToOne', 'api::project.project'>
    description: Schema.Attribute.Text
    expectedCloseDate: Schema.Attribute.Date
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::deal.deal'> &
      Schema.Attribute.Private
    lostReason: Schema.Attribute.String
    name: Schema.Attribute.String & Schema.Attribute.Required
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    pipeline: Schema.Attribute.Relation<'manyToOne', 'api::crm-pipeline.crm-pipeline'>
    pipelineStageKey: Schema.Attribute.String
    priority: Schema.Attribute.Enumeration<['low', 'medium', 'high']> &
      Schema.Attribute.DefaultTo<'medium'>
    probability: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          max: 100
          min: 0
        },
        number
      > &
      Schema.Attribute.DefaultTo<0>
    publishedAt: Schema.Attribute.DateTime
    requirementSummary: Schema.Attribute.Text
    source: Schema.Attribute.String & Schema.Attribute.DefaultTo<'OTHER'>
    stage: Schema.Attribute.Enumeration<
      ['discovery', 'prospect', 'proposal', 'negotiation', 'won', 'lost']
    > &
      Schema.Attribute.DefaultTo<'discovery'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    value: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    visibility: Schema.Attribute.Enumeration<['public', 'private', 'team']> &
      Schema.Attribute.DefaultTo<'public'>
  }
}

export interface ApiDepartmentDepartment extends Struct.CollectionTypeSchema {
  collectionName: 'departments'
  info: {
    description: 'Organization departments'
    displayName: 'Department'
    pluralName: 'departments'
    singularName: 'department'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.Text
    isActive: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    lead: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::department.department'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    organizationUsers: Schema.Attribute.Relation<
      'manyToMany',
      'api::organization-user.organization-user'
    >
    parent: Schema.Attribute.Relation<'manyToOne', 'api::department.department'>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiDirectMessageDirectMessage extends Struct.CollectionTypeSchema {
  collectionName: 'direct_messages'
  info: {
    description: '1:1 messages between users in an organization'
    displayName: 'Direct Message'
    pluralName: 'direct-messages'
    singularName: 'direct-message'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    content: Schema.Attribute.Text & Schema.Attribute.Required
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::direct-message.direct-message'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    recipient: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    sender: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiDocumentDocument extends Struct.CollectionTypeSchema {
  collectionName: 'documents'
  info: {
    description: 'Uploaded financial documents'
    displayName: 'Document'
    pluralName: 'documents'
    singularName: 'document'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    documentType: Schema.Attribute.Enumeration<
      ['invoice', 'bill', 'expense', 'bank_statement', 'contract', 'other']
    > &
      Schema.Attribute.DefaultTo<'other'>
    emailSubject: Schema.Attribute.String
    extractedData: Schema.Attribute.JSON
    fileName: Schema.Attribute.String & Schema.Attribute.Required
    fileSize: Schema.Attribute.Integer
    fileType: Schema.Attribute.String
    fileUrl: Schema.Attribute.String & Schema.Attribute.Required
    inboxType: Schema.Attribute.Enumeration<['all_documents', 'bank_statements']> &
      Schema.Attribute.DefaultTo<'all_documents'>
    isLinked: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    linkedInvoice: Schema.Attribute.Relation<'manyToOne', 'api::invoice.invoice'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::document.document'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['processing', 'processed', 'unreadable']> &
      Schema.Attribute.DefaultTo<'processing'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    uploadedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiEntityAttachmentEntityAttachment extends Struct.CollectionTypeSchema {
  collectionName: 'entity_attachments'
  info: {
    description: 'Files linked to CRM/PM entities (chat or files tab)'
    displayName: 'Entity Attachment'
    pluralName: 'entity-attachments'
    singularName: 'entity-attachment'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    clientShareable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    crmActivity: Schema.Attribute.Relation<'manyToOne', 'api::crm-activity.crm-activity'>
    file: Schema.Attribute.Media<'images' | 'files' | 'videos' | 'audios'> &
      Schema.Attribute.Required
    fileName: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::entity-attachment.entity-attachment'
    > &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    source: Schema.Attribute.Enumeration<['files_tab', 'chat']> &
      Schema.Attribute.DefaultTo<'files_tab'>
    subjectId: Schema.Attribute.Integer & Schema.Attribute.Required
    subjectType: Schema.Attribute.Enumeration<
      ['contact', 'deal', 'lead_company', 'client_account', 'task', 'project', 'meeting']
    > &
      Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    uploadedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiGoalCheckIn extends Struct.CollectionTypeSchema {
  collectionName: 'goal_check_ins'
  info: {
    description: 'Progress update on a key result: manual (number / percent) or automatic (task-based) (W12)'
    displayName: 'Goal Check-in'
    pluralName: 'check-ins'
    singularName: 'check-in'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    author: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    confidence: Schema.Attribute.Enumeration<['on_track', 'at_risk', 'off_track']>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    keyResult: Schema.Attribute.Relation<'manyToOne', 'api::goal.key-result'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::goal.check-in'> &
      Schema.Attribute.Private
    note: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    progress: Schema.Attribute.Decimal
    publishedAt: Schema.Attribute.DateTime
    source: Schema.Attribute.Enumeration<['manual', 'auto']> & Schema.Attribute.DefaultTo<'manual'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    value: Schema.Attribute.Decimal
  }
}

export interface ApiGoalKeyResult extends Struct.CollectionTypeSchema {
  collectionName: 'goal_key_results'
  info: {
    description: 'Measurable result of an objective: number, percent, or task-based (progress from linked tasks / projects) (W12)'
    displayName: 'Goal Key Result'
    pluralName: 'key-results'
    singularName: 'key-result'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    confidence: Schema.Attribute.Enumeration<['on_track', 'at_risk', 'off_track']> &
      Schema.Attribute.DefaultTo<'on_track'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currentValue: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    lastCheckInAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::goal.key-result'> &
      Schema.Attribute.Private
    metricType: Schema.Attribute.Enumeration<['number', 'percent', 'tasks']> &
      Schema.Attribute.DefaultTo<'number'>
    objective: Schema.Attribute.Relation<'manyToOne', 'api::goal.objective'>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    owner: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    progress: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    projects: Schema.Attribute.Relation<'manyToMany', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    sortOrder: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    startValue: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    targetValue: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<100>
    tasks: Schema.Attribute.Relation<'manyToMany', 'api::task.task'>
    title: Schema.Attribute.String & Schema.Attribute.Required
    unit: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiGoalObjective extends Struct.CollectionTypeSchema {
  collectionName: 'goal_objectives'
  info: {
    description: 'Objective (OKR) with key results. Generic: shared by Fudge Work and, later, Fudge People (W12)'
    displayName: 'Goal Objective'
    pluralName: 'objectives'
    singularName: 'objective'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    description: Schema.Attribute.Text
    endDate: Schema.Attribute.Date
    keyResults: Schema.Attribute.Relation<'oneToMany', 'api::goal.key-result'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::goal.objective'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    owner: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    parent: Schema.Attribute.Relation<'manyToOne', 'api::goal.objective'>
    periodLabel: Schema.Attribute.String
    progress: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    publishedAt: Schema.Attribute.DateTime
    scope: Schema.Attribute.String & Schema.Attribute.DefaultTo<'work'>
    startDate: Schema.Attribute.Date
    status: Schema.Attribute.Enumeration<['active', 'completed', 'archived']> &
      Schema.Attribute.DefaultTo<'active'>
    title: Schema.Attribute.String & Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    visibility: Schema.Attribute.Enumeration<['organization', 'private']> &
      Schema.Attribute.DefaultTo<'organization'>
  }
}

export interface ApiIntakeChannelIntakeChannel extends Struct.CollectionTypeSchema {
  collectionName: 'intake_channels'
  info: {
    description: "W13 intake: a public form, inbound email address (or, later, WhatsApp number) that turns submissions into tasks in a project's task list."
    displayName: 'Intake Channel'
    pluralName: 'intake-channels'
    singularName: 'intake-channel'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    assignee: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    channel: Schema.Attribute.Enumeration<['form', 'email', 'whatsapp']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'form'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    enabled: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    fields: Schema.Attribute.JSON
    lastSubmissionAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::intake-channel.intake-channel'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    project: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    secret: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.Unique
    settings: Schema.Attribute.JSON
    submissionCount: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    taskList: Schema.Attribute.Relation<'manyToOne', 'api::task-list.task-list'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiInvestInstrumentInvestInstrument extends Struct.CollectionTypeSchema {
  collectionName: 'invest_instruments'
  info: {
    description: 'Internal investment manager: a stock, ETF or mutual fund that Webfudge holds or tracks, with its last fetched price.'
    displayName: 'Invest Instrument'
    pluralName: 'invest-instruments'
    singularName: 'invest-instrument'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    category: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    exchange: Schema.Attribute.Enumeration<['NSE', 'BSE', 'AMFI', 'OTHER']> &
      Schema.Attribute.DefaultTo<'NSE'>
    fundHouse: Schema.Attribute.String
    isin: Schema.Attribute.String
    kind: Schema.Attribute.Enumeration<['stock', 'etf', 'mutual_fund', 'other']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'stock'>
    lastPrice: Schema.Attribute.Float
    lastPriceAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::invest-instrument.invest-instrument'
    > &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    previousClose: Schema.Attribute.Float
    priceError: Schema.Attribute.String
    priceSource: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    schemeCode: Schema.Attribute.String
    symbol: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiInvestSipInvestSip extends Struct.CollectionTypeSchema {
  collectionName: 'invest_sips'
  info: {
    description: 'Internal investment manager: a systematic investment plan; each instalment is an invest-transaction of type sip.'
    displayName: 'Invest SIP'
    pluralName: 'invest-sips'
    singularName: 'invest-sip'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    account: Schema.Attribute.String
    amount: Schema.Attribute.Float & Schema.Attribute.Required
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    dayOfMonth: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          max: 28
          min: 1
        },
        number
      > &
      Schema.Attribute.DefaultTo<5>
    endDate: Schema.Attribute.Date
    folio: Schema.Attribute.String
    frequency: Schema.Attribute.Enumeration<['monthly', 'quarterly', 'weekly']> &
      Schema.Attribute.DefaultTo<'monthly'>
    instrument: Schema.Attribute.Relation<'manyToOne', 'api::invest-instrument.invest-instrument'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::invest-sip.invest-sip'> &
      Schema.Attribute.Private
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    startDate: Schema.Attribute.Date & Schema.Attribute.Required
    status: Schema.Attribute.Enumeration<['active', 'paused', 'stopped']> &
      Schema.Attribute.DefaultTo<'active'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiInvestTransactionInvestTransaction extends Struct.CollectionTypeSchema {
  collectionName: 'invest_transactions'
  info: {
    description: 'Internal investment manager: a buy, sell, SIP instalment or dividend on an instrument.'
    displayName: 'Invest Transaction'
    pluralName: 'invest-transactions'
    singularName: 'invest-transaction'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    account: Schema.Attribute.String
    amount: Schema.Attribute.Float
    autoGenerated: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    charges: Schema.Attribute.Float & Schema.Attribute.DefaultTo<0>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    date: Schema.Attribute.Date & Schema.Attribute.Required
    folio: Schema.Attribute.String
    instrument: Schema.Attribute.Relation<'manyToOne', 'api::invest-instrument.invest-instrument'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::invest-transaction.invest-transaction'
    > &
      Schema.Attribute.Private
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    price: Schema.Attribute.Float
    publishedAt: Schema.Attribute.DateTime
    sip: Schema.Attribute.Relation<'manyToOne', 'api::invest-sip.invest-sip'>
    type: Schema.Attribute.Enumeration<['buy', 'sell', 'sip', 'dividend']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'buy'>
    units: Schema.Attribute.Float
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiInvitationInvitation extends Struct.CollectionTypeSchema {
  collectionName: 'invitations'
  info: {
    description: 'User invitations to organizations'
    displayName: 'Invitation'
    pluralName: 'invitations'
    singularName: 'invitation'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    acceptedAt: Schema.Attribute.DateTime
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    email: Schema.Attribute.Email & Schema.Attribute.Required
    expiresAt: Schema.Attribute.DateTime & Schema.Attribute.Required
    invitedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::invitation.invitation'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    permissions: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<{}>
    publishedAt: Schema.Attribute.DateTime
    role: Schema.Attribute.String & Schema.Attribute.DefaultTo<'Member'>
    status: Schema.Attribute.Enumeration<['pending', 'accepted', 'expired']> &
      Schema.Attribute.DefaultTo<'pending'>
    token: Schema.Attribute.String & Schema.Attribute.Required & Schema.Attribute.Unique
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiInvoiceCustomerInvoiceCustomer extends Struct.CollectionTypeSchema {
  collectionName: 'invoice_customers'
  info: {
    description: 'Invoice Customer (Fudge Invoice)'
    displayName: 'Invoice Customer'
    pluralName: 'invoice-customers'
    singularName: 'invoice-customer'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    billingAddress: Schema.Attribute.Text
    city: Schema.Attribute.String
    company: Schema.Attribute.String
    country: Schema.Attribute.String & Schema.Attribute.DefaultTo<'India'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    email: Schema.Attribute.Email
    gstin: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::invoice-customer.invoice-customer'
    > &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    pan: Schema.Attribute.String
    paymentTermsDays: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<15>
    phone: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    shippingAddress: Schema.Attribute.Text
    state: Schema.Attribute.String
    status: Schema.Attribute.Enumeration<['ACTIVE', 'ARCHIVED']> &
      Schema.Attribute.DefaultTo<'ACTIVE'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiInvoiceItemInvoiceItem extends Struct.CollectionTypeSchema {
  collectionName: 'invoice_items'
  info: {
    description: 'Invoice Item (Fudge Invoice)'
    displayName: 'Invoice Item'
    pluralName: 'invoice-items'
    singularName: 'invoice-item'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.Text
    hsnSac: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::invoice-item.invoice-item'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    rate: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    sku: Schema.Attribute.String
    status: Schema.Attribute.Enumeration<['ACTIVE', 'ARCHIVED']> &
      Schema.Attribute.DefaultTo<'ACTIVE'>
    taxRate: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    type: Schema.Attribute.Enumeration<['PRODUCT', 'SERVICE']> &
      Schema.Attribute.DefaultTo<'SERVICE'>
    unit: Schema.Attribute.String & Schema.Attribute.DefaultTo<'nos'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiInvoicePaymentInvoicePayment extends Struct.CollectionTypeSchema {
  collectionName: 'invoice_payments'
  info: {
    description: 'Invoice Payment (Fudge Invoice)'
    displayName: 'Invoice Payment'
    pluralName: 'invoice-payments'
    singularName: 'invoice-payment'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    amount: Schema.Attribute.Decimal & Schema.Attribute.Required
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    invoice: Schema.Attribute.Relation<'manyToOne', 'api::invoice.invoice'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::invoice-payment.invoice-payment'> &
      Schema.Attribute.Private
    method: Schema.Attribute.Enumeration<
      ['CASH', 'BANK_TRANSFER', 'UPI', 'CARD', 'CHEQUE', 'OTHER']
    > &
      Schema.Attribute.DefaultTo<'BANK_TRANSFER'>
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    paidOn: Schema.Attribute.Date
    publishedAt: Schema.Attribute.DateTime
    reference: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiInvoiceRecurringInvoiceRecurring extends Struct.CollectionTypeSchema {
  collectionName: 'invoice_recurrings'
  info: {
    description: 'Recurring Invoice (Fudge Invoice)'
    displayName: 'Recurring Invoice'
    pluralName: 'invoice-recurrings'
    singularName: 'invoice-recurring'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    autoSend: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    endsOn: Schema.Attribute.Date
    frequency: Schema.Attribute.Enumeration<['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY']> &
      Schema.Attribute.DefaultTo<'MONTHLY'>
    lastRunOn: Schema.Attribute.Date
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::invoice-recurring.invoice-recurring'
    > &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    nextRunOn: Schema.Attribute.Date
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    runCount: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    status: Schema.Attribute.Enumeration<['ACTIVE', 'PAUSED', 'ENDED']> &
      Schema.Attribute.DefaultTo<'ACTIVE'>
    template: Schema.Attribute.JSON
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiInvoiceSettingInvoiceSetting extends Struct.CollectionTypeSchema {
  collectionName: 'invoice_settings'
  info: {
    description: 'Invoice Setting (Fudge Invoice)'
    displayName: 'Invoice Setting'
    pluralName: 'invoice-settings'
    singularName: 'invoice-setting'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    businessAddress: Schema.Attribute.Text
    businessEmail: Schema.Attribute.Email
    businessName: Schema.Attribute.String
    businessPhone: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    defaultCurrency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    defaultDueDays: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<15>
    defaultNotes: Schema.Attribute.Text
    defaultTaxLabel: Schema.Attribute.String & Schema.Attribute.DefaultTo<'GST'>
    defaultTaxRate: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<18>
    defaultTerms: Schema.Attribute.Text
    gstin: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::invoice-setting.invoice-setting'> &
      Schema.Attribute.Private
    logoUrl: Schema.Attribute.String
    nextNumber: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<1>
    numberPrefix: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INV-'>
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    pan: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    showSignature: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiInvoiceInvoice extends Struct.CollectionTypeSchema {
  collectionName: 'invoices'
  info: {
    description: 'CRM invoices, proforma invoices and receipts'
    displayName: 'Invoice'
    pluralName: 'invoices'
    singularName: 'invoice'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    amountPaid: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    assignedTo: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    balanceDue: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    billToAddress: Schema.Attribute.Text
    billToCompany: Schema.Attribute.String
    billToEmail: Schema.Attribute.Email
    billToGstin: Schema.Attribute.String
    billToName: Schema.Attribute.String
    billToPhone: Schema.Attribute.String
    clientAccount: Schema.Attribute.Relation<'manyToOne', 'api::client-account.client-account'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    deal: Schema.Attribute.Relation<'manyToOne', 'api::deal.deal'>
    discount: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    documentType: Schema.Attribute.Enumeration<
      ['INVOICE', 'PROFORMA_INVOICE', 'CREDIT_NOTE', 'RECEIPT']
    > &
      Schema.Attribute.DefaultTo<'INVOICE'>
    dueDate: Schema.Attribute.Date
    fromOrgAddress: Schema.Attribute.Text
    fromOrgEmail: Schema.Attribute.Email
    fromOrgGstin: Schema.Attribute.String
    fromOrgLogo: Schema.Attribute.String
    fromOrgName: Schema.Attribute.String
    fromOrgPhone: Schema.Attribute.String
    invoiceDate: Schema.Attribute.Date
    invoiceNumber: Schema.Attribute.String & Schema.Attribute.Required
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    lineItems: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::invoice.invoice'> &
      Schema.Attribute.Private
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    sameAsShipTo: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    shipToAddress: Schema.Attribute.Text
    shipToName: Schema.Attribute.String
    showSignature: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    status: Schema.Attribute.Enumeration<
      ['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'CANCELLED', 'PARTIAL']
    > &
      Schema.Attribute.DefaultTo<'DRAFT'>
    subtotal: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    taxLabel: Schema.Attribute.String & Schema.Attribute.DefaultTo<'GST'>
    taxRate: Schema.Attribute.Decimal
    terms: Schema.Attribute.String
    termsAndConditions: Schema.Attribute.Text
    total: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiLeadCaptureEventLeadCaptureEvent extends Struct.CollectionTypeSchema {
  collectionName: 'lead_capture_events'
  info: {
    description: 'G7: log of leads received from website forms, Google Ads, IndiaMART, JustDial, 99acres, MagicBricks (and G6 Meta)'
    displayName: 'Lead Capture Event'
    pluralName: 'lead-capture-events'
    singularName: 'lead-capture-event'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    contactId: Schema.Attribute.Integer
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    details: Schema.Attribute.JSON
    externalId: Schema.Attribute.String
    ip: Schema.Attribute.String
    leadCompanyId: Schema.Attribute.Integer
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::lead-capture-event.lead-capture-event'
    > &
      Schema.Attribute.Private
    matchedOn: Schema.Attribute.String
    message: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    source: Schema.Attribute.String & Schema.Attribute.Required
    status: Schema.Attribute.String & Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiLeadCompanyLeadCompany extends Struct.CollectionTypeSchema {
  collectionName: 'lead_companies'
  info: {
    description: 'CRM lead companies (potential clients)'
    displayName: 'Lead Company'
    pluralName: 'lead-companies'
    singularName: 'lead-company'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    address: Schema.Attribute.String
    aiCapture: Schema.Attribute.JSON
    aiScore: Schema.Attribute.Integer
    aiScoredAt: Schema.Attribute.DateTime
    aiScoreLabel: Schema.Attribute.String
    aiScoreReasons: Schema.Attribute.JSON
    assignedByRule: Schema.Attribute.String
    assignedTo: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    city: Schema.Attribute.String
    companyName: Schema.Attribute.String & Schema.Attribute.Required
    contacts: Schema.Attribute.Relation<'oneToMany', 'api::contact.contact'>
    convertedAccount: Schema.Attribute.Relation<'oneToOne', 'api::client-account.client-account'>
    convertedAt: Schema.Attribute.DateTime
    country: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    customFields: Schema.Attribute.JSON
    dealValue: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    description: Schema.Attribute.Text
    doNotCall: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    email: Schema.Attribute.Email
    employees: Schema.Attribute.String
    enrichment: Schema.Attribute.JSON
    expectedTimeline: Schema.Attribute.String
    firstContactDueAt: Schema.Attribute.DateTime
    firstContactedAt: Schema.Attribute.DateTime
    founded: Schema.Attribute.String
    gstin: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 15
      }>
    healthScore: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    industry: Schema.Attribute.String
    linkedIn: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::lead-company.lead-company'> &
      Schema.Attribute.Private
    metaAttribution: Schema.Attribute.JSON
    metaLeadId: Schema.Attribute.String
    nextConnectDate: Schema.Attribute.Date
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    phone: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    requirementSummary: Schema.Attribute.Text
    score: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    segment: Schema.Attribute.String & Schema.Attribute.DefaultTo<'WARM'>
    slaBreachedAt: Schema.Attribute.DateTime
    source: Schema.Attribute.String & Schema.Attribute.DefaultTo<'WEBSITE'>
    sourceDetails: Schema.Attribute.JSON
    state: Schema.Attribute.String
    status: Schema.Attribute.String & Schema.Attribute.DefaultTo<'NEW'>
    twitter: Schema.Attribute.String
    type: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    website: Schema.Attribute.String
    zipCode: Schema.Attribute.String
  }
}

export interface ApiMeetingMeeting extends Struct.CollectionTypeSchema {
  collectionName: 'meetings'
  info: {
    description: 'CRM meetings \u2014 scheduled calls, demos, check-ins, and client meetings'
    displayName: 'Meeting'
    pluralName: 'meetings'
    singularName: 'meeting'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    agenda: Schema.Attribute.Text
    aiInsights: Schema.Attribute.JSON
    aiSummary: Schema.Attribute.Text
    aiTranscript: Schema.Attribute.Text
    assignedTo: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    attendees: Schema.Attribute.Relation<'manyToMany', 'api::contact.contact'>
    attendeesMeta: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<[]>
    clientAccount: Schema.Attribute.Relation<'manyToOne', 'api::client-account.client-account'>
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    deal: Schema.Attribute.Relation<'manyToOne', 'api::deal.deal'>
    endTime: Schema.Attribute.DateTime
    externalMeetingId: Schema.Attribute.String
    isVirtual: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::meeting.meeting'> &
      Schema.Attribute.Private
    location: Schema.Attribute.String
    meetingType: Schema.Attribute.Enumeration<
      ['discovery', 'demo', 'follow_up', 'check_in', 'review', 'internal', 'other']
    > &
      Schema.Attribute.DefaultTo<'other'>
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    organizer: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    outcome: Schema.Attribute.Enumeration<['positive', 'neutral', 'negative', 'pending']> &
      Schema.Attribute.DefaultTo<'pending'>
    publishedAt: Schema.Attribute.DateTime
    recordingUrl: Schema.Attribute.String
    recurrenceRule: Schema.Attribute.String
    reminderPreset: Schema.Attribute.Enumeration<
      ['none', 'tenMin', 'thirtyMin', 'oneHour', 'oneDay']
    > &
      Schema.Attribute.DefaultTo<'thirtyMin'>
    startTime: Schema.Attribute.DateTime & Schema.Attribute.Required
    status: Schema.Attribute.Enumeration<['scheduled', 'completed', 'cancelled', 'no_show']> &
      Schema.Attribute.DefaultTo<'scheduled'>
    title: Schema.Attribute.String & Schema.Attribute.Required
    transcriptUrl: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    visibility: Schema.Attribute.Enumeration<['public', 'private', 'team']> &
      Schema.Attribute.DefaultTo<'public'>
  }
}

export interface ApiModuleModule extends Struct.CollectionTypeSchema {
  collectionName: 'modules'
  info: {
    description: 'Modules available for each app'
    displayName: 'Module'
    pluralName: 'modules'
    singularName: 'module'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    app: Schema.Attribute.Relation<'manyToOne', 'api::app.app'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.Text
    features: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<[]>
    icon: Schema.Attribute.String
    isCore: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::module.module'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    order: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    pricePerUser: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    publishedAt: Schema.Attribute.DateTime
    slug: Schema.Attribute.UID<'name'> & Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiMyDayMyDayPlan extends Struct.CollectionTypeSchema {
  collectionName: 'my_day_plans'
  info: {
    description: "A user's planned day: time blocks from the deterministic scheduler plus their overrides (W21)"
    displayName: 'My Day plan'
    pluralName: 'my-day-plans'
    singularName: 'my-day-plan'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    date: Schema.Attribute.String & Schema.Attribute.Required
    generatedAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::my-day.my-day-plan'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    orgKey: Schema.Attribute.Integer & Schema.Attribute.Required
    overrides: Schema.Attribute.JSON
    plan: Schema.Attribute.JSON
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    userKey: Schema.Attribute.Integer & Schema.Attribute.Required
  }
}

export interface ApiNotificationNotification extends Struct.CollectionTypeSchema {
  collectionName: 'notifications'
  info: {
    description: 'In-app notifications for users within an organization'
    displayName: 'Notification'
    pluralName: 'notifications'
    singularName: 'notification'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    data: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<{}>
    isRead: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::notification.notification'> &
      Schema.Attribute.Private
    message: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    readAt: Schema.Attribute.DateTime
    title: Schema.Attribute.String & Schema.Attribute.Required
    type: Schema.Attribute.Enumeration<
      [
        'info',
        'success',
        'warning',
        'error',
        'mention',
        'lead_created',
        'lead_updated',
        'lead_assigned',
        'lead_comment',
        'deal_created',
        'deal_updated',
        'deal_comment',
        'contact_updated',
        'contact_comment',
        'client_account_updated',
        'client_account_comment',
        'task_assigned',
        'task_updated',
        'task_comment',
        'project_updated',
        'project_comment',
        'invite_sent',
        'invite_accepted',
        'system',
      ]
    > &
      Schema.Attribute.DefaultTo<'info'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiOrganizationRoleOrganizationRole extends Struct.CollectionTypeSchema {
  collectionName: 'organization_roles'
  info: {
    description: 'Organization membership roles (system-wide templates and org-specific custom roles)'
    displayName: 'Organization Role'
    pluralName: 'organization-roles'
    singularName: 'organization-role'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    accessLevel: Schema.Attribute.Enumeration<['high', 'medium', 'basic']> &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'basic'>
    code: Schema.Attribute.UID<'name'> & Schema.Attribute.Required
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.Text
    isSystem: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::organization-role.organization-role'
    > &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    permissions: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<{}>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiOrganizationUserOrganizationUser extends Struct.CollectionTypeSchema {
  collectionName: 'organization_users'
  info: {
    description: 'Users belonging to organizations'
    displayName: 'Organization User'
    pluralName: 'organization-users'
    singularName: 'organization-user'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    customPermissions: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<{}>
    departments: Schema.Attribute.Relation<'manyToMany', 'api::department.department'>
    isActive: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    jobRole: Schema.Attribute.String
    joinedAt: Schema.Attribute.DateTime
    lastAccessAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::organization-user.organization-user'
    > &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    primaryDepartment: Schema.Attribute.Relation<'manyToOne', 'api::department.department'>
    publishedAt: Schema.Attribute.DateTime
    role: Schema.Attribute.Relation<'manyToOne', 'api::organization-role.organization-role'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    weeklyCapacityHours: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<40>
  }
}

export interface ApiOrganizationOrganization extends Struct.CollectionTypeSchema {
  collectionName: 'organizations'
  info: {
    description: 'Organizations/Enterprises in the platform'
    displayName: 'Organization'
    pluralName: 'organizations'
    singularName: 'organization'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    activeModules: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<{}>
    address: Schema.Attribute.JSON
    billingDetails: Schema.Attribute.JSON
    companyEmail: Schema.Attribute.Email
    companyPhone: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    industry: Schema.Attribute.Enumeration<
      [
        'technology',
        'finance',
        'healthcare',
        'education',
        'retail',
        'manufacturing',
        'services',
        'other',
      ]
    >
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::organization.organization'> &
      Schema.Attribute.Private
    logo: Schema.Attribute.Media<'images'>
    name: Schema.Attribute.String & Schema.Attribute.Required
    onboardingCompleted: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    organizationUsers: Schema.Attribute.Relation<
      'oneToMany',
      'api::organization-user.organization-user'
    >
    owner: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    publishedAt: Schema.Attribute.DateTime
    securitySettings: Schema.Attribute.JSON &
      Schema.Attribute.DefaultTo<{
        allowedEmailDomains: []
        allowPasswordLogin: true
        passwordMinLength: 8
        requireMfa: false
        sessionTimeoutMinutes: 480
      }>
    size: Schema.Attribute.Enumeration<
      ['size_1_10', 'size_11_50', 'size_51_200', 'size_201_500', 'size_500_plus']
    >
    slug: Schema.Attribute.UID<'name'> & Schema.Attribute.Required
    status: Schema.Attribute.Enumeration<['trial', 'active', 'suspended', 'cancelled']> &
      Schema.Attribute.DefaultTo<'trial'>
    subscriptions: Schema.Attribute.Relation<'oneToMany', 'api::subscription.subscription'>
    trialEndsAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    website: Schema.Attribute.String
  }
}

export interface ApiPlanPlan extends Struct.CollectionTypeSchema {
  collectionName: 'plans'
  info: {
    displayName: 'Plan'
    pluralName: 'plans'
    singularName: 'plan'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    aiCreditsMonthly: Schema.Attribute.Integer
    app: Schema.Attribute.Relation<'manyToOne', 'api::app.app'>
    code: Schema.Attribute.String & Schema.Attribute.Required
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.String
    features: Schema.Attribute.JSON
    flatPriceMonthly: Schema.Attribute.Decimal
    isActive: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    isPopular: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::plan.plan'> &
      Schema.Attribute.Private
    maxContacts: Schema.Attribute.Integer
    maxUsers: Schema.Attribute.Integer
    name: Schema.Attribute.String & Schema.Attribute.Required
    order: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    pricePerUserMonthly: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    publishedAt: Schema.Attribute.DateTime
    tier: Schema.Attribute.Enumeration<['free', 'pro', 'business']>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    yearlyDiscountPercent: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<15>
  }
}

export interface ApiPortalSessionPortalSession extends Struct.CollectionTypeSchema {
  collectionName: 'portal_sessions'
  info: {
    description: 'Client portal (W10) magic links and sessions for CRM contacts. Not user accounts and not seats.'
    displayName: 'Portal Session'
    pluralName: 'portal-sessions'
    singularName: 'portal-session'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    consumedAt: Schema.Attribute.DateTime
    contact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    expiresAt: Schema.Attribute.DateTime & Schema.Attribute.Required
    kind: Schema.Attribute.Enumeration<['magic_link', 'session']> & Schema.Attribute.Required
    lastUsedAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::portal-session.portal-session'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    revokedAt: Schema.Attribute.DateTime
    tokenHash: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.Unique
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiProfitabilityCostRate extends Struct.CollectionTypeSchema {
  collectionName: 'cost_rates'
  info: {
    description: 'Internal hourly cost of one member (W22 profitability). Org admins only; never exposed to other roles.'
    displayName: 'Cost Rate'
    pluralName: 'cost-rates'
    singularName: 'cost-rate'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    hourlyCost: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::profitability.cost-rate'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiProfitabilityProfitTarget extends Struct.CollectionTypeSchema {
  collectionName: 'profit_targets'
  info: {
    description: 'Target margin % for a project, or the organization default when project is empty (W22). alertsSent tracks below-target alerts per month.'
    displayName: 'Profit Target'
    pluralName: 'profit-targets'
    singularName: 'profit-target'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    alertsSent: Schema.Attribute.JSON
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::profitability.profit-target'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    project: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    targetMarginPct: Schema.Attribute.Decimal
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiProjectDocVersionProjectDocVersion extends Struct.CollectionTypeSchema {
  collectionName: 'project_doc_versions'
  info: {
    description: 'Snapshot of a project doc for version history and restore (W8)'
    displayName: 'Project Doc Version'
    pluralName: 'project-doc-versions'
    singularName: 'project-doc-version'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    author: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    content: Schema.Attribute.JSON
    contentText: Schema.Attribute.Text
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    doc: Schema.Attribute.Relation<'manyToOne', 'api::project-doc.project-doc'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::project-doc-version.project-doc-version'
    > &
      Schema.Attribute.Private
    note: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    reason: Schema.Attribute.Enumeration<['auto', 'manual', 'before_restore']> &
      Schema.Attribute.DefaultTo<'auto'>
    title: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    versionNumber: Schema.Attribute.Integer & Schema.Attribute.Required
  }
}

export interface ApiProjectDocProjectDoc extends Struct.CollectionTypeSchema {
  collectionName: 'project_docs'
  info: {
    description: 'Rich-text docs (briefs, SOPs, meeting notes) in a Work project or workspace (W8)'
    displayName: 'Project Doc'
    pluralName: 'project-docs'
    singularName: 'project-doc'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    author: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    content: Schema.Attribute.JSON
    contentText: Schema.Attribute.Text
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    docType: Schema.Attribute.Enumeration<['brief', 'sop', 'meeting_notes', 'wiki', 'other']> &
      Schema.Attribute.DefaultTo<'other'>
    lastEditedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    lastSnapshotAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::project-doc.project-doc'> &
      Schema.Attribute.Private
    mentionedUserIds: Schema.Attribute.JSON
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    project: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    title: Schema.Attribute.String & Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    versionCount: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    workspace: Schema.Attribute.Relation<'manyToOne', 'api::workspace.workspace'>
  }
}

export interface ApiProjectProject extends Struct.CollectionTypeSchema {
  collectionName: 'projects'
  info: {
    description: 'PM projects scoped to an organization'
    displayName: 'Project'
    pluralName: 'projects'
    singularName: 'project'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    billableHours: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    billableStatus: Schema.Attribute.Enumeration<['billable', 'non_billable']> &
      Schema.Attribute.DefaultTo<'billable'>
    billingMethod: Schema.Attribute.Enumeration<
      ['hourly', 'daily_rate_per_user', 'fixed_cost', 'based_on_tasks', 'milestone', 'non_billable']
    > &
      Schema.Attribute.DefaultTo<'hourly'>
    budget: Schema.Attribute.Decimal
    budgetAmount: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    budgetType: Schema.Attribute.Enumeration<['hours', 'amount']> &
      Schema.Attribute.DefaultTo<'amount'>
    clientAccount: Schema.Attribute.Relation<'manyToOne', 'api::client-account.client-account'>
    clientPortalEnabled: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    customer: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    description: Schema.Attribute.Text
    endDate: Schema.Attribute.DateTime
    hourlyRate: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    icon: Schema.Attribute.String
    isPrivate: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::project.project'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    projectCode: Schema.Attribute.String
    projectManager: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    publishedAt: Schema.Attribute.DateTime
    slug: Schema.Attribute.UID<'name'>
    sourceDeal: Schema.Attribute.Relation<'oneToOne', 'api::deal.deal'>
    startDate: Schema.Attribute.DateTime
    status: Schema.Attribute.String & Schema.Attribute.DefaultTo<'PLANNING'>
    taskLists: Schema.Attribute.Relation<'oneToMany', 'api::task-list.task-list'>
    tasks: Schema.Attribute.Relation<'manyToMany', 'api::task.task'>
    teamMembers: Schema.Attribute.Relation<'manyToMany', 'plugin::users-permissions.user'>
    totalLoggedHours: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    unbilledAmount: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    workspace: Schema.Attribute.Relation<'manyToOne', 'api::workspace.workspace'>
  }
}

export interface ApiProofProofComment extends Struct.CollectionTypeSchema {
  collectionName: 'proof_comments'
  info: {
    description: 'W9: a review comment on a proof version, optionally pinned to a point (x/y %) and/or a video timestamp (seconds)'
    displayName: 'Proof Comment'
    pluralName: 'proof-comments'
    singularName: 'proof-comment'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    authorContact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    authorUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    body: Schema.Attribute.Text & Schema.Attribute.Required
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    internal: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::proof.proof-comment'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    proofVersion: Schema.Attribute.Relation<'manyToOne', 'api::proof.proof-version'>
    publishedAt: Schema.Attribute.DateTime
    resolved: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    resolvedAt: Schema.Attribute.DateTime
    task: Schema.Attribute.Relation<'manyToOne', 'api::task.task'>
    timestamp: Schema.Attribute.Decimal
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    x: Schema.Attribute.Decimal
    y: Schema.Attribute.Decimal
  }
}

export interface ApiProofProofVersion extends Struct.CollectionTypeSchema {
  collectionName: 'proof_versions'
  info: {
    description: 'W9: one uploaded version (v1, v2, \u2026) of a creative or video on a deliverable task'
    displayName: 'Proof Version'
    pluralName: 'proof-versions'
    singularName: 'proof-version'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    attachment: Schema.Attribute.Relation<'manyToOne', 'api::entity-attachment.entity-attachment'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    decidedAt: Schema.Attribute.DateTime
    decidedByContact: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    decidedByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    decisionComment: Schema.Attribute.Text
    kind: Schema.Attribute.Enumeration<['image', 'video', 'pdf', 'file']> &
      Schema.Attribute.DefaultTo<'file'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::proof.proof-version'> &
      Schema.Attribute.Private
    note: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['in_review', 'approved', 'changes_requested']> &
      Schema.Attribute.DefaultTo<'in_review'>
    task: Schema.Attribute.Relation<'manyToOne', 'api::task.task'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    uploadedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    version: Schema.Attribute.Integer &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      >
  }
}

export interface ApiProposalProposal extends Struct.CollectionTypeSchema {
  collectionName: 'proposals'
  info: {
    description: 'CRM proposals, SOWs and project quotes'
    displayName: 'Proposal'
    pluralName: 'proposals'
    singularName: 'proposal'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    acceptanceNotes: Schema.Attribute.Text
    approval: Schema.Attribute.JSON
    assignedTo: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    assumptions: Schema.Attribute.JSON
    buyerGstin: Schema.Attribute.String
    clientAccount: Schema.Attribute.Relation<'manyToOne', 'api::client-account.client-account'>
    clientAddress: Schema.Attribute.Text
    clientCompanyName: Schema.Attribute.String
    clientContactName: Schema.Attribute.String
    clientEmail: Schema.Attribute.Email
    clientPhone: Schema.Attribute.String
    convertedInvoice: Schema.Attribute.Relation<'manyToOne', 'api::invoice.invoice'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    creationMode: Schema.Attribute.Enumeration<['BUILDER', 'UPLOAD']> &
      Schema.Attribute.DefaultTo<'BUILDER'>
    currency: Schema.Attribute.String & Schema.Attribute.DefaultTo<'INR'>
    date: Schema.Attribute.Date
    deal: Schema.Attribute.Relation<'manyToOne', 'api::deal.deal'>
    documentType: Schema.Attribute.Enumeration<['SOW', 'PROPOSAL', 'QUOTE']> &
      Schema.Attribute.DefaultTo<'PROPOSAL'>
    esign: Schema.Attribute.JSON
    estimatedTimeline: Schema.Attribute.String
    handoverDeliverables: Schema.Attribute.JSON
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    lineItems: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::proposal.proposal'> &
      Schema.Attribute.Private
    milestones: Schema.Attribute.JSON
    modules: Schema.Attribute.JSON
    notes: Schema.Attribute.Text
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    outOfScope: Schema.Attribute.JSON
    outOfScopeRate: Schema.Attribute.Decimal
    outOfScopeRateUnit: Schema.Attribute.String
    paymentTerms: Schema.Attribute.String
    preparedByCompany: Schema.Attribute.String
    preparedByEmail: Schema.Attribute.Email
    preparedByName: Schema.Attribute.String
    preparedByPhone: Schema.Attribute.String
    priceBookId: Schema.Attribute.Integer
    projectName: Schema.Attribute.String
    projectOverview: Schema.Attribute.Text
    proposalFile: Schema.Attribute.Media<'files'>
    proposalNumber: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    quoteTotals: Schema.Attribute.JSON
    quoteVersion: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<1>
    securityItems: Schema.Attribute.JSON
    sellerGstin: Schema.Attribute.String
    status: Schema.Attribute.Enumeration<
      ['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'PENDING_APPROVAL']
    > &
      Schema.Attribute.DefaultTo<'DRAFT'>
    taxInfo: Schema.Attribute.String
    title: Schema.Attribute.String
    totalValue: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    validUntil: Schema.Attribute.Date
    versionHistory: Schema.Attribute.JSON
    warrantyDays: Schema.Attribute.Integer
  }
}

export interface ApiRetainerRetainer extends Struct.CollectionTypeSchema {
  collectionName: 'retainers'
  info: {
    description: 'Monthly client retainer (hours or deliverables) with usage alerts at 80% and 100% (W14)'
    displayName: 'Retainer'
    pluralName: 'retainers'
    singularName: 'retainer'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    accountManager: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    active: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    alertsSent: Schema.Attribute.JSON
    clientAccount: Schema.Attribute.Relation<'manyToOne', 'api::client-account.client-account'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    endMonth: Schema.Attribute.Date
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::retainer.retainer'> &
      Schema.Attribute.Private
    monthlyAllowance: Schema.Attribute.Decimal & Schema.Attribute.Required
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    project: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    rollover: Schema.Attribute.Enumeration<['none', 'carry_forward']> &
      Schema.Attribute.DefaultTo<'none'>
    rolloverCap: Schema.Attribute.Decimal
    startMonth: Schema.Attribute.Date & Schema.Attribute.Required
    unit: Schema.Attribute.Enumeration<['hours', 'deliverables']> &
      Schema.Attribute.DefaultTo<'hours'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiSavedViewSavedView extends Struct.CollectionTypeSchema {
  collectionName: 'saved_views'
  info: {
    description: "A user's saved view (layout, grouping, columns, sort, filters) for a page such as a project, My Tasks or a Grow list; optionally shared with the org"
    displayName: 'Saved View'
    pluralName: 'saved-views'
    singularName: 'saved-view'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    config: Schema.Attribute.JSON
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    isDefault: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::saved-view.saved-view'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    scope: Schema.Attribute.String & Schema.Attribute.Required
    shared: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiScopeWatchProjectScope extends Struct.CollectionTypeSchema {
  collectionName: 'project_scopes'
  info: {
    description: 'Statement of work for a project, used by the scope-creep watcher (W19). One row per project.'
    displayName: 'Project Scope (SOW)'
    pluralName: 'project-scopes'
    singularName: 'project-scope'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    lastCheckedAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::scope-watch.project-scope'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    project: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    sowAttachmentId: Schema.Attribute.Integer
    sowFileName: Schema.Attribute.String
    sowText: Schema.Attribute.Text
    sowUpdatedAt: Schema.Attribute.DateTime
    sowUpdatedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiScopeWatchScopeCheck extends Struct.CollectionTypeSchema {
  collectionName: 'scope_checks'
  info: {
    description: 'Fudge AI verdict on one client request against the project SOW (W19). Out-of-scope ones link to a draft change order in the AI approval queue.'
    displayName: 'Scope Check'
    pluralName: 'scope-checks'
    singularName: 'scope-check'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    aiActionId: Schema.Attribute.Integer
    checkedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    confidence: Schema.Attribute.Enumeration<['low', 'medium', 'high']>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    dismissed: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    estimateHours: Schema.Attribute.Decimal
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::scope-watch.scope-check'> &
      Schema.Attribute.Private
    model: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    project: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    reason: Schema.Attribute.Text
    requestedBy: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    requestText: Schema.Attribute.Text
    requestTitle: Schema.Attribute.String
    sourceKey: Schema.Attribute.String & Schema.Attribute.Required
    sourceType: Schema.Attribute.Enumeration<['client_request', 'change_request', 'task']> &
      Schema.Attribute.DefaultTo<'client_request'>
    sowReference: Schema.Attribute.Text
    task: Schema.Attribute.Relation<'manyToOne', 'api::task.task'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    verdict: Schema.Attribute.Enumeration<['in_scope', 'out_of_scope', 'unclear']>
  }
}

export interface ApiSprintSprint extends Struct.CollectionTypeSchema {
  collectionName: 'sprints'
  info: {
    description: 'Time-boxed iteration inside a project with committed vs completed story points (W7)'
    displayName: 'Sprint'
    pluralName: 'sprints'
    singularName: 'sprint'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    committedPoints: Schema.Attribute.Decimal
    completedAt: Schema.Attribute.DateTime
    completedPoints: Schema.Attribute.Decimal
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    endDate: Schema.Attribute.Date & Schema.Attribute.Required
    goal: Schema.Attribute.Text
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::sprint.sprint'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    project: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    startDate: Schema.Attribute.Date & Schema.Attribute.Required
    startedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['planned', 'active', 'completed']> &
      Schema.Attribute.DefaultTo<'planned'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiStatusReportStatusReport extends Struct.CollectionTypeSchema {
  collectionName: 'status_reports'
  info: {
    description: 'Weekly project update written by Fudge AI from task activity, with a client and an internal version (W17)'
    displayName: 'Status Report'
    pluralName: 'status-reports'
    singularName: 'status-report'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    activity: Schema.Attribute.JSON
    aiContent: Schema.Attribute.JSON
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    creditsUsed: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    generatedAt: Schema.Attribute.DateTime
    generatedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    health: Schema.Attribute.String
    language: Schema.Attribute.String & Schema.Attribute.DefaultTo<'en'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::status-report.status-report'> &
      Schema.Attribute.Private
    model: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    orgKey: Schema.Attribute.Integer
    periodEnd: Schema.Attribute.DateTime
    periodStart: Schema.Attribute.DateTime
    project: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    source: Schema.Attribute.Enumeration<['scheduled', 'manual']> &
      Schema.Attribute.DefaultTo<'manual'>
    status: Schema.Attribute.Enumeration<['draft', 'partially_sent', 'sent', 'discarded']> &
      Schema.Attribute.DefaultTo<'draft'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    versions: Schema.Attribute.JSON
    weekKey: Schema.Attribute.String
  }
}

export interface ApiSubscriptionSubscription extends Struct.CollectionTypeSchema {
  collectionName: 'subscriptions'
  info: {
    description: 'Organization subscriptions to apps and modules'
    displayName: 'Subscription'
    pluralName: 'subscriptions'
    singularName: 'subscription'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    app: Schema.Attribute.Relation<'manyToOne', 'api::app.app'>
    autoRenew: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    basePrice: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    billingCycle: Schema.Attribute.Enumeration<['monthly', 'annual']> &
      Schema.Attribute.DefaultTo<'monthly'>
    calculatedPrice: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    cancelAtPeriodEnd: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    currentPeriodEnd: Schema.Attribute.DateTime
    currentPeriodStart: Schema.Attribute.DateTime
    endDate: Schema.Attribute.DateTime
    lastPaymentDate: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::subscription.subscription'> &
      Schema.Attribute.Private
    nextBillingDate: Schema.Attribute.DateTime
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    paymentMethod: Schema.Attribute.String
    plan: Schema.Attribute.Relation<'manyToOne', 'api::plan.plan'>
    planCode: Schema.Attribute.String
    pricePerUser: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    publishedAt: Schema.Attribute.DateTime
    remindersSent: Schema.Attribute.JSON
    selectedModules: Schema.Attribute.Relation<'manyToMany', 'api::module.module'>
    startDate: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<
      ['trial', 'active', 'suspended', 'cancelled', 'past_due', 'expired']
    > &
      Schema.Attribute.DefaultTo<'trial'>
    totalUsers: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<1>
    trialEndsAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiTaskListTaskList extends Struct.CollectionTypeSchema {
  collectionName: 'task_lists'
  info: {
    description: 'List / section inside a project that groups its tasks (W1)'
    displayName: 'Task list'
    pluralName: 'task-lists'
    singularName: 'task-list'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    color: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    isDefault: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::task-list.task-list'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    project: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    sortOrder: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    tasks: Schema.Attribute.Relation<'oneToMany', 'api::task.task'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiTaskTask extends Struct.CollectionTypeSchema {
  collectionName: 'tasks'
  info: {
    description: 'PM and CRM tasks scoped to an organization'
    displayName: 'Task'
    pluralName: 'tasks'
    singularName: 'task'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    assignee: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    assigner: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    assignmentApprovalStatus: Schema.Attribute.Enumeration<
      ['not_required', 'pending', 'approved', 'rejected']
    > &
      Schema.Attribute.DefaultTo<'not_required'>
    assignmentRequestedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    billable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    clientAccount: Schema.Attribute.Relation<'manyToOne', 'api::client-account.client-account'>
    clientApprovalAt: Schema.Attribute.DateTime
    clientApprovalBy: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    clientApprovalComment: Schema.Attribute.Text
    clientApprovalStatus: Schema.Attribute.Enumeration<
      ['none', 'pending', 'approved', 'changes_requested']
    > &
      Schema.Attribute.DefaultTo<'none'>
    clientRequestedBy: Schema.Attribute.Relation<'manyToOne', 'api::contact.contact'>
    clientVisible: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    collaborators: Schema.Attribute.Relation<'manyToMany', 'plugin::users-permissions.user'>
    completedAt: Schema.Attribute.DateTime
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    deal: Schema.Attribute.Relation<'manyToOne', 'api::deal.deal'>
    dependsOn: Schema.Attribute.JSON
    description: Schema.Attribute.Text
    devMetadata: Schema.Attribute.JSON
    endTime: Schema.Attribute.String
    estimatedHours: Schema.Attribute.Decimal
    hoursLogged: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    invoiced: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    invoicedOn: Schema.Attribute.DateTime
    leadCompany: Schema.Attribute.Relation<'manyToOne', 'api::lead-company.lead-company'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::task.task'> &
      Schema.Attribute.Private
    logDate: Schema.Attribute.Date
    meeting: Schema.Attribute.Relation<'manyToOne', 'api::meeting.meeting'>
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    parent: Schema.Attribute.Relation<'manyToOne', 'api::task.task'>
    pendingCollaborators: Schema.Attribute.Relation<'manyToMany', 'plugin::users-permissions.user'>
    priority: Schema.Attribute.Enumeration<['low', 'medium', 'high']> &
      Schema.Attribute.DefaultTo<'medium'>
    projects: Schema.Attribute.Relation<'manyToMany', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    rate: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    recurrenceCustomUnit: Schema.Attribute.Enumeration<['day', 'week', 'month']> &
      Schema.Attribute.DefaultTo<'day'>
    recurrenceEndsAt: Schema.Attribute.DateTime
    recurrenceFrequency: Schema.Attribute.Enumeration<
      ['none', 'daily', 'weekly', 'monthly', 'custom']
    > &
      Schema.Attribute.DefaultTo<'none'>
    recurrenceGroupId: Schema.Attribute.String
    recurrenceInterval: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          min: 1
        },
        number
      > &
      Schema.Attribute.DefaultTo<1>
    recurrenceMonthDay: Schema.Attribute.Integer &
      Schema.Attribute.SetMinMax<
        {
          max: 31
          min: 1
        },
        number
      >
    recurrenceWeekdays: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<[]>
    scheduledDate: Schema.Attribute.DateTime
    sprint: Schema.Attribute.Relation<'manyToOne', 'api::sprint.sprint'>
    startDate: Schema.Attribute.DateTime
    startTime: Schema.Attribute.String
    status: Schema.Attribute.Enumeration<
      [
        'SCHEDULED',
        'ACTIVE',
        'IN_PROGRESS',
        'INTERNAL_REVIEW',
        'ON_HOLD',
        'COMPLETED',
        'CANCELLED',
        'OVERDUE',
      ]
    > &
      Schema.Attribute.DefaultTo<'SCHEDULED'>
    subtasks: Schema.Attribute.Relation<'oneToMany', 'api::task.task'>
    tags: Schema.Attribute.JSON & Schema.Attribute.DefaultTo<[]>
    taskCategory: Schema.Attribute.Enumeration<['general', 'development']> &
      Schema.Attribute.DefaultTo<'general'>
    taskList: Schema.Attribute.Relation<'manyToOne', 'api::task-list.task-list'>
    taskType: Schema.Attribute.Enumeration<['task', 'bug', 'deliverable', 'milestone']> &
      Schema.Attribute.DefaultTo<'task'>
    timeInvoice: Schema.Attribute.Relation<'manyToOne', 'api::invoice.invoice'>
    timeProject: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    timerRunning: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    timerStartedAt: Schema.Attribute.DateTime
    timerStartedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiTimesheetTimeEntry extends Struct.CollectionTypeSchema {
  collectionName: 'time_entries'
  info: {
    description: 'Hours one user spent on one task (or project) on one day; rolled up into a weekly timesheet'
    displayName: 'Time Entry'
    pluralName: 'time-entries'
    singularName: 'time-entry'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    billable: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<true>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    date: Schema.Attribute.Date & Schema.Attribute.Required
    hours: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::timesheet.time-entry'> &
      Schema.Attribute.Private
    note: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    project: Schema.Attribute.Relation<'manyToOne', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    task: Schema.Attribute.Relation<'manyToOne', 'api::task.task'>
    timesheet: Schema.Attribute.Relation<'manyToOne', 'api::timesheet.timesheet'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
  }
}

export interface ApiTimesheetTimesheet extends Struct.CollectionTypeSchema {
  collectionName: 'timesheets'
  info: {
    description: "One user's week of time (Monday start): draft, submitted, approved (locked) or rejected"
    displayName: 'Timesheet'
    pluralName: 'timesheets'
    singularName: 'timesheet'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    billableHours: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    decidedAt: Schema.Attribute.DateTime
    decidedBy: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    decisionNote: Schema.Attribute.Text
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::timesheet.timesheet'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['draft', 'submitted', 'approved', 'rejected']> &
      Schema.Attribute.DefaultTo<'draft'>
    submittedAt: Schema.Attribute.DateTime
    totalHours: Schema.Attribute.Decimal & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    user: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    weekStart: Schema.Attribute.Date & Schema.Attribute.Required
  }
}

export interface ApiVerificationCodeVerificationCode extends Struct.CollectionTypeSchema {
  collectionName: 'verification_codes'
  info: {
    displayName: 'Verification Code'
    pluralName: 'verification-codes'
    singularName: 'verification-code'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    attempts: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    codeHash: Schema.Attribute.String & Schema.Attribute.Required & Schema.Attribute.Private
    consumedAt: Schema.Attribute.DateTime
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    email: Schema.Attribute.Email & Schema.Attribute.Required
    expiresAt: Schema.Attribute.DateTime & Schema.Attribute.Required
    lastSentAt: Schema.Attribute.DateTime
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'api::verification-code.verification-code'
    > &
      Schema.Attribute.Private
    publishedAt: Schema.Attribute.DateTime
    purpose: Schema.Attribute.Enumeration<['verify_email', 'reset_password']> &
      Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiWorkflowWorkflow extends Struct.CollectionTypeSchema {
  collectionName: 'wf_workflows'
  info: {
    description: 'Per-org automation: trigger, conditions, actions (P6)'
    displayName: 'Workflow'
    pluralName: 'workflows'
    singularName: 'workflow'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    archived: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    author: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.Text
    editor: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    lastRunAt: Schema.Attribute.DateTime
    latestVersion: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<1>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::workflow.workflow'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    runCount: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    status: Schema.Attribute.Enumeration<['draft', 'active', 'paused']> &
      Schema.Attribute.DefaultTo<'draft'>
    triggerEvent: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiWorkflowWorkflowRun extends Struct.CollectionTypeSchema {
  collectionName: 'wf_workflow_runs'
  info: {
    description: 'One execution of a workflow; doubles as the DB-backed job queue row (P6)'
    displayName: 'Workflow Run'
    pluralName: 'workflow-runs'
    singularName: 'workflow-run'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    attempt: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    chain: Schema.Attribute.JSON
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    event: Schema.Attribute.String
    finishedAt: Schema.Attribute.DateTime
    idempotencyKey: Schema.Attribute.String
    lastError: Schema.Attribute.Text
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::workflow.workflow-run'> &
      Schema.Attribute.Private
    maxAttempts: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<4>
    nextRunAt: Schema.Attribute.DateTime
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    payload: Schema.Attribute.JSON
    publishedAt: Schema.Attribute.DateTime
    retryOfRunId: Schema.Attribute.Integer
    startedAt: Schema.Attribute.DateTime
    state: Schema.Attribute.JSON
    status: Schema.Attribute.Enumeration<
      ['queued', 'running', 'waiting', 'succeeded', 'failed', 'cancelled']
    > &
      Schema.Attribute.DefaultTo<'queued'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    version: Schema.Attribute.Relation<'manyToOne', 'api::workflow.workflow-version'>
    workflow: Schema.Attribute.Relation<'manyToOne', 'api::workflow.workflow'>
    workflowVersion: Schema.Attribute.Integer
  }
}

export interface ApiWorkflowWorkflowRunStep extends Struct.CollectionTypeSchema {
  collectionName: 'wf_workflow_run_steps'
  info: {
    description: 'Per-node result of a workflow run, with the error log (P6)'
    displayName: 'Workflow Run Step'
    pluralName: 'workflow-run-steps'
    singularName: 'workflow-run-step'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    attempt: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<1>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    durationMs: Schema.Attribute.Integer
    error: Schema.Attribute.Text
    errorCode: Schema.Attribute.String
    label: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::workflow.workflow-run-step'> &
      Schema.Attribute.Private
    nodeId: Schema.Attribute.String
    nodeType: Schema.Attribute.String
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    output: Schema.Attribute.JSON
    publishedAt: Schema.Attribute.DateTime
    run: Schema.Attribute.Relation<'manyToOne', 'api::workflow.workflow-run'>
    startedAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['succeeded', 'failed', 'skipped', 'waiting']> &
      Schema.Attribute.DefaultTo<'succeeded'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface ApiWorkflowWorkflowVersion extends Struct.CollectionTypeSchema {
  collectionName: 'wf_workflow_versions'
  info: {
    description: 'Immutable snapshot of a workflow graph; runs pin one (P6)'
    displayName: 'Workflow Version'
    pluralName: 'workflow-versions'
    singularName: 'workflow-version'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    author: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    graph: Schema.Attribute.JSON
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::workflow.workflow-version'> &
      Schema.Attribute.Private
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    publishedAt: Schema.Attribute.DateTime
    triggerEvent: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    version: Schema.Attribute.Integer & Schema.Attribute.Required
    workflow: Schema.Attribute.Relation<'manyToOne', 'api::workflow.workflow'>
  }
}

export interface ApiWorkspaceWorkspace extends Struct.CollectionTypeSchema {
  collectionName: 'workspaces'
  info: {
    description: 'Team / department / client space that groups projects inside an organization (W1)'
    displayName: 'Workspace'
    pluralName: 'workspaces'
    singularName: 'workspace'
  }
  options: {
    draftAndPublish: false
  }
  attributes: {
    admins: Schema.Attribute.Relation<'manyToMany', 'plugin::users-permissions.user'>
    color: Schema.Attribute.String
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    createdByUser: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.user'>
    description: Schema.Attribute.Text
    isDefault: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    kind: Schema.Attribute.Enumeration<
      ['general', 'team', 'department', 'client', 'internal', 'other']
    > &
      Schema.Attribute.DefaultTo<'team'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'api::workspace.workspace'> &
      Schema.Attribute.Private
    members: Schema.Attribute.Relation<'manyToMany', 'plugin::users-permissions.user'>
    membersMode: Schema.Attribute.Enumeration<['all', 'restricted']> &
      Schema.Attribute.DefaultTo<'all'>
    name: Schema.Attribute.String & Schema.Attribute.Required
    organization: Schema.Attribute.Relation<'manyToOne', 'api::organization.organization'>
    projects: Schema.Attribute.Relation<'oneToMany', 'api::project.project'>
    publishedAt: Schema.Attribute.DateTime
    sortOrder: Schema.Attribute.Integer & Schema.Attribute.DefaultTo<0>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface PluginContentReleasesRelease extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_releases'
  info: {
    displayName: 'Release'
    pluralName: 'releases'
    singularName: 'release'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    actions: Schema.Attribute.Relation<'oneToMany', 'plugin::content-releases.release-action'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'plugin::content-releases.release'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required
    publishedAt: Schema.Attribute.DateTime
    releasedAt: Schema.Attribute.DateTime
    scheduledAt: Schema.Attribute.DateTime
    status: Schema.Attribute.Enumeration<['ready', 'blocked', 'failed', 'done', 'empty']> &
      Schema.Attribute.Required
    timezone: Schema.Attribute.String
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface PluginContentReleasesReleaseAction extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_release_actions'
  info: {
    displayName: 'Release Action'
    pluralName: 'release-actions'
    singularName: 'release-action'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    contentType: Schema.Attribute.String & Schema.Attribute.Required
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    entryDocumentId: Schema.Attribute.String
    isEntryValid: Schema.Attribute.Boolean
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::content-releases.release-action'
    > &
      Schema.Attribute.Private
    publishedAt: Schema.Attribute.DateTime
    release: Schema.Attribute.Relation<'manyToOne', 'plugin::content-releases.release'>
    type: Schema.Attribute.Enumeration<['publish', 'unpublish']> & Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface PluginI18NLocale extends Struct.CollectionTypeSchema {
  collectionName: 'i18n_locale'
  info: {
    collectionName: 'locales'
    description: ''
    displayName: 'Locale'
    pluralName: 'locales'
    singularName: 'locale'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    code: Schema.Attribute.String & Schema.Attribute.Unique
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'plugin::i18n.locale'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String &
      Schema.Attribute.SetMinMax<
        {
          max: 50
          min: 1
        },
        number
      >
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface PluginReviewWorkflowsWorkflow extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_workflows'
  info: {
    description: ''
    displayName: 'Workflow'
    name: 'Workflow'
    pluralName: 'workflows'
    singularName: 'workflow'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    contentTypes: Schema.Attribute.JSON &
      Schema.Attribute.Required &
      Schema.Attribute.DefaultTo<'[]'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'plugin::review-workflows.workflow'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String & Schema.Attribute.Required & Schema.Attribute.Unique
    publishedAt: Schema.Attribute.DateTime
    stageRequiredToPublish: Schema.Attribute.Relation<
      'oneToOne',
      'plugin::review-workflows.workflow-stage'
    >
    stages: Schema.Attribute.Relation<'oneToMany', 'plugin::review-workflows.workflow-stage'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface PluginReviewWorkflowsWorkflowStage extends Struct.CollectionTypeSchema {
  collectionName: 'strapi_workflows_stages'
  info: {
    description: ''
    displayName: 'Stages'
    name: 'Workflow Stage'
    pluralName: 'workflow-stages'
    singularName: 'workflow-stage'
  }
  options: {
    draftAndPublish: false
    version: '1.1.0'
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    color: Schema.Attribute.String & Schema.Attribute.DefaultTo<'#4945FF'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<
      'oneToMany',
      'plugin::review-workflows.workflow-stage'
    > &
      Schema.Attribute.Private
    name: Schema.Attribute.String
    permissions: Schema.Attribute.Relation<'manyToMany', 'admin::permission'>
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    workflow: Schema.Attribute.Relation<'manyToOne', 'plugin::review-workflows.workflow'>
  }
}

export interface PluginUploadFile extends Struct.CollectionTypeSchema {
  collectionName: 'files'
  info: {
    description: ''
    displayName: 'File'
    pluralName: 'files'
    singularName: 'file'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    alternativeText: Schema.Attribute.Text
    caption: Schema.Attribute.Text
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    ext: Schema.Attribute.String
    folder: Schema.Attribute.Relation<'manyToOne', 'plugin::upload.folder'> &
      Schema.Attribute.Private
    folderPath: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Private &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    formats: Schema.Attribute.JSON
    hash: Schema.Attribute.String & Schema.Attribute.Required
    height: Schema.Attribute.Integer
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'plugin::upload.file'> &
      Schema.Attribute.Private
    mime: Schema.Attribute.String & Schema.Attribute.Required
    name: Schema.Attribute.String & Schema.Attribute.Required
    previewUrl: Schema.Attribute.Text
    provider: Schema.Attribute.String & Schema.Attribute.Required
    provider_metadata: Schema.Attribute.JSON
    publishedAt: Schema.Attribute.DateTime
    related: Schema.Attribute.Relation<'morphToMany'>
    size: Schema.Attribute.Decimal & Schema.Attribute.Required
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    url: Schema.Attribute.Text & Schema.Attribute.Required
    width: Schema.Attribute.Integer
  }
}

export interface PluginUploadFolder extends Struct.CollectionTypeSchema {
  collectionName: 'upload_folders'
  info: {
    displayName: 'Folder'
    pluralName: 'folders'
    singularName: 'folder'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    children: Schema.Attribute.Relation<'oneToMany', 'plugin::upload.folder'>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    files: Schema.Attribute.Relation<'oneToMany', 'plugin::upload.file'>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'plugin::upload.folder'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    parent: Schema.Attribute.Relation<'manyToOne', 'plugin::upload.folder'>
    path: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 1
      }>
    pathId: Schema.Attribute.Integer & Schema.Attribute.Required & Schema.Attribute.Unique
    publishedAt: Schema.Attribute.DateTime
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface PluginUsersPermissionsPermission extends Struct.CollectionTypeSchema {
  collectionName: 'up_permissions'
  info: {
    description: ''
    displayName: 'Permission'
    name: 'permission'
    pluralName: 'permissions'
    singularName: 'permission'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    action: Schema.Attribute.String & Schema.Attribute.Required
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'plugin::users-permissions.permission'> &
      Schema.Attribute.Private
    publishedAt: Schema.Attribute.DateTime
    role: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.role'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
  }
}

export interface PluginUsersPermissionsRole extends Struct.CollectionTypeSchema {
  collectionName: 'up_roles'
  info: {
    description: ''
    displayName: 'Role'
    name: 'role'
    pluralName: 'roles'
    singularName: 'role'
  }
  options: {
    draftAndPublish: false
  }
  pluginOptions: {
    'content-manager': {
      visible: false
    }
    'content-type-builder': {
      visible: false
    }
  }
  attributes: {
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    description: Schema.Attribute.String
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'plugin::users-permissions.role'> &
      Schema.Attribute.Private
    name: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 3
      }>
    permissions: Schema.Attribute.Relation<'oneToMany', 'plugin::users-permissions.permission'>
    publishedAt: Schema.Attribute.DateTime
    type: Schema.Attribute.String & Schema.Attribute.Unique
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    users: Schema.Attribute.Relation<'oneToMany', 'plugin::users-permissions.user'>
  }
}

export interface PluginUsersPermissionsUser extends Struct.CollectionTypeSchema {
  collectionName: 'up_users'
  info: {
    description: ''
    displayName: 'User'
    name: 'user'
    pluralName: 'users'
    singularName: 'user'
  }
  options: {
    draftAndPublish: false
    timestamps: true
  }
  attributes: {
    blocked: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    confirmationToken: Schema.Attribute.String & Schema.Attribute.Private
    confirmed: Schema.Attribute.Boolean & Schema.Attribute.DefaultTo<false>
    createdAt: Schema.Attribute.DateTime
    createdBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    email: Schema.Attribute.Email &
      Schema.Attribute.Required &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 6
      }>
    firstName: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 80
      }>
    lastName: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 80
      }>
    locale: Schema.Attribute.String & Schema.Attribute.Private
    localizations: Schema.Attribute.Relation<'oneToMany', 'plugin::users-permissions.user'> &
      Schema.Attribute.Private
    password: Schema.Attribute.Password &
      Schema.Attribute.Private &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 6
      }>
    phone: Schema.Attribute.String &
      Schema.Attribute.SetMinMaxLength<{
        maxLength: 20
      }>
    provider: Schema.Attribute.String
    publishedAt: Schema.Attribute.DateTime
    resetPasswordToken: Schema.Attribute.String & Schema.Attribute.Private
    role: Schema.Attribute.Relation<'manyToOne', 'plugin::users-permissions.role'>
    updatedAt: Schema.Attribute.DateTime
    updatedBy: Schema.Attribute.Relation<'oneToOne', 'admin::user'> & Schema.Attribute.Private
    username: Schema.Attribute.String &
      Schema.Attribute.Required &
      Schema.Attribute.Unique &
      Schema.Attribute.SetMinMaxLength<{
        minLength: 3
      }>
  }
}

declare module '@strapi/strapi' {
  export module Public {
    export interface ContentTypeSchemas {
      'admin::api-token': AdminApiToken
      'admin::api-token-permission': AdminApiTokenPermission
      'admin::permission': AdminPermission
      'admin::role': AdminRole
      'admin::session': AdminSession
      'admin::transfer-token': AdminTransferToken
      'admin::transfer-token-permission': AdminTransferTokenPermission
      'admin::user': AdminUser
      'api::ads.ad': ApiAdsAd
      'api::ads.ad-account': ApiAdsAdAccount
      'api::ads.ad-set': ApiAdsAdSet
      'api::ads.audience': ApiAdsAudience
      'api::ads.campaign': ApiAdsCampaign
      'api::ads.creative': ApiAdsCreative
      'api::ads.lead': ApiAdsLead
      'api::ads.report-snapshot': ApiAdsReportSnapshot
      'api::ai.ai-action': ApiAiAiAction
      'api::ai.ai-conversation': ApiAiAiConversation
      'api::ai.ai-memory-chunk': ApiAiAiMemoryChunk
      'api::ai.ai-message': ApiAiAiMessage
      'api::ai.ai-tool-audit': ApiAiAiToolAudit
      'api::ai.ai-usage': ApiAiAiUsage
      'api::app.app': ApiAppApp
      'api::billing-payment.billing-payment': ApiBillingPaymentBillingPayment
      'api::client-account.client-account': ApiClientAccountClientAccount
      'api::connect-ai.connect-ai-source': ApiConnectAiConnectAiSource
      'api::connect-billing.wallet': ApiConnectBillingWallet
      'api::connect-billing.wallet-transaction': ApiConnectBillingWalletTransaction
      'api::connect-broadcast.broadcast': ApiConnectBroadcastBroadcast
      'api::connect-broadcast.recipient': ApiConnectBroadcastRecipient
      'api::connect-commerce.catalog-item': ApiConnectCommerceCatalogItem
      'api::connect-commerce.commerce-setting': ApiConnectCommerceCommerceSetting
      'api::connect-commerce.order': ApiConnectCommerceOrder
      'api::connect-commerce.payment-request': ApiConnectCommercePaymentRequest
      'api::connect-consent.consent-record': ApiConnectConsentConsentRecord
      'api::connect-consent.messaging-setting': ApiConnectConsentMessagingSetting
      'api::connect-flow.flow': ApiConnectFlowFlow
      'api::connect-flow.flow-session': ApiConnectFlowFlowSession
      'api::connect-flow.flow-session-step': ApiConnectFlowFlowSessionStep
      'api::connect-flow.flow-version': ApiConnectFlowFlowVersion
      'api::connect.canned-reply': ApiConnectCannedReply
      'api::connect.channel': ApiConnectChannel
      'api::connect.contact-identity': ApiConnectContactIdentity
      'api::connect.conversation': ApiConnectConversation
      'api::connect.message': ApiConnectMessage
      'api::connect.note': ApiConnectNote
      'api::connect.wa-template': ApiConnectWaTemplate
      'api::contact.contact': ApiContactContact
      'api::crm-activity.crm-activity': ApiCrmActivityCrmActivity
      'api::crm-ad-attribution.crm-ad-spend': ApiCrmAdAttributionCrmAdSpend
      'api::crm-assignment-rule.crm-assignment-rule': ApiCrmAssignmentRuleCrmAssignmentRule
      'api::crm-cadence.crm-booking-page': ApiCrmCadenceCrmBookingPage
      'api::crm-cadence.crm-cadence': ApiCrmCadenceCrmCadence
      'api::crm-cadence.crm-cadence-enrollment': ApiCrmCadenceCrmCadenceEnrollment
      'api::crm-calendar.crm-calendar-account': ApiCrmCalendarCrmCalendarAccount
      'api::crm-calendar.crm-calendar-event': ApiCrmCalendarCrmCalendarEvent
      'api::crm-call-list.crm-call-list': ApiCrmCallListCrmCallList
      'api::crm-call.crm-call': ApiCrmCallCrmCall
      'api::crm-calling-agent.crm-calling-agent': ApiCrmCallingAgentCrmCallingAgent
      'api::crm-calling-config.crm-calling-config': ApiCrmCallingConfigCrmCallingConfig
      'api::crm-capi-event.crm-capi-event': ApiCrmCapiEventCrmCapiEvent
      'api::crm-custom-field.crm-custom-field': ApiCrmCustomFieldCrmCustomField
      'api::crm-dedupe-report.crm-dedupe-report': ApiCrmDedupeReportCrmDedupeReport
      'api::crm-email-account.crm-email-account': ApiCrmEmailAccountCrmEmailAccount
      'api::crm-email-message.crm-email-message': ApiCrmEmailMessageCrmEmailMessage
      'api::crm-email-template.crm-email-template': ApiCrmEmailTemplateCrmEmailTemplate
      'api::crm-import.crm-import': ApiCrmImportCrmImport
      'api::crm-meta-connection.crm-meta-connection': ApiCrmMetaConnectionCrmMetaConnection
      'api::crm-org-setting.crm-org-setting': ApiCrmOrgSettingCrmOrgSetting
      'api::crm-pipeline.crm-pipeline': ApiCrmPipelineCrmPipeline
      'api::crm-product.crm-price-book': ApiCrmProductCrmPriceBook
      'api::crm-product.crm-product': ApiCrmProductCrmProduct
      'api::crm-product.crm-quote-policy': ApiCrmProductCrmQuotePolicy
      'api::crm-sdr.crm-sdr-run': ApiCrmSdrCrmSdrRun
      'api::deal.deal': ApiDealDeal
      'api::department.department': ApiDepartmentDepartment
      'api::direct-message.direct-message': ApiDirectMessageDirectMessage
      'api::document.document': ApiDocumentDocument
      'api::entity-attachment.entity-attachment': ApiEntityAttachmentEntityAttachment
      'api::goal.check-in': ApiGoalCheckIn
      'api::goal.key-result': ApiGoalKeyResult
      'api::goal.objective': ApiGoalObjective
      'api::intake-channel.intake-channel': ApiIntakeChannelIntakeChannel
      'api::invest-instrument.invest-instrument': ApiInvestInstrumentInvestInstrument
      'api::invest-sip.invest-sip': ApiInvestSipInvestSip
      'api::invest-transaction.invest-transaction': ApiInvestTransactionInvestTransaction
      'api::invitation.invitation': ApiInvitationInvitation
      'api::invoice-customer.invoice-customer': ApiInvoiceCustomerInvoiceCustomer
      'api::invoice-item.invoice-item': ApiInvoiceItemInvoiceItem
      'api::invoice-payment.invoice-payment': ApiInvoicePaymentInvoicePayment
      'api::invoice-recurring.invoice-recurring': ApiInvoiceRecurringInvoiceRecurring
      'api::invoice-setting.invoice-setting': ApiInvoiceSettingInvoiceSetting
      'api::invoice.invoice': ApiInvoiceInvoice
      'api::lead-capture-event.lead-capture-event': ApiLeadCaptureEventLeadCaptureEvent
      'api::lead-company.lead-company': ApiLeadCompanyLeadCompany
      'api::meeting.meeting': ApiMeetingMeeting
      'api::module.module': ApiModuleModule
      'api::my-day.my-day-plan': ApiMyDayMyDayPlan
      'api::notification.notification': ApiNotificationNotification
      'api::organization-role.organization-role': ApiOrganizationRoleOrganizationRole
      'api::organization-user.organization-user': ApiOrganizationUserOrganizationUser
      'api::organization.organization': ApiOrganizationOrganization
      'api::plan.plan': ApiPlanPlan
      'api::portal-session.portal-session': ApiPortalSessionPortalSession
      'api::profitability.cost-rate': ApiProfitabilityCostRate
      'api::profitability.profit-target': ApiProfitabilityProfitTarget
      'api::project-doc-version.project-doc-version': ApiProjectDocVersionProjectDocVersion
      'api::project-doc.project-doc': ApiProjectDocProjectDoc
      'api::project.project': ApiProjectProject
      'api::proof.proof-comment': ApiProofProofComment
      'api::proof.proof-version': ApiProofProofVersion
      'api::proposal.proposal': ApiProposalProposal
      'api::retainer.retainer': ApiRetainerRetainer
      'api::saved-view.saved-view': ApiSavedViewSavedView
      'api::scope-watch.project-scope': ApiScopeWatchProjectScope
      'api::scope-watch.scope-check': ApiScopeWatchScopeCheck
      'api::sprint.sprint': ApiSprintSprint
      'api::status-report.status-report': ApiStatusReportStatusReport
      'api::subscription.subscription': ApiSubscriptionSubscription
      'api::task-list.task-list': ApiTaskListTaskList
      'api::task.task': ApiTaskTask
      'api::timesheet.time-entry': ApiTimesheetTimeEntry
      'api::timesheet.timesheet': ApiTimesheetTimesheet
      'api::verification-code.verification-code': ApiVerificationCodeVerificationCode
      'api::workflow.workflow': ApiWorkflowWorkflow
      'api::workflow.workflow-run': ApiWorkflowWorkflowRun
      'api::workflow.workflow-run-step': ApiWorkflowWorkflowRunStep
      'api::workflow.workflow-version': ApiWorkflowWorkflowVersion
      'api::workspace.workspace': ApiWorkspaceWorkspace
      'plugin::content-releases.release': PluginContentReleasesRelease
      'plugin::content-releases.release-action': PluginContentReleasesReleaseAction
      'plugin::i18n.locale': PluginI18NLocale
      'plugin::review-workflows.workflow': PluginReviewWorkflowsWorkflow
      'plugin::review-workflows.workflow-stage': PluginReviewWorkflowsWorkflowStage
      'plugin::upload.file': PluginUploadFile
      'plugin::upload.folder': PluginUploadFolder
      'plugin::users-permissions.permission': PluginUsersPermissionsPermission
      'plugin::users-permissions.role': PluginUsersPermissionsRole
      'plugin::users-permissions.user': PluginUsersPermissionsUser
    }
  }
}
