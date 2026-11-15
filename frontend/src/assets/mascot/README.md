# Mascot assets

| file | where it shows |
|---|---|
| `cb-login.webp` | the login page (the mascot welcoming you, between the seal and the name). A cut-out with a **real** alpha channel (the original `images/image_*.png` had the checkerboard painted into its pixels) |
| `cb-hero.png` | the banner on the home page; also the empty states when there is no `cb-empty.png` |
| `cb-congrats.png` | the card shown when a lesson is completed |
| `cb-empty.png` (optional) | "nothing to do" states, e.g. the Conflict Center with no conflicts |

`.png`, `.webp` and `.svg` are accepted for the optional ones (in that order). Square or portrait, transparent background, at least 256 px;
shown between 56 and 520 px. Until the files exist `MascotSpotlight` draws a quiet dashed slot, never a broken image.
