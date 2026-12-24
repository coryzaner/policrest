#!/bin/bash
# Start the grant job and block until that execution succeeds.
# This process does not install packages and does not open a database connection.
# It runs with Azure's default Container Instances egress, outside the app VNet,
# so it can reach Azure Resource Manager and the deployment-script file share.
# The grant itself runs as a Container Apps job in the app environment.
set -euo pipefail

az login --identity --username "$ADMIN_CLIENT_ID" --allow-no-subscriptions --output none

poll() {
  local exec_name status
  exec_name=$(az containerapp job start \
    --name "$JOB_NAME" \
    --resource-group "$AZURE_RESOURCE_GROUP" \
    --subscription "$AZURE_SUBSCRIPTION_ID" \
    --query name \
    --output tsv)
  exec_name=$(printf '%s' "$exec_name" | tr -d '[:space:]')
  if [ -z "$exec_name" ]; then
    echo "job start did not return an execution name" >&2
    return 1
  fi
  echo "started ${exec_name}"
  for _ in $(seq 1 120); do
    status=$(az containerapp job execution show \
      --name "$JOB_NAME" \
      --resource-group "$AZURE_RESOURCE_GROUP" \
      --subscription "$AZURE_SUBSCRIPTION_ID" \
      --job-execution-name "$exec_name" \
      --query properties.status \
      --output tsv || true)
    status=$(printf '%s' "$status" | tr -d '[:space:]')
    echo "status ${status:-unknown}"
    case "$status" in
      Succeeded) return 0 ;;
      Failed|Stopped|Degraded) return 1 ;;
    esac
    sleep 10
  done
  echo "timed out waiting for ${exec_name}" >&2
  return 1
}

for attempt in 1 2 3; do
  if poll; then
    exit 0
  fi
  echo "grant job attempt ${attempt} did not succeed" >&2
  sleep 30
done
exit 1
