// Policrest on Azure Container Apps.
// Review this template before deploy. CI builds the image only and does not create these resources.

targetScope = 'resourceGroup'

@description('Short name used in resource names. Lowercase letters and numbers.')
param environmentName string

@description('Azure region for all resources.')
param location string = resourceGroup().location

@description('GHCR image. Override the tag to pin a git SHA.')
param containerImage string = 'ghcr.io/<GITHUB_OWNER>/policrest-azure:latest'

@description('GitHub username or organization that can read the package.')
param ghcrUsername string = '<GITHUB_OWNER>'

@secure()
@description('GitHub token with read:packages for ghcr.io. Stored in Key Vault as ghcr-token.')
param ghcrToken string

@description('Public URL of the app. Leave empty to use the Container Apps hostname.')
param publicUrl string = ''

@description('Entra tenant ID (directory id). Required with entraClientId, entraClientSecret, and sessionSecret before Azure OpenAI is enabled. Not a secret.')
param entraTenantId string = ''

@description('Entra application (client) id. Required with entraTenantId, entraClientSecret, and sessionSecret before Azure OpenAI is enabled. Not a secret.')
param entraClientId string = ''

@description('Comma-separated emails allowed to create the first workspace.')
param bootstrapAdmins string = ''

@description('azure-openai, claude, or offline.')
param aiProvider string = 'azure-openai'

@description('Azure OpenAI endpoint, for example https://example.openai.azure.com')
param azureOpenAIEndpoint string = ''

@description('Azure OpenAI deployment name.')
param azureOpenAIDeployment string = ''

param azureOpenAIApiVersion string = '2024-10-21'

@description('Anthropic model name, used only when aiProvider is claude.')
param claudeModel string = ''

@minLength(32)
@secure()
@description('At least 32 characters. Required with the three Entra settings before Azure OpenAI is enabled. Stored in Key Vault, not in the image.')
param sessionSecret string

@secure()
@description('Entra application client secret. Required with entraTenantId, entraClientId, and sessionSecret before Azure OpenAI is enabled.')
param entraClientSecret string

@secure()
@description('RSA private JWK JSON used to sign AWS OIDC tokens.')
param awsOidcKey string

@secure()
@description('Break-glass password for the PostgreSQL server administrator. It is not given to the app.')
param postgresAdminPassword string

@secure()
@description('Optional. Leave empty to call Azure OpenAI with the managed identity.')
param azureOpenAIApiKey string = ''

@secure()
@description('Optional. Leave empty to keep Anthropic disabled.')
param anthropicApiKey string = ''

@secure()
@description('Optional Redis URL. Empty keeps the in-memory rate limiter.')
param redisUrl string = ''

@description('Address space for the app and database subnets. At least /22.')
param vnetAddressPrefix string = '10.240.0.0/16'

param postgresAdminLogin string = 'policrestadmin'

var name = toLower(environmentName)
var appName = 'ca-${name}'
var identityName = 'id-${name}'
var logName = 'log-${name}'
var envName = 'cae-${name}'
var postgresName = 'psql-${name}'
var keyVaultName = 'kv${take(uniqueString(resourceGroup().id), 16)}'
// /23 for Container Apps, /24 for PostgreSQL. No NAT gateway and no Container Instances subnet.
var appsPrefix = cidrSubnet(vnetAddressPrefix, 23, 0)
var postgresPrefix = cidrSubnet(vnetAddressPrefix, 24, 2)
var databaseUser = 'policrest_app'
var pgRoleJobName = 'pgjob-${name}'

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: identityName
  location: location
}

// Entra administrator used only by the grant job. The app identity is not an admin.
resource dbAdmin 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: '${identityName}-pgadmin'
  location: location
}

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: logName
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

// Subnet order is part of the contract: 0 apps, 1 postgres.
resource vnet 'Microsoft.Network/virtualNetworks@2023-11-01' = {
  name: 'vnet-${name}'
  location: location
  properties: {
    addressSpace: {
      addressPrefixes: [
        vnetAddressPrefix
      ]
    }
    subnets: [
      {
        name: 'snet-apps'
        properties: {
          addressPrefix: appsPrefix
          delegations: [
            {
              name: 'aca'
              properties: {
                serviceName: 'Microsoft.App/environments'
              }
            }
          ]
        }
      }
      {
        name: 'snet-postgres'
        properties: {
          addressPrefix: postgresPrefix
          delegations: [
            {
              name: 'postgres'
              properties: {
                serviceName: 'Microsoft.DBforPostgreSQL/flexibleServers'
              }
            }
          ]
        }
      }
    ]
  }
}

resource postgresDns 'Microsoft.Network/privateDnsZones@2020-06-01' = {
  name: '${postgresName}.private.postgres.database.azure.com'
  location: 'global'
}

resource postgresDnsLink 'Microsoft.Network/privateDnsZones/virtualNetworkLinks@2020-06-01' = {
  parent: postgresDns
  name: 'postgres-vnet'
  location: 'global'
  properties: {
    registrationEnabled: false
    virtualNetwork: {
      id: vnet.id
    }
  }
}

resource cae 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: envName
  location: location
  properties: {
    vnetConfiguration: {
      infrastructureSubnetId: vnet.properties.subnets[0].id
      internal: false
    }
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
  }
}

var secretsUserRole = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6')

resource kv 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: keyVaultName
  location: location
  properties: {
    sku: { family: 'A', name: 'standard' }
    tenantId: subscription().tenantId
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
    enablePurgeProtection: true
    publicNetworkAccess: 'Enabled'
  }
}

resource kvSecretsUser 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(kv.id, identity.id, 'secrets-user')
  scope: kv
  properties: {
    roleDefinitionId: secretsUserRole
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource secretSession 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'session-secret'
  properties: { value: sessionSecret }
}

resource secretEntra 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'entra-client-secret'
  properties: { value: entraClientSecret }
}

resource secretAws 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'aws-oidc-key'
  properties: { value: awsOidcKey }
}

resource secretOpenAI 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (azureOpenAIApiKey != '') {
  parent: kv
  name: 'azure-openai-api-key'
  properties: { value: azureOpenAIApiKey }
}

resource secretAnthropic 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (anthropicApiKey != '') {
  parent: kv
  name: 'anthropic-api-key'
  properties: { value: anthropicApiKey }
}

resource secretRedis 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (redisUrl != '') {
  parent: kv
  name: 'redis-url'
  properties: { value: redisUrl }
}

resource postgres 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: postgresName
  location: location
  sku: { name: 'Standard_B1ms', tier: 'Burstable' }
  dependsOn: [postgresDnsLink]
  properties: {
    version: '16'
    administratorLogin: postgresAdminLogin
    administratorLoginPassword: postgresAdminPassword
    storage: { storageSizeGB: 32 }
    backup: { backupRetentionDays: 7, geoRedundantBackup: 'Disabled' }
    highAvailability: { mode: 'Disabled' }
    authConfig: {
      activeDirectoryAuth: 'Enabled'
      // Left on so the server administrator can still sign in from inside the VNet.
      // The password is not stored in Key Vault and is not mounted on the app.
      passwordAuth: 'Enabled'
      tenantId: subscription().tenantId
    }
    // Public access can be disabled at creation only with a delegated subnet.
    // This API does not accept a private endpoint as that switch.
    network: {
      delegatedSubnetResourceId: vnet.properties.subnets[1].id
      privateDnsZoneArmResourceId: postgresDns.id
      publicNetworkAccess: 'Disabled'
    }
  }
}

resource postgresDb 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: postgres
  name: 'policrest'
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
}

var databaseUrl = 'postgres://${databaseUser}@${postgres.properties.fullyQualifiedDomainName}:5432/${postgresDb.name}?sslmode=require'

// The administrator resource name has to be the object id, which does not exist until
// dbAdmin is created, so Bicep cannot declare that resource directly. Contributor on
// this server lets the grant job create the Entra administrator. The app identity
// does not receive this role.
var postgresContributorRole = subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'b24988ac-6180-42a0-ab88-20f7382dd24c')

resource pgAdminAssign 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(postgres.id, dbAdmin.id, 'postgres-contributor')
  scope: postgres
  properties: {
    roleDefinitionId: postgresContributorRole
    principalId: dbAdmin.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// Pull the image. Scoped to the ghcr token so this identity cannot read the other secrets.
resource ghcrForAdmin 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(secretGhcr.id, dbAdmin.id, 'ghcr-reader')
  scope: secretGhcr
  properties: {
    roleDefinitionId: secretsUserRole
    principalId: dbAdmin.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// Runs inside the Container Apps environment: platform egress to ARM, VNet route to Postgres.
// No NAT gateway. The database client is the pg package baked into the image.
resource pgRoleJob 'Microsoft.App/jobs@2024-03-01' = {
  name: pgRoleJobName
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${dbAdmin.id}': {} } }
  dependsOn: [pgAdminAssign, ghcrForAdmin]
  properties: {
    environmentId: cae.id
    configuration: {
      triggerType: 'Manual'
      replicaTimeout: 1200
      replicaRetryLimit: 0
      manualTriggerConfig: {
        parallelism: 1
        replicaCompletionCount: 1
      }
      registries: registryCredentials
      secrets: [
        { name: 'ghcr-token', keyVaultUrl: '${kv.properties.vaultUri}secrets/ghcr-token', identity: dbAdmin.id }
      ]
    }
    template: {
      containers: [
        {
          name: 'pg-role'
          image: containerImage
          command: ['node', 'dist/pg-role.js']
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: [
            { name: 'AZURE_CLIENT_ID', value: dbAdmin.properties.clientId }
            { name: 'PGHOST', value: postgres.properties.fullyQualifiedDomainName }
            { name: 'PGDATABASE', value: postgresDb.name }
            { name: 'PGSERVER', value: postgres.name }
            { name: 'APP_ROLE', value: databaseUser }
            { name: 'APP_PRINCIPAL_ID', value: identity.properties.principalId }
            { name: 'ADMIN_NAME', value: dbAdmin.name }
            { name: 'ADMIN_PRINCIPAL_ID', value: dbAdmin.properties.principalId }
            { name: 'AZURE_SUBSCRIPTION_ID', value: subscription().subscriptionId }
            { name: 'AZURE_RESOURCE_GROUP', value: resourceGroup().name }
            { name: 'AZURE_TENANT_ID', value: subscription().tenantId }
          ]
        }
      ]
    }
  }
}

// Lets the waiter start this job. Scoped to the job, not the subscription.
resource pgJobOperator 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(pgRoleJob.id, dbAdmin.id, 'job-operator')
  scope: pgRoleJob
  properties: {
    roleDefinitionId: postgresContributorRole
    principalId: dbAdmin.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// Outside the VNet, with Azure's default egress, so it can reach ARM and its script share.
// It only starts pgRoleJob and blocks until that execution succeeds. It does not install packages.
resource pgRoleWait 'Microsoft.Resources/deploymentScripts@2023-08-01' = {
  name: 'ds-${name}-pg-wait'
  location: location
  kind: 'AzureCLI'
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${dbAdmin.id}': {}
    }
  }
  dependsOn: [pgJobOperator]
  properties: {
    azCliVersion: '2.67.0'
    retentionInterval: 'P1D'
    cleanupPreference: 'OnSuccess'
    timeout: 'PT75M'
    forceUpdateTag: 'pg-role-job-1'
    environmentVariables: [
      { name: 'JOB_NAME', value: pgRoleJob.name }
      { name: 'ADMIN_CLIENT_ID', value: dbAdmin.properties.clientId }
      { name: 'AZURE_SUBSCRIPTION_ID', value: subscription().subscriptionId }
      { name: 'AZURE_RESOURCE_GROUP', value: resourceGroup().name }
    ]
    scriptContent: loadTextContent('wait-pg-role.sh')
  }
}

resource secretDatabase 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'database-url'
  properties: { value: databaseUrl }
}

resource secretGhcr 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: kv
  name: 'ghcr-token'
  properties: { value: ghcrToken }
}

var resolvedPublicUrl = publicUrl != '' ? publicUrl : 'https://${appName}.${cae.properties.defaultDomain}'

var sharedEnv = [
  { name: 'PORT', value: '24731' }
  { name: 'NODE_ENV', value: 'production' }
  { name: 'COOKIE_SECURE', value: 'true' }
  { name: 'PUBLIC_URL', value: resolvedPublicUrl }
  { name: 'TRUST_PROXY', value: 'true' }
  { name: 'DATABASE_AUTH', value: 'entra' }
  { name: 'AI_PROVIDER', value: aiProvider }
  { name: 'AI_REQUIRES_SIGNIN', value: 'true' }
  { name: 'ENTRA_TENANT_ID', value: entraTenantId }
  { name: 'ENTRA_CLIENT_ID', value: entraClientId }
  { name: 'BOOTSTRAP_ADMINS', value: bootstrapAdmins }
  { name: 'AZURE_OPENAI_ENDPOINT', value: azureOpenAIEndpoint }
  { name: 'AZURE_OPENAI_DEPLOYMENT', value: azureOpenAIDeployment }
  { name: 'AZURE_OPENAI_API_VERSION', value: azureOpenAIApiVersion }
  { name: 'CLAUDE_MODEL', value: claudeModel }
  { name: 'AZURE_CLIENT_ID', value: identity.properties.clientId }
  { name: 'AZURE_KEY_VAULT_URI', value: kv.properties.vaultUri }
  { name: 'SESSION_SECRET', secretRef: 'session-secret' }
  { name: 'ENTRA_CLIENT_SECRET', secretRef: 'entra-client-secret' }
  { name: 'AWS_OIDC_KEY', secretRef: 'aws-oidc-key' }
  { name: 'DATABASE_URL', secretRef: 'database-url' }
]

var optionalSecrets = concat(
  azureOpenAIApiKey != '' ? [{ name: 'AZURE_OPENAI_API_KEY', secretRef: 'azure-openai-api-key' }] : [],
  anthropicApiKey != '' ? [{ name: 'ANTHROPIC_API_KEY', secretRef: 'anthropic-api-key' }] : [],
  redisUrl != '' ? [{ name: 'REDIS_URL', secretRef: 'redis-url' }] : []
)

var registryCredentials = [
  {
    server: 'ghcr.io'
    username: ghcrUsername
    passwordSecretRef: 'ghcr-token'
  }
]

var appSecrets = concat(
  [
    { name: 'session-secret', keyVaultUrl: '${kv.properties.vaultUri}secrets/session-secret', identity: identity.id }
    { name: 'entra-client-secret', keyVaultUrl: '${kv.properties.vaultUri}secrets/entra-client-secret', identity: identity.id }
    { name: 'aws-oidc-key', keyVaultUrl: '${kv.properties.vaultUri}secrets/aws-oidc-key', identity: identity.id }
    { name: 'database-url', keyVaultUrl: '${kv.properties.vaultUri}secrets/database-url', identity: identity.id }
    { name: 'ghcr-token', keyVaultUrl: '${kv.properties.vaultUri}secrets/ghcr-token', identity: identity.id }
  ],
  azureOpenAIApiKey != '' ? [{ name: 'azure-openai-api-key', keyVaultUrl: '${kv.properties.vaultUri}secrets/azure-openai-api-key', identity: identity.id }] : [],
  anthropicApiKey != '' ? [{ name: 'anthropic-api-key', keyVaultUrl: '${kv.properties.vaultUri}secrets/anthropic-api-key', identity: identity.id }] : [],
  redisUrl != '' ? [{ name: 'redis-url', keyVaultUrl: '${kv.properties.vaultUri}secrets/redis-url', identity: identity.id }] : []
)

resource app 'Microsoft.App/containerApps@2024-03-01' = {
  name: appName
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${identity.id}': {} } }
  dependsOn: [kvSecretsUser, pgRoleWait]
  properties: {
    managedEnvironmentId: cae.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 24731
        transport: 'auto'
        allowInsecure: false
      }
      registries: registryCredentials
      secrets: appSecrets
    }
    template: {
      containers: [
        {
          name: 'policrest'
          image: containerImage
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: concat(sharedEnv, optionalSecrets)
          probes: [
            { type: 'Liveness', httpGet: { path: '/healthz', port: 24731 }, periodSeconds: 30, failureThreshold: 3 }
            { type: 'Readiness', httpGet: { path: '/readyz', port: 24731 }, periodSeconds: 10, failureThreshold: 3 }
          ]
        }
      ]
      scale: { minReplicas: 1, maxReplicas: 1 }
    }
  }
}

resource job 'Microsoft.App/jobs@2024-03-01' = {
  name: 'job-${name}-daily'
  location: location
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${identity.id}': {} } }
  dependsOn: [kvSecretsUser, pgRoleWait]
  properties: {
    environmentId: cae.id
    configuration: {
      triggerType: 'Schedule'
      replicaTimeout: 1800
      replicaRetryLimit: 1
      scheduleTriggerConfig: {
        cronExpression: '17 6 * * *'
        parallelism: 1
        replicaCompletionCount: 1
      }
      registries: registryCredentials
      secrets: appSecrets
    }
    template: {
      containers: [
        {
          name: 'policrest-daily'
          image: containerImage
          command: ['node', 'dist/job.js']
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: concat(sharedEnv, optionalSecrets)
        }
      ]
    }
  }
}

output containerAppName string = app.name
output containerAppUrl string = 'https://${app.properties.configuration.ingress.fqdn}'
output containerImage string = containerImage
output keyVaultName string = kv.name
output keyVaultUri string = kv.properties.vaultUri
output postgresHost string = postgres.properties.fullyQualifiedDomainName
output identityClientId string = identity.properties.clientId
output dailyJobName string = job.name
output pgRoleJobName string = pgRoleJob.name
