# Paper Sunset visual review

Use the [local demo](../README.md#run-locally) to compare the invitation with these captures. The clock in the captures is fixed. The live countdown ends at midnight Pacific as May 14, 2027 begins. The ribbon reads “It’s graduation day! Fight On!” all day, then changes to “Class of 2027 · Fight On!” at midnight Pacific on May 15.

## Layouts

| Desktop and tablet | Phone |
| --- | --- |
| [Desktop, 1440 × 1093](screenshots/desktop.png) | [Phone, 390 × 844](screenshots/mobile.png) · [Full page](screenshots/mobile-full.png) |
| [Laptop, 1024 × 768](screenshots/laptop.png) | [Small phone, 360 × 780](screenshots/small.png) |
| [Tablet, 768 × 1024](screenshots/tablet.png) | [Compact phone, 320 × 568](screenshots/compact.png) |

## Guest flow

| State | Desktop | Phone |
| --- | --- | --- |
| Card back | [Card](screenshots/reverse.png) | [Card](screenshots/reverse-mobile.png) |
| Invalid code | [Error](screenshots/invalid.png) | [Error](screenshots/invalid-mobile.png) |
| Unlocked invitation | [RSVP form](screenshots/rsvp.png) | [Full invitation](screenshots/invitation.png) |
| Saved reply | [Receipt](screenshots/receipt.png) | [Receipt](screenshots/receipt-mobile.png) |

## Coliseum and torch animation

Watch the flags ripple, the palms and shrubs sway and the light shift over the paper sunset. The Trojan’s plume and cape move independently from the horse’s tail. When the torch is lit, the flame flickers and casts a pulsing glow. Decorative motion stops when the illustration leaves the screen or the guest prefers reduced motion.

Only a successful invitation lookup starts the throw. The ember leaves the moving sword tip and reaches the burner. Once the flame settles, the page scrolls to **Your RSVP** and focuses **Full name**. Guests can select **View RSVP** to skip ahead. Reduced motion opens the form immediately.

| Playback or frame | Desktop | Phone |
| --- | --- | --- |
| Normal speed | [Video](previews/torch.mp4) | [Video](previews/torch-mobile.mp4) |
| Slow motion | [Close-up](previews/torch-slow.mp4) | [Close-up](previews/torch-mobile-slow.mp4) |
| Windup | [Frame](screenshots/windup.png) | [Frame](screenshots/windup-mobile.png) |
| Release | [Frame](screenshots/release.png) | [Frame](screenshots/release-mobile.png) |
| Flight | [Frame](screenshots/flight.png) | [Frame](screenshots/flight-mobile.png) |
| Contact | [Frame](screenshots/contact.png) | [Frame](screenshots/contact-mobile.png) |
| Lit burner | [Frame](screenshots/lit.png) | [Frame](screenshots/lit-mobile.png) |

## Refresh captures

Run these commands from the repository root with fictional data. Each command replaces its corresponding files in this guide. The [social preview](../public/preview.png) is maintained separately.

- `node scripts/screenshots.mjs` refreshes the screenshots.
- `node scripts/screenshots.mjs --video` refreshes the silent recordings. It needs FFmpeg on `PATH` or a path to the executable in `FFMPEG_PATH`.
