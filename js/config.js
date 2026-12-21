/* ============================================================
   VOX — site configuration. Edit your links, email and rates here.
   ============================================================ */

window.VOX = {
  name: "VOX",
  role: "Voice-Over Team",
  email: "hello@voxvoice.example",

  /* Owner-only publishing (studio.html).
     Only this name can publish or delete posts.
     The passphrase is never stored here — only a salted, iterated SHA-256 hash.
     Default passphrase: "autoroice-vox-2026" — change it before sharing the site.
     Generate a new hash with the command in README.md ("Access, Google sign-in & security").
     Optionally add the owner's Google email (real Google sign-in only) to let
     that Google account unlock the studio as well. */
  owner: {
    name: "autoroice dev",
    email: "",
    salt: "vox-owner-salt-v1",
    iterations: 6000,
    hash: "86772cc817bfcdc427c7c8be1aa35f0923724ada5005a216185c5f5872e52c7f",
    sessionHours: 12,
  },

  /* Google sign-in for comments (Google Identity Services).
     Create an OAuth 2.0 "Web application" client ID in Google Cloud Console and
     paste it here. Until then the site asks for a display name and email
     locally so commenting still works. */
  google: {
    clientId: "",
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
