/**
 * Frontend client for the secure server-side Netlify AI endpoint (/.netlify/functions/ai-dairy).
 * Never stores or sends any AI API key in the browser.
 */

const AI_ENDPOINT = '/.netlify/functions/ai-dairy';

export async function queryDairyAI({
  tool,
  question,
  context = {},
  history = [],
  language = 'hi-en',
  currentUser
}) {
  if (!currentUser || !currentUser.id || !currentUser.role) {
    return {
      success: false,
      code: 'UNAUTHORIZED',
      error: 'कृपया पहले लॉगिन करें (User session not found).'
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(AI_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-dairy-user-role': String(currentUser.role).toLowerCase(),
        'x-dairy-user-id': String(currentUser.id)
      },
      body: JSON.stringify({
        tool,
        question,
        context,
        history,
        language,
        userRole: String(currentUser.role).toLowerCase(),
        userId: String(currentUser.id)
      }),
      signal: controller.signal
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        success: false,
        code: 'BACKEND_UNAVAILABLE',
        error: 'AI सर्वर एंडपॉइंट उपलब्ध नहीं है (Netlify Functions / local dev server की जांच करें)। डेटा-आधारित विश्लेषण नीचे उपलब्ध है।'
      };
    }

    const data = await response.json();
    if (!response.ok || !data.success) {
      return {
        success: false,
        code: data.code || `HTTP_${response.status}`,
        error: data.error || `AI सेवा त्रुटि (${response.status})`
      };
    }

    return {
      success: true,
      reply: data.reply,
      provider: data.provider,
      model: data.model,
      timestamp: data.timestamp
    };
  } catch (err) {
    if (err.name === 'AbortError') {
      return {
        success: false,
        code: 'TIMEOUT',
        error: 'AI अनुरोध समय समाप्त हो गया (Request timed out). कृपया पुनः प्रयास करें।'
      };
    }
    return {
      success: false,
      code: 'NETWORK_ERROR',
      error: `नेटवर्क त्रुटि: ${err.message || 'AI सर्वर से संपर्क नहीं हो सका'}`
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
