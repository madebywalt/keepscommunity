#!/usr/bin/env bash
# Gives one house its own address, or takes it back with "none". Keeps Watch must have saved the same address for its company just before (README).
#   W=<wrangler> bash scripts/give-address.sh <house id> <name>
set -euo pipefail
cd "$(dirname "$0")/.."; H="${1:-}"; N="${2:-}"; [ -n "${W:-}" ]
[[ "$H" =~ ^h_[a-f0-9]{24}$ ]] || { echo "Not a house id."; exit 1; }
if [ "$N" = none ]; then V=NULL; else node -e 'import("./src/address.js").then((m) => process.exit(m.goodName(process.argv[1]) ? 0 : 1))' "$N" || { echo "Not a name that a house can have."; exit 1; }; V="'$N'"; fi
sql() { "$W" d1 execute keeps-community --remote --json --command "$1"; }
NAME=$(sql "SELECT name FROM houses WHERE id = '$H' AND kw_company IS NOT NULL" | node -e 'let s="";process.stdin.on("data",(d)=>s+=d).on("end",()=>{const r=JSON.parse(s)[0].results[0];console.log(r?r.name:"")})')
[ -n "$NAME" ] || { echo "No such house with a company."; exit 1; }
# The house is shown first: YES=1 only after a person read this line and it is the right house.
echo "House: $NAME. New address: $N."; [ "${YES:-}" = 1 ] || { echo "Nothing changed. Run it again with YES=1 if this is the right house."; exit 0; }
# The staff sessions of that house end, so everyone comes in again at the right address. The database refuses a name that another house has.
sql "UPDATE houses SET address = $V WHERE id = '$H' AND kw_company IS NOT NULL; DELETE FROM sessions WHERE house_id = '$H'" > /dev/null
sql "SELECT COUNT(*) AS done FROM houses WHERE id = '$H' AND address IS $V" | grep -q '"done": *1' && echo "Done." || { echo "It did not work."; exit 1; }
