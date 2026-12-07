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

async function translateSmartMarathi(env, quote, author) {
  // Use Cloudflare Workers AI (Free Tier: 10,000 neurons/day) for natural, poetic Marathi
  if (env.AI) {
    try {
      const response = await env.AI.run("@cf/google/gemma-4-26b-a4b-it", {
        messages: [
          {
            role: "system",
            content:
              "You are an expert Marathi translator and writer. Translate the given English inspirational quote and author name into natural, impactful, poetic Marathi (सुविचार शैली) that captures the true meaning—never do a robotic word-for-word translation. Return ONLY valid JSON with two keys: \"quote\" and \"author\". No markdown, no extra text.",
          },
          {
            role: "user",
            content: `Quote: "${quote}"\nAuthor: "${author}"`,
          },
        ],
        temperature: 0.4,
      });

      const raw = (response.response || "").replace(/```json|```/g, "").trim();
      const parsed = JSON.parse(raw);
      if (parsed.quote && parsed.author) {
        return { quote: parsed.quote.trim(), author: parsed.author.trim() };
      }
    } catch (e) {
      // Fall through to backup translator if AI fails
    }
  }

  // Backup fallback
  const translateChunk = async (text) => {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=mr&dt=t&q=${encodeURIComponent(
      text
    )}`;
    const res = await fetch(url);
    const data = await res.json();
    return data[0].map((c) => c[0]).join("");
  };

  const [mrQuote, mrAuthor] = await Promise.all([
    translateChunk(quote),
    translateChunk(author),
  ]);
  return { quote: mrQuote, author: mrAuthor };
}

async function sendDailyBilingualQuote(env) {
  // Fetch a fresh batch of 50 quotes and pick a random one so every run is unique
  const quoteRes = await fetch("https://zenquotes.io/api/quotes", {
    headers: { "User-Agent": "Mozilla/5.0" },
    cf: { cacheTtl: 0 },
  });

  if (!quoteRes.ok) {
    return `Failed to fetch quote: ${quoteRes.status}`;
  }

  const quotesList = await quoteRes.json();
  const picked = quotesList[Math.floor(Math.random() * quotesList.length)];
  const englishQuote = picked.q;
  const englishAuthor = picked.a;

  // Smart context-aware Marathi translation
  const marathi = await translateSmartMarathi(env, englishQuote, englishAuthor);

  const todayIST = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());

  const payload = {
    username: "Daily Wisdom (EN + मराठी)",
    embeds: [
      {
        title: `🌅 आजचा सुविचार | Daily Quote`,
        description: `📅 **${todayIST}**`,
        color: 15844367,
        fields: [
          {
            name: "🇬🇧 English",
            value: `*"${englishQuote}"*\n— **${englishAuthor}**`,
            inline: false,
          },
          {
            name: "🇮🇳 मराठी",
            value: `*"${marathi.quote}"*\n— **${marathi.author}**`,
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
    ? `Sent smart quote!\nEN: "${englishQuote}" — ${englishAuthor}\nMR: "${marathi.quote}" — ${marathi.author}`
    : `Discord error: ${discordRes.status}`;
}
