/* ============================================================
   VOX — content feed.
   Add a new post by copying a block below. Fields:
   slug, title, excerpt, category, date (YYYY-MM-DD), type ("video" | "update"),
   video (local MP4 path, or null), youtube (YouTube video id, or null),
   poster (image path or null), duration (seconds, 0 for updates),
   credit ({ label, title, source, url, license } for third-party footage, or null),
   cover (cover-1 … cover-6, CSS fallback art for text-only posts), glyph (big lettering
   on the CSS cover), likes (starting count), content (HTML),
   series / epLabel / epOrder (TV series grouping + episode list ordering; K-Drama posts),
   comments (seed comments: name, text, date ISO).

   Video demos are real footage, not AI-generated:
   • Five demos use free-license stock clips from Mixkit, stored locally in video/.
   • Ten K-Drama posts embed YouTube videos — official trailers (Netflix,
     Netflix K-Content, CJ ENM Global) and Sinhala dubbed episodes/clips
     from Sri Lankan channels — with locally stored poster thumbnails.
   Replace video/, poster files and credits with VOX's own recordings when ready.
   ============================================================ */

window.POSTS = [
  {
    slug: "queen-of-tears-kdrama-promo",
    title: "Queen of Tears — K-Drama Promo Read",
    excerpt:
      "A poised, aching promo read for a love story that refuses to go quietly. Restraint, breath and one perfectly placed pause — K-drama emotion without melodrama.",
    category: "K-Drama",
    series: "Queen of Tears",
    epLabel: "Official Trailer",
    epOrder: 0,
    type: "video",
    date: "2026-12-20",
    video: null,
    youtube: "Gg2D8zrzlOA",
    poster: "video/kdrama-queen-of-tears.jpg",
    duration: 86,
    credit: {
      label: "Official trailer",
      title: "Queen of Tears | Official Trailer | Netflix [ENG SUB]",
      source: "Netflix K-Content",
      url: "https://www.youtube.com/watch?v=Gg2D8zrzlOA",
      license: "Embedded from YouTube",
    },
    cover: "cover-4",
    glyph: "QT",
    likes: 154,
    comments: [
      { name: "Maya T.", text: "The pause before “goodbye” is devastating. That’s the whole promo right there.", date: "2026-12-20T18:22:00" },
      { name: "Jae-won P.", text: "Finally a K-drama promo read that trusts the silence instead of pushing for tears.", date: "2026-12-20T21:05:00" },
      { name: "Elena V.", text: "“A fact that cannot be argued with” — perfect note for landing the title. Sending this to my team.", date: "2026-12-21T08:40:00" }
    ],
    content: `
      <p>K-dramas don’t whisper because they are quiet. They whisper because the room is already full. For this <em>Queen of Tears</em> promo study we wanted a read that sounds like someone holding themselves together in public — polished on the surface, trembling just underneath.</p>
      <p>The preview clip is the official trailer via Netflix K-Content, embedded from YouTube. The footage is real, not AI-generated; the promo copy below is our own fictional voice study built around its mood.</p>

      <h2>The promo script</h2>
      <blockquote>
        <p>“They said some love stories end at the altar. Ours made it all the way to the goodbye — and still refused to leave. This winter, the heart remembers what the head tries to forget. Queen of Tears.”</p>
      </blockquote>

      <h2>Finding the ache</h2>
      <p>The temptation with a melodrama is to push every line toward tears. We went the other way. The opening sits low and conversational, as if the speaker is telling you something they have never said out loud. Only the final title gets a little lift — not joy, just resolve.</p>
      <ul>
        <li><strong>Breathe before the turn.</strong> The pause after “goodbye” tells the listener the next line costs something.</li>
        <li><strong>Soften the consonants.</strong> Lighter <em>t</em> and <em>d</em> sounds keep the read intimate instead of announce-y.</li>
        <li><strong>Land the title flat.</strong> No sing-song. The show name should feel like a fact that cannot be argued with.</li>
      </ul>

      <h2>Why K-drama promos hit differently</h2>
      <p>Korean drama trailers trust silence. They let a look or a doorway do half the storytelling, and they assume the audience is paying attention. Voice work for that world needs the same confidence: fewer words, cleaner intention, and the discipline to leave space where the picture can speak.</p>

      <h2>Bringing this tone to your promo</h2>
      <p>If you are launching a romance, a family epic or a slow-burn thriller, we can shape a read that is warm without becoming sentimental. Send the script or the mood reference through the <a href="hire.html#brief">project brief</a>, and tell us what the audience should feel in the last three seconds.</p>

      <div class="callout">
        <p><strong>Want a K-drama-style promo?</strong> Mention “promo restraint” in your brief and we’ll send a custom take within two business days.</p>
      </div>
    `,
  },
  {
    slug: "crash-landing-on-you-kdrama-voice-study",
    title: "Crash Landing on You — K-Drama Voice Study",
    excerpt:
      "A cinematic, fate-and-borders promo voice for a star-crossed love story. Low, steady and a little windblown — built for a trailer that already knows its ending.",
    category: "K-Drama",
    series: "Crash Landing on You",
    epLabel: "Official Trailer",
    epOrder: 0,
    type: "video",
    date: "2026-12-19",
    video: null,
    youtube: "eXMjTXL2Vks",
    poster: "video/kdrama-crash-landing-on-you.jpg",
    duration: 41,
    credit: {
      label: "Official trailer",
      title: "Crash Landing on You | Official Trailer #1 | Netflix [ENG SUB]",
      source: "Netflix K-Content",
      url: "https://www.youtube.com/watch?v=eXMjTXL2Vks",
      license: "Embedded from YouTube",
    },
    cover: "cover-5",
    glyph: "CL",
    likes: 137,
    comments: [
      { name: "Daniel R.", text: "“Fate crosses the border” gave me chills. That’s a trailer voice with a whole landscape in it.", date: "2026-12-19T20:15:00" },
      { name: "Sofia B.", text: "Love that it stays grounded instead of going full movie-trailer growl. Very classy.", date: "2026-12-20T09:48:00" }
    ],
    content: `
      <p>Some trailers roar. This kind of story needs a voice that simply stands its ground. <em>Crash Landing on You</em> is built on impossible distances — borders, weather, fate — so we went for a read that was calm, anchor-low and certain, like a landmark you can see from far away.</p>
      <p>The clip is the official trailer from Netflix K-Content, embedded from YouTube. The footage is real, not AI-generated, and the short promo copy below is our own voice study written for this page.</p>

      <h2>The promo script</h2>
      <blockquote>
        <p>“One wrong wind. One line in the sky. Two lives that were never supposed to meet. This winter, fate crosses the border. Crash Landing on You.”</p>
      </blockquote>

      <h2>Keeping it grounded</h2>
      <p>When a trailer is only forty seconds long, every word has to carry weight without sounding heavy. We kept the pitch in a natural speaking range and let the rhythm do the drama: four short sentences, each one a step closer to the title.</p>
      <ul>
        <li><strong>Anchor the first line.</strong> “One wrong wind” starts at a conversational volume so the listener leans in.</li>
        <li><strong>Let the list build sideways.</strong> Each of the first three lines gains a little length, not a lot of volume.</li>
        <li><strong>Glide on the turn.</strong> “Fate crosses the border” gets a smooth, connected delivery — no punch on “border,” just forward motion.</li>
      </ul>

      <h2>Working with a 41-second trailer</h2>
      <p>Short-form promos are precision jobs. There is no room for a warm-up or a second idea. We record the whole script in one breath-group per line, then choose the take with the cleanest emotional arc rather than the biggest individual moment. The best take usually feels slightly underplayed on first listen — and then sits in your head all day.</p>

      <h2>From drama trailer to brand film</h2>
      <p>The same steady, cinematic approach works beautifully for brand films, documentary opens and launch films that want gravity without gloom. Bring us a rough cut or even a mood board through the <a href="hire.html#brief">project brief</a> and we’ll match the pace to your edit.</p>

      <div class="callout">
        <p><strong>Cutting a trailer?</strong> Send the locked picture and we’ll deliver a voice track timed to your frames, plus an alternate take for the title card.</p>
      </div>
    `,
  },
  {
    slug: "lovely-runner-kdrama-promo",
    title: "Lovely Runner — K-Drama Promo Read",
    excerpt:
      "Bright, breathless and a little time-bent: a promo read for a second-chance romance where every saved moment costs something.",
    category: "K-Drama",
    series: "Lovely Runner",
    epLabel: "Official Trailer",
    epOrder: 0,
    type: "video",
    date: "2026-12-17",
    video: null,
    youtube: "5kk0dYa8Ccc",
    poster: "video/kdrama-lovely-runner.jpg",
    duration: 89,
    credit: {
      label: "Official trailer",
      title: "Lovely Runner | Official Trailer | CJ ENM",
      source: "CJ ENM Global",
      url: "https://www.youtube.com/watch?v=5kk0dYa8Ccc",
      license: "Embedded from YouTube",
    },
    cover: "cover-3",
    glyph: "LR",
    likes: 119,
    comments: [
      { name: "Priya K.", text: "The tempo shift between the question and “second lap” is exactly the feeling of the drama. So good!", date: "2026-12-17T19:30:00" },
      { name: "Leo M.", text: "“Some love stories deserve a second lap.” I’m smiling and I don’t even know the show. Great energy.", date: "2026-12-18T11:12:00" }
    ],
    content: `
      <p>Not every K-drama promo has to be heavy. <em>Lovely Runner</em> is a time-slip romance with its heart pinned to its sleeve — urgent, hopeful and a little dizzy — so the read needed to move. We wanted the listener to feel like they had just been handed a chance to fix something before the clock ran out.</p>
      <p>The preview is the official trailer from CJ ENM Global, embedded from YouTube. It is real footage, not AI-generated, and the promo copy below is our own study in pace and warmth.</p>

      <h2>The promo script</h2>
      <blockquote>
        <p>“If you could go back to the day everything changed… would you run toward him, or away from the future? Some love stories deserve a second lap. Lovely Runner.”</p>
      </blockquote>

      <h2>Keeping the energy light</h2>
      <p>Speed alone does not make a read feel young — lightness does. The first sentence lifts at the end instead of falling, because it is a genuine question rather than a dramatic statement. The “would you run” choice gets a tiny push on <em>run</em>, and then the second line drops into a warmer, slower smile for “second lap.”</p>
      <ul>
        <li><strong>Ask, don’t announce.</strong> The opening is direct address, close to the mic, almost conversational.</li>
        <li><strong>Two tempos, one thought.</strong> The question moves quickly; the answer takes its time.</li>
        <li><strong>Smile on the title.</strong> Lifting the cheeks brightens the vowels in “Lovely Runner” without adding volume.</li>
      </ul>

      <h2>The time-slip trick</h2>
      <p>Time-travel stories are about the gap between what the character knows and what the audience fears. In voice terms, that gap lives in tiny delays — a half-beat before “or away from the future,” a soft intake of breath before the final line. Those small hesitations make the listener lean ahead of the read, which is exactly where you want them.</p>

      <h2>A note on tone</h2>
      <p>Sweet does not have to mean sugary. If a promo becomes too cute, the stakes vanish. We kept the warmth in the vowel colour and let the pace carry the excitement, so the read still has a spine. That balance works for rom-com trailers, youth brands and any script that needs to sound optimistic without sounding naive.</p>

      <div class="callout">
        <p><strong>Making something upbeat?</strong> Tell us the pace you hear in your head in the <a href="hire.html#brief">project brief</a> — or send a reference clip and we’ll match the energy.</p>
      </div>
    `,
  },
  {
    slug: "hometown-cha-cha-cha-kdrama-promo",
    title: "Hometown Cha-Cha-Cha — K-Drama Promo Read",
    excerpt:
      "Sea air, small-town warmth and a smile you can hear. A relaxed, playful promo read for a healing romance that feels like coming home.",
    category: "K-Drama",
    series: "Hometown Cha-Cha-Cha",
    epLabel: "Official Trailer",
    epOrder: 0,
    type: "video",
    date: "2026-12-14",
    video: null,
    youtube: "z66fazyp3-M",
    poster: "video/kdrama-hometown-cha-cha-cha.jpg",
    duration: 84,
    credit: {
      label: "Official trailer",
      title: "Hometown Cha-Cha-Cha | Official Trailer | Netflix [ENG SUB]",
      source: "Netflix K-Content",
      url: "https://www.youtube.com/watch?v=z66fazyp3-M",
      license: "Embedded from YouTube",
    },
    cover: "cover-2",
    glyph: "HC",
    likes: 101,
    comments: [
      { name: "Hannah W.", text: "This feels like a deep breath and a walk by the sea. The neighbour line made me laugh out loud.", date: "2026-12-14T16:40:00" },
      { name: "Tom H.", text: "“Waves don’t rush” — stealing that as my new studio motto. Warm, easy delivery.", date: "2026-12-15T10:05:00" }
    ],
    content: `
      <p>Healing dramas run on a different physics. The stakes are smaller, the pauses are longer, and the audience tunes in to feel their shoulders drop. For <em>Hometown Cha-Cha-Cha</em> we wanted a promo read that sounded like sea air — unhurried, friendly and quietly funny.</p>
      <p>The preview clip is the official trailer via Netflix K-Content, embedded from YouTube. The footage is real, not AI-generated, and the promo script below is our own fictional voice study for the page.</p>

      <h2>The promo script</h2>
      <blockquote>
        <p>“A big-city mistake. A tiny seaside town. And one infuriatingly charming neighbour who knows everyone’s name. Stay a while — Hometown Cha-Cha-Cha.”</p>
      </blockquote>

      <h2>Putting the smile in the sound</h2>
      <p>You do not need to giggle to sound like you are smiling. The giveaway is in the vowels: they sit higher and brighter when the cheeks are lifted. We recorded the list of three lines with a different colour on each — wry on the first, fond on the second, and a raised eyebrow on “infuriatingly charming.”</p>
      <ul>
        <li><strong>Slow the tempo by 10%.</strong> Rushing the list makes the town feel like a checklist instead of a place.</li>
        <li><strong>Warm the mids.</strong> A relaxed jaw and a slightly closer mic position add intimacy without whisper.</li>
        <li><strong>Land softly.</strong> “Stay a while” drops in pitch and slows down, like settling into a chair.</li>
      </ul>

      <h2>Warmth without sugar</h2>
      <p>The wrong version of this read is syrupy. The right one has a little salt in it. Playing up the neighbour line’s dry humour keeps the whole piece grounded, so the invitation at the end feels sincere rather than salesy. That contrast — cosy plus a wink — is the whole charm of a small-town romance.</p>

      <h2>Why healing dramas need a calm centre</h2>
      <p>When the picture is full of sunlight, waves and overlapping conversations, the voice should be the still point. We kept the mic technique clean and the edit minimal so nothing competes with the warmth of the words. It is a good reminder that “polished” does not have to mean “busy.”</p>

      <div class="callout">
        <p><strong>Need a friendly, grounded read?</strong> Send your script through the <a href="hire.html#brief">project brief</a> and mention “hometown warmth” — we’ll keep the pace easy and the smile audible.</p>
      </div>
    `,
  },
  {
    slug: "neon-horizons-brand-anthem",
    title: "Neon Horizons — Brand Anthem Spot",
    excerpt:
      "A 30-second spec spot for a fictional city brand: warm, cinematic and confident. This is the read we send when a client asks for “big but still human.”",
    category: "Commercial",
    type: "video",
    date: "2026-12-18",
    video: "video/neon-horizons.mp4",
    poster: "video/neon-horizons.jpg",
    duration: 13.0,
    credit: {
      title: "Streets of a big city at night",
      source: "Mixkit",
      url: "https://mixkit.co/free-stock-video/streets-of-a-big-city-at-night-41160/",
      license: "Mixkit Stock Video Free License",
    },
    cover: "cover-1",
    glyph: "AD",
    likes: 128,
    comments: [
      { name: "Maya T.", text: "That final line lands so well. The pacing is spot-on for a 30-second spot.", date: "2026-12-19T09:14:00" },
      { name: "Daniel R.", text: "Love the warmth on “find your light.” Instant cinematic feel.", date: "2026-12-19T18:42:00" },
      { name: "Priya K.", text: "Sending this to my creative director — this is exactly the tone we've been describing.", date: "2026-12-20T07:05:00" }
    ],
    content: `
      <p>Some scripts ask you to shout. This one asked for something harder: confidence without volume. <em>Neon Horizons</em> is a fictional city brand we wrote for a spec spot, built around the idea of a place that feels alive after dark.</p>

      <h2>The brief</h2>
      <p>Thirty seconds. One voice. No music bed to hide behind. The direction was simple — “make it feel like the city is breathing.” That meant a slower attack on the first word, a little air between phrases, and a final line that resolves instead of pushes.</p>

      <h2>The script</h2>
      <blockquote>
        <p>“Introducing Neon Horizons. A city that never sleeps, and a future that never waits. Neon Horizons — find your light.”</p>
      </blockquote>

      <h2>Directing notes</h2>
      <ul>
        <li><strong>Open wide, close close.</strong> The first sentence sits back in the mix; the last line comes forward like a hand on your shoulder.</li>
        <li><strong>Let the commas breathe.</strong> A half-beat before “and a future” keeps the list from sounding rushed.</li>
        <li><strong>Land on the image.</strong> “Find your light” gets a tiny smile — not cheerful, just certain.</li>
      </ul>

      <h2>Behind the mix</h2>
      <p>We recorded this in our treated booth with a large-diaphragm condenser about a hand’s width off-axis, which tames the plosives without losing the low warmth. Light compression, a high-pass at 80 Hz, and a short plate reverb at very low level to glue it together.</p>

      <div class="callout">
        <p><strong>Want a read like this?</strong> Paste your script into the <a href="hire.html#brief">project brief</a> and we’ll send a custom take within two business days.</p>
      </div>

      <h2>What we’d change for your brand</h2>
      <p>This spot leans cinematic. For a playful brand we would lift the pace by about 10% and add more smile to the vowels; for a premium product we would drop the pitch slightly and let the pauses run longer. The script stays the same — the intention changes everything.</p>
    `,
  },
  {
    slug: "map-in-the-attic-character",
    title: "The Map in the Attic — Character Read",
    excerpt:
      "Bright, curious and a little breathless: a young adventurer discovers something impossible in the attic. A study in energy, rhythm and vocal smiles.",
    category: "Character",
    type: "video",
    date: "2026-12-12",
    video: "video/map-in-the-attic.mp4",
    poster: "video/map-in-the-attic.jpg",
    duration: 8.6,
    credit: {
      title: "A hand runs through the book spines in the library shelf",
      source: "Mixkit",
      url: "https://mixkit.co/free-stock-video/a-hand-runs-through-the-book-spines-in-the-library-50726/",
      license: "Mixkit Stock Video Free License",
    },
    cover: "cover-3",
    glyph: "?!",
    likes: 96,
    comments: [
      { name: "Leo M.", text: "I can hear the whole scene in my head. The little gasp before “Good!” is genius.", date: "2026-12-12T15:20:00" },
      { name: "Sofia B.", text: "Casting directors, take notes. This is the sidekick energy every animated film needs.", date: "2026-12-13T10:02:00" }
    ],
    content: `
      <p>Character work is our favorite kind of play. For this piece we wanted a voice that sounds like it has already run up three flights of stairs before the scene even starts — bright, quick, and completely unable to hide its excitement.</p>

      <h2>The scene</h2>
      <p>Our hero has just opened a dusty box in her grandmother’s attic and found a map, a key, and a door that was definitely not there yesterday. The script is four lines, but it has to carry an entire story: discovery, urgency, and a conspiratorial invitation to the listener.</p>

      <h2>The read</h2>
      <blockquote>
        <p>“Oh! You’re finally awake! Good — because I’ve just found a map, a mysterious key, and a door that definitely wasn’t there yesterday. Come on!”</p>
      </blockquote>

      <h2>Three choices that built the voice</h2>
      <ol>
        <li><strong>Pitch centre.</strong> We placed the voice higher than a natural speaking range, around a bright fifth up, so the excitement reads as natural rather than shrill.</li>
        <li><strong>Consonant energy.</strong> Crisp <em>t</em>, <em>k</em> and <em>p</em> sounds make the read feel younger and more animated — it is almost more important than pitch.</li>
        <li><strong>The smile.</strong> You can hear a smile. Lifting the cheeks changes the resonance of the vowels, and suddenly the character is friends with the audience.</li>
      </ol>

      <h2>Finding the voice</h2>
      <p>Before recording, we answered three questions on paper: What does she want? (Someone to share the adventure with.) What is she afraid of? (Being told she is imagining things.) What does she do when she is nervous? (She talks faster.) Those answers shape rhythm more than any accent ever could.</p>

      <div class="callout">
        <p><strong>For animation &amp; games:</strong> We can record a custom character audition from your description and reference art — just <a href="hire.html#brief">post a project</a> with the character breakdown.</p>
      </div>

      <h2>Stretching the range</h2>
      <p>This sidekick sits in a bright young-adult pocket, but the same session also covered a low, gravelly boat captain and a velvety radio host for the same demo reel. Range is less about doing “funny voices” and more about changing where the sound lives in your body.</p>
    `,
  },
  {
    slug: "the-quiet-hours-narration",
    title: "The Quiet Hours — Audiobook Sample",
    excerpt:
      "Slow, intimate narration for a literary mystery. Soft consonants, measured pauses, and a tone that pulls the listener closer to the page.",
    category: "Narration",
    type: "video",
    date: "2026-12-04",
    video: "video/quiet-hours.mp4",
    poster: "video/quiet-hours.jpg",
    duration: 12.7,
    credit: {
      title: "A person reading a book, close up",
      source: "Mixkit",
      url: "https://mixkit.co/free-stock-video/a-person-reading-a-book-close-up-1724/",
      license: "Mixkit Stock Video Free License",
    },
    cover: "cover-4",
    glyph: "Aa",
    likes: 84,
    comments: [
      { name: "Hannah W.", text: "I would listen to an entire novel read like this. So calming but still tense.", date: "2026-12-05T21:30:00" },
      { name: "Omar S.", text: "The pause before “carrying the last letter” — perfect. That's how you narrate a mystery.", date: "2026-12-06T08:47:00" }
    ],
    content: `
      <p>Narration is a long-distance craft. You are not performing a moment; you are keeping someone company for hours. This sample comes from a fictional literary mystery called <em>The Quiet Hours</em>, and it is all about restraint.</p>

      <h2>The excerpt</h2>
      <blockquote>
        <p>“In the quiet hours before dawn, the city held its breath. Somewhere below, a single light moved through the streets, carrying the last letter anyone would ever send.”</p>
      </blockquote>

      <h2>Reading for the ear</h2>
      <p>When we read with our eyes we can skip back a line. Listeners cannot. So the narration has to do a little invisible work: signposting clauses, giving images room to land, and keeping the melody of the sentence clear even when the syntax is long.</p>
      <ul>
        <li>We read the passage aloud silently once just to find the “camera angle” — wide and calm, then slowly pushing in.</li>
        <li>The paragraph is two sentences, so the breath happens at the full stop, not inside the list.</li>
        <li>“Held its breath” gets a tiny deceleration, mirroring the meaning in the sound.</li>
      </ul>

      <h2>Room tone &amp; breath</h2>
      <p>Audiobook listeners notice editing before they notice anything else. We record 30 seconds of silent room tone at the top of every session so breaths and mouth clicks can be softened rather than deleted — the voice still sounds alive, never robotic.</p>
      <p>Our delivery for audiobooks is 24-bit WAV, dual mono, with files named and chaptered to ACX-style specs on request.</p>

      <h2>Genres we narrate</h2>
      <p>Mystery and literary fiction are home turf, but we also record memoir, self-help, sci-fi and non-fiction. If you are unsure whether your book is a fit, send the first chapter to the <a href="hire.html#brief">project form</a> and we will record a short sample before you commit.</p>

      <div class="callout">
        <p><strong>Authors:</strong> per-finished-hour rates are available for full-length audiobooks. Use the <a href="hire.html#rates">rate estimator</a> for a ballpark, then get in touch for a firm quote.</p>
      </div>
    `,
  },
  {
    slug: "last-train-home-audio-drama",
    title: "Last Train Home — Scene One",
    excerpt:
      "A tense two-hander from an original audio drama. Low, deliberate and dangerous — with the whole story hiding in the pauses.",
    category: "Audio Drama",
    type: "video",
    date: "2026-11-25",
    video: "video/last-train-home.mp4",
    poster: "video/last-train-home.jpg",
    duration: 16.0,
    credit: {
      title: "Train arriving to a subway station",
      source: "Mixkit",
      url: "https://mixkit.co/free-stock-video/train-arriving-to-a-subway-station-1622/",
      license: "Mixkit Stock Video Free License",
    },
    cover: "cover-5",
    glyph: "01",
    likes: 112,
    comments: [
      { name: "Chris D.", text: "The drop on “It never was.” I got actual goosebumps. More of this please!", date: "2026-11-26T23:11:00" },
      { name: "Nadia F.", text: "This is the exact vibe of a late-night thriller podcast. The pacing is immaculate.", date: "2026-11-27T12:50:00" }
    ],
    content: `
      <p>Audio drama is theatre with the lights off. There are no faces, no sets, no camera moves — only voice, timing and imagination. <em>Last Train Home</em> is an original thriller scene we wrote to stretch the darker end of our range.</p>

      <h2>The scene</h2>
      <p>Two strangers are alone on the final train of the night. One of them knows why the other came back. The script is a warning disguised as small talk, and the tension comes from how long the speaker is willing to wait before each line lands.</p>

      <h2>The read</h2>
      <blockquote>
        <p>“You shouldn’t have come back here. Now listen carefully, because I’m only going to say this once. The door behind you — it isn’t locked. It never was.”</p>
      </blockquote>

      <h2>Building tension in the voice</h2>
      <ul>
        <li><strong>Drop, don’t push.</strong> Fear reads as volume; menace reads as quiet. The whole piece sits just above a whisper.</li>
        <li><strong>Use the pause as a weapon.</strong> The longest silence comes right before “It never was.”</li>
        <li><strong>Keep the body still.</strong> Physically relaxing the shoulders lowers the larynx and adds a dark, close texture without any vocal fry.</li>
        <li><strong>Proximity effect on purpose.</strong> The mic was close enough to add weight to the low end while keeping the diction crystal clear.</li>
      </ul>

      <h2>The sound design</h2>
      <p>In the final mix we layered a low synth drone and a distant train rumble underneath, kept roughly 18 dB below the voice. Sound design should be a frame, not a competitor — if you notice it first, it is too loud.</p>

      <div class="callout">
        <p><strong>Making an audio drama?</strong> We love ensemble table reads and multi-character recordings. Send the scene and character notes through the <a href="hire.html#brief">brief form</a> and we will send sides the same week.</p>
      </div>

      <h2>What is next</h2>
      <p>Scene two introduces the conductor, who may or may not be part of the same conspiracy. We will post it here when it is mixed — and yes, listeners get to vote on the ending.</p>
    `,
  },
  {
    slug: "give-your-story-a-voice-brand-spec",
    title: "VOX — Give Your Story a Voice (Brand Spec)",
    excerpt:
      "A short, punchy signature spot written for this site. Clear, bold and unmistakable — the kind of read that makes a brand sound like itself.",
    category: "Commercial",
    type: "video",
    date: "2026-11-15",
    video: "video/give-your-story-a-voice.mp4",
    poster: "video/give-your-story-a-voice.jpg",
    duration: 12.9,
    credit: {
      title: "Man speaking into the microphone at record studio",
      source: "Mixkit",
      url: "https://mixkit.co/free-stock-video/man-speaking-into-the-microphone-at-record-studio-2955/",
      license: "Mixkit Stock Video Free License",
    },
    cover: "cover-2",
    glyph: "♪",
    likes: 73,
    comments: [
      { name: "Elena V.", text: "Short, punchy, memorable. This is how you do a brand signature.", date: "2026-11-16T09:30:00" },
      { name: "Tom H.", text: "“Give your story a voice” is such a clean tagline. Great delivery too.", date: "2026-11-17T14:15:00" }
    ],
    content: `
      <p>Every voice artist needs a handshake — a few seconds that tell you exactly what they sound like at their best. This is ours. We wrote it for the top of this site and recorded it as a one-take warm-up that turned into a keeper.</p>

      <h2>The script</h2>
      <blockquote>
        <p>“This is not just a new look. It’s a new way forward. Clear. Bold. Unmistakable. VOX — give your story a voice.”</p>
      </blockquote>

      <h2>Why three one-word sentences</h2>
      <p>Lists are rhythm machines. <em>Clear. Bold. Unmistakable.</em> Each word gets a full stop, and each full stop gets a heartbeat of silence. The pattern builds momentum, then releases into the brand name like an exhale.</p>

      <h2>Style notes</h2>
      <ul>
        <li><strong>Grounded, not shouty.</strong> The volume barely changes; only the energy does.</li>
        <li><strong>Bright vowels.</strong> Words like “new” and “voice” are shaped forward so they cut through music beds.</li>
        <li><strong>The 30% rule.</strong> Leave 30% of the energy in reserve. On microphone, that reads as confidence instead of effort.</li>
      </ul>

      <h2>Where this style fits</h2>
      <p>Tech launches, brand manifestos, fitness and lifestyle spots, app trailers, event openers — anywhere the message is about momentum and self-belief. It also pairs well with a soft electronic bed and minimal sound design.</p>

      <div class="callout">
        <p><strong>Use this read as a reference.</strong> In your <a href="hire.html#brief">project brief</a>, mention “VOX signature style” and we will match the pace and grounded energy.</p>
      </div>
    `,
  },
  {
    slug: "inside-the-booth-character-voice",
    title: "Inside the Booth: How We Build a Character Voice",
    excerpt:
      "Before the accent, before the pitch, before the silly warm-up — every character starts with three questions. A peek at our process, from first note to final mix.",
    category: "Updates",
    type: "update",
    date: "2026-11-06",
    video: null,
    poster: null,
    duration: 0,
    cover: "cover-6",
    glyph: "BTS",
    likes: 41,
    comments: [
      { name: "Jules A.", text: "The backstory questions are gold. I'm stealing this for my own D&D characters.", date: "2026-11-07T17:25:00" },
      { name: "Renee C.", text: "Would love a video of the warm-up routine!", date: "2026-11-08T11:10:00" }
    ],
    content: `
      <p>People often ask where the voices come from. The honest answer is that they rarely arrive fully formed. A character voice is built — like a set or a costume — from a few deliberate choices that all point in the same direction.</p>

      <h2>Step 1: Three questions</h2>
      <p>Before we make a single sound, we answer three questions about the character:</p>
      <ol>
        <li><strong>What do they want?</strong> A character who wants something speaks differently from one who is just reacting.</li>
        <li><strong>What are they hiding?</strong> Secrets shape rhythm. A guarded character edits themselves mid-sentence; an open one spills forward.</li>
        <li><strong>How do they move?</strong> Heavy footsteps, quick hands, a nervous bounce — posture changes the sound before the mouth does.</li>
      </ol>

      <h2>Step 2: Find the body first</h2>
      <p>Pitch is the last thing we think about. We start with placement: where does the sound vibrate? A scheming royal lives low in the chest. A nervous apprentice sits high behind the nose. A weary detective rests at the back of the throat with a little gravel. Once the placement is right, the pitch tends to settle itself.</p>

      <h2>Step 3: One accent at a time</h2>
      <p>When a character needs an accent, we pick one defining feature rather than performing a whole dialect. A softened <em>r</em> here, a clipped vowel there — enough to signal the place without turning into a caricature. Respect for the accent matters more than showing off range.</p>

      <h2>Step 4: Keep a character note</h2>
      <p>We keep a short note in the content file for every recurring character: placement, pace, pitch centre, a physical anchor, and one line of backstory. It takes thirty seconds to write and saves hours when a client comes back months later for pickups.</p>

      <div class="callout">
        <p><strong>Next up on the blog:</strong> our five-minute morning warm-up, and how we protect our voices during long recording weeks. Got a question you want answered? Leave it in the comments below — or on any demo post.</p>
      </div>

      <h2>Step 5: Record, listen, adjust</h2>
      <p>We record a rough pass, step away for five minutes, then listen back as a stranger would. Usually one thing jumps out: the pace is too even, or the smile is missing, or the accent slipped on a single word. One focused adjustment per take beats ten random ones.</p>
    `,
  },
  {
    slug: "squid-game-kdrama-trailer-read",
    title: "Squid Game — K-Drama Trailer Read",
    excerpt:
      "A children's game with a body count — read like a playground rhyme gone cold. Flat, polite and quietly terrifying, the way the show itself smiles before it strikes.",
    category: "K-Drama",
    series: "Squid Game",
    epLabel: "Official Trailer",
    epOrder: 0,
    type: "video",
    date: "2026-12-23",
    video: null,
    youtube: "oqxAJKy0ii4",
    poster: "video/kdrama-squid-game.jpg",
    duration: 138,
    credit: {
      label: "Official trailer",
      title: "Squid Game | Official Trailer | Netflix",
      source: "Netflix",
      url: "https://www.youtube.com/watch?v=oqxAJKy0ii4",
      license: "Embedded from YouTube",
    },
    cover: "cover-2",
    glyph: "SG",
    likes: 171,
    comments: [
      { name: "Min-Ji K.", text: "The politeness is what makes it scary. Nobody screams in this trailer and it somehow works even better.", date: "2026-12-23T09:12:00" },
      { name: "Carlos R.", text: "Hearing the title card read that flat gave me goosebumps. Masterclass in restraint.", date: "2026-12-23T14:40:00" },
      { name: "Priya S.", text: "Sent this to my brother who still hasn't watched it. He starts tonight, I can feel it.", date: "2026-12-23T19:05:00" }
    ],
    content: `
      <p>The cruelest part of <em>Squid Game</em> is how cheerful it looks. Pastel staircases, playground paint, a doll that sings — and underneath, a debt machine that never blinks. For this trailer study we wanted a voice that smiles the way the show smiles: polite, bright, and entirely without mercy.</p>
      <p>The clip above is the official trailer via Netflix, embedded from YouTube. The footage is real, not AI-generated; the short promo copy below is our own voice study built around its mood.</p>

      <h2>The promo script</h2>
      <blockquote>
        <p>“Red light. Green light. Win, and go home rich. Lose — and there is no next round. This winter, every game is the last game. Squid Game.”</p>
      </blockquote>

      <h2>Politeness as menace</h2>
      <p>Most survival-thriller reads go loud early. This one goes quiet. The opening rules are delivered like a kind teacher explaining a game at recess, and the horror arrives only when you notice the voice never changes.</p>
      <ul>
        <li><strong>Keep the rhyme flat.</strong> “Red light, green light” at nursery volume — the contrast does the damage.</li>
        <li><strong>Smile through the stakes.</strong> Bright vowels on “rich”, nothing on “lose”. The drop is the point.</li>
        <li><strong>Stop before the title.</strong> A beat of silence, then “Squid Game” said like a menu item. Deadpan always wins.</li>
      </ul>

      <h2>Brightness over blood</h2>
      <p>Trailers for this genre usually lead with sirens and shouting. This series does the opposite: it shows you a game show's smile and lets you count the exits yourself. A read that respects that structure — cheerful surface, empty underneath — lands harder than any growl.</p>

      <h2>Bringing this tone to your trailer</h2>
      <p>If your project hides danger inside a friendly format — a game show, a contest, a too-cheerful brand world — restrained menace is the register that sells it. Send the rough cut through the <a href="hire.html#brief">project brief</a> and tell us how friendly the danger looks.</p>

      <div class="callout">
        <p><strong>Cutting a thriller trailer?</strong> Mention “polite menace” in your brief and we’ll send a first take within two business days.</p>
      </div>
    `,
  },
  {
    slug: "all-of-us-are-dead-kdrama-trailer-read",
    title: "All of Us Are Dead — K-Drama Trailer Read",
    excerpt:
      "A high school, a virus, and minutes counting down — read like a heartbeat you're trying to keep steady. Urgent, human, and never shouted over the kids it's trying to protect.",
    category: "K-Drama",
    series: "All of Us Are Dead",
    epLabel: "Official Trailer",
    epOrder: 0,
    type: "video",
    date: "2026-12-22",
    video: null,
    youtube: "IN5TD4VRcSM",
    poster: "video/kdrama-all-of-us-are-dead.jpg",
    duration: 155,
    credit: {
      label: "Official trailer",
      title: "All of Us Are Dead | Official Trailer | Netflix",
      source: "Netflix",
      url: "https://www.youtube.com/watch?v=IN5TD4VRcSM",
      license: "Embedded from YouTube",
    },
    cover: "cover-3",
    glyph: "AU",
    likes: 149,
    comments: [
      { name: "Tomás H.", text: "You can hear the running without any shouting. That's really hard to do and they nailed it.", date: "2026-12-22T16:31:00" },
      { name: "Aiko N.", text: "The countdown read at the end is perfect. Calm voice, total emergency underneath.", date: "2026-12-22T20:14:00" },
      { name: "Ben O.", text: "Watched the trailer muted first, then with this read. Night and day. Great work.", date: "2026-12-23T07:52:00" }
    ],
    content: `
      <p>Zombie stories are loud by default. <em>All of Us Are Dead</em> is loud too — but underneath the alarms it is a story about teenagers looking after each other in a building that used to be safe. That is the register we chased: urgency with a pulse, panic that still remembers names.</p>
      <p>The clip above is the official trailer via Netflix, embedded from YouTube. The footage is real, not AI-generated; the promo copy below is our own voice study written for this page.</p>

      <h2>The promo script</h2>
      <blockquote>
        <p>“The bell rang like always. Then the screaming started. Sixty minutes to get out. One classroom to protect. All of Us Are Dead.”</p>
      </blockquote>

      <h2>Panic with a pulse</h2>
      <p>The mistake with this kind of read is performing the panic instead of carrying it. We kept the pace quick but the breathing audible — the sound of someone running while still thinking clearly enough to count the seconds out loud.</p>
      <ul>
        <li><strong>Count like a countdown.</strong> “Sixty minutes” clipped short, not explained.</li>
        <li><strong>Protect the classroom line.</strong> Slower, warmer — the one moment the voice chooses people over escape.</li>
        <li><strong>End on near-silence.</strong> The title lands tired, not triumphant. Everyone is still running.</li>
      </ul>

      <h2>Why restraint survives the noise</h2>
      <p>When the picture is already screaming, a shouting voiceover just adds mud. A steady voice cutting through chaos becomes the thing the audience holds onto — which is exactly the feeling a survival story wants to leave behind.</p>

      <h2>Bringing this tone to your project</h2>
      <p>Games, series and short films about young people in impossible situations need urgency that still protects the characters. Send your rough cut through the <a href="hire.html#brief">project brief</a> and tell us whose names we should never rush past.</p>

      <div class="callout">
        <p><strong>Cutting a survival trailer?</strong> Send the locked picture and we’ll time the read to your countdown, with a calmer alternate for the end card.</p>
      </div>
    `,
  },
  {
    slug: "extraordinary-attorney-woo-kdrama-voice-study",
    title: "Extraordinary Attorney Woo — K-Drama Voice Study",
    excerpt:
      "A brilliant lawyer who recites whale facts to calm her mind, in a courtroom that keeps underestimating her. Warm, precise and quietly fearless — a read that smiles and still wins the case.",
    category: "K-Drama",
    series: "Extraordinary Attorney Woo",
    epLabel: "Official Trailer",
    epOrder: 0,
    type: "video",
    date: "2026-12-21",
    video: null,
    youtube: "MxeXECe2t-c",
    poster: "video/kdrama-attorney-woo.jpg",
    duration: 70,
    credit: {
      label: "Official trailer",
      title: "Extraordinary Attorney Woo | Official Trailer | Netflix [ENG SUB]",
      source: "Netflix K-Content",
      url: "https://www.youtube.com/watch?v=MxeXECe2t-c",
      license: "Embedded from YouTube",
    },
    cover: "cover-4",
    glyph: "AW",
    likes: 138,
    comments: [
      { name: "Soo-yeon L.", text: "The smile in the voice never turns into a caricature. Exactly how this character should sound in English.", date: "2026-12-21T15:26:00" },
      { name: "Marcus D.", text: "“Every whale. Every word.” — chills. This is how you introduce someone extraordinary without overselling.", date: "2026-12-21T21:48:00" },
      { name: "Ingrid F.", text: "As a lawyer, I felt seen. Calm, methodical, devastating. Beautiful read.", date: "2026-12-22T10:03:00" }
    ],
    content: `
      <p>Some heroes announce themselves. Woo Young-woo simply walks into the courtroom, recites her whales, and quietly takes the case apart. For this voice study we wanted that exact register: precise, warm, completely unhurried — a mind that sounds like it is always three steps ahead and never raises its voice about it.</p>
      <p>The clip above is the official trailer via Netflix K-Content, embedded from YouTube. The footage is real, not AI-generated; the promo copy below is our own fictional voice study built around its mood.</p>

      <h2>The promo script</h2>
      <blockquote>
        <p>“She remembers every case. Every whale. Every word they hope she will miss. The courtroom has never heard a voice like this. Extraordinary Attorney Woo.”</p>
      </blockquote>

      <h2>Precision with warmth</h2>
      <p>The trap with a character like this is playing cute. We went the other way: clean articulation, gentle pace, and real weight on the facts. The warmth comes from the rhythm — unhurried, curious, entirely her own — not from any played emotion.</p>
      <ul>
        <li><strong>List the facts evenly.</strong> Case, whale, word — three beats, same calm temperature.</li>
        <li><strong>Smile without softening.</strong> Bright tone, firm consonants. Friendly is not the same as fragile.</li>
        <li><strong>Land the title like evidence.</strong> Flat, certain, entered into the record.</li>
      </ul>

      <h2>Strength that never performs strength</h2>
      <p>Legal and workplace dramas live or die on whether the lead sounds competent in the first thirty seconds. A read that trusts the character's intelligence — no swagger, no pleading — tells the audience exactly what kind of hero they are getting.</p>

      <h2>Bringing this tone to your series</h2>
      <p>Workplace dramas, courtroom stories and character-led launches all benefit from a voice that is warm and exact at the same time. Send your trailer or episode through the <a href="hire.html#brief">project brief</a> and tell us what your lead knows cold.</p>

      <div class="callout">
        <p><strong>Launching a character-led series?</strong> Mention “quietly fearless” in your brief and we’ll send a custom take within two business days.</p>
      </div>
    `,
  },
  {
    slug: "boys-over-flowers-sinhala-dubbed",
    title: "Boys Over Flowers (Sinhala Dubbed) — K-Drama Dub Study",
    excerpt:
      "The F4 arrive in Sinhala. A scholarship girl with nothing to lose, four heirs with everything, and a whole school holding its breath — dubbed voices carrying every bit of the original fire.",
    category: "K-Drama",
    series: "Boys Over Flowers",
    epLabel: "Episode 1 · Sinhala Dubbed",
    epOrder: 1,
    type: "video",
    date: "2026-12-20",
    video: null,
    youtube: "fwGNZQ4b3ck",
    poster: "video/kdrama-boys-over-flowers.jpg",
    duration: 954,
    credit: {
      label: "Sinhala Dubbed",
      title: "Boys Over Flowers episode 01 | sinhala dubbed",
      source: "Madu with cinema",
      url: "https://www.youtube.com/watch?v=fwGNZQ4b3ck",
      license: "Embedded from YouTube",
    },
    cover: "cover-6",
    glyph: "BF",
    likes: 146,
    comments: [
      { name: "Sanduni R.", text: "Jan-di ge voice eka Sinhalen ahalama scene eka thawath hithata danuna. Dub artists la meka harima laasata kala.", date: "2026-12-20T19:37:00" },
      { name: "Kasun T.", text: "F4 ge arrogance eka Sinhala voice walinuth wenasak na. Gu Jun-pyo ta me voice eka harima fit.", date: "2026-12-20T21:12:00" },
      { name: "Nethmi S.", text: "Grew up watching this dubbed on daytime TV. Hearing episode one again here brought the whole schoolyard back.", date: "2026-12-21T08:20:00" }
    ],
    content: `
      <p>Some series arrive in a country before the internet does. <em>Boys Over Flowers</em> reached Sri Lankan living rooms through Sinhala dubbing, and for a generation of viewers Jan-di's defiance and Gu Jun-pyo's temper live in Sinhala voices as much as in the original Korean. This study looks at how a dub carries that fire across languages.</p>
      <p>The clip above is episode one in Sinhala dubbed audio, embedded from YouTube via the Madu with cinema channel. The short promo copy below is our own voice study written for this page.</p>

      <h2>The promo script</h2>
      <blockquote>
        <p>“A school that bows to four names. A girl who refuses to bow at all. This is where the flowers start falling. Boys Over Flowers — Sinhala dubbed.”</p>
      </blockquote>

      <h2>Matching fire, not just words</h2>
      <p>Good dubbing is acting, not translation. The Sinhala performances keep the original scene's breath — Jan-di's corners-first defiance, the F4's polished certainty — while letting Sinhala rhythm do its own work underneath.</p>
      <ul>
        <li><strong>Keep the defiance forward.</strong> Jan-di's lines land on the first word, never trailing into apology.</li>
        <li><strong>Let arrogance stay smooth.</strong> Gu Jun-pyo never needs volume; the entitlement is in the calm.</li>
        <li><strong>Protect the schoolyard hush.</strong> Crowd scenes drop a level so the dubbed voices sit on top like they belong there.</li>
      </ul>

      <h2>Why dubs become the memory</h2>
      <p>For many viewers the dubbed voice is not a substitute — it is the version they grew up with, quoted at school the next morning. A dub that matches energy instead of copying tone becomes the definitive performance for that audience, sometimes for decades.</p>

      <h2>Bringing this care to your dub</h2>
      <p>Whether you are localising a series for a new market or re-voicing a classic for a new generation, the performance has to survive the language change intact. Send us the scene through the <a href="hire.html#brief">project brief</a> and tell us which moment must land no matter what.</p>

      <div class="callout">
        <p><strong>Planning a dubbed release?</strong> Mention “dub study” in your brief and we’ll send a scene-matched sample take within two business days.</p>
      </div>
    `,
  },
  {
    slug: "descendants-of-the-sun-sinhala-dubbed",
    title: "Descendants of the Sun (Sinhala Dubbed) — K-Drama Dub Study",
    excerpt:
      "A soldier and a doctor, in love and in danger, in Sinhala. Himanthara's dubbed voices keep the heartbeat under every order and every whispered goodbye.",
    category: "K-Drama",
    series: "Descendants of the Sun",
    epLabel: "Episode 1 Part 1 · Sinhala Dubbed",
    epOrder: 1,
    type: "video",
    date: "2026-12-19",
    video: null,
    youtube: "quHLFB_-Olg",
    poster: "video/kdrama-descendants-of-the-sun.jpg",
    duration: 301,
    credit: {
      label: "Sinhala Dubbed",
      title: "Himanthara (Descendants of the Sun) Episode-1 part-1 Sinhala dubbed",
      source: "Your Fantasy",
      url: "https://www.youtube.com/watch?v=quHLFB_-Olg",
      license: "Embedded from YouTube",
    },
    cover: "cover-5",
    glyph: "DS",
    likes: 133,
    comments: [
      { name: "Tharindu M.", text: "Himanthara kiyanne api laga nam godak loku name ekak. Dub eke orders tika ahala nam harima realistic.", date: "2026-12-19T18:44:00" },
      { name: "Dulmi P.", text: "The doctor's voice stays so gentle even in the emergency scenes. Dub acting at its best.", date: "2026-12-19T20:29:00" },
      { name: "Ruwan S.", text: "Part one goes by in minutes. The chemistry survives the language switch completely.", date: "2026-12-20T09:15:00" }
    ],
    content: `
      <p>In Sri Lanka this series lives under another name — <em>Himanthara</em> — and in Sinhala voices. A special-forces captain and a trauma surgeon keep missing each other by minutes and by miles, and the dubbed performances have to hold that tension in a language where urgency and tenderness sound different.</p>
      <p>The clip above is episode one, part one, in Sinhala dubbed audio, embedded from YouTube via the Your Fantasy channel. The promo copy below is our own voice study written for this page.</p>

      <h2>The promo script</h2>
      <blockquote>
        <p>“He takes orders. She saves lives. Neither of them has time for goodbye. Himanthara — Descendants of the Sun, in Sinhala.”</p>
      </blockquote>

      <h2>Orders and heartbeats</h2>
      <p>Dubbing this pair means two registers in one scene: clipped military brevity and a doctor's steady calm. The Sinhala voices keep both intact, switching temperature in a single breath when the emergency changes.</p>
      <ul>
        <li><strong>Shorten the orders.</strong> Captain Yoo's commands land in fragments — no politeness padding.</li>
        <li><strong>Warm the medicine.</strong> Dr. Kang's lines stay close and human even at full speed.</li>
        <li><strong>Let the silence argue.</strong> The pauses between them carry the romance; the dub leaves them alone.</li>
      </ul>

      <h2>When a dub becomes the household name</h2>
      <p>When a dubbed title replaces the original in everyday speech — everyone says <em>Himanthara</em>, not the Korean name — the voices have become the characters for that audience. That is the standard a localisation has to hit: not understood, but owned.</p>

      <h2>Bringing this balance to your dub</h2>
      <p>Action-romance, medical and workplace series all need casts that can switch registers without losing the thread. Send a scene through the <a href="hire.html#brief">project brief</a> and tell us where the temperature has to change.</p>

      <div class="callout">
        <p><strong>Dubbing a two-hander?</strong> Mention “orders and heartbeats” in your brief and we’ll reply with matched samples for both leads.</p>
      </div>
    `,
  },
  {
    slug: "crash-landing-on-you-sinhala-dubbed",
    title: "Crash Landing on You (Sinhala Dubbed) — K-Drama Dub Study",
    excerpt:
      "A paraglider, a border, and a love story that should never have happened — now in Sinhala voices. Soft, windblown and fate-heavy, dubbed without losing the hush.",
    category: "K-Drama",
    series: "Crash Landing on You",
    epLabel: "Sinhala Dubbed Clip",
    epOrder: 1,
    type: "video",
    date: "2026-12-18",
    video: null,
    youtube: "oQ5EbZ1xCfM",
    poster: "video/kdrama-crash-landing-sinhala.jpg",
    duration: 246,
    credit: {
      label: "Sinhala Dubbed",
      title: "Crash Landing On You | Sinhala Dubbed",
      source: "Rasadari",
      url: "https://www.youtube.com/watch?v=oQ5EbZ1xCfM",
      license: "Embedded from YouTube",
    },
    cover: "cover-1",
    glyph: "CL",
    likes: 127,
    comments: [
      { name: "Chamari D.", text: "Border eken eha meha yaddi ena hada wenuwa Sinhala walin ahaddi thawath loku wenawa. Harima laasai dub eka.", date: "2026-12-18T17:58:00" },
      { name: "Sasindu K.", text: "Captain Ri ge calm voice eka Sinhalenuth e wagema steady. Dub team eka supiri weda karala thiyenne.", date: "2026-12-18T20:41:00" },
      { name: "Hiruni V.", text: "Watched the original twice, but this dubbed cut is the one I keep sending to friends. The hush survives.", date: "2026-12-19T11:27:00" }
    ],
    content: `
      <p>A love story built on a line in the sky — one wrong landing and two lives are on opposite sides of a border. <em>Crash Landing on You</em> in Sinhala is a quieter kind of dubbing challenge: the romance lives in restraint, and restraint is the first thing a careless dub tramples.</p>
      <p>The clip above is the Sinhala dubbed version via the Rasadari channel on YouTube. The promo copy below is our own voice study written for this page.</p>

      <h2>The promo script</h2>
      <blockquote>
        <p>“One wrong wind. One line in the sky. Two lives that were never supposed to meet. Crash Landing on You — in Sinhala.”</p>
      </blockquote>

      <h2>Keeping the hush intact</h2>
      <p>The original performances trust pauses. A good dub has to trust them twice as much, because every translated line wants to fill the silence the scene was built around. These voices leave the wind room.</p>
      <ul>
        <li><strong>Stay windblown, not theatrical.</strong> Outdoor scenes keep the breath in the voice.</li>
        <li><strong>Soften the border.</strong> The North Korean village warmth sits in small, ordinary lines said kindly.</li>
        <li><strong>Whisper the farewells.</strong> The hardest lines get quieter, never bigger.</li>
      </ul>

      <h2>Fate, dubbed gently</h2>
      <p>Cross-border romance is a genre of almosts — almost caught, almost confessed, almost home. Dubbed voices that honour the almosts keep the audience leaning in, in any language.</p>

      <h2>Bringing this delicacy to your dub</h2>
      <p>Romance and melodrama localisation lives or dies on restraint. Send us a scene through the <a href="hire.html#brief">project brief</a> and tell us which pause we must not fill.</p>

      <div class="callout">
        <p><strong>Dubbing a romance?</strong> Mention “keep the hush” in your brief and we’ll send a scene study within two business days.</p>
      </div>
    `,
  },
];
