/* ============================================================
   VOX — site configuration. Edit your links, email and rates here.
   ============================================================ */

window.VOX = {
  name: "VOX",
  role: "Voice-Over Team",
  email: "hello@voxvoice.example",

  /* Owner access is checked by the Cloudflare Worker using Google sign-in. */
  owner: {
    name: "autoroice dev",
  },

  /* Google sign-in for comments (Google Identity Services).
     OAuth 2.0 "Web application" client ID — enables real "Continue with Google"
     sign-in. Authorized JavaScript origins for this client must include
     https://voxwebsite.pages.dev and https://wegalad-netizen.github.io.
     Leave empty to fall back to the local name-and-email sign-in dialog. */
  google: {
    clientId: "206295208542-05faau9oce0bst9tg37q1b1t0vv0j1bs.apps.googleusercontent.com",
  },

  /* Replace with your real profile links */
  socials: [
    { id: "youtube",   label: "YouTube",   url: "https://youtube.com/" },
    { id: "instagram", label: "Instagram", url: "https://instagram.com/" },
    { id: "tiktok",    label: "TikTok",    url: "https://tiktok.com/" },
    { id: "x",         label: "X",         url: "https://x.com/" },
    { id: "mail",      label: "Email",     url: "mailto:hello@voxvoice.example" }
  ],

  /* Indicative sample rates for the estimator on hire.html.
     These are placeholders — change them to your real rates. */
  rates: {
    currency: "$",
    base: 60,
    perWord: 0.85,
    minWords: 25,
    typeMult: {
      "Commercial": 1.35,
      "Character / Animation": 1.2,
      "Narration / Audiobook": 1.0,
      "Audio Drama / Podcast": 1.15,
      "eLearning / IVR": 0.95,
      "Other": 1.0
    },
    usageMult: {
      "Social media": 1.0,
      "Online / streaming ad": 1.25,
      "Broadcast (TV / radio)": 1.8,
      "Internal / eLearning": 0.9,
      "Not sure yet": 1.1
    },
    rushMult: {
      "Standard (3–5 days)": 1.0,
      "Priority (48 hours)": 1.25,
      "Rush (24 hours)": 1.5
    }
  }
};
