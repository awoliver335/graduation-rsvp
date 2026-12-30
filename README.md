# Austin’s Graduation Weekend

GitHub Pages serves the public announcement. The private **USC_Graduation_and_Party** spreadsheet controls invitations, event details and replies. Only the owner needs a Google account. Keep the Sheet and its bound script private. Anyone with a household’s link, QR or code can view and edit that RSVP.

## 1. Install the tracker

1. Open the existing Sheet as its individual owner. Choose **Extensions → Apps Script**.
2. Replace the starter function in [Code.gs](google-apps-script/Code.gs) with the entire linked file. Use **+ → HTML** twice, naming the files `Guest` and `Print`. Paste [Guest.html](google-apps-script/Guest.html) and [Print.html](google-apps-script/Print.html) into the matching files, replacing each template. All dependencies are included.
3. Save the project, reload the spreadsheet and select **Graduation → Set up tracker**. Review the authorization request as owner. If prompted, run the menu item again after granting access. Setup can be repeated. Resolve any header conflict before retrying. Keep the script properties intact so existing links continue working.
4. Edit the gold columns on **Events**. For each fixed event ID, put the planned title and date in **Title** and **Date** (`YYYY-MM-DD`). Enter **Start** and **End** as same-day 24-hour times (`HH:mm`). Use **Private notes** for tentative plans. Enter the venue, address and optional guest instructions in their own fields.
5. Check **Date confirmed**, **Time confirmed** and **Location confirmed** independently as details become ready to share. Leave **RSVP cutoff** blank unless you want replies to close at a specific minute (`YYYY-MM-DD HH:mm`). Times and deadlines use Los Angeles time. Guests see changes on their next lookup, with no rebuild or reprint.

## 2. Connect Google and GitHub

1. In Apps Script choose **Deploy → New deployment → Select type → Web app**. Set **Execute as** to **Me** and **Who has access** to **Anyone**. Deploy and copy the web app URL ending in `/exec`. A `/dev` link is for editors. If anonymous access is unavailable, check your account’s Workspace restrictions before inviting anyone. [Google’s web app guide](https://developers.google.com/apps-script/guides/web)
2. With this project on `main` in `awoliver335/graduation-rsvp`, open **Settings → Secrets and variables → Actions → Variables → New repository variable**. Name it `VITE_APPS_SCRIPT_URL` and paste the URL in the form `https://script.google.com/macros/s/DEPLOYMENT_ID/exec`. This public endpoint is the only variable. Keep spreadsheet IDs, keys, guest details, QR labels and the original brief out of Git. [GitHub variables](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables)
3. Under **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. Then choose **Actions → Deploy graduation site → Run workflow → main**. The [workflow](.github/workflows/deploy.yml) tests pull requests. Main pushes and manual runs on main publish only `dist/` after tests pass. A missing URL skips publishing and an invalid URL stops the build. [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## 3. Check the live site before printing

Use **Graduation → Add test households**, then **Graduation → View & print invitations**. Verify the destination is [the intended Pages address](https://awoliver335.github.io/graduation-rsvp/). Print a test sheet. In signed-out phone and desktop browsers, check the following.

- Scan a personal QR, then try the generic QR with a printed code. Only the personal QR should open the invitation directly. Confirm that a wrong code reveals no events and that each single-event household sees only its own event.
- For the household invited to both, accept dinner for **2** and decline the party. Save, reopen the link, choose **Edit RSVP** and change the party to **3**. Verify one row in **RSVPs**, the same first response time, and increases of **2** and **3** in **Summary → Confirmed people**. A private note should stay in the Sheet and remain hidden on return.
- Test the Google backup by loading the public page, going offline and submitting a test code. Reconnect, then choose **Continue to RSVP**. On Google’s domain check the saved choices before submitting anything else. Verify the Sheet after saving. If Google asks guests to sign in, recheck the web app’s access setting.
- Select a test row in **Guest List** and use **Graduation → Replace selected link**. Check the old link and code both fail and the replacement retains the RSVP. Finish with **Graduation → Remove test households** to clear only tagged test data.

## 4. Manage the guest list

Enter one row per household in **Guest List**. Fill **Household**, **Dinner Seats** and **Party Seats**. Use whole numbers from 0 to 999, including the respondent. Enter 0 for an uninvited event. Run **Graduation → Prepare invitations** after additions or changes. Sort entire rows, leave IDs untouched and let the script manage **RSVPs** and **Summary**.

Use **View & print invitations** to select households, copy individual links or print labels. Keep each code with its household. **Change invitation URL** changes the destination for future prints. To pause access, uncheck **Active** and prepare again. Use **Replace selected link** if a credential leaks. If a seat reduction conflicts with a reply, restore the previous allowance and resolve the change with the guest before retrying.

## Updates and local preview

For Apps Script changes, paste the updated files and save. Choose **Deploy → Manage deployments**, select the existing web app, then **Edit → Version → New version → Deploy**. This [keeps the same URL](https://developers.google.com/apps-script/concepts/deployments). Recheck the signed-out flow.

For local development with Node.js 24, run `npm ci` then `npm run dev`. Open the printed local URL under `/graduation-rsvp/`. Use the fictional codes `DEMO-BOTH`, `DEMO-DINNER`, `DEMO-PARTY` or `DEMO-CLOSED`. Local replies stay in the current browser tab and never reach Google. Use a fresh tab to start over.

To replace the illustration, add a portrait in `public/` and change the filename and description in [Card.tsx](src/Card.tsx). Edit or remove the scouting report entries there. Run `node scripts/screenshots.mjs` after installing the browser tools to refresh the generic social preview and fictional screenshots.

- `npm test` runs local unit and simulated spreadsheet tests.
- `npx playwright install chromium webkit` then `npm run test:e2e` runs browser tests with mocked requests.
- `npm run build` then `npm run preview` serves the production build without the demo adapter.
- `npm run build:guest` regenerates the bundled `Guest.html` after edits to shared guest code.

See the [desktop](docs/screenshots/desktop.png), [mobile](docs/screenshots/mobile.png), [personal invitation](docs/screenshots/invitation.png), [RSVP](docs/screenshots/rsvp.png) and [receipt](docs/screenshots/receipt.png) previews. Local tests and previews cannot verify a live Google deployment.
