# Austin’s Graduation Weekend

[Open the invitation](https://awoliver335.github.io/graduation-rsvp/) · [Run locally](#run-locally) · [Build and test](#build-and-test) · [Review Paper Sunset](#review-paper-sunset) · [Owner upgrade](#owner-upgrade-after-approval)

The public invitation uses one URL and one QR code. Guests can respond without signing in. The private **USC_Graduation_and_Party** Sheet and its bound Apps Script control which events guests see and store their replies.

## Run locally

Use Node.js 24. Run `npm ci` on first setup or after the lockfile changes. To see the released artwork, use the `main` branch. Start the demo from the repository root.

```sh
npm run demo
```

Open the address Vite prints under `/graduation-rsvp/`. Choose **Try a sample invitation** or enter a demo code. `npm run dev` starts the same server.

| Local sample | Demo code | Events |
| --- | --- | --- |
| Family sample | `SAMPLE-A` | Graduation Ceremony, Graduation Dinner, Graduation Party |
| Friend sample | `SAMPLE-B` | Graduation Party only |

Sample replies stay in the current tab. **Switch invitation** opens a blank form and **Reset demo** clears sample replies. Use fictional details.

**Use Google Sheet codes** connects to the configured tracker and can write real replies. Its [Friday and Saturday groups](#shared-invitations) differ from the local samples.

On Windows, stop the project’s demo, dev and preview servers with **Ctrl+C** before `npm ci`. Vite can lock Rolldown files and interrupt an install with `EPERM`. If Vite or `jsqr` is missing afterward, stop those servers and repeat `npm ci`.

## Build and test

| Command | What it does |
| --- | --- |
| `npm test` | Runs the Apps Script backend against simulated Sheets services and checks client, calendar, countdown and QR behavior. |
| `npm run test:e2e` | Exercises guest and owner flows using simulated requests. Install the browsers first with `npx playwright install chromium webkit`. |
| `npm run build` | Type-checks the project and builds the public site in `dist/`. |
| `npm run preview` | Serves the last build without the sample tools. A configured production endpoint can write real replies. |
| `npm run build:guest` | Regenerates [Guest.html](google-apps-script/Guest.html) and [licenses.txt](public/licenses.txt) after shared UI, artwork, guest logic or dependency changes. |
| `npm run build:guest -- --check` | Checks both generated files against the source without rewriting them. |

Before sharing, inspect captures, test fixtures, generated HTML and `dist/` for private data. CI checks file types and known markers. It cannot identify every real code, name or address in a file or image. Keep setup materials, original references, exports and live guest data outside the repository. Local tests cannot verify Google permissions, cross-origin behavior or physical phones.

## Review Paper Sunset

Compare the [desktop](docs/screenshots/desktop.png) and [phone](docs/screenshots/mobile.png) layouts or watch the torch animation on [desktop](docs/previews/torch.mp4) and [mobile](docs/previews/torch-mobile.mp4). The [visual review guide](docs/visual-review.md) covers all screen sizes, animation stages, RSVP states and capture commands.

## Shared invitations

| Owner label | Events unlocked | Guest counts |
| --- | --- | --- |
| Friday | Ceremony and dinner, answered independently | Ceremony follows the optional host limit. Dinner allows one or two. |
| Saturday | Party | One or two. |

Counts include the respondent and children. Dinner and party require a companion’s full name for two attendees. The Coliseum is decorative. A ceremony response helps Austin plan and does not reserve a USC seat.

[Check the Sheet](#check-the-private-sheet) · [Manage codes](#configure-or-rotate-codes) · [Release and verify](#release-and-verify) · [Correct a reply](#correct-a-reply) · [Roll back](#roll-back-a-release)

## Owner upgrade after approval

**For the shared-code repair, follow the [short installation and rollback guide](docs/apps-script-repair.md).** The existing tracker needs two file updates and a new version of the existing Google web app. No migration, setup rerun or Pages release is required.

1. **Protect existing replies.** Plan a quiet period with no guest submissions. As the owner, name the current version in the Sheet’s version history. Save the current script files privately. Record the deployed version, production `/exec` URL, Pages commit, mode and totals. Keep the original Sheet, Script Properties and all backups private.
2. **Choose the files.** In the original Sheet open **Extensions → Apps Script**. Replace the contents of the files listed below from the same reviewed commit. Save and reload the Sheet.

   | Current tracker | Files to replace | Next step |
   | --- | --- | --- |
   | Already uses the current shared tracker with Events, RSVPs and Summary | [Code.gs](google-apps-script/Code.gs) and [Print.html](google-apps-script/Print.html). The generated [Guest.html](google-apps-script/Guest.html) is unchanged by the repair. | Update the existing deployment before any code change. Keep codes, rows and settings. |
   | Still uses household assignments, or first installation | All three files above. Create missing HTML files as `Guest` and `Print`. | Redeploy, then follow setup below. |

3. **Redeploy Google.** Choose **Deploy → Manage deployments**, select the existing web app, then **Edit → Version → New version → Deploy**. [Editing the deployment preserves its URL](https://developers.google.com/apps-script/concepts/deployments). For a first installation only, choose **Deploy → New deployment → Web app**. Verify **Execute as Me** and **Anyone** access. Save the production `/exec` URL. [Google’s web app guide](https://developers.google.com/apps-script/guides/web)
4. **Check time settings.** The tracker interprets schedule fields and cutoffs in `America/Los_Angeles`. **Graduation → Set up shared RSVPs** reports the spreadsheet and Apps Script time zones. It leaves both unchanged. If warned, review **File → Settings** in Sheets and **Project Settings** in Apps Script, then verify event times and existing timestamps. This check is optional and read-only on a current shared tracker.

### First installation or household migration only

1. Choose **Graduation → Set up shared RSVPs**, authorize as owner and read the preview before confirming. Resolve header conflicts before proceeding. First setup starts in **Test** at **Events!T2**. Repeated setup preserves the current mode.
2. For a household migration, check the dated backups of affected tabs. The old Guest List stays archived. Prior replies stay out of the new totals. If flagged, reconcile archived replies privately with guests and account for any prior commitments before opening seats. Never infer emails or merge by name.
3. If reconciliation was required, rerun setup and acknowledge completion only after review. Live responses remain blocked until acknowledgment.

## Check the private Sheet

Keep existing details unless an update is intended. The private seven-column TSV includes a header. Skip it, match each row by Event ID and leave the ID in **A** intact and paste only intended values in **B–G**. Preserve **H–R**, especially private notes, instructions, limits and checkboxes. For new rows, review the confirmation flags and add only verified information.

| Events columns | Owner settings |
| --- | --- |
| A–E | Keep IDs `ceremony`, `dinner`, `party`. Set title, date (`YYYY-MM-DD`), start and end (`HH:mm`). Dinner end may stay blank. |
| F–J | Venue, address, directions, parking and accessibility details |
| K–L | Optional cutoff (`YYYY-MM-DD HH:mm`) and private notes. Use Los Angeles time throughout. |
| M–O | Independent date, time and location confirmation checkboxes |
| P–R | Optional total capacity per event. The ceremony alone supports an optional per-reply limit and arrival instructions. |

Leave unspecified limits and cutoffs blank. Confirmed addresses enable maps. A Yes with a confirmed date and both times enables calendars. Ceremony arrival instructions follow the time confirmation flag. Sheet edits apply at the next code check.

Use the built-in filters to sort events and replies. The Events filter keeps **T2** fixed. The RSVPs filter keeps hidden revision and validation fields with each response. In **Summary**, check the mode at A9–B9, event totals in A–G and distinct email counts in I–L. Test rows are highlighted separately.

### Configure or rotate codes

The dialog shows the configured groups and the last confirmed revision from this version. A missing receipt triggers an automatic check of that request. **Check save status** repeats only the check. The dialog keeps the form intact until the outcome is known. Opening the dialog does not change either code.

For first setup or a deliberate rotation, choose **Graduation → Manage invitation codes**. Enter or generate two distinct codes of 6–32 letters or digits. Friday and Saturday are reserved. Case, spaces and hyphens are ignored. Use **Show** to save the values privately before confirming. Only keyed digests are retained. To rotate one code, leave the other field empty. Rotation disables the previous value and keeps responses. The site stays closed until the owner configures both codes and required event settings.

**Anyone who receives a shared code can see its events and submit with a new email.** The code does not prove identity. Never put it in a URL or QR. Each lookup opens a blank form. The tracker allows one response per email per group. It trims and lowercases addresses, preserving dots and tags.

Apps Script counts failed attempts per [temporary user key](https://developers.google.com/apps-script/reference/base/session) when available, otherwise per keyed digest of the guess. After eight misses in one calendar minute, further failures on that counter get a 300 ms delay and retry message. Correct codes bypass the delay. Protection is limited. Anonymous visitors may share a key, [cache entries can disappear early](https://developers.google.com/apps-script/reference/cache/cache) and different guesses may use separate counters. There is no reliable client IP.

## Release and verify

Both jobs in the [workflow](.github/workflows/deploy.yml) use [GitHub-hosted runners](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners). A “waiting for a runner” message means the job is queued. No local runner setup is needed.

1. **Verify Test mode.** While guest submissions are paused, select **Test** at **Events!T2** and confirm it in Summary. This affects everyone using either code. Use fictional details. The local demo’s optional **Use Google Sheet codes** writes to the actual Sheet.
2. **Configure Pages.** In **Settings → Secrets and variables → Actions → Variables**, set [the repository variable](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables) `VITE_APPS_SCRIPT_URL` to the public `/exec` address. Keep secrets out of Vite variables. Under **Settings → Pages**, select [GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
3. **Publish the approved commit.** A push to `main` or **Actions → Deploy graduation site → Run workflow → main** publishes only `dist/` after checks. Pull requests only test. A missing URL skips deployment and leaves an unconfigured build closed to RSVPs.
4. **Test signed out on the Pages site** with desktop and physical phone browsers. A wrong entry should leave the burner dark. A valid code should light it once. Check the keyboard, rotation, **View RSVP**, map destinations and calendar times.
5. **Check the counts.** Where current limits and cutoffs permit, save ceremony **3** and dinner **2** with a companion. Choose **Enter another code** and save party **2** with the same email. Expect two Test rows, one new distinct contact and increases of **3 / 2 / 2**. Use **Edit my RSVP** to reduce party to **1**. Verify **3 / 2 / 1** without an extra row. A fresh session must reveal no previous answers.
6. **Test the Google backup.** Go offline before lookup, reconnect after the error and choose **Continue to RSVP**. The handoff sends only `action=open`. Expect a blank field and an unlit indicator. Re-enter the code, verify the indicator and save a test reply with a different email. Check the Sheet.
7. **Go Live.** Review all tagged tests, choose **Graduation → Clear test replies** and confirm. Verify Live totals and existing replies are intact. Set **Events!T2** to **Live** and confirm in Summary. Choose **Graduation → Print site QR**. Scan a proof and check that it opens only the public site. Add the right code as text on the blank line before sharing.

## Correct a reply

The private edit credential exists only in the current session. Refreshing or entering another code ends edit access. For an uncertain save, retry the same operation if offered or contact Austin. To correct a reply, verify the request directly, select its row on **RSVPs**, choose **Graduation → Correct selected RSVP**, check the group and mode, then confirm. Corrections respect capacity and invalidate the previous guest edit session. Avoid hand-editing generated rows.

## Roll back a release

**After any code change with this repair, keep a version that reads `sharedCodes`.** An earlier version could reactivate retired codes or reject new ones. See [rollback limits](docs/apps-script-repair.md#rollback) before choosing a version. The general steps below apply only to compatible releases.

1. Pause submissions. Save a private copy of the current tracker and identify every reply or correction since the upgrade. Keep the original Sheet and Script Properties intact.
2. For a **previous shared version**, keep the current rows, codes and schema. Returning to a **household version** can reactivate old credentials. If necessary, preserve the new tabs and restore matching archived layouts and names before enabling the old handler. If old credentials must stay retired, fix the shared release instead.
3. In Apps Script, restore the matching bound files from the saved copy or [Project History](https://developers.google.com/apps-script/guides/versions). Save, then edit the original deployment under **Deploy → Manage deployments**. Select the recorded prior version, deploy and verify the same `/exec` URL.
4. Restore the matching Pages revision through a reviewed revert on `main`. Verify the workflow, sign out and test the restored flow. Reconcile newer replies privately, compare totals and check the intended mode before reopening.
