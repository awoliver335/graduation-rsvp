# Graduation RSVP · Apps Script repair

For the existing **USC_Graduation_and_Party** spreadsheet with the Friday and Saturday shared codes. This package leaves the website, QR, mode, existing RSVPs and event settings in place. **No setup rerun, code regeneration or GitHub Pages update is required.**

## Install when ready

1. In the original spreadsheet, open **Extensions → Apps Script** as the owner. Save a private copy of the current script files and note the current web app version in **Deploy → Manage deployments** for rollback.
2. Close any old owner dialogs. Replace the **entire contents** of the two changed files using the matching files in `google-apps-script`. Keep the same bound project and file names. Save the project. Remove any temporary `testInvitationDialog` or `testInvitationServer` function previously pasted for troubleshooting.

   | Destination | What to install |
   | --- | --- |
   | `Code.gs` | Replace. Contains the owner and guest handlers. |
   | `Print.html` | Replace. Contains both owner forms and the universal QR. |
   | `Guest.html` | Unchanged. The complete generated fallback is included if needed. |

3. **Before changing any codes**, choose **Deploy → Manage deployments → existing web app → Edit → Version → New version → Deploy**. Keep the existing execution and access settings. Approve Google's authorization prompt if shown. [Editing the existing deployment preserves its URL](https://developers.google.com/apps-script/concepts/deployments).
4. Reload the spreadsheet to use the updated **Graduation** menu. Leave the tabs, Script Properties, mode and website URL alone. No diagnostic functions are needed.

## What changed

The earlier dialog cleared confirmation on every failure. A lost acknowledgment could look like a failed save, an unanswered call could leave the controls disabled, and a bare success flag could dismiss the form. The old server wrote the hashes separately in a multi-property operation without checking persistence or recording a request receipt.

The owner dialog now sends the checkbox value, a request ID and the current revision. Both groups are validated and committed together under the same lock used for guest requests. The server reads back the stored value. A missing or unreadable acknowledgment triggers an automatic check of that request. If the check is interrupted, **Check save status** checks again without repeating the change. A delayed call cannot apply after the server has confirmed that it did not save.

**Manage invitation codes** shows configured groups and the latest confirmed revision and Pacific time. Existing codes may show as configured without a recorded revision until the first change with this version. The dialog never reveals a stored code. Leaving one configured group blank preserves it.

Corrections use the stable record ID, revision and a verified receipt. Saves check the current row for intervening edits. Setup refuses to rebind an existing shared tracker, replace a missing signing key or treat a damaged shared header as a household migration.

## Rollback

- **Before the first code change with this repair**, restore the saved script files, save, and select the recorded previous shared version in **Manage deployments → Edit → Version → Deploy**. Reload the Sheet. Keep current replies and settings.
- **After a code change**, use only a version that reads the `sharedCodes` property. The first change stores both protected digests and their receipt together there. Earlier readers use the original `fridayHash` and `saturdayHash` properties and could reactivate retired codes or reject the new ones. If no compatible earlier version exists, keep this reader in place. Never delete `sharedCodes` or restore an old spreadsheet snapshot over newer RSVPs.

## Local verification

| Check | Result |
| --- | --- |
| Clean install with `npm ci` on Node 24.13.0 | Passed |
| `npm run build:guest` and `npm run build:guest -- --check` | Passed, generated fallback unchanged |
| `npm test` | 56 passed, 0 failed |
| `npm run test:e2e` | 93 passed, 0 failed across Chromium and WebKit |
| `npm run build` | TypeScript and production build passed. Vite issued nonblocking `lucide-react` directive warnings. |

Node 24 ran the actual `Code.gs` against in-memory Google services. Playwright exercised the rendered forms with a simulated Apps Script bridge, the Pages POST flow and the generated Google fallback. The tests covered interrupted writes, lost replies, late calls, owner access, group limits, corrections, capacity, cutoffs, setup, test clearing, Summary formulas and QR decoding. One email across both groups produced exactly two records and final counts of **3 ceremony, 2 dinner, 1 party**.

This reproduces the reported error after a simulated committed save. It cannot establish why the original Google execution failed or whether it wrote either code. Google account authorization, live RPC and signed-out web app access, and native Sheets recalculation remain unverified. No live data was accessed or changed.

## Release checklist

- [ ] Save the private rollback copy and prior deployment version.
- [ ] Replace `Code.gs` and `Print.html` together.
- [ ] Update the existing web app version at the same `/exec` URL and reload the Sheet.
