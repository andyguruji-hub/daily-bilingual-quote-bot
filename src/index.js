export default {
  // Runs every day at 23:30 UTC = 5:00 AM IST
  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendDailyBilingualQuote(env));
  },

  // Visit your Worker URL with ?test=1 to test immediately in Discord
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.searchParams.get("test") === "1") {
      const res = await sendDailyBilingualQuote(env);
      return new Response(res, { status: 200 });
    }
    return new Response("Daily English + Marathi Quote Bot active. Add ?test=1 to test.", {
      status: 200,
    });
  },
};

async function translateToMarathi(text) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=mr&dt=t&q=${encodeURIComponent(
    text
  )}`;

  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });

  if (!res.ok) {
    throw new Error(`Translation failed: ${res.status}`);
  }

  const data = await res.json();
  // Join translated sentence chunks returned by Google Translate
  return data[0].map((chunk) => chunk[0]).join("");
}

async function sendDailyBilingualQuote(env) {
  // 1. Fetch a fresh random quote from ZenQuotes (no API key required)
  const quoteRes = await fetch("https://zenquotes.io/api/random", {
    headers: { "User-Agent": "Mozilla/5.0" },
    cf: { cacheTtl: 0 }, // Ensure a fresh quote every run
  });

  if (!quoteRes.ok) {
    return `Failed to fetch quote: ${quoteRes.status}`;
  }

  const quoteData = await quoteRes.json();
  const englishQuote = quoteData[0].q;
  const englishAuthor = quoteData[0].a;

  // 2. Translate both the quote and the author name into Marathi
  let marathiQuote;
  let marathiAuthor;
  try {
    [marathiQuote, marathiAuthor] = await Promise.all([
      translateToMarathi(englishQuote),
      translateToMarathi(englishAuthor),
    ]);
  } catch (err) {
    return err.message;
  }

  // Format today's date in IST
  const todayIST = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());

  // 3. Send formatted Discord Embed card
  const payload = {
    username: "Daily Wisdom (EN + मराठी)",
    embeds: [
      {
        title: `🌅 आजचा सुविचार | Daily Quote`,
        description: `📅 **${todayIST}**`,
        color: 15844367, // Gold sidebar
        fields: [
          {
            name: "🇬🇧 English",
            value: `*"${englishQuote}"*\n— **${englishAuthor}**`,
            inline: false,
          },
          {
            name: "🇮🇳 मराठी (Marathi)",
            value: `*"${marathiQuote}"*\n— **${marathiAuthor}**`,
            inline: false,
          },
        ],
        footer: { text: "Daily 5:00 AM IST • English & Marathi" },
        timestamp: new Date().toISOString(),
      },
    ],
  };

  const discordRes = await fetch(env.DISCORD_WEBHOOK_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  return discordRes.ok
    ? `Sent quote to Discord!\nEN: "${englishQuote}"\nMR: "${marathiQuote}"`
    : `Discord error: ${discordRes.status}`;
}
