# HyperFrames Composition Brief: TechFixKaro

## Objective
Create an exact 30-second, 1920×1080, 30fps launch video for TechFixKaro.com. Make the real service-booking path easy to understand: search a home or business technology service, add it to cart, request a visit, and pay cash after service.

## Audience and message
People and small businesses looking for CCTV, computer, laptop, or network help. The message is that TechFixKaro makes it straightforward to find and request a verified Tecelix technician for doorstep service.

## Look
Trace the visuals to the site's current dark hero design: `#12140F` canvas, `#1E201D` panels, `#95C93D` lime accent, `#E3E3DA` primary text, subtle olive grid, and restrained rounded cards. Use Instrument Sans for expressive headings, Plus Jakarta Sans for readable UI copy, and a mono face for small status labels. Avoid generic blue/purple gradients and any external brand imagery. Use only the included project technician asset.

## Story and timing
Follow `brag-plan.md`: 4s doorstep hook, 5s product reveal, 5s service search, 5s service choices, 6s cart/cash checkout, 5s brand close. Total must equal 30 seconds. Crossfade every scene; use a soft push or subtle scale motion only where it supports the UI. Keep text on screen at least long enough to read and use product copy exactly when quoted.

## Product fidelity and privacy
Use actual TechFixKaro service names and site promises. Show plausible fictional UI state only; never render real users, addresses, admin records, order IDs, email, phone, or database values. Clearly show cash after service and do not suggest online payment is available.

## Assets
- Cropped copy of the project's `technician-01.webp` in `composition/assets/technician-cctv.png` (bottom edge trimmed to remove an embedded decorative watermark).
- Bundled licensed track copied into `composition/assets/music/` with attribution retained in `music-attribution.txt`.
- Sparse SFX copied from the Brag skill's bundled sound library; no user-supplied audio.

## Audio
Use the bundled `happy-beats-business-moves-vol-1-by-ende-dot-app.mp3` at a restrained 0.25 volume, with a final fade. The cue preset at `assets/music/cues/happy-beats-business-moves-vol-1-by-ende-dot-app.music-cues.json` is optional timing guidance: 120.19 BPM, with major reveal candidates around 17.02s and 23.02s. Include only a few subtle, motion-matched UI SFX. No narration.

## Deliverables
Render `../brag.mp4` in H.264 MP4, 30fps, landscape. Choose a strong settled hero frame for `../brag.jpg`, replace only frame 0 with that image, and include `../share-copy.txt`. Validate the composition with `npx hyperframes check` and inspect sampled frames for clipping and contrast before final render.

## LOOK
Premium, practical, locally rooted technology service. Dark olive command-center background and a controlled lime signal; real service details lead, motion stays quiet and confident.
