#!/bin/bash
# Google's Cross-Account Protection, switched on, tested or switched off at Google's end. Our end is
# convex/googleSecurityEvents.ts. It needs `gcloud auth login` first, with the account that owns the Google Cloud
# project, and the RISC API enabled there by hand, since that page asks for its terms to be accepted.
#
#   scripts/google_security_stream.sh <project id> setup    once: a service account that may only manage this
#   scripts/google_security_stream.sh <project id> on       tell Google where to send events, and which
#   scripts/google_security_stream.sh <project id> test     ask Google to send its test event
#   scripts/google_security_stream.sh <project id> status   what Google holds
#   scripts/google_security_stream.sh <project id> off      stop the events
#
# No key file is made: gcloud borrows the service account for one call, and the pass it gets is never printed.
set -euo pipefail
PROJECT="${1:?the project id}"
WHAT="${2:?setup, on, test, status or off}"
ADDRESS="https://permtracker.app/api/google/security-events"
ROBOT="security-events@${PROJECT}.iam.gserviceaccount.com"
API="https://risc.googleapis.com/v1beta"
SCOPE="https://www.googleapis.com/auth/risc"

call() { # scope, address, [body]
  local pass
  pass=$(gcloud auth print-access-token --impersonate-service-account="$ROBOT" --scopes="$SCOPE.$1" 2>/dev/null) || {
    echo "Google gave no pass for $ROBOT. Run setup, wait two minutes, and try again." >&2
    return 1
  }
  # The pass goes in on standard input, so it's never in the list of running programs.
  printf 'header = "Authorization: Bearer %s"\n' "$pass" |
    curl --silent --show-error --fail-with-body --max-time 30 --config - -H "Content-Type: application/json" ${3:+--data "$3"} "$2"
  echo
}

case "$WHAT" in
setup)
  ME=$(gcloud config get-value account 2>/dev/null)
  gcloud iam service-accounts describe "$ROBOT" --project="$PROJECT" >/dev/null 2>&1 ||
    gcloud iam service-accounts create security-events --project="$PROJECT" --display-name="Google security events"
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$ROBOT" --role=roles/riscconfigs.admin --condition=None >/dev/null
  gcloud iam service-accounts add-iam-policy-binding "$ROBOT" --project="$PROJECT" --member="user:$ME" --role=roles/iam.serviceAccountTokenCreator >/dev/null
  gcloud services enable iamcredentials.googleapis.com --project="$PROJECT"
  echo "Ready. Wait two minutes, then run: $0 $PROJECT on"
  ;;
on)
  call configuration.readwrite "$API/stream:update" '{
    "delivery": {
      "delivery_method": "https://schemas.openid.net/secevent/risc/delivery-method/push",
      "url": "'"$ADDRESS"'"
    },
    "events_requested": [
      "https://schemas.openid.net/secevent/risc/event-type/sessions-revoked",
      "https://schemas.openid.net/secevent/risc/event-type/account-disabled",
      "https://schemas.openid.net/secevent/oauth/event-type/tokens-revoked",
      "https://schemas.openid.net/secevent/risc/event-type/verification"
    ]
  }'
  call status.readwrite "$API/stream/status:update" '{"status": "enabled"}'
  echo "On. Now run: $0 $PROJECT test"
  ;;
test)
  call verify "$API/stream:verify" '{"state": "from google_security_stream.sh"}'
  echo "Asked. Our log says \"Google's test event arrived\" within a minute."
  ;;
status)
  call configuration.readonly "$API/stream"
  call status.readonly "$API/stream/status"
  ;;
off)
  call status.readwrite "$API/stream/status:update" '{"status": "disabled"}'
  echo "Off. Google keeps nothing for later."
  ;;
*)
  echo "setup, on, test, status or off" >&2
  exit 2
  ;;
esac
