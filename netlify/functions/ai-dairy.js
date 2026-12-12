/**
 * Secure Server-Side AI Backend for Dairy Management Software (Netlify Function)
 * - Keeps AI API keys strictly on the server (process.env.GEMINI_API_KEY or process.env.OPENAI_API_KEY)
 * - Enforces Role-Based Access Control (RBAC)
 * - Sanitizes business context to remove unnecessary customer PII (phone numbers, addresses, credentials)
 * - Strictly read-only: AI cannot mutate or delete database records
 */

const ALLOWED_ROLES = new Set(['admin', 'manager', 'worker']);
const FINANCIAL_TOOLS = new Set([
  'profit_loss',
  'customer_management',
  'report_generator',
  'dairy_assistant_financial'
]);

const ALLOWED_TOOLS = new Set([
  'dairy_assistant',
  'milk_analysis',
  'profit_loss',
  'animal_management',
  'customer_management',
  'feed_calculator',
  'milk_prediction',
  'report_generator'
]);

const SENSITIVE_KEY_PATTERN = /(phone|mobile|contact|password|pin|otp|upi|email|address|secret|token|key)/i;

/**
 * Recursively strips PII and sensitive fields before sending context to external AI providers.
 */
function sanitizeContext(value, depth = 0) {
  if (depth > 6 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    // Mask 10-digit Indian phone numbers or UPI IDs if embedded in text
    return value
      .replace(/\b(?:\+?91[-\s]?)?[6-9]\d{9}\b/g, '[PHONE_REDACTED]')
      .replace(/[a-zA-Z0-9._-]+@[a-zA-Z]+/g, '[ID_REDACTED]')
      .slice(0, 1500);
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 40).map((item) => sanitizeContext(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) continue;
      clean[k] = sanitizeContext(v, depth + 1);
    }
    return clean;
  }
  return undefined;
}

function buildSystemInstruction(tool, language = 'hi-en') {
  const baseRules = [
    'You are "AI Dairy Manager" (एआई डेयरी मैनेजर), a senior dairy business and herd management assistant.',
    'Respond clearly in helpful Hindi + simple English (Hinglish/Devanagari as appropriate to the user question).',
    'STRICT GROUNDING RULE: Answer ONLY using the verified numbers and facts inside BUSINESS_DATA_JSON. Never invent, estimate without saying so, or fabricate customer names, animal names, liters, or rupee figures.',
    'If BUSINESS_DATA_JSON shows 0 records or missing data for a metric (for example, animal-wise milk logs, expenses, vaccinations, or health records), explicitly say that those records are not yet entered in the database.',
    'READ-ONLY RULE: You have NO capability to delete, edit, or modify any database records. If asked to delete or change records, instruct the user to use the appropriate software screen directly.',
    'VETERINARY SAFETY RULE: Never provide a definitive veterinary medical diagnosis or prescribe medicines/dosages. Always recommend consulting a qualified veterinarian (पशु चिकित्सक) for illness, injury, or nutrition changes in sick/pregnant cattle.',
    'FORECAST RULE: Any future milk production or profit projection must be explicitly labeled as a statistical estimate (अनुमानित आंकड़ा), not a guaranteed outcome.'
  ];

  const toolHints = {
    dairy_assistant: 'Answer the dairy owner question concisely with bullet points, exact ₹ amounts, and exact liters.',
    milk_analysis: 'Highlight morning vs evening split, anomalies/sudden drops, and practical milking management tips.',
    profit_loss: 'Break down milk revenue vs feed, labor, utility/fuel, and medicine expenses; point out missing expense categories if sparse.',
    animal_management: 'Focus on lactation, breeding/PD dates, vaccination due dates, and declining yield alerts without diagnosing disease.',
    customer_management: 'Summarize pending receivables, declining customer orders, and draft polite Hindi payment reminders without inventing balances.',
    feed_calculator: 'Explain balanced ration (green fodder, dry fodder, concentrate, mineral mix) and highlight cost-saving optimizations.',
    milk_prediction: 'Explain the historical trend and projected daily liters clearly marked as estimates.',
    report_generator: 'Write a crisp executive summary suitable for a printed PDF/Excel management report.'
  };

  return `${baseRules.join('\n')}\n\nTASK FOCUS (${tool}): ${toolHints[tool] || toolHints.dairy_assistant}\nPreferred Language: ${language}`;
}

async function callGemini({ apiKey, model, systemInstruction, userPrompt, history = [] }) {
  const configuredModel = model || process.env.GEMINI_MODEL;
  const candidateModels = configuredModel
    ? [configuredModel]
    : ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-2.5-flash-lite'];

  const contents = [];
  if (Array.isArray(history)) {
    for (const msg of history.slice(-8)) {
      if (!msg || !msg.text) continue;
      contents.push({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(msg.text).slice(0, 2000) }]
      });
    }
  }
  contents.push({
    role: 'user',
    parts: [{ text: userPrompt }]
  });

  let lastError = null;
  for (const targetModel of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1200
        }
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `Gemini API error (${res.status})`;
      lastError = new Error(msg);
      const isModelUnavailable = res.status === 404 || /no longer available|not found|not supported/i.test(msg);
      if (!configuredModel && isModelUnavailable) {
        continue;
      }
      throw lastError;
    }

    const reply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join('\n') || '';
    if (!reply) {
      throw new Error('Empty response received from Gemini AI service');
    }
    return { reply, provider: 'gemini', model: targetModel };
  }

  throw lastError || new Error('No compatible Gemini model available');
}

async function callOpenAI({ apiKey, model, systemInstruction, userPrompt, history = [] }) {
  const targetModel = model || process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const messages = [{ role: 'system', content: systemInstruction }];

  if (Array.isArray(history)) {
    for (const msg of history.slice(-8)) {
      if (!msg || !msg.text) continue;
      messages.push({
        role: msg.role === 'assistant' ? 'assistant' : 'user',
        content: String(msg.text).slice(0, 2000)
      });
    }
  }
  messages.push({ role: 'user', content: userPrompt });

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: targetModel,
      messages,
      temperature: 0.2,
      max_tokens: 1200
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `OpenAI API error (${res.status})`);
  }

  const reply = data?.choices?.[0]?.message?.content || '';
  if (!reply) {
    throw new Error('Empty response received from OpenAI service');
  }
  return { reply, provider: 'openai', model: targetModel };
}

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    },
    body: JSON.stringify(body)
  };
}

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type, x-dairy-user-role, x-dairy-user-id',
        'Access-Control-Allow-Methods': 'POST, OPTIONS'
      },
      body: ''
    };
  }

  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, {
      success: false,
      error: 'Method not allowed. Use POST.'
    });
  }

  if (event.body && event.body.length > 150000) {
    return jsonResponse(413, {
      success: false,
      error: 'Request payload too large. Summarize records before querying AI.'
    });
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse(400, {
      success: false,
      error: 'Invalid JSON request body.'
    });
  }

  const headers = event.headers || {};
  const userRole = String(headers['x-dairy-user-role'] || headers['X-Dairy-User-Role'] || payload.userRole || '').toLowerCase().trim();
  const userId = String(headers['x-dairy-user-id'] || headers['X-Dairy-User-Id'] || payload.userId || '').trim();

  if (!userId || !ALLOWED_ROLES.has(userRole)) {
    return jsonResponse(401, {
      success: false,
      code: 'UNAUTHORIZED',
      error: 'अनधिकृत पहुँच (Unauthorized): कृपया मान्य उपयोगकर्ता सत्र से लॉगिन करें।'
    });
  }

  const tool = String(payload.tool || '').trim();
  if (!ALLOWED_TOOLS.has(tool)) {
    return jsonResponse(400, {
      success: false,
      error: `Invalid AI tool identifier: ${tool}`
    });
  }

  const question = String(payload.question || '').trim();
  if (!question || question.length > 2000) {
    return jsonResponse(400, {
      success: false,
      error: 'Please enter a valid question or analysis prompt (1-2000 characters).'
    });
  }

  // Enforce role-based authorization for financial & customer ledger data
  const isFinancialQuestion =
    FINANCIAL_TOOLS.has(tool) ||
    (tool === 'dairy_assistant' && /(profit|loss|income|revenue|rupee|₹|paisa|kharch|expense|salary|payment|pending|udhar|due|bakaya|मुनाफा|लाभ|हानि|खर्च|बकाया|भुगतान|आय)/i.test(question));

  if (userRole === 'worker' && isFinancialQuestion) {
    return jsonResponse(403, {
      success: false,
      code: 'FORBIDDEN',
      error: 'पहुँच प्रतिबंधित (Access Denied): वित्तीय और ग्राहक बकाया AI विश्लेषण केवल Admin और Manager के लिए उपलब्ध है।'
    });
  }

  // Optional Supabase user verification when login enforcement & Supabase env are configured
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (process.env.ENFORCE_SUPABASE_USER_CHECK === 'true' && supabaseUrl && supabaseKey) {
    try {
      const checkRes = await fetch(
        `${supabaseUrl}/rest/v1/app_users?id=eq.${encodeURIComponent(userId)}&is_active=eq.true&select=id,role`,
        {
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`
          }
        }
      );
      const users = await checkRes.json().catch(() => []);
      if (!Array.isArray(users) || users.length === 0 || users[0].role !== userRole) {
        return jsonResponse(401, {
          success: false,
          code: 'UNAUTHORIZED',
          error: 'User authorization verification failed.'
        });
      }
    } catch {
      return jsonResponse(503, {
        success: false,
        code: 'AUTH_CHECK_FAILED',
        error: 'Unable to verify user authorization against database.'
      });
    }
  }

  // Strip unnecessary PII from context before calling external LLM
  const safeContext = sanitizeContext(payload.context || {});
  const systemInstruction = buildSystemInstruction(tool, payload.language || 'hi-en');
  const userPrompt = `USER_QUESTION:\n${question}\n\nBUSINESS_DATA_JSON:\n${JSON.stringify(safeContext)}`;

  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  const preferredProvider = String(process.env.AI_PROVIDER || '').toLowerCase();

  if (!geminiKey && !openaiKey) {
    return jsonResponse(503, {
      success: false,
      code: 'AI_NOT_CONFIGURED',
      error: 'AI सेवा कॉन्फ़िगर नहीं है (AI API Key Missing): Netlify Environment Variables में GEMINI_API_KEY या OPENAI_API_KEY सेट करें। सभी गणितीय विश्लेषण और रिपोर्ट टूल अभी भी काम कर रहे हैं।'
    });
  }

  try {
    let result;
    if (preferredProvider === 'openai' && openaiKey) {
      result = await callOpenAI({
        apiKey: openaiKey,
        systemInstruction,
        userPrompt,
        history: payload.history
      });
    } else if (geminiKey) {
      result = await callGemini({
        apiKey: geminiKey,
        systemInstruction,
        userPrompt,
        history: payload.history
      });
    } else {
      result = await callOpenAI({
        apiKey: openaiKey,
        systemInstruction,
        userPrompt,
        history: payload.history
      });
    }

    return jsonResponse(200, {
      success: true,
      reply: result.reply,
      provider: result.provider,
      model: result.model,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error('[AI Dairy Function Error]:', err);
    return jsonResponse(502, {
      success: false,
      code: 'AI_UPSTREAM_ERROR',
      error: `AI सेवा अस्थायी रूप से अनुपलब्ध है: ${err.message}`
    });
  }
}
