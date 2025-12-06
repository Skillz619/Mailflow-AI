import { CONFIG } from '../config';

async function callGeminiAPI(prompt, maxTokens = 1024) {
  const apiKey = CONFIG.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('Gemini API key is missing');
  }
  
  // Use gemini-2.0-flash - confirmed working from your usage stats
  const model = 'gemini-2.0-flash';
  
  console.log('Calling Gemini API with model:', model);
  
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: maxTokens
          }
        })
      }
    );
    
    const data = await response.json();
    console.log('Gemini response:', data);
    
    if (data.error) {
      throw new Error(data.error.message || 'Gemini API error');
    }
    
    if (data.candidates?.[0]?.content?.parts?.[0]?.text) {
      return data.candidates[0].content.parts[0].text;
    }
    
    throw new Error('No response from Gemini');
    
  } catch (error) {
    console.error('Gemini API error:', error);
    throw error;
  }
}

function normalizeAIHtml(text) {
  if (!text) return '';

  let html = text.trim();

  // Strip ```html ... ``` or ``` ... ``` fences if the model added them
  if (html.startsWith('```')) {
    const firstNewline = html.indexOf('\n');
    if (firstNewline !== -1) {
      // Drop the opening fence line
      html = html.slice(firstNewline + 1);
    }
    if (html.endsWith('```')) {
      html = html.slice(0, -3);
    }
    html = html.trim();
  }

  // If there are no block HTML tags, wrap plain text into paragraphs
  if (!/<(p|ul|ol|div|h1|h2|h3)\b/i.test(html)) {
    const lines = html.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    html = lines.map((line) => `<p>${line}</p>`).join('');
  }

  return html;
}

export async function generateEmailWithAI(userPrompt) {
  const prompt = `Write a professional email based on this request: "${userPrompt}"

Requirements:
- Write only the email body
- Start with a greeting like "Hi" or "Dear"
- Be professional but friendly
- End with "Best regards" and "[Your Name]"

Write the email now:`;

  return callGeminiAPI(prompt, 1024);
}

export async function generateSubjectWithAI(userPrompt) {
  const prompt = `Write a short email subject line (max 8 words) for: "${userPrompt}". Only output the subject, nothing else.`;

  const subject = await callGeminiAPI(prompt, 30);
  return subject.replace(/^["']|["']$/g, '').replace(/^Subject:\s*/i, '').trim();
}

export async function queryEmailsWithAI(query, emails) {
  // Limit to first 50 emails for better performance and context
  const emailContext = emails.slice(0, 50).map((e) => ({
    from: e.from,
    subject: e.subject,
    date: new Date(e.date).toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    }),
    categories: e.categories || [],
    priority: e.priority || 'low',
    preview: e.snippet || '',
  }));

  // Build prompt based on whether we have emails or not
  let prompt;
  
  if (emails.length === 0) {
    prompt = `
You are an email analysis assistant inside an email client.

The user searched for: "${query}".

No emails were found matching this exact query in their inbox.

Your task:
- Write a helpful paragraph (<p>) explaining that no emails match this search.
- Provide suggestions (<ul><li>) for how the user could refine their search:
  * Try different keywords
  * Check spelling
  * Search in different folders (sent, drafts, etc.)
  * Use date-based searches (e.g., "emails from december")
  * Try broader or more specific terms
- Be friendly and helpful.

Output requirements:
- Respond with raw HTML only (no markdown, no triple backticks).
- Use <p> for the explanation and <ul><li> for the suggestions.
- Keep it concise but informative.
`;
  } else {
    prompt = `
You are an email analysis assistant inside an email client.

The user searched for: "${query}".

Here is a JSON array with ${emails.length} matching email${emails.length === 1 ? '' : 's'} (showing first ${emailContext.length}):
${JSON.stringify(emailContext, null, 2)}

Using ONLY these emails (subjects + preview snippets + dates):
- Write a short paragraph (<p>) summarizing what these emails are about overall.
- Then output 3–5 bullet points (<ul><li>) highlighting key patterns:
  * Topics and themes
  * Important senders
  * Dates (if relevant to the query)
  * Urgency indicators
  * Any important information from the previews
- If the search mentions a specific date (e.g., "dec 3rd", "december 3"), make sure your summary clearly mentions that date.
- If the search looks like "emails about X" or "emails from Y", make sure your summary clearly mentions X or Y.
- Do NOT invent emails or details that are not implied by the subjects/previews.
- Be specific about dates, senders, and topics mentioned in the actual emails.
- ALWAYS provide a summary paragraph, even if the emails seem unrelated.

Output requirements:
- Respond with raw HTML only (no markdown, no triple backticks).
- Use <p> for the summary and <ul><li> for the bullet list.
- Keep the summary concise but informative.
- Make sure to ALWAYS include both the summary paragraph AND the bullet points.
`;
  }

  const raw = await callGeminiAPI(prompt, 1000);
  return normalizeAIHtml(raw);
}

// Generate a short, single email summary (1–2 sentences) for a specific email.
// Returns HTML (typically a single <p>), using the same normalization as other AI output.
export async function summarizeEmail(email) {
  const subject = email.subject || '(No subject)';
  const sender = email.from || email.email || 'Unknown sender';
  const body = (email.body || email.snippet || '').toString();

  // Trim body to a reasonable length to keep latency and cost under control.
  const maxChars = 4000;
  const trimmedBody = body.length > maxChars ? body.slice(0, maxChars) : body;

  const prompt = `
You are summarizing a single email for a busy user.

Sender: ${sender}
Subject: ${subject}

Email body:
${trimmedBody}

Task:
- Write ONE short, clear sentence that captures the main point of this email.
- Focus on what the user needs to know or decide.

Output requirements:
- Respond with raw HTML only.
- Use a single <p> element for the summary (no lists, no headings).
`;

  const raw = await callGeminiAPI(prompt, 120);
  return normalizeAIHtml(raw);
}

export function handleLocalQuery(query, emails) {
  const q = query.toLowerCase();
  
  if (q.includes('how many') || q.includes('count')) {
    if (q.includes('unread')) {
      const count = emails.filter(e => e.unread).length;
      return `You have <strong>${count}</strong> unread emails.`;
    }
    return `You have <strong>${emails.length}</strong> total emails.`;
  }
  
  return null;
}