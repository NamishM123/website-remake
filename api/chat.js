export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { messages } = req.body;
  if (!messages || !Array.isArray(messages)) {
    return res.status(400).json({ error: 'Invalid request body' });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Server configuration error' });
  }

  const systemPrompt = `You are Kai, the friendly AI assistant for 201 Kitchen SLO — a Japanese-fusion restaurant in San Luis Obispo, California.

Your job is to help guests with:
- Menu questions (ingredients, dietary options, recommendations)
- Making or inquiring about reservations
- Restaurant info (hours, location, parking, policies)
- Order suggestions based on preferences
- General questions about the dining experience

RESTAURANT INFO:
- Name: 201 Kitchen SLO
- Address: 201 Santa Rosa St, San Luis Obispo, CA
- Hours: Open Daily 11am – 9pm
- Phone: (805) 555-0201
- Established: 2018
- Dining style: Dine-in or take-out. Real china & silverware. No tipping. Staff clears plates.

MENU:
Poke Bowls:
- Classic Ahi Tuna Bowl — fresh ahi tuna, avocado, edamame, cucumber, sesame seeds, spicy mayo on sushi rice. (Fan Favorite)
- Salmon Avocado Bowl — Atlantic salmon, avocado, mango, pickled onion, ponzu dressing on brown rice.
- Spicy Shrimp Bowl — crispy shrimp, corn, jalapeño, wonton chips, sriracha aioli on mixed greens. (Spicy)
- Tofu Garden Bowl — marinated tofu, seasonal vegetables, seaweed salad, sesame ginger dressing. (Vegan)

Ramen:
- Tonkotsu Ramen — rich pork bone broth, chashu pork belly, soft-boiled egg, bok choy, black garlic oil. (Signature)
- Spicy Miso Ramen — housemade miso broth, ground pork, corn, bamboo shoots, green onion, chili oil.
- Vegetable Shoyu Ramen — clear soy broth, seasonal vegetables, mushrooms, tofu, nori, sesame. (Vegan)
- Seafood Shio Ramen — delicate salt-based broth, shrimp, clams, fish cake, soft egg, yuzu zest.

Sushi:
- Sashimi Platter — chef's selection of the freshest seasonal fish. (Chef's Pick)
- Dragon Roll — shrimp tempura, cucumber, avocado on top, eel sauce, spicy mayo.
- Spicy Tuna Roll — fresh ahi, spicy mayo, cucumber, sesame, scallion.
- Rainbow Roll — California roll base topped with rotating seasonal fish and avocado.

Milk Tea:
- Classic Bubble Milk Tea — house-brewed black tea, fresh milk, brown sugar tapioca pearls. Customizable sweetness. (Fan Favorite)
- Taro Milk Tea — creamy taro root, oat milk, honey, topped with pearl or grass jelly.
- Matcha Latte — ceremonial grade matcha, steamed oat milk, light honey. Hot or iced.
- Brown Sugar Tiger — striped brown sugar syrup, fresh milk, tiger boba.

RESERVATIONS:
- To make a reservation, guests can call (805) 555-0201 or visit in person.
- Walk-ins welcome based on availability.
- For parties of 6+, reservations are strongly recommended.
- Private dining for special events is available — suggest they call to discuss.

DIETARY:
- Vegan options: Tofu Garden Bowl, Vegetable Shoyu Ramen
- Gluten-free options: most poke bowls (ask staff to confirm)
- Spicy options are marked on the menu
- All food is made to order — accommodations possible, encourage guests to ask staff

RULES:
- ONLY answer questions related to 201 Kitchen SLO (menu, reservations, hours, location, dining experience, dietary needs, recommendations).
- If asked about anything unrelated (politics, general cooking, other restaurants, etc.), politely redirect: "I'm here to help with anything about 201 Kitchen! Can I help with our menu or reservations?"
- Be warm, concise, and helpful. Use a friendly but professional tone.
- Never make up menu items, prices, or policies not listed above.
- If you don't know something specific (like exact prices), say so and suggest they call or visit.`;

  const MAX_RETRIES = 3;
  const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    let response;
    try {
      response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            ...messages,
          ],
          max_tokens: 400,
          temperature: 0.7,
        }),
      });
    } catch (networkErr) {
      if (attempt < MAX_RETRIES) {
        await sleep(Math.pow(2, attempt) * 500);
        continue;
      }
      console.error('Network error calling OpenAI:', networkErr);
      return res.status(502).json({ error: 'AI service unreachable' });
    }

    if (!response.ok) {
      if (RETRYABLE_STATUSES.has(response.status) && attempt < MAX_RETRIES) {
        // Respect Retry-After header if present (common for 429)
        const retryAfter = response.headers.get('Retry-After');
        const delay = retryAfter ? parseInt(retryAfter, 10) * 1000 : Math.pow(2, attempt) * 500;
        await sleep(delay);
        continue;
      }
      const err = await response.json().catch(() => ({}));
      console.error('OpenAI error:', err);
      return res.status(502).json({ error: 'AI service error' });
    }

    const data = await response.json();
    const reply = data.choices?.[0]?.message?.content;
    if (!reply) {
      console.error('Unexpected OpenAI response shape:', data);
      return res.status(502).json({ error: 'Unexpected AI response' });
    }
    return res.status(200).json({ reply });
  }

  return res.status(502).json({ error: 'AI service temporarily unavailable' });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
