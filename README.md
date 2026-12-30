# Austin’s Graduation Weekend

[The public site](https://awoliver335.github.io/graduation-rsvp/) has one address and one QR. The private **USC_Graduation_and_Party** Sheet and its bound Apps Script control event access and replies. Guests can respond signed out.

| Owner label | Events unlocked | Guest counts |
| --- | --- | --- |
| Friday | Ceremony and dinner, answered independently | Ceremony follows the optional host limit. Dinner allows one or two. |
| Saturday | Party | One or two. |

Counts include the respondent and children. Dinner and party require a companion’s full name for two attendees. A ceremony response helps Austin plan and does not reserve a USC seat.

## Review locally

Use Node.js 24. Run `npm ci` for first setup or a changed lockfile. Start the local server with `npm run demo` or `npm run dev`. Open the printed address under `/graduation-rsvp/`. Try **Friday sample** or **Saturday sample**, save a fictional reply, and use **Reset demo** to start over.

On Windows, stop the project’s demo, dev and preview servers with **Ctrl+C** before `npm ci`. Vite can lock Rolldown files and interrupt an install with `EPERM`. If Vite or `jsqr` is missing afterward, stop those servers and repeat `npm ci`.

- `npm run build:guest` regenerates the bundled Google backup from source. Run it after changes to shared UI, artwork or guest logic. Verify with `npm run build:guest -- --check`.
- `npm test` checks the backend against simulated Sheets services, plus calendar and QR behavior.
- `npx playwright install chromium webkit` then `npm run test:e2e` exercises browser flows with simulated requests.
- `npm run build` then `npm run preview` serves the static build without sample tools. A configured production endpoint can make real writes.

Review the [desktop](docs/screenshots/desktop.png), [phone](docs/screenshots/mobile.png), [form](docs/screenshots/rsvp.png) and [receipt](docs/screenshots/receipt.png) screenshots. Watch the torch animation on [desktop](docs/previews/torch.mp4) and [mobile](docs/previews/torch-mobile.mp4). Local checks cannot verify live Google permissions or cross-origin responses.

To refresh the review media, run `node scripts/screenshots.mjs` for stills and `node scripts/screenshots.mjs --video` for silent recordings. The second command needs a local FFmpeg executable on PATH or in `FFMPEG_PATH`. Both commands use a fixed preview clock and fictional data, and block external requests. The live countdown uses the current clock and the Pacific graduation time.

## Upgrade after approval

Plan a quiet cutover. The old website and new backend use different protocols. Keep the review branch off `main` until Google is ready because a push to `main` can deploy Pages automatically.

1. **Preserve the current state.** As the Sheet’s owner, name the current version in its version history. Record the current web app version, Pages commit and deployment URL privately. Keep the Sheet, all backups and Script Properties private. Keep real codes, guest details, private logistics and the setup file out of Git.
2. **Replace the three bound files.** Open **Extensions → Apps Script** in the existing Sheet. Replace [Code.gs](google-apps-script/Code.gs), [Guest.html](google-apps-script/Guest.html) and [Print.html](google-apps-script/Print.html) in full. For first setup, add the two HTML files as `Guest` and `Print`. Save and reload the spreadsheet.
3. **Update the web app.** Choose **Deploy → Manage deployments**, select the existing web app, then **Edit → Version → New version → Deploy**. This [preserves its URL](https://developers.google.com/apps-script/concepts/deployments) and stops the old guest handler from writing during migration. For a first deployment only, use **Deploy → New deployment → Web app**. Use **Execute as Me** with **Anyone** access. Save the production `/exec` URL. [Google’s web app guide](https://developers.google.com/apps-script/guides/web)
4. **Review the migration.** Choose **Graduation → Set up shared RSVPs**, authorize as owner and read the preview before confirming. Resolve any schema conflict before retrying. Dated backups preserve old tabs. The original Guest List remains archived. Legacy replies stay out of the new totals. If any need reconciliation, compare the backups with actual guest requests, confirm missing identities with guests and rerun setup to acknowledge completion before going Live. Never infer emails or merge by name.
5. **Check the mode.** First setup starts in **Test** at **Events!T2**. Repeating setup preserves the current setting. Test replies use the same two codes and have separate totals. Avoid switching an active tracker to Test while guests are responding.

## Configure the private Sheet

Match rows by Event ID, regardless of sort order. The separate private file `.local/Events-private.tsv` has three rows without headers. On a fresh tracker with blank event details, paste values into **Events!A2:R4**. On an existing tracker, update **A–G** and the ceremony arrival in **R** for the matching rows. Keep **H–L** and **P–Q** intact to preserve instructions, deadlines, private notes and limits. Review the three confirmation checkboxes in **M–O** before accepting guests.

| Events columns | Owner settings |
| --- | --- |
| A–E | Keep IDs `ceremony`, `dinner`, `party`. Set title, date (`YYYY-MM-DD`), start and end (`HH:mm`). Dinner end may stay blank. |
| F–J | Venue, address, directions, parking and accessibility details |
| K–L | Optional cutoff (`YYYY-MM-DD HH:mm`) and private notes. Use Los Angeles time throughout. |
| M–O | Independent date, time and location confirmation checkboxes |
| P–R | Optional total capacity per event. The ceremony alone supports an optional per-reply limit and arrival instructions. |

Leave unspecified limits and cutoffs blank. Confirmed addresses enable maps. A Yes with a confirmed date and both times enables calendars. Ceremony arrival instructions follow the time confirmation flag. Sheet edits apply at the next code check.

Use the built-in filters to sort events and replies. The Events filter keeps **T2** fixed. The RSVPs filter keeps hidden revision and validation fields with each response. In **Summary**, check the mode at A9–B9, event totals in A–G and distinct email counts in I–L. Test rows are highlighted separately.

Choose **Graduation → Manage invitation codes**. Enter or generate two distinct codes. Use 6–32 letters or digits. Day names are reserved. Case, spaces and hyphens are ignored. Use **Show** to save the values privately before confirming. Only keyed digests are retained. To rotate one, leave the other field empty. Rotation disables the previous value and keeps responses. The guest flow stays closed until both codes and required event settings exist.

**Anyone who receives a shared code can see its events and submit with a new email.** The code does not prove identity. A lookup always opens a blank form. One normalized email can submit once per group. Trim and lowercase the address, preserving dots and tags.

## Release and verify

Both jobs in the [workflow](.github/workflows/deploy.yml) use [GitHub-hosted runners](https://docs.github.com/en/actions/concepts/runners/github-hosted-runners). A “waiting for a runner” message means the job is queued. No local runner setup is needed.

1. While in Test, optionally choose **Use Google Sheet codes** in the local demo and enter the production web app URL. This mode writes to the actual Sheet. Use fictional data.
2. In the repository’s **Settings → Secrets and variables → Actions → Variables**, set [the repository variable](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables) `VITE_APPS_SCRIPT_URL` to the public `/exec` address. Under **Settings → Pages**, select [GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages). After approval, release the reviewed commit on `main`. A push or manual **Actions → Deploy graduation site → Run workflow → main** publishes only `dist/` after checks. Pull requests only test. A missing URL skips deployment.
3. Test the actual Pages origin signed out on desktop and mobile. A wrong entry should leave the cauldron dark. On Friday, save ceremony **3** and dinner **2** with a companion. Choose **Enter another code** and save party **2** with the same email. Use **Edit my RSVP** to change party to **1**. Verify two rows, one distinct contact and test headcounts **3 / 2 / 1**. Check that a fresh session reveals no saved answers.
4. Test the Google backup. Go offline before looking up a code, reconnect after the error and choose **Continue to RSVP**. Only `action=open` is posted to open the Google page. Check that the code field is blank and the cauldron dark. Enter the code again on Google and verify a fresh form opens. Save a test reply with a different email and check the Sheet.
5. Use **Graduation → Clear test replies** and confirm. Verify live rows remain untouched, then explicitly switch **Events!T2** to **Live**. Choose **Graduation → Print site QR** and scan a proof. The QR must open only the public site. Add the appropriate code as text on the blank line.

## Corrections and rollback

The private edit credential exists only in the current session. Refreshing or entering another code ends edit access. For an uncertain save, retry the same operation if offered or contact Austin. To correct a reply, verify the request directly, select its row on **RSVPs**, choose **Graduation → Correct selected RSVP**, check the group and mode, then confirm. Corrections respect capacity and invalidate the previous guest edit session. Avoid hand-editing generated rows.

For rollback, pause submissions and preserve all replies since the upgrade. Restore matching archived tab layouts, script source, deployed version and Pages commit together. Keep original Script Properties intact. Reconcile newer replies privately before reopening. Restoring the old public handler can reactivate its credentials. Prefer a forward fix if those credentials must remain retired.
